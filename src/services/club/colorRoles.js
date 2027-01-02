// colorRoles.js — the place of the own nick colours from /kolor (2027-01-02, owner: "role, ktore maja dac kolorek specjalny, byly nad
// wszystkimi rolami ... jego rola jest pod rola booster i nie dostaje tego kolorku"). Discord shows the colour of the highest role.
//
// A colour goes above every rank that is not staff: right under the lowest staff role. Not above the staff, because Discord lets nobody
// mute or ban a member whose highest role is above their own. Someone who holds a staff rank (or a rank above the staff) gets the colour
// right above that rank, so it shows for them too and nobody's rights over anybody change.
// Every other role keeps its order. Checked every minute (runClubShop), so a role made or moved later fixes itself.

import { PermissionFlagsBits } from 'discord.js';
import { logger } from '../../utils/logger.js';
import { getTempRoles } from './tempRoles.js';

const STAFF_RIGHTS = [
  PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageGuild, PermissionFlagsBits.ManageRoles, PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.KickMembers, PermissionFlagsBits.ModerateMembers, PermissionFlagsBits.ManageMessages,
];
const RETRY_MS = 3_600_000;
const failed = new Map(); // guild id -> time of the last refusal, so a missing right is not asked for every minute

const rawOf = (role) => role?.rawPosition ?? role?.position ?? 0;
/** From the top down; on the same number the older role is higher, as in Discord. */
const fromTop = (a, b) => rawOf(b) - rawOf(a) || (BigInt(a.id) < BigInt(b.id) ? -1 : 1);
const isStaff = (role) => !role.managed && Boolean(role.permissions?.any?.(STAFF_RIGHTS));

/** The ids of the roles under the bot from the top down, with the colours in their places. `colors` = [{ roleId, userId }]. */
export function colorOrder(guild, colors) {
  const top = guild.members.me?.roles?.highest;
  const under = [...guild.roles.cache.values()].filter((role) => role.id !== guild.id && role.id !== top?.id && rawOf(role) <= rawOf(top)).sort(fromTop);
  const colorIds = new Set(colors.map((entry) => entry.roleId));
  const order = under.filter((role) => !colorIds.has(role.id));
  const staff = order.findLastIndex(isStaff);
  const places = under.filter((role) => colorIds.has(role.id)).map((role) => {
    const holder = guild.members.cache.get(colors.find((entry) => entry.roleId === role.id).userId);
    const held = order.findIndex((other) => holder?.roles?.cache?.has(other.id));
    return { role, at: held < 0 ? staff + 1 : Math.min(staff + 1, held) };
  });
  const result = [];
  for (let i = 0; i <= order.length; i += 1) {
    result.push(...places.filter((place) => place.at === i).map((place) => place.role));
    if (order[i]) result.push(order[i]);
  }
  return { before: under.map((role) => role.id), after: result.map((role) => role.id) };
}

/** Moves the colours to their places. Returns true when something moved. */
export async function placeColorRoles(guild, now = Date.now()) {
  const colors = (await getTempRoles(guild.id)).filter((entry) => entry.own && guild.roles.cache.has(entry.roleId));
  if (!colors.length || now - (failed.get(guild.id) ?? -Infinity) < RETRY_MS) return false;
  const { before, after } = colorOrder(guild, colors);
  if (after.every((id, index) => id === before[index])) return false;
  try {
    // Discord compares raw numbers and refuses a place at or above the bot's own. Roles made one after another can share one number;
    // moving one role makes Discord number all of them again.
    if (after.length >= rawOf(guild.members.me?.roles?.highest)) {
      await guild.roles.setPositions([{ role: before.at(-1), position: 1 }]);
      await guild.roles.fetch?.().catch(() => null);
    }
    const moves = after.map((id, index) => ({ role: id, position: after.length - index })).filter(({ role, position }) => rawOf(guild.roles.cache.get(role)) !== position);
    await guild.roles.setPositions(moves);
    failed.delete(guild.id);
    return true;
  } catch (error) {
    failed.set(guild.id, now);
    logger.warn(`Nick colours of guild ${guild.id} stay under other ranks: ${error.message}`);
    return false;
  }
}
