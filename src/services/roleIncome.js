// roleIncome.js — /collect and /autocollect: a passive income from the best paying role, once a day (2026-12-29, "1 do 1"
// with the owner's film). Settings: `income.roles` [{ roleId, amount }], `income.bonuses` [{ roleId, percent }],
// `income.autoRoleId` (who may use /autocollect), `commands.collect.cooldownMinutes`.
// Store guild:{id}:autocollect = { users: [userId] }.

import { getEconomyData, setEconomyData } from '../utils/economy.js';
import { formatDuration } from '../utils/embeds.js';
import { guildStore, userError } from '../utils/featureKit.js';
import { logger } from '../utils/logger.js';
import { cooldownMs, earningsLine, getEconomySettings, money, scaleEarnings } from './economySettings.js';
import { withEconomyLock } from './economyUpgrades.js';
import { progressEmbeds, recordProgress } from './progress.js';
import { DARK_GREEN, clubEmbed, inTime } from './club/look.js';

/** The role that pays the most, with the bonuses of the member's other roles: { role, base, percent, bonuses } or null. */
export function incomeOf(settings, member) {
  const best = (settings.income?.roles ?? []).filter(({ roleId, amount }) => amount > 0 && member.roles.cache.has(roleId)).sort((a, b) => b.amount - a.amount)[0];
  if (!best) return null;
  const roleBy = (id) => member.guild.roles.cache.get(id) ?? member.roles.cache.get(id);
  const bonuses = (settings.income.bonuses ?? []).filter(({ roleId, percent }) => percent > 0 && member.roles.cache.has(roleId)).map(({ roleId, percent }) => ({ role: roleBy(roleId), percent }));
  return { role: roleBy(best.roleId), base: best.amount, percent: bonuses.reduce((sum, bonus) => sum + bonus.percent, 0), bonuses };
}

/** Pays the income of the day. Throws a user error when there is nothing to collect. */
export async function collectIncome({ client, guild, member, now = Date.now() }) {
  const settings = await getEconomySettings(guild.id);
  if (!settings.income?.roles?.length) throw userError('Dochód pasywny nie jest jeszcze ustawiony na tym serwerze.');
  const income = incomeOf(settings, member);
  if (!income) throw userError('Żadna z Twoich ról nie daje jeszcze dochodu. Wbij poziom: pisz i gadaj na głosowych!');
  return withEconomyLock(guild.id, member.id, async () => {
    const userData = await getEconomyData(client, guild.id, member.id);
    const pause = cooldownMs(settings.commands.collect.cooldownMinutes);
    const readyAt = (Number(userData.lastCollect) || 0) + pause;
    if (now < readyAt) throw userError(`Dochód już odebrany. Następny za **${formatDuration(readyAt - now)}**.`);
    const total = scaleEarnings(settings, Math.floor(income.base * (100 + income.percent) / 100), userData);
    userData.wallet = (Number(userData.wallet) || 0) + total;
    userData.lastCollect = now;
    const progress = recordProgress(userData, { collect: 1 }, { settings, now });
    await setEconomyData(client, guild.id, member.id, userData);
    return { ...income, total, wallet: userData.wallet, nextAt: now + pause, progress, extra: earningsLine(settings, userData) };
  });
}

export const collectView = (guildId, result) => ({
  embeds: [clubEmbed({
    title: 'Dochód pasywny odebrany',
    description: `Zebrano **${money(guildId, result.total)}** z roli ${result.role}.${result.extra}`,
    color: DARK_GREEN,
    fields: [
      ['Rola', result.role], ['Kwota bazowa', money(guildId, result.base)], ['Kwota', money(guildId, result.total)],
      ['Bonus rangi', result.bonuses.length ? result.bonuses.map(({ role, percent }) => `${role} +${percent}%`).join('\n') : 'Brak'], ['Kolejny zbiór', inTime(result.nextAt)],
    ],
    footer: 'Automatyczny dochód pasywny',
  }), ...progressEmbeds(result.progress, guildId)],
  allowedMentions: { parse: [] },
});

/** Bigger pay for work and challenges: the best of the member's roles, in percent (130 = 1.3x). */
export const earningsPercent = (settings, member) => (settings.income?.earnings ?? [])
  .filter(({ roleId }) => member?.roles?.cache?.has(roleId)).reduce((best, { percent }) => Math.max(best, Number(percent) || 100), 100);

const auto = guildStore('autocollect', { users: [] });
export const autoUsers = async (guildId) => (await auto.get(guildId)).users;

/** /autocollect: on or off. Only for the rank from the shop. Returns true when it is on now. */
export async function toggleAutoCollect(guild, member) {
  const settings = await getEconomySettings(guild.id);
  const on = (await autoUsers(guild.id)).includes(member.id);
  const roleId = settings.income?.autoRoleId;
  if (!on && (!roleId || !member.roles.cache.has(roleId))) throw userError(`Automat jest dla rangi ${roleId ? `<@&${roleId}>` : 'Biznesmen'}. Kupisz ją w \`/shop\`.`);
  await auto.update(guild.id, (data) => { data.users = on ? data.users.filter((id) => id !== member.id) : [...data.users, member.id]; });
  return !on;
}

/** Every 10 minutes: collects for everyone who has the machine on and the rank; without the rank it turns itself off. */
export async function runAutoCollect(client, now = Date.now()) {
  for (const guild of client.guilds.cache.values()) {
    const users = await autoUsers(guild.id);
    if (!users.length) continue;
    const settings = await getEconomySettings(guild.id);
    const keep = [];
    for (const userId of users) {
      const member = guild.members.cache.get(userId) ?? await guild.members.fetch(userId).catch(() => null);
      if (!member?.roles.cache.has(settings.income?.autoRoleId)) continue;
      keep.push(userId);
      await collectIncome({ client, guild, member, now }).catch((error) => { if (!error.context?.expected) logger.warn(`Autocollect of ${userId}: ${error.message}`); });
    }
    if (keep.length !== users.length) await auto.update(guild.id, (data) => { data.users = data.users.filter((id) => keep.includes(id) || !users.includes(id)); });
  }
}
