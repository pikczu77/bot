// activity.js — who is active this week: `/aktywni`, the prizes of the week and the "king of the day" channel
// (2026-12-29, owner wants a livelier server; modelled on the activity event of the server from their film).
//
// Points: a message = 3 (at most one counted per GAP_MS per member, at least MIN_LETTERS letters, not the same text
// twice, not on skipChannels), a minute on voice = 1 (same rules as voice XP: not alone, not muted, not AFK).
// Counted in memory and written once a minute. Monday from PRIZE_HOUR: the best three of last week get the role
// (taken from last week's holders), money and x2 XP. The server owner is on the list but never takes a prize.
// The channel `kingChannelId` gets yesterday's best member in its name, once a day (Discord allows few renames).
//
// `newestChannelId` ("Zielony: nick") shows the newest member, `richRoleId` goes once a day to whoever has the most cash.
//
// Stores: guild:{id}:activity-settings = { enabled, channelId, roleId, kingChannelId, newestChannelId, richRoleId, skipChannels,
// prizes }, guild:{id}:activity = { days: { [day]: { [userId]: points } }, king: { day, userId }, rich: { day, userId }, prizeWeek, winners }.

import { createEmbed } from '../utils/embeds.js';
import { getEconomyPrefix } from '../utils/database.js';
import { getEconomyData, setEconomyData } from '../utils/economy.js';
import { guildStore } from '../utils/featureKit.js';
import { logger } from '../utils/logger.js';
import { dayKey, midnightOf, warsawHour, weekKey } from '../utils/warsawTime.js';
import { enterLocale, t } from '../i18n/index.js';
import { addBoost } from './boosts.js';
import { getEconomySettings, money } from './economySettings.js';
import { withEconomyLock } from './economyUpgrades.js';
import { getGuildLocale } from './languageService.js';
import { getLevelingConfig } from './leveling/leveling.js';
import { findVoiceEarners } from './leveling/voiceXp.js';

export const MESSAGE_POINTS = 3;
export const VOICE_POINTS = 1;
export const GAP_MS = 20_000;
export const MIN_LETTERS = 3;
export const PRIZE_HOUR = 18;
export const PRIZES = Object.freeze([10_000, 5_000, 2_000]);
export const XP_BOOST_HOURS = 12;
const KEEP_DAYS = 15;
const DAY_MS = 86_400_000;

const settingsStore = guildStore('activity-settings', { enabled: false, channelId: null, roleId: null, kingChannelId: null, newestChannelId: null, richRoleId: null, skipChannels: [], prizes: [...PRIZES] });
export const getActivitySettings = (guildId) => settingsStore.get(guildId);
export const updateActivitySettings = async (guildId, mutate) => {
  const saved = await settingsStore.update(guildId, mutate);
  cache.set(guildId, saved);
  return saved;
};
const store = guildStore('activity', { days: {}, king: null, prizeWeek: null, winners: [] });
export const getActivity = (guildId) => store.get(guildId);

const cache = new Map(); // guildId -> settings, so a message costs no read
const pending = new Map(); // guildId -> { [day]: { [userId]: points } }
const last = new Map(); // `${guildId}:${userId}` -> { at, text }

const settingsOf = async (guildId) => {
  if (!cache.has(guildId)) cache.set(guildId, await settingsStore.get(guildId));
  return cache.get(guildId);
};

const letters = (text) => (String(text ?? '').replace(/https?:\/\/\S+|<[^>]+>/g, '').match(/\p{L}/gu) ?? []).length;

/** True when a message is worth counting: words, not a repeat, not too soon after the last one. Remembers it. */
export function countsAsMessage(message, now = Date.now()) {
  const text = String(message.content ?? '').trim().toLowerCase();
  const picture = (message.attachments?.size ?? 0) > 0;
  if (!picture && letters(text) < MIN_LETTERS) return false;
  const key = `${message.guild.id}:${message.author.id}`;
  const before = last.get(key);
  if (before && (now - before.at < GAP_MS || (text && before.text === text))) return false;
  last.set(key, { at: now, text });
  if (last.size > 5000) last.delete(last.keys().next().value);
  return true;
}

function addPoints(guildId, userId, points, now) {
  const day = dayKey(now);
  const days = pending.get(guildId) ?? {};
  (days[day] ??= {})[userId] = (days[day][userId] ?? 0) + points;
  pending.set(guildId, days);
}

/** messageCreate. Returns true when the message counted (the hourly challenge uses the same rule). */
export async function noteMessage(message, now = Date.now()) {
  const settings = await settingsOf(message.guild.id);
  const skip = settings.skipChannels ?? [];
  if (skip.includes(message.channelId ?? message.channel?.id) || skip.includes(message.channel?.parentId)) return false;
  if (!countsAsMessage(message, now)) return false;
  if (settings.enabled) addPoints(message.guild.id, message.author.id, MESSAGE_POINTS, now);
  return true;
}

/** Writes what was counted since the last minute. */
export async function flushActivity(guildId, now = Date.now()) {
  const fresh = pending.get(guildId);
  if (!fresh) return;
  pending.delete(guildId);
  const oldest = dayKey(now - KEEP_DAYS * DAY_MS);
  await store.update(guildId, (data) => {
    for (const [day, members] of Object.entries(fresh)) {
      data.days[day] = { ...(data.days[day] ?? {}) };
      for (const [userId, points] of Object.entries(members)) data.days[day][userId] = (Number(data.days[day][userId]) || 0) + points;
    }
    for (const day of Object.keys(data.days)) if (day < oldest) delete data.days[day];
  });
}

/** [{ userId, points }] of the days from `from` (kept) to `to` (left out), best first. */
export function ranking(days, from, to = '9999') {
  const totals = {};
  for (const [day, members] of Object.entries(days ?? {})) {
    if (day < from || day >= to) continue;
    for (const [userId, points] of Object.entries(members)) totals[userId] = (totals[userId] ?? 0) + points;
  }
  return Object.entries(totals).map(([userId, points]) => ({ userId, points })).sort((a, b) => b.points - a.points || a.userId.localeCompare(b.userId));
}

/** The current week for /aktywni, with what is still in memory. */
export async function weekRanking(guildId, now = Date.now()) {
  await flushActivity(guildId, now);
  return ranking((await store.get(guildId)).days, weekKey(now));
}

const lastWeekKey = (now) => weekKey(midnightOf(weekKey(now)) - DAY_MS / 2);

async function payWeek(client, guild, settings, now) {
  const thisWeek = weekKey(now);
  const data = await store.get(guild.id);
  // The first check on a server only sets the mark: nobody is paid for a week that was not counted.
  if (!data.prizeWeek) { await store.update(guild.id, (stored) => { stored.prizeWeek = thisWeek; }); return null; }
  if (data.prizeWeek >= thisWeek || (dayKey(now) === thisWeek && warsawHour(now) < PRIZE_HOUR)) return null;

  const winners = [];
  for (const entry of ranking(data.days, lastWeekKey(now), thisWeek)) {
    if (winners.length === settings.prizes.length) break;
    const member = guild.members.cache.get(entry.userId) ?? await guild.members.fetch(entry.userId).catch(() => null);
    if (member && !member.user?.bot && member.id !== guild.ownerId) winners.push({ ...entry, member });
  }
  // Marked before anything is paid: a failure half-way never pays twice.
  await store.update(guild.id, (stored) => { stored.prizeWeek = thisWeek; stored.winners = winners.map(({ userId }) => userId); });

  const role = settings.roleId ? guild.roles.cache.get(settings.roleId) : null;
  if (role?.editable) {
    for (const userId of data.winners ?? []) {
      if (winners.some((winner) => winner.userId === userId)) continue;
      const member = guild.members.cache.get(userId) ?? await guild.members.fetch(userId).catch(() => null);
      await member?.roles.remove(role, 'Aktywny Tygodnia: nowy tydzień').catch(() => {});
    }
  }
  if (!winners.length) return [];

  await getEconomySettings(guild.id);
  for (const [index, { member }] of winners.entries()) {
    await withEconomyLock(guild.id, member.id, async () => {
      const userData = await getEconomyData(client, guild.id, member.id);
      userData.wallet = (Number(userData.wallet) || 0) + settings.prizes[index];
      addBoost(userData, 'xp', XP_BOOST_HOURS * 60, now);
      await setEconomyData(client, guild.id, member.id, userData);
    });
    if (role?.editable) await member.roles.add(role, 'Aktywny Tygodnia').catch((error) => logger.debug(`Activity role failed: ${error.message}`));
  }
  const channel = settings.channelId ? guild.channels.cache.get(settings.channelId) : null;
  await channel?.send({
    embeds: [createEmbed({
      title: t('🔥 Most active last week'),
      description: [
        ...winners.map(({ member, points }, index) => t`${['🥇', '🥈', '🥉'][index] ?? '🏅'} ${member} · **${points}** points · **${money(guild.id, settings.prizes[index])}**`),
        '',
        t`Each of them has x2 XP for ${XP_BOOST_HOURS} h. A new week is running: check your place with \`/aktywni\`.`,
      ].join('\n'),
      color: '#ff7a1a',
      footer: false,
    })],
    allowedMentions: { users: winners.map(({ userId }) => userId) },
  }).catch((error) => logger.warn(`Activity results not posted in guild ${guild.id}: ${error.message}`));
  return winners;
}

async function crownKing(guild, settings, now) {
  const channel = settings.kingChannelId ? guild.channels.cache.get(settings.kingChannelId) : null;
  const yesterday = dayKey(midnightOf(dayKey(now)) - DAY_MS / 2);
  const data = await store.get(guild.id);
  if (!channel?.setName || data.king?.day === yesterday) return;
  const [best] = ranking(data.days, yesterday, dayKey(now));
  await store.update(guild.id, (stored) => { stored.king = { day: yesterday, userId: best?.userId ?? null }; });
  if (!best) return;
  const member = guild.members.cache.get(best.userId) ?? await guild.members.fetch(best.userId).catch(() => null);
  if (member) await channel.setName(t`🔥 King of the day: ${member.displayName}`.slice(0, 100), 'Król dnia');
}

const NEWEST_EVERY_MS = 10 * 60_000; // Discord allows two new names of a channel in ten minutes
const newestAt = new Map(); // guildId -> time of the last rename

async function showNewest(guild, settings, now) {
  const channel = settings.newestChannelId ? guild.channels.cache.get(settings.newestChannelId) : null;
  if (!channel?.setName || now - (newestAt.get(guild.id) ?? 0) < NEWEST_EVERY_MS) return;
  const newest = [...guild.members.cache.values()].filter((member) => !member.user?.bot).reduce((best, member) => ((member.joinedTimestamp ?? 0) > (best?.joinedTimestamp ?? 0) ? member : best), null);
  const name = newest ? `🌱 Zielony: ${newest.displayName}`.slice(0, 100) : null;
  if (!name || channel.name === name) return;
  newestAt.set(guild.id, now);
  await channel.setName(name, 'Najnowsza osoba');
}

async function crownRichest(client, guild, settings, now) {
  const role = settings.richRoleId ? guild.roles.cache.get(settings.richRoleId) : null;
  const today = dayKey(now);
  const data = await store.get(guild.id);
  if (!role?.editable || data.rich?.day === today) return;
  const prefix = getEconomyPrefix(guild.id);
  const keys = await client.db.list(prefix);
  let best = null;
  for (const key of Array.isArray(keys) ? keys : []) {
    const userId = key.slice(prefix.length);
    const wallet = Number((await client.db.get(key))?.wallet) || 0;
    if (wallet > (best?.wallet ?? 0) && userId !== guild.ownerId && guild.members.cache.has(userId)) best = { userId, wallet };
  }
  await store.update(guild.id, (stored) => { stored.rich = { day: today, userId: best?.userId ?? null }; });
  const before = data.rich?.userId;
  if (before && before !== best?.userId) await guild.members.cache.get(before)?.roles.remove(role, 'Najbogatszy: nowa osoba').catch(() => {});
  if (best && before !== best.userId) await guild.members.cache.get(best.userId).roles.add(role, 'Najbogatszy na serwerze');
}

export async function tickActivity(client, guild, now = Date.now()) {
  const settings = await settingsOf(guild.id);
  if (!settings.enabled) { pending.delete(guild.id); return null; }
  if (guild.voiceStates) {
    for (const { member } of findVoiceEarners(guild, { ...(await getLevelingConfig(client, guild.id)), enabled: true, channelMode: 'block', ignoredChannels: [] })) {
      addPoints(guild.id, member.id, VOICE_POINTS, now);
    }
  }
  await flushActivity(guild.id, now);
  await crownKing(guild, settings, now);
  await showNewest(guild, settings, now);
  await crownRichest(client, guild, settings, now);
  return payWeek(client, guild, settings, now);
}

/** Every minute. */
export async function runActivity(client) {
  for (const guild of client.guilds.cache.values()) {
    try {
      enterLocale(await getGuildLocale(client, guild.id));
      await tickActivity(client, guild);
    } catch (error) {
      logger.warn(`Activity ranking failed in guild ${guild.id}: ${error.message}`);
    }
  }
}
