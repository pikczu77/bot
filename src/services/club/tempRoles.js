// tempRoles.js — roles that end: ranks from /shop and own nick colours (2026-12-29). Checked every minute, so a restart
// changes nothing. Store guild:{id}:temp-roles = { list: [{ userId, roleId, until, item, own }] }; own = the role was made
// for this member and is deleted with the time.

import { guildStore } from '../../utils/featureKit.js';
import { logger } from '../../utils/logger.js';

const store = guildStore('temp-roles', { list: [] });
export const getTempRoles = async (guildId) => (await store.get(guildId)).list;
export const tempRoleOf = async (guildId, userId, item, now = Date.now()) => (await getTempRoles(guildId)).find((entry) => entry.userId === userId && entry.item === item && entry.until > now) ?? null;

/** Adds an entry or replaces the member's entry for the same item. */
export async function saveTempRole(guildId, entry) {
  await store.update(guildId, (data) => { data.list = [...data.list.filter((old) => old.userId !== entry.userId || old.item !== entry.item), entry]; });
}

/** Takes back what has ended. `onEnd(entry)` lets the shop put the piece back on the shelf. */
export async function endTempRoles(guild, { now = Date.now(), onEnd = async () => {} } = {}) {
  const ended = (await getTempRoles(guild.id)).filter((entry) => entry.until <= now);
  for (const entry of ended) {
    const role = entry.roleId ? guild.roles.cache.get(entry.roleId) : null;
    try {
      if (entry.own) await role?.delete('Koniec własnego koloru nicku');
      else if (role) {
        const member = guild.members.cache.get(entry.userId) ?? await guild.members.fetch(entry.userId).catch(() => null);
        await member?.roles.remove(role, 'Koniec rangi ze sklepu');
      }
    } catch (error) {
      logger.warn(`Temporary role of ${entry.userId} in guild ${guild.id}: ${error.message}`);
      continue; // tried again next minute
    }
    await store.update(guild.id, (data) => { data.list = data.list.filter((old) => old.userId !== entry.userId || old.item !== entry.item); });
    await onEnd(entry);
  }
  return ended.length;
}
