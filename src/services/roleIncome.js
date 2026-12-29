// roleIncome.js — /zbierz: money for the roles a member holds, every few hours (2026-12-29, from the owner's film:
// `/collect` on Wyspa xDeusha and on Zeftis' server). Settings `income.roles` [{ roleId, amount }] and
// `commands.collect.cooldownMinutes`. A member holds one level role at a time, so only the highest level pays.

import { getEconomyData, setEconomyData } from '../utils/economy.js';
import { formatDuration } from '../utils/embeds.js';
import { t } from '../i18n/index.js';
import { cooldownMs, getEconomySettings, scaleEarnings } from './economySettings.js';
import { withEconomyLock } from './economyUpgrades.js';
import { recordProgress } from './progress.js';

/** The paying roles of the member, best first: [{ role, amount }]. */
export function incomeOf(settings, member) {
  return (settings.income?.roles ?? [])
    .filter(({ roleId, amount }) => amount > 0 && member.roles.cache.has(roleId))
    .map(({ roleId, amount }) => ({ role: member.guild.roles.cache.get(roleId) ?? member.roles.cache.get(roleId), amount }))
    .sort((a, b) => b.amount - a.amount);
}

/** Pays the income. Returns { lines, total, wallet, nextAt, progress }. Throws `userError(text)` when there is nothing to collect. */
export async function collectIncome({ client, guild, member, userError, now = Date.now() }) {
  const settings = await getEconomySettings(guild.id);
  const lines = incomeOf(settings, member);
  if (!settings.income?.roles?.length) throw userError(t('Collecting is not set up on this server yet.'));
  if (!lines.length) throw userError(t('None of your ranks pays yet. The first one that does comes at level 3: just write and talk.'));
  return withEconomyLock(guild.id, member.id, async () => {
    const userData = await getEconomyData(client, guild.id, member.id);
    const pause = cooldownMs(settings.commands.collect.cooldownMinutes);
    const readyAt = (Number(userData.lastCollect) || 0) + pause;
    if (now < readyAt) throw userError(t`You have already collected. Come back in **${formatDuration(readyAt - now)}**.`);
    const total = scaleEarnings(settings, lines.reduce((sum, line) => sum + line.amount, 0), userData);
    userData.wallet = (Number(userData.wallet) || 0) + total;
    userData.lastCollect = now;
    const progress = recordProgress(userData, { collect: 1 }, { settings, now });
    await setEconomyData(client, guild.id, member.id, userData);
    return { lines, total, wallet: userData.wallet, nextAt: now + pause, progress, settings, userData };
  });
}
