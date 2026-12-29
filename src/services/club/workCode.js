// workCode.js — /work with a code to retype. Switched on per server by `settings.workCode` (the rebuild sets it); without it
// /work keeps the job contracts of economyJobs.js. Break, tools, Career, Overtime, Stamina and Fortune work as before,
// because the shift itself is still workShift(). The tax goes nowhere: it only takes money out of the economy.

import { randomInt } from 'node:crypto';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { workShift } from '../../commands/Economy/modules/work_shift.js';
import { getEconomyData, setEconomyData } from '../../utils/economy.js';
import { userError } from '../../utils/featureKit.js';
import { getEconomySettings, money } from '../economySettings.js';
import { withEconomyLock, staminaCooldown, workShiftsInARow } from '../economyUpgrades.js';
import { cooldownMs } from '../economySettings.js';
import { assertNotJailed } from '../economyJail.js';
import { progressEmbeds } from '../progress.js';
import { earningsPercent } from '../roleIncome.js';
import { addSeasonReward, noteSeasonGifts, seasonGiftText } from '../seasonalEvents.js';
import { formatDuration } from '../../utils/embeds.js';
import { GREEN, clubEmbed } from './look.js';

export const WORK_TAX_PERCENT = 8;
export const CODE_MS = 3 * 60_000;
const LETTERS = 'ABCDEFGHJKLMNPRSTUWXYZ23456789';
export const CLUB_JOBS = Object.freeze(['Drwal', 'Rybak', 'Górnik', 'Listonosz', 'Farmer', 'Budowniczy', 'Kowal', 'Montażysta', 'Strażnik Klubu', 'Łowca diamentów', 'Zbieracz jabłek', 'Hodowca pszczół']);

const codes = new Map(); // `${guildId}:${userId}` -> { code, job, until }
const keyOf = (guildId, userId) => `${guildId}:${userId}`;
export const codeOf = (guildId, userId) => codes.get(keyOf(guildId, userId)) ?? null;

const newCode = () => Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

/** /work: checks the break first, then shows the code. */
export async function askForCode({ client, guildId, user, now = Date.now() }) {
  const settings = await getEconomySettings(guildId);
  const userData = await getEconomyData(client, guildId, user.id);
  assertNotJailed(userData, now, { settings, guildId });
  const pause = staminaCooldown(userData, cooldownMs(settings.commands.work.cooldownMinutes));
  const readyAt = (Number(userData.lastWork) || 0) + pause;
  const streak = Number.isInteger(userData.workStreak) ? userData.workStreak : 1;
  if (now < readyAt && streak >= workShiftsInARow(userData) && !(userData.inventory?.extra_work > 0)) {
    throw userError(`Odpocznij chwilę. Do pracy wrócisz za **${formatDuration(readyAt - now)}**.`);
  }
  const entry = { code: newCode(), job: CLUB_JOBS[randomInt(CLUB_JOBS.length)], until: now + CODE_MS };
  codes.set(keyOf(guildId, user.id), entry);
  if (codes.size > 2000) codes.delete(codes.keys().next().value);
  return {
    embeds: [clubEmbed({
      title: '🛠️ Czas do pracy!',
      description: `Twoja praca: **${entry.job}**\nPrzepisz kod, żeby dostać wypłatę:\n# \`${[...entry.code].join(' ')}\``,
      footer: 'Kod jest ważny 3 minuty',
    })],
    components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`kod:${user.id}`).setLabel('Przepisz kod').setEmoji('⌨️').setStyle(ButtonStyle.Success))],
  };
}

export const codeForm = (userId) => new ModalBuilder().setCustomId(`kod:${userId}`).setTitle('Przepisz kod').addComponents(new ActionRowBuilder().addComponents(
  new TextInputBuilder().setCustomId('kod').setLabel('Kod z wiadomości').setStyle(TextInputStyle.Short).setMinLength(5).setMaxLength(9).setRequired(true),
));

/** The typed code: the shift, the tax and the message from the film. A wrong code can be typed again. */
export async function finishWork({ client, guildId, user, member = null, typed, now = Date.now(), random = Math.random }) {
  const key = keyOf(guildId, user.id);
  const entry = codes.get(key);
  if (!entry || now > entry.until) { codes.delete(key); throw userError('Ten kod już wygasł. Użyj `/work` jeszcze raz.'); }
  if (String(typed).toUpperCase().replace(/[^A-Z0-9]/g, '') !== entry.code) throw userError('Zły kod. Kliknij przycisk i spróbuj jeszcze raz.');
  codes.delete(key);
  return withEconomyLock(guildId, user.id, async () => {
    const settings = await getEconomySettings(guildId);
    const userData = await getEconomyData(client, guildId, user.id);
    const result = workShift({ settings, userData, job: { id: 'kod', ...settings.commands.work }, guildId, now, random });
    const percent = earningsPercent(settings, member);
    const more = Math.floor(result.earned * (percent - 100) / 100);
    result.earned += more;
    userData.wallet += more;
    const tax = Math.floor(result.earned * WORK_TAX_PERCENT / 100);
    userData.wallet -= tax;
    const gifts = await addSeasonReward(guildId, userData, 'job');
    await setEconomyData(client, guildId, user.id, userData);
    await noteSeasonGifts(guildId, user.id, gifts);
    const bonus = [percent > 100 ? `Bonus rangi: **${percent / 100}x**` : '', result.extras.trim(), gifts.length ? seasonGiftText(gifts) : ''].filter(Boolean).join('\n');
    return {
      embeds: [clubEmbed({
        title: '✅ Praca ukończona!',
        description: `Kod przepisany poprawnie. Wykonałeś pracę: **${entry.job}**${bonus ? `\n${bonus}` : ''}`,
        color: GREEN,
        fields: [
          ['Wypłata', money(guildId, result.earned)], ['Podatek', money(guildId, tax)], ['Na rękę', money(guildId, result.earned - tax)],
          ['Nowe saldo', money(guildId, userData.wallet)], result.nextAt ? ['Następna praca', `<t:${Math.floor(result.nextAt / 1000)}:R>`] : ['Następna praca', 'już teraz'],
        ],
      }), ...progressEmbeds(result.progress, guildId)],
      components: [],
      earned: result.earned,
      tax,
    };
  });
}
