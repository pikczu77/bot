// challenge.js — /wyzwanie: an hour-long task that gets a member writing (2026-12-29, from the owner's film: "Wyzwanie!
// ... zrób to w 1h, aby zarobić"). Three kinds; the member gets one at random and never the same twice in a row.
//
//   messages  write N messages     replies  answer other people N times     people  write with N different people
//
// A message counts under the rules of services/activity.js (no spam, no repeats, not on the economy channels).
// Store guild:{id}:challenges = { members: { [userId]: { kind, goal, done, people, startedAt, endsAt, reward, state } } }.
// Everything of one server is held in memory and written when it changes state or every SAVE_EVERY counted messages.

import { getEconomyData, setEconomyData } from '../utils/economy.js';
import { createEmbed, formatDuration, formatProgressBar } from '../utils/embeds.js';
import { guildStore } from '../utils/featureKit.js';
import { logger } from '../utils/logger.js';
import { t } from '../i18n/index.js';
import { cooldownMs, getEconomySettings, money, scaleEarnings } from './economySettings.js';
import { withEconomyLock } from './economyUpgrades.js';
import { earningsPercent } from './roleIncome.js';
import { recordProgress } from './progress.js';

export const CHALLENGE_MS = 60 * 60_000;
const SAVE_EVERY = 5;
export const CHALLENGES = Object.freeze([
  { kind: 'messages', goal: 25, reward: 400, text: (goal) => t`Write **${goal}** messages on the chats.` },
  { kind: 'replies', goal: 12, reward: 400, text: (goal) => t`Reply to other people **${goal}** times.` },
  { kind: 'people', goal: 5, reward: 500, text: (goal) => t`Reply to **${goal}** different people.` },
]);
export const challengeOf = (kind) => CHALLENGES.find((entry) => entry.kind === kind) ?? CHALLENGES[0];

const store = guildStore('challenges', { members: {} });
const live = new Map(); // guildId -> members

async function membersOf(guildId) {
  if (!live.has(guildId)) live.set(guildId, (await store.get(guildId)).members ?? {});
  return live.get(guildId);
}
const save = async (guildId) => store.set(guildId, { members: live.get(guildId) ?? {} });

/** The running challenge of a member, or null. An expired one is marked as lost. */
export async function currentChallenge(guildId, userId, now = Date.now()) {
  const entry = (await membersOf(guildId))[userId];
  if (entry?.state === 'running' && now >= entry.endsAt) entry.state = 'lost';
  return entry ?? null;
}

/** /wyzwanie: the running challenge, or a new one. Returns { entry, fresh }. */
export async function openChallenge({ guildId, userId, userError, now = Date.now(), random = Math.random }) {
  const settings = await getEconomySettings(guildId);
  const before = await currentChallenge(guildId, userId, now);
  if (before?.state === 'running') return { entry: before, fresh: false };
  const readyAt = before ? before.endedAt ?? before.endsAt : 0;
  const pause = before ? cooldownMs(settings.commands.challenge.cooldownMinutes) : 0;
  if (now < readyAt + pause) throw userError(t`The next challenge is ready in **${formatDuration(readyAt + pause - now)}**.`);
  const options = CHALLENGES.filter((entry) => entry.kind !== before?.kind);
  const pick = options[Math.floor(random() * options.length)];
  const entry = { kind: pick.kind, goal: pick.goal, done: 0, people: [], startedAt: now, endsAt: now + CHALLENGE_MS, reward: Math.round(pick.reward * settings.commands.challenge.rewardPercent / 100), state: 'running' };
  (await membersOf(guildId))[userId] = entry;
  await save(guildId);
  return { entry, fresh: true };
}

export function challengeEmbed(guildId, entry, { fresh = false } = {}) {
  return createEmbed({
    title: fresh ? t('🎯 New challenge!') : t('🎯 Your challenge'),
    description: [
      challengeOf(entry.kind).text(entry.goal),
      '',
      `${formatProgressBar(entry.done, entry.goal, 12)} **${entry.done}/${entry.goal}**`,
      t`Prize: **${money(guildId, entry.reward)}** · ends <t:${Math.floor(entry.endsAt / 1000)}:R>`,
      '',
      t('-# Spam, repeated messages and the command channels do not count.'),
    ].join('\n'),
    color: '#4aa8ff',
    footer: false,
  });
}

/** messageCreate, only for messages that count (services/activity.js). Returns the finished challenge or null. */
export async function noteChallengeMessage(message, now = Date.now()) {
  const guildId = message.guild.id;
  const entry = (await membersOf(guildId))[message.author.id];
  if (entry?.state !== 'running') return null;
  if (now >= entry.endsAt) { entry.state = 'lost'; await save(guildId); return null; }

  if (entry.kind !== 'messages') {
    const target = message.mentions?.repliedUser;
    if (!message.reference || !target || target.bot || target.id === message.author.id) return null;
    if (entry.kind === 'people') {
      if (entry.people.includes(target.id)) return null;
      entry.people.push(target.id);
    }
  }
  entry.done += 1;
  if (entry.done < entry.goal) {
    if (entry.done % SAVE_EVERY === 0) await save(guildId);
    return null;
  }

  // The state changes before the payment, so two messages at once never pay twice.
  entry.state = 'won';
  entry.endedAt = now;
  await save(guildId);
  const { client } = message;
  const settings = await getEconomySettings(guildId);
  const paid = await withEconomyLock(guildId, message.author.id, async () => {
    const userData = await getEconomyData(client, guildId, message.author.id);
    const amount = Math.floor(scaleEarnings(settings, entry.reward, userData) * earningsPercent(settings, message.member) / 100);
    userData.wallet = (Number(userData.wallet) || 0) + amount;
    recordProgress(userData, { challengeWon: 1 }, { settings, now });
    await setEconomyData(client, guildId, message.author.id, userData);
    return amount;
  });
  await message.reply({
    embeds: [createEmbed({ description: t`🎯 ${message.author} finished the challenge and gets **${money(guildId, paid)}**!`, color: 'success', footer: false })],
    allowedMentions: { users: [message.author.id], repliedUser: true },
  }).catch((error) => logger.debug(`Challenge note failed: ${error.message}`));
  return { ...entry, paid };
}

/** Balances were reset: running challenges go too. */
export async function clearChallenges(guildId) {
  live.set(guildId, {});
  await save(guildId);
}
