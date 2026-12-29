// memberMemory.js — who leaves or gets banned and comes back finds everything as it was (2026-12-29, owner: "jak ktoś wyjdzie z
// Discorda i dołączy później, albo dostanie bana i dołączy później, to żeby jego role i wszystko się zapisały").
// Kept on leaving: roles and nick. Money, items and levels stay in their own stores (the rebuild turns off the clearing).
//
// Never given back by itself: roles with staff rights (a banned moderator must not come back as one; the staff chat gets a note),
// roles Discord manages, and ranks with a time or a holder (/shop, Aktywny Tygodnia, Najbogatszy) unless the time still runs.
// Store guild:{id}:member-memory = { members: { [userId]: { roles: [id], nick, at } } }.

import { guildStore } from '../utils/featureKit.js';
import { logger } from '../utils/logger.js';
import { getActivitySettings } from './activity.js';
import { getEconomySettings } from './economySettings.js';
import { hasDangerousPermissions } from './reactionRoleService.js';
import { getTempRoles } from './club/tempRoles.js';

const MAX_MEMBERS = 10_000;
const store = guildStore('member-memory', { members: {}, staffChannelId: null });
export const getMemory = (guildId) => store.get(guildId);
export const updateMemory = (guildId, mutate) => store.update(guildId, mutate);

/** guildMemberRemove (a ban comes here too). */
export async function rememberMember(member) {
  if (member.user?.bot || member.partial) return false;
  const roles = [...member.roles.cache.values()].filter((role) => role.id !== member.guild.id && !role.managed).map((role) => role.id);
  await store.update(member.guild.id, (data) => {
    delete data.members[member.id];
    data.members[member.id] = { roles, nick: member.nickname ?? null, at: Date.now() };
    const ids = Object.keys(data.members);
    // The oldest go first; the order of the keys is not the order of leaving, because ids look like numbers.
    if (ids.length > MAX_MEMBERS) for (const id of ids.sort((a, b) => data.members[a].at - data.members[b].at).slice(0, ids.length - MAX_MEMBERS)) delete data.members[id];
  });
  return true;
}

/** guildMemberAdd: gives back what may be given back. Returns { roles, staff } or null when the member is new. */
export async function restoreMember(member, now = Date.now()) {
  const { guild } = member;
  const data = await store.get(guild.id);
  const kept = data.members[member.id];
  if (!kept || member.user?.bot) return null;
  const [settings, activity, temp] = await Promise.all([getEconomySettings(guild.id), getActivitySettings(guild.id), getTempRoles(guild.id)]);
  const running = new Set(temp.filter((entry) => entry.userId === member.id && entry.until > now).map((entry) => entry.roleId));
  const timed = new Set([...Object.values(settings.clubShop?.roles ?? {}), activity.roleId, activity.richRoleId, ...temp.filter((entry) => entry.own).map((entry) => entry.roleId)].filter(Boolean));
  const roles = kept.roles.map((id) => guild.roles.cache.get(id)).filter((role) => role && !role.managed && (!timed.has(role.id) || running.has(role.id)));
  const staff = roles.filter((role) => hasDangerousPermissions(role));
  const give = roles.filter((role) => !staff.includes(role) && role.editable && !member.roles.cache.has(role.id));
  if (give.length) await member.roles.add(give.map((role) => role.id), 'Wrócił na serwer: role sprzed wyjścia');
  if (kept.nick && member.setNickname) await member.setNickname(kept.nick, 'Wrócił na serwer').catch((error) => logger.debug(`Nick of ${member.id} not restored: ${error.message}`));
  await store.update(guild.id, (next) => { delete next.members[member.id]; });
  if (staff.length) {
    await guild.channels.cache.get(data.staffChannelId)?.send({
      content: `↩️ ${member} wrócił na serwer. Przed wyjściem miał: ${staff.map((role) => `**${role.name}**`).join(', ')}. Rang ekipy nie oddaję sam: nadajcie ręcznie, jeśli ma je mieć.`,
      allowedMentions: { parse: [] },
    }).catch(() => {});
  }
  return { roles: give.map((role) => role.id), staff: staff.map((role) => role.id) };
}

export const forgetMember = (guildId, userId) => store.update(guildId, (data) => { delete data.members[userId]; });
