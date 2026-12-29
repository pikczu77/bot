// history.js — the last money changes of a member for the "Historia transakcji" button of /saldo. Every change passes through
// setEconomyData -> noteMoneyChange (economyStats.js), which calls noteHistory. Kept in memory, written once a minute.
// Store guild:{id}:money-history = { users: { [userId]: [{ at, amount, source }] }, hidden: [userId] }.

import { guildStore } from '../../utils/featureKit.js';
import { logger } from '../../utils/logger.js';

export const HISTORY_SIZE = 10;
const store = guildStore('money-history', { users: {}, hidden: [] });
const pending = new Map(); // guildId -> { [userId]: entries, newest first }

export function noteHistory(guildId, userId, amount, source, now) {
  const users = pending.get(guildId) ?? {};
  users[userId] = [{ at: now, amount, source }, ...(users[userId] ?? [])].slice(0, HISTORY_SIZE);
  pending.set(guildId, users);
}

export async function flushHistory(guildId) {
  const fresh = pending.get(guildId);
  if (!fresh) return;
  pending.delete(guildId);
  await store.update(guildId, (data) => {
    for (const [userId, entries] of Object.entries(fresh)) data.users[userId] = [...entries, ...(data.users[userId] ?? [])].slice(0, HISTORY_SIZE);
  });
}

export async function historyOf(guildId, userId) {
  await flushHistory(guildId);
  return (await store.get(guildId)).users[userId] ?? [];
}

/** "Dostęp: Prywatne": other people do not see the member's balance. */
export const isHidden = async (guildId, userId) => (await store.get(guildId)).hidden.includes(userId);
export async function toggleHidden(guildId, userId) {
  const saved = await store.update(guildId, (data) => {
    data.hidden = data.hidden.includes(userId) ? data.hidden.filter((id) => id !== userId) : [...data.hidden, userId];
  });
  return saved.hidden.includes(userId);
}

export async function clearHistory(guildId) {
  pending.delete(guildId);
  await store.update(guildId, (data) => { data.users = {}; });
}

export async function runHistory(client) {
  for (const guild of client.guilds.cache.values()) await flushHistory(guild.id).catch((error) => logger.warn(`Money history of ${guild.id}: ${error.message}`));
}
