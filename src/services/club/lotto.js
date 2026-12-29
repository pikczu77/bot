// lotto.js — /lotto: a six-digit code, one draw a day at 18:00 Polish time (2026-12-29, from the owner's film). The weekly
// lottery the owner removed on 2026-11-02 was a different thing; this one came with "1 do 1".
// A digit counts only on its own place. Store guild:{id}:lotto = { tickets: { [userId]: [code] }, drawnDay, last: { code, at }, channelId }.

import { randomInt } from 'node:crypto';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { getEconomyData, setEconomyData } from '../../utils/economy.js';
import { guildStore, userError } from '../../utils/featureKit.js';
import { logger } from '../../utils/logger.js';
import { Mutex } from '../../utils/mutex.js';
import { dayKey, midnightOf, nextMidnight, warsawHour } from '../../utils/warsawTime.js';
import { getEconomySettings, money } from '../economySettings.js';
import { spendMoney, withEconomyLock } from '../economyUpgrades.js';
import { ORANGE, RED, clubEmbed, inTime } from './look.js';

export const DRAW_HOUR = 18;
export const TICKET_PRICE = 100;
export const MAX_TICKETS = 10;
/** Digits on their place -> prize. On average about half of the ticket money comes back. */
export const PRIZES = Object.freeze({ 2: 200, 3: 1_000, 4: 10_000, 5: 50_000, 6: 250_000 });
const HOUR = 3_600_000;

const store = guildStore('lotto', { tickets: {}, drawnDay: null, last: null, channelId: null });
export const getLotto = (guildId) => store.get(guildId);
export const updateLotto = (guildId, mutate) => Mutex.runExclusive(`lotto:${guildId}`, () => store.update(guildId, mutate));

export const nextDraw = (now = Date.now()) => (warsawHour(now) < DRAW_HOUR ? midnightOf(dayKey(now)) : nextMidnight(now)) + DRAW_HOUR * HOUR;
export const matches = (code, drawn) => [...code].filter((digit, index) => digit === drawn[index]).length;

export async function lottoView(guildId, now = Date.now()) {
  const data = await getLotto(guildId);
  await getEconomySettings(guildId);
  const players = Object.entries(data.tickets).sort(([, a], [, b]) => b.length - a.length);
  return {
    embeds: [clubEmbed({
      title: '🎫 LOTTO',
      description: [
        `Aby wziąć udział w losowaniu, kup los i wpisz swój kod **6-cyfrowy**. Koszt jednego losu to **${money(guildId, TICKET_PRICE)}**. Maksymalnie **${MAX_TICKETS}** losów na osobę.`,
        `Losowanie codziennie o ${DRAW_HOUR}:00`,
        '',
        `**Nagrody za cyfry na swoim miejscu:**\n${Object.entries(PRIZES).map(([hits, prize]) => `${hits} cyfry: **${money(guildId, prize)}**`.replace(/^(5|6) cyfry/, '$1 cyfr')).join(' · ')}`,
        '',
        `**Ostatni wynik:**\n${data.last ? `**${data.last.code}** (${inTime(data.last.at)})` : 'jeszcze nie było'}`,
        `**Następne losowanie:**\n${inTime(nextDraw(now))}`,
        `**Osoby biorące udział w następnym losowaniu:**\n${players.length ? players.slice(0, 15).map(([id, codes], index) => `${index + 1}. <@${id}> • losy: **${codes.length}**`).join('\n') : 'Na razie nikt.'}`,
      ].join('\n'),
      color: RED,
      footer: 'Sortowanie: najwięcej losów, potem kolejność dołączenia',
    })],
    components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('lotto:kup').setLabel('Kup los').setStyle(ButtonStyle.Success))],
    allowedMentions: { parse: [] },
  };
}

export const ticketForm = () => new ModalBuilder().setCustomId('lotto:kup').setTitle('Kup los LOTTO').addComponents(new ActionRowBuilder().addComponents(
  new TextInputBuilder().setCustomId('kod').setLabel('Twój kod: 6 cyfr').setPlaceholder('np. 332448').setStyle(TextInputStyle.Short).setMinLength(6).setMaxLength(6).setRequired(true),
));

/** Buys one ticket. Returns how many the member has. */
export async function buyTicket({ client, guildId, userId, code }) {
  if (!/^\d{6}$/.test(code)) throw userError('Kod to dokładnie 6 cyfr, na przykład `332448`.');
  return withEconomyLock(guildId, userId, async () => {
    const own = (await getLotto(guildId)).tickets[userId] ?? [];
    if (own.length >= MAX_TICKETS) throw userError(`Masz już ${MAX_TICKETS} losów na to losowanie.`);
    if (own.includes(code)) throw userError('Ten kod już masz. Wybierz inny.');
    await getEconomySettings(guildId);
    const userData = await getEconomyData(client, guildId, userId);
    if (!spendMoney(userData, TICKET_PRICE)) throw userError(`Los kosztuje ${money(guildId, TICKET_PRICE)}, a tyle nie masz.`);
    await setEconomyData(client, guildId, userId, userData);
    const saved = await updateLotto(guildId, (data) => { data.tickets[userId] = [...(data.tickets[userId] ?? []), code]; });
    return saved.tickets[userId].length;
  });
}

/** The draw of the day. Tickets are cleared before anything is paid, so a failure half-way never pays twice. */
export async function drawLotto(client, guild, { now = Date.now(), code = String(randomInt(1_000_000)).padStart(6, '0') } = {}) {
  let tickets = {};
  const data = await updateLotto(guild.id, (stored) => {
    tickets = stored.tickets;
    Object.assign(stored, { tickets: {}, drawnDay: dayKey(now), last: { code, at: now } });
  });
  await getEconomySettings(guild.id);
  const winners = [];
  for (const [userId, codes] of Object.entries(tickets)) {
    const hits = codes.map((ticket) => matches(ticket, code));
    const prize = hits.reduce((sum, count) => sum + (PRIZES[count] ?? 0), 0);
    if (!prize) continue;
    await withEconomyLock(guild.id, userId, async () => {
      const userData = await getEconomyData(client, guild.id, userId);
      userData.wallet = (Number(userData.wallet) || 0) + prize;
      await setEconomyData(client, guild.id, userId, userData);
    });
    winners.push({ userId, prize, best: Math.max(...hits) });
  }
  winners.sort((a, b) => b.prize - a.prize);
  const channel = data.channelId ? guild.channels.cache.get(data.channelId) : null;
  await channel?.send({
    embeds: [clubEmbed({
      title: `🎯 Wyniki LOTTO (${DRAW_HOUR}:00)`,
      description: `**WYGRANY KOD**\n# ${[...code].join(' ')}`,
      color: ORANGE,
      fields: [
        ['Sprzedane losy', Object.values(tickets).reduce((sum, codes) => sum + codes.length, 0)], ['Następne losowanie', inTime(nextDraw(now))],
        ['Nagrody łącznie', money(guild.id, winners.reduce((sum, winner) => sum + winner.prize, 0))],
        ['Zwycięzcy', winners.length ? winners.slice(0, 10).map(({ userId, prize, best }) => `<@${userId}> · ${best}/6 · **${money(guild.id, prize)}**`).join('\n') : 'Brak zwycięskich losów w tym losowaniu.', false],
      ],
      footer: 'Dopasowanie liczy cyfry na właściwych pozycjach',
    })],
    allowedMentions: { users: winners.slice(0, 10).map(({ userId }) => userId) },
  }).catch((error) => logger.warn(`Lotto result not posted in guild ${guild.id}: ${error.message}`));
  return { code, winners };
}

/** Every minute: draws once a day from 18:00. A server without a channel has no draws. */
export async function runLotto(client, now = Date.now()) {
  for (const guild of client.guilds.cache.values()) {
    const data = await getLotto(guild.id);
    if (!data.channelId || data.drawnDay === dayKey(now) || warsawHour(now) < DRAW_HOUR) continue;
    await drawLotto(client, guild, { now }).catch((error) => logger.warn(`Lotto draw failed in guild ${guild.id}: ${error.message}`));
  }
}
