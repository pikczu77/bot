// serverRebuild.js — `/bot przebuduj`: builds the server from config/serverBlueprint.js (2026-12-29, owner: "zrób w ogóle
// cały reset Discorda, ekonomii ... Wszystkim, którzy są na Discordzie teraz, daj rangę OG").
//
//   buildPlan      what would change, without changing anything (the command shows it before the owner confirms)
//   runRebuild     snapshot -> roles -> channels -> modules -> resets -> messages -> old roles -> onboarding -> OG
//   undoRebuild    `/bot cofnij`: old names, places and permissions back, deleted roles made again with their members
//
// Nothing with messages in it is ever deleted: a channel the blueprint does not know goes to the hidden archive
// category. Deleted roles, balances and levels are in the snapshot file (data/przebudowa/, and a copy on #kopie).
// Channels of the Minecraft whitelist, open tickets, counting and temporary rooms are left alone (`keepSet`).
//
// Store guild:{id}:server-rebuild = { status, startedAt, finishedAt, by, flags, snapshot, roles: { key: id },
// channels: { key: id }, posts: { perks, faq, draft }, og: { status, cutoff, given, failed }, warnings }.

import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip as gzipCallback, gunzip as gunzipCallback } from 'node:zlib';
import { AttachmentBuilder, ChannelType, EmbedBuilder, OverwriteType, PermissionsBitField, PermissionFlagsBits, SnowflakeUtil } from 'discord.js';
import {
  ANNOUNCEMENT_DRAFT, ARCHIVE_CATEGORY, AUTO_ANNOUNCEMENTS, BOOSTER, BY_HAND, CATEGORIES, CHANNELS, CLUB_KEY, COIN_FORMS, COLOR_LEVEL, COUNTER_NAME, CREATOR_KEYS, DRAFT_REV,
  EVERYONE_PERMISSIONS, FAQ, FAQ_RENAMED, FAQ_REV, KEEP_CATEGORIES, LEVEL_ROLES, LEVEL_UP_MESSAGE, ONBOARDING, ROLES, ROLE_PANELS, RULES, STAFF_KEYS, SUPPORTER_TIERS,
  TICKET_CATEGORY, TICKET_PANEL, VIP, WELCOME, WORK, XP_LEVEL, XP_LEVEL_PERCENT, currencyOf, perksEmbeds,
} from '../config/serverBlueprint.js';
import { getColor } from '../config/bot.js';
import { PANEL_MODULES } from '../api/panelApi.js';
import { postEconomyGuide } from '../commands/Economy/modules/economy_guide.js';
import { getEconomyPrefix, getJoinToCreateConfig, getWelcomeConfig, updateWelcomeConfig } from '../utils/database.js';
import {
  getGuildConfigKey, getJoinToCreateConfigKey, getLevelingKey, getServerCountersKey, getUserLevelPrefix, getWelcomeConfigKey,
} from '../utils/database/keys.js';
import { getStorageFilePath } from '../utils/fileStorage.js';
import { guildStore } from '../utils/featureKit.js';
import { logger } from '../utils/logger.js';
import { getAutomodConfig } from './automodService.js';
import { getActivitySettings, updateActivitySettings } from './activity.js';
import { getAnnouncer, newEntryId, saveAnnouncer } from './announcer.js';
import { clearChallenges } from './challenge.js';
import { ensureCoin } from './club/coin.js';
import { clearClubShop } from './club/clubShop.js';
import { updateGifs } from './club/gifs.js';
import { clearHistory } from './club/history.js';
import { updateLotto } from './club/lotto.js';
import { getTempRoles } from './club/tempRoles.js';
import { trapMessage, updateTrap } from './club/trap.js';
import { getChatSettings } from './chatEngagement.js';
import { getCountingGameConfig } from './countingGameService.js';
import { PART_BYTES, buildBackup, getBackupSettings } from './dataBackup.js';
import { postDuties } from './duties.js';
import { getEconomySettings, money, updateEconomySettings } from './economySettings.js';
import { getGuildConfig } from './config/guildConfig.js';
import { getKlubisSettings } from './klubis.js';
import { getLevelingConfig } from './leveling/leveling.js';
import { levelFromRoleName } from './leveling/levelRestore.js';
import { getMediaChannels } from './mediaChannels.js';
import { getFeeds, updateFeed } from './notifications/youtube.js';
import { updateMemory } from './memberMemory.js';
import { refreshStarter } from './tagService.js';
import { SEASONAL_EVENTS, getSeason, updateSeason } from './seasonalEvents.js';
import { getServerCounters } from './serverstatsService.js';
import { getWhitelistConfig } from './minecraftWhitelist.js';

const gzip = promisify(gzipCallback);
const gunzip = promisify(gunzipCallback);
const P = PermissionFlagsBits;
const REASON = 'Przebudowa serwera';

export const SNAPSHOT_FORMAT = 'klubik-server-snapshot-1';
/** e = economy reset, l = levels reset, r = delete old roles, a = archive old channels. */
export const ALL_FLAGS = 'elra';
export const DEFAULT_FLAGS = ALL_FLAGS;
export const cleanFlags = (value) => [...ALL_FLAGS].filter((flag) => String(value ?? '').includes(flag)).join('');

const store = guildStore('server-rebuild', { status: 'none', roles: {}, channels: {}, posts: {}, og: null, warnings: [] });
export const getRebuildState = (guildId) => store.get(guildId);
const updateState = (guildId, mutate) => store.update(guildId, mutate);

const running = new Set();
export const isRebuilding = (guildId) => running.has(guildId);

// ---------- names ----------

/** "💬 | chat" -> "chat", "Ogłoszenia" -> "ogloszenia". */
export { aliasHits, boosterRole, errorText, flagsOf, loadMembers, makeRoles, postStaffTexts, postTexts, refreshFaq, saveSnapshot, sendFiles, setOnboarding, setRulesScreen, supporterRoles, updateState, wireModules };

export const foldName = (name) => String(name ?? '').toLowerCase().replace(/ł/g, 'l').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, ' ').trim();

const aliasHits = (alias, folded) => (alias.endsWith('*') ? folded.startsWith(alias.slice(0, -1)) : folded === alias);

/**
 * The item for a piece of the plan: the exact name, then the aliases in their order. An item already taken is skipped.
 */
function findByAlias(items, spec, taken) {
  const names = namesOf(spec);
  const sure = items.find((item) => !taken.has(item.id) && item.name === spec.name);
  if (sure) return sure;
  for (const alias of names) {
    const hit = items.find((item) => !taken.has(item.id) && aliasHits(alias, foldName(item.name)));
    if (hit) return hit;
  }
  return null;
}
const namesOf = (spec) => [foldName(spec.name), ...(spec.aliases ?? [])];

// ---------- what exists now ----------

const TEXT = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const typesFor = (spec) => (TEXT.includes(spec.type) ? TEXT : [spec.type]);
const byPosition = (a, b) => (a.rawPosition ?? a.position ?? 0) - (b.rawPosition ?? b.position ?? 0);

/** Channels a module of the bot uses for a job, so a channel with another name is still recognised. */
async function readBindings(client, guild) {
  const [chat, welcome, config, leveling, economy, rooms, counters, automod, klubis, feeds, backup] = await Promise.all([
    getChatSettings(guild.id), getWelcomeConfig(client, guild.id), getGuildConfig(client, guild.id), getLevelingConfig(client, guild.id),
    getEconomySettings(guild.id), getJoinToCreateConfig(client, guild.id), getServerCounters(client, guild.id), getAutomodConfig(guild.id, { fresh: true }),
    getKlubisSettings(guild.id), getFeeds(guild.id), getBackupSettings(guild.id),
  ]);
  return {
    chat: chat.channelId, welcome: welcome?.channelId, tickets: config?.ticketPanelChannelId, levels: leveling?.levelUpChannel,
    logs: config?.logging?.channels?.audit, boosts: economy.serverBoost.channelId, events: economy.events.channelId,
    voiceNew: rooms?.triggerChannels?.[0], voicePanel: rooms?.interfaceChannelId, counter: counters?.[0]?.channelId,
    night: automod.nightChannels?.[0]?.channelId, klubis: klubis.talkChannels?.[0], films: feeds?.[0]?.channelId,
    rules: guild.rulesChannelId, voiceAfk: guild.afkChannelId, backups: backup.channelId,
  };
}

/** Channels and roles that must stay as they are: other modules hold their IDs, or people are using them right now. */
async function keepSet(client, guild) {
  const [whitelist, counting, rooms, counters, automod, welcome] = await Promise.all([
    getWhitelistConfig(guild.id), getCountingGameConfig(client, guild.id), getJoinToCreateConfig(client, guild.id),
    getServerCounters(client, guild.id), getAutomodConfig(guild.id, { fresh: true }), getWelcomeConfig(client, guild.id),
  ]);
  const channels = [
    whitelist.channelId, whitelist.consoleChannelId, whitelist.chatChannelId, counting?.channelId,
    ...Object.keys(rooms?.temporaryChannels ?? {}), ...(counters ?? []).slice(1).map((counter) => counter.channelId),
    ...(automod.nightChannels ?? []).slice(1).map((entry) => entry.channelId),
  ];
  const roles = [whitelist.roleId, ...(welcome?.autoRoleBotRoleIds ?? []), ...(await getTempRoles(guild.id)).filter((entry) => entry.own).map((entry) => entry.roleId)];
  for (const event of SEASONAL_EVENTS) roles.push((await getSeason(event, guild.id))?.roleId);
  return { channels: new Set(channels.filter(Boolean)), roles: new Set(roles.filter(Boolean)) };
}

/**
 * The whole member list. Discord allows this request only now and then, so it is skipped when everyone is cached and
 * repeated after the time Discord asks for.
 */
async function loadMembers(guild, tries = 3) {
  if (guild.members.cache.size >= guild.memberCount) return;
  for (let left = tries; ; left -= 1) {
    try {
      await guild.members.fetch();
      return;
    } catch (error) {
      if (left <= 1) throw error;
      const seconds = Math.min(60, Number(error?.data?.retry_after ?? error?.retryAfter) || 10);
      logger.info(`Member list of guild ${guild.id}: next try in ${seconds} s (${errorText(error)})`);
      await new Promise((resolve) => { setTimeout(resolve, seconds * 1000); });
    }
  }
}

// ---------- the plan ----------

/** Permissions the bot needs: its own work, and everything it hands out (Discord refuses to grant what the bot lacks). */
export const NEEDED_PERMISSIONS = Object.freeze([...new Set([
  'ManageGuild', 'ManageRoles', 'ManageChannels', 'ManageMessages', 'ManageThreads', 'ManageWebhooks', 'ViewAuditLog', 'CreatePublicThreads',
  ...EVERYONE_PERMISSIONS, ...ROLES.flatMap((role) => role.permissions),
])]);

export const inviteLink = (clientId, guildId) => `https://discord.com/oauth2/authorize?client_id=${clientId}&scope=bot+applications.commands`
  + `&permissions=${new PermissionsBitField(NEEDED_PERMISSIONS).bitfield}&guild_id=${guildId}&disable_guild_select=true`;

/** Everything `/bot przebuduj` would do. Changes nothing. */
export async function buildPlan(client, guild, { flags = DEFAULT_FLAGS } = {}) {
  const has = (flag) => flags.includes(flag);
  const [bindings, keep, saved] = await Promise.all([readBindings(client, guild), keepSet(client, guild), store.get(guild.id)]);
  const all = [...guild.channels.cache.values()].filter((channel) => !channel.isThread?.()).sort(byPosition);
  const oldCategories = all.filter((channel) => channel.type === ChannelType.GuildCategory);

  // Categories.
  const isKept = (category) => KEEP_CATEGORIES.some((alias) => aliasHits(alias, foldName(category.name)));
  const keptCategories = oldCategories.filter(isKept);
  const keptIds = new Set(keptCategories.map((category) => category.id));
  const takenCategories = new Set(keptIds);
  const archive = oldCategories.find((category) => category.name === ARCHIVE_CATEGORY) ?? null;
  if (archive) takenCategories.add(archive.id);
  const categories = CATEGORIES.map((spec) => {
    const found = findByAlias(oldCategories, spec, takenCategories);
    if (found) takenCategories.add(found.id);
    return { spec, channel: found };
  });

  // Channels: first by name, then by the job a module gives them.
  const free = all.filter((channel) => channel.type !== ChannelType.GuildCategory && !keptIds.has(channel.parentId) && channel.parentId !== archive?.id
    && !keep.channels.has(channel.id) && !/^ticket \d+/.test(foldName(channel.name)));
  const taken = new Set();
  const matched = new Map();
  // First the channels an earlier run knows by id, for the whole plan: a name must not take a channel that already has a job.
  for (const spec of CHANNELS) {
    const known = free.find((channel) => channel.id === saved.channels?.[spec.key] && !taken.has(channel.id));
    if (known) { taken.add(known.id); matched.set(spec.key, known); }
  }
  for (const spec of CHANNELS) {
    if (matched.has(spec.key)) continue;
    const found = findByAlias(free.filter((channel) => typesFor(spec).includes(channel.type)), spec, taken);
    if (found) { taken.add(found.id); matched.set(spec.key, found); }
  }
  for (const spec of CHANNELS) {
    if (matched.has(spec.key)) continue;
    const bound = free.find((channel) => channel.id === bindings[spec.key] && typesFor(spec).includes(channel.type) && !taken.has(channel.id));
    if (bound) { taken.add(bound.id); matched.set(spec.key, bound); }
  }
  const community = (guild.features ?? []).includes('COMMUNITY');
  const channels = CHANNELS
    .map((spec) => ({ spec, channel: matched.get(spec.key) ?? null }))
    .filter(({ spec, channel }) => channel || !(spec.optional || spec.access === 'keep'));
  const left = free.filter((channel) => !taken.has(channel.id));

  // Roles.
  const roleList = [...guild.roles.cache.values()].filter((role) => role.id !== guild.id).sort((a, b) => b.position - a.position);
  const ordinary = roleList.filter((role) => !role.managed);
  const takenRoles = new Set();
  const roles = [];
  const knownRoles = new Map();
  for (const spec of ROLES) {
    const known = spec.level ? null : ordinary.find((role) => role.id === saved.roles?.[spec.key] && !takenRoles.has(role.id));
    if (known) { takenRoles.add(known.id); knownRoles.set(spec.key, known); }
  }
  for (const spec of ROLES) {
    // With a level reset the old level roles go away with their members; otherwise they are renamed and keep them.
    const found = spec.level
      ? (has('l') ? null : ordinary.find((role) => !takenRoles.has(role.id) && levelFromRoleName(role.name) === spec.level) ?? null)
      : knownRoles.get(spec.key) ?? findByAlias(ordinary, spec, takenRoles);
    if (found) takenRoles.add(found.id);
    if (!found && spec.optional) continue;
    roles.push({ spec, role: found });
  }
  const others = ordinary.filter((role) => !takenRoles.has(role.id));
  const oldLevel = (role) => levelFromRoleName(role.name) !== null;
  const goes = (role) => !keep.roles.has(role.id) && (oldLevel(role) ? has('l') || has('r') : has('r'));
  const deleteRoles = others.filter((role) => goes(role) && role.editable);
  const leftRoles = others.filter((role) => !deleteRoles.includes(role));

  // What stops it, and what the owner should know.
  const me = guild.members.me;
  const missing = NEEDED_PERMISSIONS.filter((name) => !me?.permissions?.has(P[name]));
  const tooHigh = roles.filter(({ spec, role }) => role && !role.editable && !CREATOR_KEYS.includes(spec.key)).map(({ role }) => role.name);

  return {
    flags, categories, channels, roles, deleteRoles, leftRoles, archive,
    archiveChannels: has('a') ? left : [],
    leftChannels: has('a') ? [] : left,
    keptCategories,
    loseAdministrator: roles.filter(({ spec, role }) => role && !CREATOR_KEYS.includes(spec.key) && role.permissions?.has?.(P.Administrator)).map(({ role }) => role.name),
    keptChannels: all.filter((channel) => keep.channels.has(channel.id) && !keptIds.has(channel.parentId)),
    emptyCategories: has('a') ? oldCategories.filter((category) => !takenCategories.has(category.id)) : [],
    community,
    problems: { missing, tooHigh },
    blocked: missing.length > 0 || tooHigh.length > 0,
  };
}

/** The plan as a text file: every channel and role by name. */
export function planText(guild, plan) {
  const lines = [`PLAN PRZEBUDOWY: ${guild.name}`, ''];
  const section = (title, items) => { if (items.length) lines.push(`== ${title} (${items.length})`, ...items.map((item) => `   ${item}`), ''); };
  section('KANAŁY, KTÓRE ZOSTAJĄ (historia bez zmian)', plan.channels.filter(({ channel }) => channel).map(({ spec, channel }) => `${channel.name}  ->  ${spec.keepName ? channel.name : spec.name}`));
  section('NOWE KANAŁY', plan.channels.filter(({ channel }) => !channel).map(({ spec }) => spec.name));
  section('DO UKRYTEGO ARCHIWUM (nic nie jest kasowane)', plan.archiveChannels.map((channel) => channel.name));
  section('BEZ ZMIAN: kategorie', plan.keptCategories.map((category) => category.name));
  section('BEZ ZMIAN: kanały', [...plan.keptChannels, ...plan.leftChannels].map((channel) => channel.name));
  section('ROLE, KTÓRE ZOSTAJĄ (ludzie ich nie tracą)', plan.roles.filter(({ role }) => role).map(({ spec, role }) => `${role.name}  ->  ${spec.name}`));
  section('TRACĄ UPRAWNIENIE ADMINISTRATOR (dostają dokładną listę uprawnień)', plan.loseAdministrator);
  section('NOWE ROLE', plan.roles.filter(({ role }) => !role).map(({ spec }) => spec.name));
  section('ROLE DO USUNIĘCIA', plan.deleteRoles.map((role) => `${role.name}  (osób: ${role.members?.size ?? 0})`));
  section('ROLE BEZ ZMIAN', plan.leftRoles.map((role) => role.name));
  return lines.join('\n');
}

// ---------- the snapshot ----------

const snapshotFolder = () => path.join(path.dirname(getStorageFilePath()), 'przebudowa');

async function readEntries(client, prefixes, exact = []) {
  const entries = {};
  for (const prefix of prefixes) {
    const keys = await client.db.list(prefix);
    for (const key of Array.isArray(keys) ? keys : []) entries[key] = await client.db.get(key);
  }
  for (const key of exact) {
    const value = await client.db.get(key);
    if (value !== null && value !== undefined) entries[key] = value;
  }
  return entries;
}

const clubsKey = (guildId) => `guild:${guildId}:clubs`;
/** Settings the rebuild changes. By name, because the copy also goes to a channel: the Minecraft panel key must never be in it. */
const settingKeys = (guildId) => [
  getGuildConfigKey(guildId), getWelcomeConfigKey(guildId), getLevelingKey(guildId), getJoinToCreateConfigKey(guildId), getServerCountersKey(guildId),
  ...['economy-settings', 'automod', 'chat-engagement', 'klubis', 'self-roles', 'media-channels', 'data-backup', 'notify:youtube'].map((name) => `guild:${guildId}:${name}`),
];

/** Everything needed to undo: roles with their members, channels with their permissions, balances and levels. */
export async function buildSnapshot(client, guild, now = Date.now()) {
  return {
    format: SNAPSHOT_FORMAT,
    guildId: guild.id,
    guildName: guild.name,
    createdAt: new Date(now).toISOString(),
    everyone: String(guild.roles.everyone.permissions?.bitfield ?? 0n),
    roles: [...guild.roles.cache.values()].filter((role) => role.id !== guild.id).map((role) => ({
      id: role.id, name: role.name, color: role.colors?.primaryColor ?? role.color ?? 0, hoist: role.hoist, mentionable: role.mentionable, position: role.position,
      managed: role.managed, permissions: String(role.permissions?.bitfield ?? 0n), members: [...(role.members?.keys() ?? [])],
    })),
    channels: [...guild.channels.cache.values()].filter((channel) => !channel.isThread?.()).map((channel) => ({
      id: channel.id, name: channel.name, type: channel.type, parentId: channel.parentId ?? null, position: channel.rawPosition ?? channel.position ?? 0,
      topic: channel.topic ?? null, slowmode: channel.rateLimitPerUser ?? 0,
      overwrites: [...(channel.permissionOverwrites?.cache.values() ?? [])].map((entry) => ({ id: entry.id, type: entry.type, allow: String(entry.allow.bitfield), deny: String(entry.deny.bitfield) })),
    })),
    data: await readEntries(client, [getEconomyPrefix(guild.id), getUserLevelPrefix(guild.id)], [clubsKey(guild.id)]),
    // null = there was nothing stored, so the undo deletes what the rebuild wrote.
    settings: { ...Object.fromEntries(settingKeys(guild.id).map((key) => [key, null])), ...await readEntries(client, [], settingKeys(guild.id)) },
  };
}

/** Writes the snapshot next to the bot's data and reads it back: no readable copy, no rebuild. */
async function saveSnapshot(client, guild, now) {
  const snapshot = await buildSnapshot(client, guild, now);
  const folder = snapshotFolder();
  await fs.mkdir(folder, { recursive: true });
  const name = `serwer-${guild.id}-${new Date(now).toISOString().replace(/[:.]/g, '-')}.json.gz`;
  const buffer = await gzip(JSON.stringify(snapshot));
  await fs.writeFile(path.join(folder, name), buffer);
  const back = await loadSnapshot(name);
  if (back.roles.length !== snapshot.roles.length || back.channels.length !== snapshot.channels.length) throw new Error('the snapshot could not be read back');
  const backup = await buildBackup(client, guild, now);
  await fs.writeFile(path.join(folder, name.replace('serwer-', 'dane-')), backup.buffer);
  return { name, files: [{ name, buffer }, { name: name.replace('serwer-', 'dane-'), buffer: backup.buffer }] };
}

export async function loadSnapshot(name) {
  if (!/^serwer-\d+-[\w-]+\.json\.gz$/.test(name)) throw new Error('unknown snapshot name');
  const snapshot = JSON.parse(String(await gunzip(await fs.readFile(path.join(snapshotFolder(), name)))));
  if (snapshot.format !== SNAPSHOT_FORMAT) throw new Error('unknown snapshot format');
  return snapshot;
}

// ---------- permissions of a channel ----------

const flagsOf = (names) => names.map((name) => P[name]);
const WRITE = ['SendMessages', 'SendMessagesInThreads', 'CreatePublicThreads', 'CreatePrivateThreads'];
const BOT_TEXT = ['ViewChannel', 'ReadMessageHistory', 'SendMessages', 'SendMessagesInThreads', 'CreatePublicThreads', 'ManageThreads', 'EmbedLinks', 'AttachFiles', 'AddReactions', 'ManageMessages', 'ManageChannels'];
const BOT_VOICE = ['ViewChannel', 'Connect', 'ManageChannels', 'MoveMembers'];

/** The permission overwrites for an access kind (config/serverBlueprint.js). `null` = leave the channel's own. */
export function overwritesFor(access, { guild, roles, voice = false }) {
  if (access === 'keep') return null;
  const role = (id, allow, deny = []) => ({ id, type: OverwriteType.Role, allow: flagsOf(allow), deny: flagsOf(deny) });
  const [kind, person] = access.split(':');
  const list = [{ id: guild.members.me.id, type: OverwriteType.Member, allow: flagsOf(voice ? BOT_VOICE : BOT_TEXT), deny: [] }];
  const everyone = guild.roles.everyone.id;
  const see = ['ViewChannel', 'ReadMessageHistory', 'SendMessages', 'AttachFiles', 'EmbedLinks'];
  if (kind === 'room') {
    list.push(role(everyone, ['ViewChannel'], ['Connect']));
    if (roles[person]) list.push(role(roles[person], ['Connect', 'Speak', 'Stream', 'MoveMembers']));
  } else if (access === 'trap') {
    list.push(role(everyone, ['ViewChannel', 'ReadMessageHistory'], WRITE));
  } else if (access === 'read' || access === 'events' || kind === 'zone') {
    list.push(role(everyone, ['ViewChannel', 'ReadMessageHistory', 'AddReactions'], WRITE));
    // A zone belongs to the rank of the club alone; the other channels are open to the admins too.
    if (roles.admin && kind !== 'zone') list.push(role(roles.admin, WRITE));
    for (const key of [kind === 'zone' ? person : CLUB_KEY]) if (roles[key]) list.push(role(roles[key], [...WRITE, 'MentionEveryone', 'AttachFiles', 'EmbedLinks']));
    if (access === 'events' && roles.host) list.push(role(roles.host, ['SendMessages', 'MentionEveryone']));
  } else if (access === 'open') {
    list.push(role(everyone, ['ViewChannel', 'AttachFiles', 'EmbedLinks']));
  } else if (access === 'counter') {
    list.push(role(everyone, ['ViewChannel'], ['Connect']));
  } else if (kind === 'staff') {
    // staff:host = the people who run the game nights see it too.
    list.push(role(everyone, [], ['ViewChannel']));
    for (const key of [...STAFF_KEYS, ...(person ? [person] : [])]) if (roles[key]) list.push(role(roles[key], see));
  } else if (access === 'admin') {
    list.push(role(everyone, [], ['ViewChannel']));
    if (roles.admin) list.push(role(roles.admin, see));
  }
  return list;
}

// ---------- the run ----------

/** What Discord did not like, with the field: "Invalid Form Body [prompts.0.options.1.emoji: Invalid emoji]". */
function errorText(error) {
  const found = [];
  const walk = (node, path) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node._errors)) { found.push(`${path}: ${node._errors.map((entry) => entry.message ?? entry.code).join(', ')}`); return; }
    for (const [key, value] of Object.entries(node)) walk(value, path ? `${path}.${key}` : key);
  };
  walk(error?.rawError?.errors, '');
  const text = String(error?.rawError?.message ?? error?.userMessage ?? error?.message ?? error);
  return (found.length ? `${text} [${found.slice(0, 6).join('; ')}]` : text).slice(0, 700);
}
const listKeys = async (client, prefix) => { const keys = await client.db.list(prefix); return Array.isArray(keys) ? keys : []; };

/** Fills {chat}, {economy} ... with channel mentions. */
const withChannels = (text, channels) => text.replace(/\{(\w+)\}/g, (whole, key) => (channels[key] ? `<#${channels[key]}>` : whole));

/**
 * The whole rebuild. `onStep(text)` gets a line per stage. Throws only before the first change (no plan, no snapshot);
 * after that a failed piece becomes a line in `warnings` and the rest goes on.
 */
export async function runRebuild(client, guild, { flags = DEFAULT_FLAGS, by = null, onStep = async () => {}, now = Date.now() } = {}) {
  if ((await store.get(guild.id)).accepted) throw new Error('the owner saved the look of this server, a rebuild would change it');
  if (running.has(guild.id)) throw new Error('a rebuild is already running');
  running.add(guild.id);
  const warnings = [];
  const attempt = async (what, run) => {
    try {
      return await run();
    } catch (error) {
      warnings.push(`${what}: ${errorText(error)}`);
      logger.warn(`Rebuild of guild ${guild.id}, ${what}: ${errorText(error)}`);
      return null;
    }
  };

  try {
    await loadMembers(guild);
    const plan = await buildPlan(client, guild, { flags });
    if (plan.blocked) throw new Error('the bot lacks permissions or its role is too low');
    const before = await store.get(guild.id);

    await onStep('💾 Robię kopię serwera i danych');
    const snapshot = await saveSnapshot(client, guild, now);
    await updateState(guild.id, (data) => {
      Object.assign(data, { status: 'running', startedAt: now, finishedAt: null, by, flags, snapshot: snapshot.name, warnings: [] });
      // Set before anything else: whoever is here now gets OG even when the run stops half-way.
      data.og = { status: 'waiting', cutoff: data.og?.cutoff ?? now, given: data.og?.given ?? 0, failed: 0 };
    });

    await onStep('🎭 Układam role');
    const roles = await makeRoles(guild, plan, attempt);
    await updateState(guild.id, (data) => { data.roles = roles; });

    await onStep('💬 Układam kanały');
    const channels = await makeChannels(client, guild, plan, roles, attempt);
    await updateState(guild.id, (data) => { data.channels = channels; });
    await attempt('kopia na kanale', () => sendFiles(guild, channels.backups, snapshot.files));

    if (flags.includes('e') || flags.includes('l')) {
      await onStep('💰 Zeruję ekonomię i poziomy');
      await attempt('reset danych', () => resetData(client, guild, flags));
    }

    await onStep('⚙️ Podłączam funkcje bota do nowych kanałów');
    await wireModules(client, guild, { roles, channels, before, attempt });

    await onStep('📝 Wstawiam wiadomości');
    await postTexts(guild, { channels, before, attempt });

    if (plan.deleteRoles.length) {
      await onStep(`🧹 Usuwam stare role (${plan.deleteRoles.length})`);
      for (const role of plan.deleteRoles) await attempt(`rola ${role.name}`, () => role.delete(REASON));
    }

    await onStep('👋 Ustawiam pytania dla nowych osób');
    if (plan.community) {
      await attempt('pytania dla nowych', () => setOnboarding(guild, roles, channels));
      await attempt('akceptacja regulaminu', () => setRulesScreen(guild));
    }
    else warnings.push('pytania dla nowych: serwer nie ma włączonej Społeczności');

    await updateState(guild.id, (data) => { Object.assign(data, { status: 'done', finishedAt: Date.now(), warnings }); data.og.status = 'running'; });
    await onStep('🏆 Rozdaję OG w tle');
    startOg(client, guild);
    return { roles, channels, warnings, plan, snapshot: snapshot.name };
  } catch (error) {
    await updateState(guild.id, (data) => { if (data.status === 'running') data.status = 'failed'; data.warnings = [...warnings, errorText(error)]; });
    throw error;
  } finally {
    running.delete(guild.id);
  }
}

async function makeRoles(guild, plan, attempt) {
  const ids = {};
  await attempt('uprawnienia @everyone', () => guild.roles.everyone.setPermissions(flagsOf(EVERYONE_PERMISSIONS), REASON));
  for (const { spec, role } of plan.roles) {
    if (role && !role.editable) { ids[spec.key] = role.id; continue; }
    const look = {
      name: spec.name, colors: { primaryColor: spec.color ?? '#99aab5' }, hoist: spec.hoist === true, mentionable: false,
      permissions: flagsOf(spec.permissions), reason: REASON,
    };
    const made = await attempt(`rola ${spec.name}`, () => (role ? role.edit(look) : guild.roles.create(look)));
    if (made ?? role) ids[spec.key] = (made ?? role).id;
  }
  // Boosters and paying members of the YouTube channel hold roles Discord manages: the booster rank gets the look of the plan, both get their rights.
  const booster = boosterRole(guild);
  if (canEdit(guild, booster)) await attempt('rola boostera', () => booster.edit({ name: BOOSTER.name, colors: { primaryColor: BOOSTER.color }, hoist: true, permissions: flagsOf(VIP), reason: REASON }));
  for (const role of supporterRoles(guild)) if (canEdit(guild, role)) await attempt(`rola ${role.name}`, () => role.setPermissions(flagsOf(VIP), REASON));
  await attempt('kolejność ról', () => orderRoles(guild, plan, ids));
  return ids;
}

const boosterRole = (guild) => guild.roles.premiumSubscriberRole ?? null;
/**
 * May the bot change the look, rights and place of this role? discord.js says "not editable" for every role Discord manages, but the
 * booster role and the ranks of the YouTube members can be changed like any other; only deleting them and giving them is refused.
 */
function canEdit(guild, role) {
  if (!role || role.id === guild.id) return false;
  if (role.editable) return true;
  const top = guild.members.me?.roles?.highest;
  return Boolean(role.managed && !role.tags?.botId && top && top.id !== role.id && top.comparePositionTo(role) > 0);
}

/** Supporter ranks from the lowest to the highest. */
const supporterRoles = (guild) => [...guild.roles.cache.values()].filter((role) => role.managed && role.tags?.integrationId && !role.tags?.botId).sort((a, b) => a.position - b.position);
const paidRoles = (guild) => [...supporterRoles(guild).reverse(), boosterRole(guild)].filter(Boolean);

/**
 * The plan with the paid ranks after the artists; roles of other bots stay where they are. A role the plan does not know keeps its half of the list:
 * above the staff it stays on top, any other stands under the ranks and above the pings.
 */
async function orderRoles(guild, plan, ids) {
  // Fresh from Discord: many roles were just made, and the cache may hold old places.
  await guild.roles.fetch?.().catch(() => null);
  const movable = [...guild.roles.cache.values()].filter((role) => canEdit(guild, role)).sort((a, b) => b.position - a.position);
  const known = new Set(movable.map((role) => role.id));
  const planned = new Set([...Object.values(ids), ...paidRoles(guild).map((role) => role.id)]);
  const others = movable.filter((role) => !planned.has(role.id));
  const staffPlace = guild.roles.cache.get(ids.admin)?.position ?? Infinity;
  const order = others.filter((role) => role.position > staffPlace).map((role) => role.id);
  for (const spec of ROLES) {
    if (spec.key === 'youtube') order.push(...others.map((role) => role.id));
    if (ids[spec.key]) order.push(ids[spec.key]);
    if (spec.key === 'artist') order.push(...paidRoles(guild).map((role) => role.id));
  }
  order.push(...movable.map((role) => role.id));
  const final = [...new Set(order)].filter((id) => known.has(id));
  // Discord refuses a place at or above the bot's own ("Missing Permissions") and compares the raw numbers. Many roles made at once
  // share one raw number, so the plan may not fit under the bot; moving one role makes Discord number all of them again.
  const rawMine = () => { const top = guild.members.me?.roles?.highest; return top?.rawPosition ?? top?.position ?? Infinity; };
  if (final.length >= rawMine()) {
    await guild.roles.setPositions([{ role: final.at(-1), position: 1 }]);
    await guild.roles.fetch?.().catch(() => null);
  }
  const mine = rawMine();
  if (final.length >= mine) throw new Error(`rola bota stoi na miejscu ${mine}, a pod nią musi się zmieścić ${final.length} ról. Przeciągnij rolę bota na samą górę`);
  await guild.roles.setPositions(final.map((id, index) => ({ role: id, position: final.length - index })));
}

async function makeChannels(client, guild, plan, roles, attempt) {
  const ids = {};
  const parents = {};
  for (const { spec, channel } of plan.categories) {
    if (!plan.channels.some((entry) => entry.spec.category === spec.key)) continue;
    const overwrites = overwritesFor(spec.staff ? 'staff' : 'talk', { guild, roles });
    const made = await attempt(`kategoria ${spec.name}`, () => (channel
      ? guild.channels.edit(channel, { name: spec.name, permissionOverwrites: overwrites, reason: REASON })
      : guild.channels.create({ name: spec.name, type: ChannelType.GuildCategory, permissionOverwrites: overwrites, reason: REASON })));
    parents[spec.key] = (made ?? channel)?.id ?? null;
  }

  for (const { spec, channel } of plan.channels) {
    const voice = spec.type === ChannelType.GuildVoice;
    const forum = spec.type === ChannelType.GuildForum;
    const overwrites = overwritesFor(spec.access, { guild, roles, voice });
    const options = { parent: parents[spec.category], reason: REASON };
    if (overwrites) options.permissionOverwrites = overwrites;
    if (!voice && spec.topic) options.topic = spec.topic;
    if (!voice && !forum && spec.slowmode !== undefined) options.rateLimitPerUser = spec.slowmode;
    const made = await attempt(`kanał ${spec.name}`, () => {
      if (channel) return guild.channels.edit(channel, { ...options, ...(spec.keepName ? {} : { name: spec.name }) });
      // Forums and announcement channels need Community; without it a plain text channel does the job.
      const type = plan.community || voice ? spec.type : ChannelType.GuildText;
      const tags = type === ChannelType.GuildForum && spec.tags ? { availableTags: spec.tags.map((name) => ({ name })) } : {};
      return guild.channels.create({ ...options, ...tags, name: spec.name, type });
    });
    if (made ?? channel) ids[spec.key] = (made ?? channel).id;
  }

  // Open tickets keep their category; without one, closed to everyone but the staff.
  const ticketCategory = plan.keptCategories.find((category) => TICKET_CATEGORY.aliases.some((alias) => aliasHits(alias, foldName(category.name))))
    ?? await attempt('kategoria ticketów', () => guild.channels.create({ name: TICKET_CATEGORY.name, type: ChannelType.GuildCategory, permissionOverwrites: overwritesFor('staff', { guild, roles }), reason: REASON }));
  if (ticketCategory) ids.ticketCategory = ticketCategory.id;

  let archiveId = plan.archive?.id ?? null;
  if (plan.archiveChannels.length) {
    const hidden = overwritesFor('admin', { guild, roles });
    archiveId ??= (await attempt('archiwum', () => guild.channels.create({ name: ARCHIVE_CATEGORY, type: ChannelType.GuildCategory, permissionOverwrites: hidden, reason: REASON })))?.id ?? null;
    for (const channel of archiveId ? plan.archiveChannels : []) {
      const voice = channel.type === ChannelType.GuildVoice || channel.type === ChannelType.GuildStageVoice;
      await attempt(`archiwum ${channel.name}`, () => guild.channels.edit(channel, { parent: archiveId, permissionOverwrites: overwritesFor('admin', { guild, roles, voice }), reason: REASON }));
    }
  }
  // A category holds no messages: an old one goes when nothing is left in it.
  for (const category of plan.emptyCategories) {
    if ([...guild.channels.cache.values()].some((channel) => channel.parentId === category.id)) continue;
    await attempt(`kategoria ${category.name}`, () => category.delete(REASON));
  }

  await attempt('kolejność kanałów', async () => {
    const kept = plan.keptCategories.filter((category) => category.id !== ids.ticketCategory).map((category) => category.id);
    const top = [parents.stats, parents.start, parents.creators, parents.help, parents.community, parents.economy, ...kept, parents.voice, ids.ticketCategory, parents.staff, archiveId].filter(Boolean);
    await guild.channels.setPositions(top.map((id, position) => ({ channel: id, position })));
    await guild.channels.setPositions(CHANNELS.filter((spec) => ids[spec.key]).map((spec, position) => ({ channel: ids[spec.key], position })));
  });
  return ids;
}

async function sendFiles(guild, channelId, files, title = '💾 Kopia sprzed przebudowy') {
  const channel = channelId ? guild.channels.cache.get(channelId) : null;
  if (!channel) throw new Error('brak kanału na kopie');
  for (const file of files) {
    if (file.buffer.length > PART_BYTES) throw new Error(`plik ${file.name} jest za duży na Discorda, kopia leży na hostingu`);
    await channel.send({ content: `${title}: \`${file.name}\``, files: [new AttachmentBuilder(file.buffer, { name: file.name })], allowedMentions: { parse: [] } });
  }
}

/** Balances, items and clubs (e), levels (l). Settings, warnings, birthdays and marriages stay. */
export async function resetData(client, guild, flags) {
  const removed = { economy: 0, levels: 0 };
  if (flags.includes('e')) {
    for (const key of await listKeys(client, getEconomyPrefix(guild.id))) { await client.db.delete(key); removed.economy += 1; }
    await client.db.delete(clubsKey(guild.id));
    await clearChallenges(guild.id);
    await clearHistory(guild.id);
    await clearClubShop(guild);
    await updateLotto(guild.id, (data) => { data.tickets = {}; });
  }
  if (flags.includes('l')) for (const key of await listKeys(client, getUserLevelPrefix(guild.id))) { await client.db.delete(key); removed.levels += 1; }
  logger.warn(`Rebuild of guild ${guild.id}: ${removed.economy} balances and ${removed.levels} levels reset`);
  return removed;
}

/** Points every module of the bot at the new channels and roles, through the same checks the web panel uses. */
async function wireModules(client, guild, { roles, channels, before, attempt }) {
  const set = (name, body) => attempt(`moduł ${name}`, () => PANEL_MODULES[name](client, guild, body));
  const has = (id) => Boolean(id) && guild.roles.cache.has(id);
  const c = channels;
  const tiers = supporterRoles(guild).map((role, index) => ({ role, ...SUPPORTER_TIERS[Math.min(index, SUPPORTER_TIERS.length - 1)] }));
  const paid = [...(boosterRole(guild) ? [{ role: boosterRole(guild), ...BOOSTER }] : []), ...tiers];

  if (c.welcome) {
    await set('welcome', { enabled: true, channelId: c.welcome, style: 'embed', embedTitle: WELCOME.title, message: WELCOME.message, embedColor: WELCOME.color, ping: false });
    await attempt('powitanie', () => updateWelcomeConfig(client, guild.id, { welcomeCard: true }));
  }
  await attempt('odpowiedzi Klubisia', () => refreshStarter(guild.id, (text) => withChannels(text, c)));
  if (roles.member) await set('autorole', { roleIds: [roles.member] });
  if (c.logs) {
    await set('logging', { enabled: true, channelId: c.logs });
    await set('automod', { logChannelId: c.logs });
  }
  if (c.backups) await set('backup', { channelId: c.backups });
  if (c.tickets) {
    await set('tickets', {
      panelChannelId: c.tickets, panelTitle: TICKET_PANEL.title, panelMessage: TICKET_PANEL.message, buttonLabel: TICKET_PANEL.button, buttonStyle: 'success', panelColor: '#2ecc71',
      ...(c.ticketCategory ? { categoryId: c.ticketCategory } : {}), ...(roles.helper ? { staffRoleId: roles.helper } : {}), ...(c.logs ? { logsChannelId: c.logs, transcriptChannelId: c.logs } : {}),
    });
  }
  if (c.voiceNew) await set('tempvoice', { triggerChannelId: c.voiceNew, enabled: true, ...(c.voicePanel ? { interfaceChannelId: c.voicePanel } : {}) });

  await set('leveling', {
    enabled: true, announce: true, removePreviousRoles: true, voice: { xpPerMinute: 4 },
    ...(c.levels ? { levelUpChannel: c.levels } : {}), levelUpMessage: LEVEL_UP_MESSAGE,
    rewards: LEVEL_ROLES.filter((entry) => roles[`level${entry.level}`]).map((entry) => ({ level: entry.level, roleId: roles[`level${entry.level}`] })),
    channels: { mode: 'block', list: [c.economy, c.commands].filter(Boolean) },
    roleMultipliers: [
      ...(roles.og ? [{ id: roles.og, percent: 110 }] : []),
      ...LEVEL_ROLES.filter((entry) => entry.level >= XP_LEVEL && roles[`level${entry.level}`]).map((entry) => ({ id: roles[`level${entry.level}`], percent: XP_LEVEL_PERCENT })),
      ...paid.map(({ role, percent }) => ({ id: role.id, percent })),
    ],
    // Who leaves and comes back keeps the level (services/memberMemory.js keeps the roles).
    clearOnLeave: false, moneyPerLevel: 0,
  });
  await attempt('pamięć o ludziach', () => updateMemory(guild.id, (data) => { data.staffChannelId = c.staffChat ?? null; }));
  // The daily list of missions and /daily is gone with them; prizes of the chat games fit the new pay.
  if (c.chat) await set('chat', { announce: { enabled: false }, drops: { reward: 100 }, question: { reward: 300 }, channelId: c.chat, ...(roles.pingDead ? { deadChat: { roleId: roles.pingDead } } : {}) });
  if (c.klubis) await set('klubis', { talkChannels: [c.klubis] });
  if (c.fanart) {
    const current = (await getMediaChannels(guild.id)).filter((entry) => guild.channels.cache.has(entry.channelId) && entry.channelId !== c.featured);
    if (!current.some((entry) => entry.channelId === c.fanart)) current.push({ channelId: c.fanart, reactions: ['❤️'], deleteOther: true, thread: true });
    await set('mediachannels', { channels: current });
  }
  const coin = await attempt('ikonka klub coinsów', () => ensureCoin(client)) ?? '🟢';

  const settings = await getEconomySettings(guild.id);
  const stillSold = settings.shop.roles.filter((entry) => has(entry.roleId));
  await set('economy', {
    channels: { mode: 'allow', list: [c.economy, c.commands].filter(Boolean) },
    events: { ...(c.events ? { channelId: c.events } : {}), ...(roles.pingEvents ? { roleId: roles.pingEvents } : {}) },
    shop: { roles: stillSold }, currency: currencyOf(coin), clearOnLeave: false, payTaxPercent: 20,
    commands: { work: WORK, wordle: { reward: 300 } }, quiz: { reward: 300 }, missions: { enabled: false }, reminders: { enabled: false },
  });
  await attempt('moduł ekonomii klubu', () => updateEconomySettings(guild.id, (data) => {
    data.workCode = true;
    data.currency.forms = [...COIN_FORMS];
    data.clubShop = {
      roles: { business: roles.business, rich: roles.rich, advisor: roles.advisor }, colorBelow: roles.active ?? null, zoneChannelId: c.supporterChat ?? null,
      colorRoles: [...paid.map(({ role }) => role.id), ...LEVEL_ROLES.filter((entry) => entry.level >= COLOR_LEVEL).map((entry) => roles[`level${entry.level}`])].filter(Boolean),
    };
    data.income = { earnings: paid.map(({ role, percent }) => ({ roleId: role.id, percent })), autoRoleId: roles.business ?? null, bonuses: ROLES.filter((spec) => spec.bonus && roles[spec.key]).map((spec) => ({ roleId: roles[spec.key], percent: spec.bonus })), roles: [
      ...ROLES.filter((spec) => spec.income && roles[spec.key]).map((spec) => ({ roleId: roles[spec.key], amount: spec.income })),
      ...paid.map(({ role, income }) => ({ roleId: role.id, amount: income })),
    ] };
  }));
  // After the currency, so the amounts on the message are right. No cash, pack or event: the perks are the ones from the film.
  if (c.boosts) await set('serverboost', { enabled: true, channelId: c.boosts, message: 'Dzięki za boosta {user}! 💜', cashReward: 0, pack: null, moneyPercent: 0, xpPercent: 0, eventMinutes: 0, postInfo: c.boosts });
  // Holiday money (candies, cookies) had its own shop and commands; only the klub coins stay.
  for (const event of SEASONAL_EVENTS) await attempt(`event ${event.id}`, async () => { if ((await getSeason(event, guild.id)).enabled) await updateSeason(event, guild.id, (data) => { data.enabled = false; }); });
  if (c.news && !(await getAnnouncer(guild.id)).length) {
    await attempt('ogłoszenia bota', () => saveAnnouncer(guild.id, [{ id: newEntryId(), enabled: true, channelId: c.news, ping: 'none', day: null, deleteOld: false, ...structuredClone(AUTO_ANNOUNCEMENTS) }]));
  }

  await attempt('moduł aktywni', () => updateActivitySettings(guild.id, (data) => {
    Object.assign(data, { enabled: true, channelId: c.events ?? c.chat ?? null, roleId: roles.active ?? null, kingChannelId: c.king ?? null, newestChannelId: c.newest ?? null, richRoleId: roles.richest ?? null, skipChannels: [c.economy, c.commands].filter(Boolean) });
  }));

  if (c.economy) await attempt('lotto', () => updateLotto(guild.id, (data) => { data.channelId = c.economy; }));
  if (c.gifs) await attempt('archiwum gifów', () => updateGifs(guild.id, (data) => { data.channelId = c.gifs; }));
  for (const feed of await getFeeds(guild.id)) {
    // Films ping everyone (owner, 2026-12-29).
    if (feed.roleId !== guild.id) await attempt(`powiadomienia ${feed.name}`, () => updateFeed(guild.id, feed.id, { roleId: guild.id }));
  }
  const counters = await getServerCounters(client, guild.id);
  if (c.counter && !counters.length) await attempt('licznik osób', () => PANEL_MODULES.adoptCounter(client, guild, c.counter, COUNTER_NAME));
  if (c.voiceAfk) await attempt('kanał AFK', () => guild.setAFKChannel(c.voiceAfk, REASON));
}

const embedOf = ({ title, description, color }) => new EmbedBuilder().setTitle(title).setDescription(description.slice(0, 4096)).setColor(getColor(color));

/** Role buttons, perks, FAQ, the economy guide and the draft for the owner. A second run edits its own messages. */
async function postTexts(guild, { channels: c, before, attempt }) {
  const posts = { ...(before.posts ?? {}) };
  const { roles } = await store.get(guild.id);

  if (c.roles) {
    await attempt('przyciski ról', () => PANEL_MODULES.selfroles(guild.client, guild, {
      panels: ROLE_PANELS.map((panel) => ({
        channelId: c.roles, title: panel.title, description: panel.description, color: panel.color,
        buttons: panel.buttons.filter((button) => roles[button.role]).map((button) => ({ roleId: roles[button.role], label: button.label, emoji: button.emoji, style: 'secondary' })),
      })),
    }));
  }
  const perks = c.perks ? guild.channels.cache.get(c.perks) : null;
  if (perks) {
    await attempt('bonusy', async () => {
      const payload = { embeds: perksEmbeds((amount) => money(guild.id, amount), c.supporterChat ? `<#${c.supporterChat}>` : null).map((entry) => embedOf({ ...entry, description: withChannels(entry.description, c) })) };
      const old = posts.perks ? await perks.messages.fetch(posts.perks).catch(() => null) : null;
      posts.perks = (old ? await old.edit(payload) : await perks.send(payload))?.id ?? posts.perks;
    });
  }
  const guide = c.guide ? guild.channels.cache.get(c.guide) : null;
  if (guide) await attempt('poradnik', () => postEconomyGuide({ guild, channel: guide }));

  await refreshFaq(guild, c, posts, attempt);
  const staff = c.staffChat ? guild.channels.cache.get(c.staffChat) : null;
  if (staff && posts.draft !== DRAFT_REV) {
    await attempt('szkic ogłoszenia', async () => {
      await staff.send({ content: `📝 **Szkic ogłoszenia.** Nic nie poszło na ogłoszenia: skopiuj, popraw i wstaw sam.\n\`\`\`md\n${withChannels(ANNOUNCEMENT_DRAFT, c)}\n\`\`\``.slice(0, 2000), allowedMentions: { parse: [] } });
      posts.draft = DRAFT_REV;
    });
  }
  if (staff && !posts.byHand) {
    await attempt('lista ręcznych kroków', async () => {
      await staff.send({ content: withChannels(BY_HAND, c).slice(0, 2000), allowedMentions: { parse: [] } });
      posts.byHand = true;
    });
  }
  const rules = c.rules ? guild.channels.cache.get(c.rules) : null;
  if (rules && !posts.rules) {
    await attempt('regulamin', async () => {
      const [first] = [...((await rules.messages.fetch({ limit: 1 }).catch(() => null))?.values?.() ?? [])];
      if (!first) await rules.send({ embeds: [embedOf({ title: '📋 REGULAMIN', description: RULES.map((rule, index) => `**${index + 1}.** ${rule}`).join('\n'), color: '#2ecc71' })] });
      posts.rules = true;
    });
  }
  const trap = c.trap ? guild.channels.cache.get(c.trap) : null;
  if (trap && !posts.trap) {
    await attempt('pułapka na boty', async () => {
      const { id } = await trap.send(trapMessage(0));
      await updateTrap(guild.id, (data) => { Object.assign(data, { channelId: c.trap, messageId: id }); });
      posts.trap = true;
    });
  }
  await postStaffTexts(guild, c, posts, attempt);
  posts.boosts = true;
  await updateState(guild.id, (data) => { data.posts = posts; });
}

/** The posts of #faq. `create: false` only brings the words of the posts that are there up to date: one the owner deleted stays deleted. */
async function refreshFaq(guild, c, posts, attempt, { create = true } = {}) {
  const faq = c.faq ? guild.channels.cache.get(c.faq) : null;
  if (faq && posts.faq !== FAQ_REV) {
    await attempt('faq', async () => {
      // An older version is on the channel: the posts keep their place and only get the new words.
      const old = posts.faq && faq.threads?.fetchActive ? [...(await faq.threads.fetchActive()).threads.values(), ...((await faq.threads.fetchArchived().catch(() => null))?.threads.values() ?? [])] : [];
      const mine = (title) => old.find((thread) => thread.ownerId === guild.client.user.id && (thread.name === title || thread.name === FAQ_RENAMED[title]));
      // The newest post is on top of a forum, so the list goes in from its end.
      for (const entry of [...FAQ].reverse()) {
        const content = withChannels(entry.text, c);
        const thread = mine(entry.title);
        if (thread) {
          const message = await thread.fetchStarterMessage().catch(() => null);
          if (message && message.content !== content) await message.edit({ content });
          if (thread.name !== entry.title) await thread.setName(entry.title);
          continue;
        }
        if (!create) continue;
        if (faq.threads && faq.type === ChannelType.GuildForum) await faq.threads.create({ name: entry.title, message: { content }, reason: REASON });
        else await faq.send({ embeds: [embedOf({ title: entry.title, description: content, color: '#2ecc71' })] });
      }
      posts.faq = FAQ_REV;
    });
  }
}

/** The board of duties and the first message on every staff channel that has one. `posts` remembers what is there. */
async function postStaffTexts(guild, c, posts, attempt) {
  posts.staff ??= {};
  if (c.duties && !posts.staff.duties) await attempt('kto za co', async () => { await postDuties(guild, c.duties); posts.staff.duties = true; });
  for (const { key, intro } of CHANNELS) {
    const channel = intro && !posts.staff[key] ? guild.channels.cache.get(c[key]) : null;
    if (channel) await attempt(`tekst na ${channel.name}`, async () => { await channel.send({ embeds: [embedOf({ title: intro.title, description: withChannels(intro.text, c), color: '#2ecc71' })] }); posts.staff[key] = true; });
  }
}

/** Tries each shape until Discord takes one. Throws the first refusal, which says the most. */
async function firstThatWorks(shapes) {
  let refusal = null;
  for (const shape of shapes) {
    try {
      return await shape();
    } catch (error) {
      refusal ??= error;
      logger.info(`Discord refused: ${errorText(error)}`);
    }
  }
  throw refusal;
}

/** "Przeczytaj i zaakceptuj regulamin" before the first message. Bots may set it, but Discord does not promise the shape. */
function setRulesScreen(guild) {
  const field = { field_type: 'TERMS', label: 'Przeczytaj i zaakceptuj regulamin serwera', required: true, values: [...RULES] };
  const send = (body) => guild.client.rest.patch(`/guilds/${guild.id}/member-verification`, { body });
  return firstThatWorks([
    () => send({ enabled: true, form_fields: [field] }),
    () => send({ enabled: true, form_fields: [{ ...field, description: null, automations: null }], description: null }),
    () => send({ enabled: true, form_fields: JSON.stringify([field]) }),
  ]);
}

/** The questions after "Dołącz". Sent as Discord documents them; a plain version without emoji when the first is refused. */
function setOnboarding(guild, roles, channels) {
  const everyone = guild.roles.everyone.id;
  const visible = ONBOARDING.channels.map((key) => channels[key]).filter((id) => id && guild.channels.cache.get(id)?.permissionsFor(everyone)?.has?.(P.ViewChannel) !== false);
  // Discord asks for an id also for a new question and answer.
  const newId = () => String(SnowflakeUtil.generate());
  const body = ({ emoji = true, all = true, mode = 0 } = {}) => ({
    enabled: true, mode,
    default_channel_ids: all ? visible : visible.slice(0, 12),
    prompts: ONBOARDING.questions.map((question) => ({
      id: newId(), type: 0, title: question.title, single_select: question.single, required: question.required, in_onboarding: true,
      options: question.options.filter((option) => roles[option.role]).map((option) => ({
        id: newId(), title: option.title, description: option.description || null, channel_ids: [], role_ids: [roles[option.role]],
        ...(emoji && option.emoji ? { emoji_id: null, emoji_name: option.emoji, emoji_animated: false } : {}),
      })),
    })).filter((prompt) => prompt.options.length),
  });
  const send = (shape) => guild.client.rest.put(`/guilds/${guild.id}/onboarding`, { body: body(shape), reason: REASON });
  return firstThatWorks([() => send({}), () => send({ emoji: false }), () => send({ emoji: false, all: false }), () => send({ mode: 1 }), () => send({ emoji: false, mode: 1 })]);
}

// ---------- OG ----------

export const OG_SAVE_EVERY = 25;
const OG_MAX_FAILS = 25;
const ogRuns = new Map(); // guildId -> Promise
const ogStops = new Set(); // guildId: an undo asked the run to stop

/** Everyone who was here at the cutoff and is a person, without OG or the member role yet. */
function ogQueue(guild, cutoff, wanted) {
  return [...guild.members.cache.values()].filter((member) => !member.user?.bot && Number(member.joinedTimestamp ?? 0) <= cutoff && wanted.some((id) => !member.roles.cache.has(id)));
}

/** Gives OG in the background, one call per member (Discord allows about one a second, so 2,700 people take up to an hour). */
export function startOg(client, guild) {
  if (ogRuns.has(guild.id)) return ogRuns.get(guild.id);
  ogStops.delete(guild.id);
  const run = giveOg(client, guild)
    .catch((error) => logger.error(`OG roles in guild ${guild.id} stopped:`, error))
    .finally(() => ogRuns.delete(guild.id));
  ogRuns.set(guild.id, run);
  return run;
}

async function giveOg(client, guild) {
  const { og, roles, channels } = await store.get(guild.id);
  if (og?.status !== 'running' || !guild.roles.cache.get(roles.og)?.editable) return null;
  await loadMembers(guild);
  const wanted = [roles.og, roles.member].filter((id) => guild.roles.cache.get(id)?.editable);
  const queue = ogQueue(guild, og.cutoff, wanted);
  let given = Number(og.given) || 0;
  let failed = 0;
  let inARow = 0;
  const save = (status) => updateState(guild.id, (data) => { data.og = { ...data.og, status, given, failed }; });
  for (const [index, member] of queue.entries()) {
    if (ogStops.has(guild.id)) { await save('stopped'); return { given, failed, status: 'stopped' }; }
    const missing = wanted.filter((id) => !member.roles.cache.has(id));
    try {
      await member.roles.add(missing.length === 1 ? missing[0] : missing, 'OG: na serwerze przed przebudową');
      given += 1;
      inARow = 0;
    } catch (error) {
      failed += 1;
      inARow += 1;
      logger.debug(`OG for ${member.id} failed: ${errorText(error)}`);
      if (inARow >= OG_MAX_FAILS) { await save('failed'); break; }
    }
    if ((index + 1) % OG_SAVE_EVERY === 0) await save('running');
  }
  const status = inARow >= OG_MAX_FAILS ? 'failed' : 'done';
  // Who had OG, so a member who leaves and comes back gets it again.
  const holders = [...guild.members.cache.values()].filter((member) => member.roles.cache.has(roles.og)).map((member) => member.id);
  await updateState(guild.id, (data) => { data.og = { ...data.og, status, given, failed, holders }; });
  const report = guild.channels.cache.get(channels.staffChat);
  await report?.send({
    content: status === 'done' ? `🏆 OG rozdane: **${given}** osób${failed ? `, nie wyszło: ${failed}` : ''}.` : `⚠️ Rozdawanie OG stanęło po ${given} osobach. Sprawdź, czy rola bota jest nad rolą OG, i użyj znowu \`/bot przebuduj\`.`,
    allowedMentions: { parse: [] },
  }).catch(() => {});
  return { given, failed, status };
}

/** At start: OG goes on where a restart cut it. */
export async function resumeRebuild(client) {
  for (const guild of client.guilds.cache.values()) {
    const state = await store.get(guild.id);
    if (state.status === 'running') await updateState(guild.id, (data) => { data.status = 'failed'; data.warnings = [...(data.warnings ?? []), 'restart bota w trakcie']; });
    if (state.og?.status === 'running') startOg(client, guild);
  }
}

/** guildMemberAdd: a returning OG gets the role back. */
export async function restoreOg(member) {
  const { og, roles } = await store.get(member.guild.id);
  if (!og?.holders?.includes(member.id) || !member.guild.roles.cache.get(roles.og)?.editable) return false;
  await member.roles.add(roles.og, 'OG: wrócił na serwer');
  return true;
}

// ---------- undo ----------

/**
 * Back to the snapshot: channels get their old name, place and permissions, deleted categories and roles are made again
 * (with new IDs) and handed to their old members, balances and levels return. What the rebuild created stays: it may hold messages by now.
 */
/** `look`: only roles and channels as the owner saved them; money, levels, settings and the work in the background go on. */
export async function undoRebuild(client, guild, name, { look = false, onStep = async () => {} } = {}) {
  if (running.has(guild.id)) throw new Error('a rebuild is already running');
  const snapshot = await loadSnapshot(name);
  if (snapshot.guildId !== guild.id) throw new Error('the snapshot belongs to another server');
  running.add(guild.id);
  const warnings = [];
  const attempt = async (what, run) => { try { return await run(); } catch (error) { warnings.push(`${what}: ${errorText(error)}`); return null; } };
  try {
    if (!look) {
      ogStops.add(guild.id);
      await ogRuns.get(guild.id);
      await updateState(guild.id, (data) => { data.status = 'undone'; if (data.og) data.og.status = 'stopped'; });
      await updateActivitySettings(guild.id, (data) => { data.enabled = false; });
    }
    await loadMembers(guild);

    await onStep('🎭 Przywracam role');
    const idMap = new Map([[guild.id, guild.id]]);
    const remade = [];
    const giveBack = async () => {
      await onStep('👥 Oddaję ludziom usunięte role');
      for (const { made, old } of remade) {
        for (const id of old.members) {
          const member = guild.members.cache.get(id);
          if (member) await attempt(`rola ${old.name} dla ${id}`, () => member.roles.add(made.id, 'Cofnięcie przebudowy'));
        }
      }
    };
    await attempt('uprawnienia @everyone', () => guild.roles.everyone.setPermissions(BigInt(snapshot.everyone), 'Cofnięcie przebudowy'));
    for (const old of [...snapshot.roles].sort((a, b) => b.position - a.position)) {
      const change = { name: old.name, colors: { primaryColor: old.color }, hoist: old.hoist, mentionable: old.mentionable, permissions: BigInt(old.permissions), reason: 'Cofnięcie przebudowy' };
      const role = guild.roles.cache.get(old.id);
      idMap.set(old.id, old.id);
      if (role) {
        if (look ? canEdit(guild, role) : role.editable && !role.managed) await attempt(`rola ${old.name}`, () => role.edit(change));
      } else if (!old.managed) {
        const made = await attempt(`rola ${old.name}`, () => guild.roles.create(change));
        if (made) { idMap.set(old.id, made.id); remade.push({ made, old }); }
      }
    }

    await onStep('💬 Przywracam kanały');
    for (const old of [...snapshot.channels].sort((a, b) => Number(b.type === ChannelType.GuildCategory) - Number(a.type === ChannelType.GuildCategory))) {
      const isCategory = old.type === ChannelType.GuildCategory;
      const channel = guild.channels.cache.get(old.id);
      const options = {
        name: old.name, reason: 'Cofnięcie przebudowy',
        permissionOverwrites: old.overwrites.filter((entry) => entry.type === OverwriteType.Member || idMap.has(entry.id))
          .map((entry) => ({ id: idMap.get(entry.id) ?? entry.id, type: entry.type, allow: BigInt(entry.allow), deny: BigInt(entry.deny) })),
        ...(isCategory ? {} : { parent: old.parentId ? idMap.get(old.parentId) ?? old.parentId : null }),
        ...(old.topic !== null ? { topic: old.topic } : {}),
      };
      if (channel) { idMap.set(old.id, old.id); await attempt(`kanał ${old.name}`, () => guild.channels.edit(channel, options)); }
      else if (isCategory) {
        const made = await attempt(`kategoria ${old.name}`, () => guild.channels.create({ ...options, type: old.type }));
        if (made) idMap.set(old.id, made.id);
      } else if (look && !/^ticket-/.test(old.name)) {
        // The channel comes back empty: Discord keeps no messages of a deleted one.
        const made = await attempt(`kanał ${old.name}`, () => guild.channels.create({ ...options, type: old.type }));
        if (made) idMap.set(old.id, made.id);
      }
    }
    await attempt('kolejność kanałów', () => guild.channels.setPositions(snapshot.channels.filter((old) => guild.channels.cache.has(idMap.get(old.id) ?? '')).map((old) => ({ channel: idMap.get(old.id), position: old.position }))));

    if (look) {
      const order = snapshot.roles.map((old) => ({ role: guild.roles.cache.get(idMap.get(old.id) ?? ''), position: old.position })).filter(({ role }) => canEdit(guild, role)).sort((a, b) => a.position - b.position);
      await attempt('kolejność ról', () => guild.roles.setPositions(order.map(({ role }, index) => ({ role: role.id, position: index + 1 }))));
      await updateState(guild.id, (data) => { for (const part of [data.roles, data.channels]) for (const [key, id] of Object.entries(part ?? {})) if (idMap.has(id)) part[key] = idMap.get(id); });
      await giveBack();
      return { warnings, roles: remade.length };
    }
    await onStep('💰 Przywracam pieniądze i poziomy');
    for (const [key, value] of Object.entries(snapshot.data ?? {})) await client.db.set(key, value);

    // Settings as they were; a role made again has a new id, so the old one is replaced everywhere.
    for (const [key, value] of Object.entries(snapshot.settings ?? {})) {
      if (value === null) { await client.db.delete(key); continue; }
      let text = JSON.stringify(value);
      for (const { made, old } of remade) text = text.replaceAll(old.id, made.id);
      await client.db.set(key, JSON.parse(text));
    }
    // The economy keeps its settings in memory; an empty update reads them again.
    await updateEconomySettings(guild.id, () => {});
    await getAutomodConfig(guild.id, { fresh: true });

    await giveBack();
    return { warnings, roles: remade.length };
  } finally {
    running.delete(guild.id);
  }
}

/** For the command: is there something running or to undo. */
export async function rebuildSummary(guildId) {
  const state = await store.get(guildId);
  return { ...state, active: running.has(guildId), activity: await getActivitySettings(guildId) };
}
