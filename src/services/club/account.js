// account.js — /saldo (also /balans and /hajs) and /topka (also /topkasa) in the look from the owner's film (2026-12-29).

import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { getEconomyData, getMaxBankCapacity } from '../../utils/economy.js';
import { getEconomyPrefix } from '../../utils/database.js';
import { userError } from '../../utils/featureKit.js';
import { getEconomySettings, money } from '../economySettings.js';
import { getMarket, portfolio } from '../stockMarket.js';
import { cryptoLines, cryptoValue, getPrices } from './crypto.js';
import { historyOf, isHidden } from './history.js';
import { DARK_GREEN, GOLD, authorOf, clubEmbed, inTime } from './look.js';

/** What the shares of the pretend stock market are worth: { value, lines }. */
async function sharesOf(guildId, userData) {
  const { rows = [], value = 0 } = portfolio(userData, await getMarket(guildId)) ?? {};
  return { value: Math.floor(value), lines: rows.map((row) => `**${row.company.id}** ${row.shares} szt.`) };
}

export async function accountView({ client, guildId, viewer, target }) {
  if (target.bot) throw userError('Boty nie mają konta w banku.');
  const own = viewer.id === target.id;
  const hidden = await isHidden(guildId, target.id);
  if (hidden && !own) throw userError('Ta osoba ma ustawiony dostęp prywatny. Nie zobaczysz jej salda.');
  await getEconomySettings(guildId);
  const userData = await getEconomyData(client, guildId, target.id);
  const wallet = Number(userData.wallet) || 0;
  const bank = Number(userData.bank) || 0;
  const [shares, prices] = await Promise.all([sharesOf(guildId, userData), Object.keys(userData.crypto ?? {}).length ? getPrices() : null]);
  const coins = cryptoLines(userData, prices);
  const coinValue = coins.length ? cryptoValue(userData, prices) : 0;
  const net = wallet + bank;
  const embed = clubEmbed({
    author: authorOf(target, `${target.username} | Konto bankowe`),
    title: '🏦 PIĘKNE KONTO BANKOWE',
    description: `${own ? 'Twoje aktualne saldo' : 'Aktualne saldo'} i majątek w jednym miejscu.${userData._joint ? `\nWspólny bank z <@${userData._joint.partnerId}>` : ''}`,
    color: DARK_GREEN,
    thumbnail: target.displayAvatarURL?.({ size: 128 }) ?? null,
    fields: [
      ['Portfel', money(guildId, wallet)], ['Bank', `${money(guildId, bank)} / ${money(guildId, getMaxBankCapacity(userData))}`], ['Majątek netto', money(guildId, net)],
      ['Portfel CRYPTO', coins.length ? coins.join('\n') : 'Brak krypto. Kup przez `/crypto`.', false],
      ['Wartość CRYPTO', coinValue === null ? 'Nie udało się pobrać kursów (spróbuj ponownie za chwilę).' : money(guildId, coinValue), false],
      ['Portfel STOCK', shares.lines.length ? shares.lines.join('\n') : 'Brak akcji. Kup przez `/gielda`.', false],
      ['Wartość STOCK', money(guildId, shares.value)], ['Majątek netto + inwestycje', money(guildId, net + (coinValue ?? 0) + shares.value)],
    ],
    footer: 'Bank Klubisia • /topka pokazuje topkę monet',
  });
  const buttons = own ? [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`konto:historia:${target.id}`).setLabel('Historia transakcji').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`konto:dostep:${target.id}`).setLabel(`Dostęp: ${hidden ? 'Prywatne' : 'Publiczne'}`).setStyle(ButtonStyle.Secondary),
  )] : [];
  return { embeds: [embed], components: buttons };
}

const SOURCES = { chat: 'Pisanie na czacie', panel: 'Administracja', other: 'Inne', 'job:lotto': 'LOTTO', 'job:gift': 'Prezent', 'job:activity': 'Aktywny Tygodnia', 'job:autocollect': 'Automatyczny /collect', 'job:server_boost': 'Boost serwera', 'job:chat_engagement': 'Zabawy na czacie', kod: '/work', krypto: '/crypto', bj: '/blackjack', sklepik: '/shop' };
const sourceName = (source) => SOURCES[source] ?? (String(source).startsWith('job:') ? 'Klubiś' : `/${source}`);

export async function historyView(guildId, user) {
  await getEconomySettings(guildId);
  const entries = await historyOf(guildId, user.id);
  return { embeds: [clubEmbed({
    author: authorOf(user, `${user.username} | Historia transakcji`),
    description: entries.length ? entries.map(({ at, amount, source }) => `${amount >= 0 ? '🟢 +' : '🔴 -'}${money(guildId, Math.abs(amount))} · ${sourceName(source)} · ${inTime(at)}`).join('\n') : 'Nic tu jeszcze nie ma. Zarób coś przez `/work`!',
    color: DARK_GREEN,
    footer: `Ostatnie ${entries.length} zmian`,
  })] };
}

/** `by`: 'wallet' (/topka, like on the film) or 'total' (/topkasa: cash and bank). */
export async function richestView({ client, guildId, viewer, by = 'wallet' }) {
  await getEconomySettings(guildId);
  const prefix = getEconomyPrefix(guildId);
  const keys = await client.db.list(prefix);
  const list = [];
  for (const key of Array.isArray(keys) ? keys : []) {
    const data = await client.db.get(key);
    const amount = (Number(data?.wallet) || 0) + (by === 'total' ? Number(data?.bank) || 0 : 0);
    if (amount > 0) list.push({ id: key.slice(prefix.length), amount });
  }
  list.sort((a, b) => b.amount - a.amount);
  if (!list.length) throw userError('Nikt nie ma jeszcze monet. Zacznij od `/work`!');
  const place = list.findIndex((entry) => entry.id === viewer.id) + 1;
  return {
    embeds: [clubEmbed({
      title: '👑 NAJBOGATSI CZŁONKOWIE KLUBU',
      description: list.slice(0, 10).map((entry, index) => `**${index + 1}.** <@${entry.id}> - ${money(guildId, entry.amount)}`).join('\n') + (place > 10 ? `\n\n**${place}.** <@${viewer.id}> - ${money(guildId, list[place - 1].amount)}` : ''),
      color: GOLD,
      footer: by === 'total' ? 'Ranking oparty o portfel i bank' : 'Ranking oparty o gotówkę w portfelu',
    })],
    allowedMentions: { parse: [] },
  };
}
