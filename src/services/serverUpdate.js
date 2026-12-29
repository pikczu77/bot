// serverUpdate.js — brings a server that already went through /bot przebuduj to the newest plan, and clears out what is left of
// the old one (2026-12-29, owner: "Kanały też są nieposortowane ... Usuń mi stare kanały, bo ja dalej je widzę").
//
//   runUpdate      new roles and places in the role list, new channels, order of the channels, modules, messages, join questions.
//                  Balances, levels and people's roles stay. A channel or role the owner deleted since is not made again, and
//                  the names of existing channels are left alone (the owner edits some of them).
//   listLeftovers  channels, categories and roles that are not in the plan
//   cleanUp        deletes the picked ones. The last messages of every text channel are written to a file on the host first.
//
// Started from the panel API (POST /guilds/:id/rebuild) and from /bot sprzataj.

import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip as gzipCallback } from 'node:zlib';
import { ChannelType, OverwriteType, PermissionFlagsBits, SnowflakeUtil } from 'discord.js';
import { ARCHIVE_CATEGORY, CATEGORIES, CHANNELS, RETIRED_ROLE_KEYS } from '../config/serverBlueprint.js';
import { getStorageFilePath } from '../utils/fileStorage.js';
import { logger } from '../utils/logger.js';
import {
  boosterRole, buildPlan, errorText, foldName, getRebuildState, isRebuilding, loadMembers, makeRoles, overwritesFor, postStaffTexts, postTexts, refreshFaq, resetData, saveSnapshot, sendFiles, setOnboarding,
  setRulesScreen, supporterRoles, updateState, wireModules,
} from './serverRebuild.js';

const gzip = promisify(gzipCallback);
const REASON = 'Aktualizacja serwera';
const working = new Set();
const place = (channel) => channel.rawPosition ?? channel.position ?? 0;
const isVoice = (channel) => [ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(channel.type);

const collector = (guild) => {
  const warnings = [];
  const attempt = async (what, run) => {
    try {
      return await run();
    } catch (error) {
      warnings.push(`${what}: ${errorText(error)}`);
      logger.warn(`Update of guild ${guild.id}, ${what}: ${errorText(error)}`);
      return null;
    }
  };
  return { warnings, attempt };
};

/** One job per server at a time, and never next to a rebuild. */
async function alone(guild, run) {
  if (working.has(guild.id) || isRebuilding(guild.id)) throw new Error('inna praca na tym serwerze jeszcze trwa');
  working.add(guild.id);
  try { return await run(); } finally { working.delete(guild.id); }
}

/** Names of the plan that changed since the server was built: the old fan art channel became "wyróżnione". */
async function migrateState(guild) {
  await updateState(guild.id, (data) => {
    const { fanart, featured } = data.channels ?? {};
    if (fanart && !featured && guild.channels.cache.has(fanart)) { data.channels.featured = fanart; delete data.channels.fanart; }
  });
}

// ---------- the zone of the supporters ----------
// Owner, 2026-12-29: "Kategoria wspierający ma być tylko dla boosterów i faktycznych wspierających". So the whole category is for the
// booster rank, the ranks YouTube gives to channel members and the rank of the club. An overwrite of any other role or person that lets
// them in goes away. One exception made by hand is kept: a channel open to higher supporter ranks and shut for a lower one (the early
// films) stays shut for that rank, for the ranks under it and for boosters. A channel shut for every supporter opens for all of them.

const V = PermissionFlagsBits.ViewChannel;
const C = PermissionFlagsBits.Connect;
const zoneCategory = (guild) => [...guild.channels.cache.values()].find((channel) => channel.type === ChannelType.GuildCategory && foldName(channel.name).startsWith('wspierajacy')) ?? null;
const zoneChannels = (guild, category) => [category, ...[...guild.channels.cache.values()].filter((channel) => channel.parentId === category.id).sort((a, b) => place(a) - place(b))];
const zoneChat = (guild, category) => [...guild.channels.cache.values()].find((channel) => channel.parentId === category?.id && channel.type === ChannelType.GuildText && foldName(channel.name) === 'czat')?.id ?? null;

/** The overwrites a channel of the zone should have, and whom that shuts out. */
async function zonePlan(guild, channel, clubIds) {
  const everyone = guild.roles.everyone.id;
  const me = guild.members.me.id;
  const guests = [...supporterRoles(guild), boosterRole(guild)].filter(Boolean);
  const inside = new Set([...guests.map((role) => role.id), ...clubIds]);
  const voice = isVoice(channel);
  const old = new Map([...channel.permissionOverwrites.cache.values()].map((entry) => [entry.id, { id: entry.id, type: entry.type, allow: entry.allow.bitfield, deny: entry.deny.bitfield }]));
  const out = [];
  const list = [];
  for (const entry of old.values()) {
    if (entry.id === everyone || entry.id === me || inside.has(entry.id)) continue;
    const role = entry.type === OverwriteType.Role ? guild.roles.cache.get(entry.id) : null;
    const member = entry.type === OverwriteType.Member ? guild.members.cache.get(entry.id) ?? await guild.members.fetch(entry.id).catch(() => null) : null;
    if (!(entry.allow & (V | C)) || role?.tags?.botId || member?.user.bot) list.push(entry);
    else out.push({ id: entry.id, name: role ? role.name : member?.user.username ?? entry.id, person: !role });
  }
  const shut = old.get(everyone) ?? { id: everyone, type: OverwriteType.Role, allow: 0n, deny: 0n };
  list.push({ ...shut, allow: shut.allow & ~(V | C), deny: shut.deny | V | (voice ? C : 0n) });

  const flags = PermissionFlagsBits;
  const basic = channel.type === ChannelType.GuildCategory ? V : voice ? V | C | flags.Speak : V | flags.ReadMessageHistory;
  // A rank without its own entry gets the same as the lowest supporter who may come in.
  const ranks = supporterRoles(guild); // from the lowest
  const lets = (role) => { const entry = old.get(role.id); return Boolean(entry && entry.allow & V && !(entry.deny & V)); };
  const model = old.get(ranks.find(lets)?.id);
  const lastShut = ranks.findLastIndex((role) => (old.get(role.id)?.deny ?? 0n) & V);
  const limited = lastShut >= 0 && ranks.slice(lastShut + 1).some(lets);
  for (const role of guests) {
    const own = old.get(role.id);
    const rank = ranks.indexOf(role);
    if (limited && rank <= lastShut) {
      if (rank >= 0) list.push({ id: role.id, type: OverwriteType.Role, allow: (own?.allow ?? 0n) & ~(V | C), deny: (own?.deny ?? 0n) | V });
      continue; // a booster has no entry of their own and is outside like everyone else
    }
    const base = own ?? { allow: model?.allow ?? 0n, deny: model?.deny ?? 0n };
    list.push({ id: role.id, type: OverwriteType.Role, allow: base.allow | basic, deny: base.deny & ~basic });
  }
  const full = basic | (voice || channel.type === ChannelType.GuildCategory ? 0n : flags.SendMessages | flags.AttachFiles | flags.EmbedLinks);
  for (const id of [...clubIds, me]) {
    const own = old.get(id) ?? { allow: 0n, deny: 0n };
    list.push({ id, type: id === me ? OverwriteType.Member : OverwriteType.Role, allow: own.allow | full, deny: own.deny & ~full });
  }
  return { list, out };
}

const clubRoleIds = async (guild) => { const { roles = {} } = await getRebuildState(guild.id); return [roles.owner, roles.club].filter((id) => guild.roles.cache.has(id)); };

/** Who sees the zone now, and who would lose it. Changes nothing. */
export async function zoneView(guild) {
  const category = zoneCategory(guild);
  if (!category) return [];
  const clubIds = await clubRoleIds(guild);
  const roles = [...guild.roles.cache.values()].filter((role) => role.id !== guild.id);
  return Promise.all(zoneChannels(guild, category).map(async (channel) => ({
    id: channel.id, name: channel.name,
    everyone: Boolean(channel.permissionsFor(guild.roles.everyone)?.has(V)),
    seenBy: roles.filter((role) => channel.permissionsFor(role)?.has(V)).map((role) => role.name),
    shutOut: roles.filter((role) => channel.permissionOverwrites.cache.get(role.id)?.deny.has(V)).map((role) => role.name),
    loses: (await zonePlan(guild, channel, clubIds)).out,
  })));
}

async function limitZone(guild, attempt) {
  const category = zoneCategory(guild);
  const removed = [];
  if (!category) return { chat: null, removed };
  const clubIds = await clubRoleIds(guild);
  for (const channel of zoneChannels(guild, category)) {
    const { list, out } = await zonePlan(guild, channel, clubIds);
    if (await attempt(`strefa wspierających: ${channel.name}`, async () => { await channel.permissionOverwrites.set(list, REASON); return true; })) removed.push(...out.map((entry) => ({ channel: channel.name, ...entry })));
  }
  return { chat: zoneChat(guild, category), removed };
}

/** Everybody starts again: wallets, bank, inventory, investments, bought ranks and lottery tickets. Levels stay. The snapshot before it holds all of it. */
export function resetEconomy(client, guild, { now = Date.now() } = {}) {
  return alone(guild, async () => {
    const { name: snapshot } = await saveSnapshot(client, guild, now);
    const { economy } = await resetData(client, guild, 'e');
    return { snapshot, accounts: economy };
  });
}

/** Only the zone, without the rest of an update. The snapshot before it keeps the old permissions. */
export function closeZone(client, guild, { now = Date.now() } = {}) {
  return alone(guild, async () => {
    const { warnings, attempt } = collector(guild);
    const { name: snapshot } = await saveSnapshot(client, guild, now);
    const { removed } = await limitZone(guild, attempt);
    return { snapshot, removed, warnings, zone: await zoneView(guild) };
  });
}

async function tidyChannels(guild, plan, roles, saved, attempt) {
  const ids = Object.fromEntries(Object.entries(saved.channels ?? {}).filter(([, id]) => guild.channels.cache.has(id)));
  const parents = {};
  for (const { spec, channel } of plan.categories) {
    if (channel) { parents[spec.key] = channel.id; continue; }
    if (!plan.channels.some((entry) => entry.spec.category === spec.key)) continue;
    parents[spec.key] = (await attempt(`kategoria ${spec.name}`, () => guild.channels.create({ name: spec.name, type: ChannelType.GuildCategory, permissionOverwrites: overwritesFor(spec.staff ? 'staff' : 'talk', { guild, roles }), reason: REASON })))?.id ?? null;
  }

  for (const { spec, channel } of plan.channels) {
    const voice = spec.type === ChannelType.GuildVoice;
    const overwrites = overwritesFor(spec.access, { guild, roles, voice });
    if (!channel) {
      const tags = spec.type === ChannelType.GuildForum && spec.tags ? { availableTags: spec.tags.map((name) => ({ name })) } : {};
      const type = plan.community || voice ? spec.type : ChannelType.GuildText;
      const made = await attempt(`kanał ${spec.name}`, () => guild.channels.create({
        name: spec.name, type, parent: parents[spec.category], reason: REASON, ...(overwrites ? { permissionOverwrites: overwrites } : {}), ...(voice ? {} : { topic: spec.topic }), ...tags,
      }));
      if (made) ids[spec.key] = made.id;
      continue;
    }
    ids[spec.key] = channel.id;
    const change = {};
    if (parents[spec.category] && channel.parentId !== parents[spec.category]) change.parent = parents[spec.category];
    // Who may write changed only where the rank of the club writes; other channels may have the owner's own settings by now.
    if (/^(read|events|zone|room)/.test(spec.access)) change.permissionOverwrites = overwrites;
    if (spec.key === 'featured' && channel.name !== spec.name) change.name = spec.name;
    if (!voice && spec.topic && channel.topic !== spec.topic) change.topic = spec.topic;
    if (Object.keys(change).length) await attempt(`kanał ${channel.name}`, () => guild.channels.edit(channel, { ...change, reason: REASON }));
  }

  await attempt('kolejność kanałów', () => sortChannels(guild, parents, ids));
  return ids;
}

/** Categories in the order of the plan, the owner's other ones before the staff; inside: the plan first, then the rest as it stood. */
export async function sortChannels(guild, parents, ids) {
  const all = [...guild.channels.cache.values()].filter((channel) => !channel.isThread?.()).sort((a, b) => place(a) - place(b));
  const categories = all.filter((channel) => channel.type === ChannelType.GuildCategory);
  const planned = CATEGORIES.map((spec) => ({ key: spec.key, id: parents[spec.key] })).filter(({ id }) => id);
  const known = new Set(planned.map(({ id }) => id));
  const last = categories.filter((category) => category.name === ARCHIVE_CATEGORY).map((category) => category.id);
  const others = categories.filter((category) => !known.has(category.id) && !last.includes(category.id)).map((category) => category.id);
  const staff = planned.filter(({ key }) => key === 'staff').map(({ id }) => id);
  const order = [...planned.filter(({ key }) => key !== 'staff').map(({ id }) => id), ...others, ...staff, ...last];
  await guild.channels.setPositions(order.map((id, position) => ({ channel: id, position })));

  const rank = new Map(CHANNELS.filter((spec) => ids[spec.key]).map((spec, index) => [ids[spec.key], index]));
  const inside = order.flatMap((parentId) => all.filter((channel) => channel.parentId === parentId)
    .sort((a, b) => (rank.get(a.id) ?? 1000 + place(a)) - (rank.get(b.id) ?? 1000 + place(b))));
  await guild.channels.setPositions(inside.map((channel, position) => ({ channel: channel.id, position })));
}

// ---------- the look the owner saved ----------
// Owner, 2026-12-29: "teraz jest wszystko tak jak chcę ... możesz zapisać to tak". From then on the server is the plan: an update only adds
// channels and roles that are new in the blueprint, /bot przebuduj is off, nothing counts as left over, and /bot cofnij brings back this
// look (without touching money and levels).

/** Keys of the plan whose channel or role the owner deleted; they never come back. */
const goneKeys = (guild, state) => {
  const missing = (kind, cache) => [...new Set([...(state.gone?.[kind] ?? []), ...Object.entries(state[kind] ?? {}).filter(([, id]) => id && !cache.has(id)).map(([key]) => key)])];
  return { channels: missing('channels', guild.channels.cache), roles: missing('roles', guild.roles.cache) };
};
const present = (ids, cache) => Object.fromEntries(Object.entries(ids ?? {}).filter(([, id]) => id && cache.has(id)));

export function acceptLook(client, guild, { now = Date.now() } = {}) {
  return alone(guild, async () => {
    const { warnings, attempt } = collector(guild);
    await loadMembers(guild);
    const gone = goneKeys(guild, await getRebuildState(guild.id));
    await updateState(guild.id, (data) => { data.gone = gone; data.channels = present(data.channels, guild.channels.cache); data.roles = present(data.roles, guild.roles.cache); });
    const { name, files } = await saveSnapshot(client, guild, now);
    const { channels } = await updateState(guild.id, (data) => { Object.assign(data, { firstSnapshot: data.firstSnapshot ?? data.snapshot ?? null, snapshot: name, accepted: { at: now } }); });
    await attempt('kopia na kanale', () => sendFiles(guild, channels.backups, files.slice(0, 1), '💾 Zapisany wygląd serwera'));
    return { snapshot: name, gone, warnings };
  });
}

/** Lets a rebuild change the server again. */
export const releaseLook = (guild) => updateState(guild.id, (data) => { data.accepted = null; }).then(() => ({ accepted: null }));

/** What an update does on a saved server: only new pieces of the blueprint. Staff channels open for whoever sees the staff chat today. */
async function addMissing(client, guild, state, attempt) {
  const plan = await buildPlan(client, guild, { flags: '' });
  const gone = goneKeys(guild, state);
  const roles = present(state.roles, guild.roles.cache);
  const channels = present(state.channels, guild.channels.cache);
  const added = [];
  for (const { spec, role } of plan.roles) {
    if (role || roles[spec.key] || gone.roles.includes(spec.key)) continue;
    const made = await attempt(`rola ${spec.name}`, () => guild.roles.create({ name: spec.name, colors: { primaryColor: spec.color ?? '#99aab5' }, hoist: spec.hoist === true, mentionable: false, permissions: spec.permissions.map((name) => PermissionFlagsBits[name]), reason: REASON }));
    if (made) { roles[spec.key] = made.id; added.push(spec.name); }
  }
  const staffChat = guild.channels.cache.get(channels.staffChat);
  const news = [];
  for (const { spec, channel } of plan.channels) {
    if (channel || channels[spec.key] || gone.channels.includes(spec.key)) continue;
    const voice = spec.type === ChannelType.GuildVoice;
    const near = staffChat && spec.category === 'staff' ? staffChat : null;
    // A category the owner deleted takes its channels with it.
    const parent = near?.parentId ?? plan.categories.find((entry) => entry.spec.key === spec.category)?.channel?.id;
    if (!parent) continue;
    const planned = overwritesFor(spec.access, { guild, roles, voice });
    const list = near && spec.access.startsWith('staff')
      ? [...near.permissionOverwrites.cache.values()].map((entry) => ({ id: entry.id, type: entry.type, allow: entry.allow.bitfield, deny: entry.deny.bitfield })) : planned;
    // The bot itself, and the hosts of the game nights where the plan names them.
    const extra = list === planned ? [] : planned.filter((entry) => !list.some((own) => own.id === entry.id) && [guild.members.me.id, roles[spec.access.split(':')[1]]].includes(entry.id));
    const made = await attempt(`kanał ${spec.name}`, () => guild.channels.create({ name: spec.name, type: spec.type, parent, reason: REASON, permissionOverwrites: [...(list ?? []), ...extra], ...(voice ? {} : { topic: spec.topic }) }));
    if (made) { channels[spec.key] = made.id; added.push(spec.name); if (near && !voice) news.push(made.id); }
  }
  if (news.length) {
    await attempt('kolejność kanałów ekipy', async () => {
      const inside = [...guild.channels.cache.values()].filter((channel) => channel.parentId === staffChat.parentId && !isVoice(channel) && !channel.isThread?.() && !news.includes(channel.id)).sort((a, b) => place(a) - place(b)).map((channel) => channel.id);
      inside.splice(inside.indexOf(staffChat.id) + 1, 0, ...news);
      await guild.channels.setPositions(inside.map((channel, position) => ({ channel, position })));
    });
  }
  const posts = structuredClone(state.posts ?? {});
  await postStaffTexts(guild, channels, posts, attempt);
  await refreshFaq(guild, channels, posts, attempt, { create: false });
  await updateState(guild.id, (data) => { Object.assign(data, { gone, roles, channels, posts }); });
  return added;
}

export function runUpdate(client, guild, { now = Date.now() } = {}) {
  return alone(guild, async () => {
    const { warnings, attempt } = collector(guild);
    await loadMembers(guild);
    const state = structuredClone(await getRebuildState(guild.id));
    if (state.accepted) {
      const added = await addMissing(client, guild, state, attempt);
      return { snapshot: state.snapshot, warnings, added };
    }
    const { name } = await saveSnapshot(client, guild, now);
    await migrateState(guild);
    const before = structuredClone(await getRebuildState(guild.id));
    const plan = await buildPlan(client, guild, { flags: '' });
    if (plan.blocked) throw new Error(`bot nie ma uprawnień: ${[...plan.problems.missing, ...plan.problems.tooHigh].join(', ')}`);
    // What the owner deleted stays deleted, also in the runs after this one, so the keys are written down.
    const gone = {
      roles: [...new Set([...(before.gone?.roles ?? []), ...plan.roles.filter(({ spec, role }) => !role && before.roles?.[spec.key]).map(({ spec }) => spec.key)])],
      channels: [...new Set([...(before.gone?.channels ?? []), ...plan.channels.filter(({ spec, channel }) => !channel && before.channels?.[spec.key]).map(({ spec }) => spec.key)])],
    };
    await updateState(guild.id, (data) => { data.gone = gone; });
    plan.roles = plan.roles.filter(({ spec, role }) => role || !gone.roles.includes(spec.key));
    plan.channels = plan.channels.filter(({ spec, channel }) => channel || !gone.channels.includes(spec.key));

    const roles = await makeRoles(guild, plan, attempt);
    for (const key of RETIRED_ROLE_KEYS) {
      const role = guild.roles.cache.get(before.roles?.[key]);
      if (!role) continue;
      // The pings go with the people who clicked them; a rank somebody was given by hand stays for the owner to decide.
      if (!key.startsWith('ping') && role.members.size) { warnings.push(`rola ${role.name}: ma ${role.members.size} osób, zostawiam`); roles[key] = role.id; continue; }
      await attempt(`rola ${role.name}`, () => role.delete(REASON));
    }
    await updateState(guild.id, (data) => { data.roles = roles; });

    const channels = await tidyChannels(guild, plan, roles, before, attempt);
    channels.supporterChat = (await limitZone(guild, attempt)).chat;
    await updateState(guild.id, (data) => { data.channels = channels; data.updatedAt = now; });

    await wireModules(client, guild, { roles, channels, before, attempt });
    await postTexts(guild, { channels, before, attempt });
    if (plan.community) {
      await attempt('pytania dla nowych', () => setOnboarding(guild, roles, channels));
      await attempt('akceptacja regulaminu', () => setRulesScreen(guild));
    }
    await updateState(guild.id, (data) => { data.warnings = warnings; });
    return { snapshot: name, warnings, roles: Object.keys(roles).length, channels: Object.keys(channels).length };
  });
}

// ---------- what is left of the old server ----------

const lastMessageAt = (channel) => (channel.lastMessageId ? SnowflakeUtil.timestampFrom(channel.lastMessageId) : null);

/** Everything outside the plan. `keep` tells why something should rather stay. */
export async function listLeftovers(client, guild) {
  if ((await getRebuildState(guild.id)).accepted) return { channels: [], categories: [], roles: [] };
  const plan = await buildPlan(client, guild, { flags: 'ra' });
  const parentName = (channel) => guild.channels.cache.get(channel.parentId)?.name ?? null;
  const planned = new Set(plan.channels.map(({ channel }) => channel?.id));
  const kept = new Set(plan.keptCategories.map((category) => category.id));
  const channels = [...guild.channels.cache.values()]
    .filter((channel) => !channel.isThread?.() && channel.type !== ChannelType.GuildCategory && !planned.has(channel.id) && !kept.has(channel.parentId))
    .sort((a, b) => place(a) - place(b))
    .map((channel) => ({ id: channel.id, name: channel.name, category: parentName(channel), voice: isVoice(channel), lastMessageAt: lastMessageAt(channel), inUse: plan.keptChannels.some((one) => one.id === channel.id) }));
  const usedCategories = new Set([...plan.categories.map(({ channel }) => channel?.id), ...kept]);
  const categories = [...guild.channels.cache.values()].filter((channel) => channel.type === ChannelType.GuildCategory && !usedCategories.has(channel.id))
    .map((category) => ({ id: category.id, name: category.name, channels: [...guild.channels.cache.values()].filter((channel) => channel.parentId === category.id).length }));
  const roles = [...plan.deleteRoles, ...plan.leftRoles].map((role) => ({ id: role.id, name: role.name, members: role.members?.size ?? 0, inUse: plan.leftRoles.includes(role), staff: role.permissions?.has?.(PermissionFlagsBits.ManageMessages) ?? false }));
  return { channels, categories, roles };
}

/** Discord keeps the channels its Community settings name. Before one of them goes, that setting moves to the channel of the plan. */
async function freeCommunityChannels(guild, ids, attempt) {
  const { channels = {} } = await getRebuildState(guild.id);
  const usable = (id) => (id && !ids.includes(id) && guild.channels.cache.has(id) ? id : null);
  const change = {};
  if (ids.includes(guild.rulesChannelId) && usable(channels.rules)) change.rulesChannel = channels.rules;
  if (ids.includes(guild.publicUpdatesChannelId) && usable(channels.staffChat)) change.publicUpdatesChannel = channels.staffChat;
  if (ids.includes(guild.safetyAlertsChannelId) && usable(channels.staffChat)) change.safetyAlertsChannel = channels.staffChat;
  if (Object.keys(change).length) await attempt('kanały Społeczności', () => guild.edit({ ...change, reason: REASON }));
}

const MAX_MESSAGES = 1000;
async function readMessages(channel) {
  const messages = [];
  let before;
  while (messages.length < MAX_MESSAGES) {
    const page = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
    if (!page.size) break;
    for (const message of page.values()) messages.push({ at: message.createdTimestamp, author: message.author?.tag ?? message.author?.id, text: message.content, files: [...(message.attachments?.values() ?? [])].map((file) => file.url) });
    before = page.lastKey();
    if (page.size < 100) break;
  }
  return messages;
}

/** Deletes the picked leftovers. An id that is not on the list of leftovers is refused, so a channel of the plan can never go this way. */
export function cleanUp(client, guild, { channels = [], categories = [], roles = [] }, { now = Date.now() } = {}) {
  return alone(guild, async () => {
    const { warnings, attempt } = collector(guild);
    await loadMembers(guild);
    const left = await listLeftovers(client, guild);
    for (const [kind, ids] of Object.entries({ channels, categories, roles })) {
      const wrong = ids.filter((id) => !left[kind].some((entry) => entry.id === id));
      if (wrong.length) throw new Error(`nie są na liście starych rzeczy: ${wrong.join(', ')}`);
    }
    const { name: snapshot } = await saveSnapshot(client, guild, now);
    const copy = {};
    const uncopied = new Set();
    for (const id of channels) {
      const channel = guild.channels.cache.get(id);
      if (channel?.messages?.fetch && !isVoice(channel)) {
        const messages = await attempt(`kopia ${channel.name}, kanał zostaje`, () => readMessages(channel));
        if (messages) copy[`${channel.name} (${channel.id})`] = messages; else uncopied.add(id);
      }
    }
    const file = path.join(path.dirname(getStorageFilePath()), 'przebudowa', `usuniete-${guild.id}-${new Date(now).toISOString().replace(/[:.]/g, '-')}.json.gz`);
    await fs.writeFile(file, await gzip(JSON.stringify({ guildId: guild.id, at: now, messages: copy })));

    await freeCommunityChannels(guild, channels.filter((id) => !uncopied.has(id)), attempt);
    const deleted = { channels: [], categories: [], roles: [] };
    for (const id of channels) {
      if (uncopied.has(id)) continue;
      const channel = guild.channels.cache.get(id);
      if (await attempt(`kanał ${channel.name}`, async () => { await channel.delete(REASON); return true; })) deleted.channels.push(channel.name);
    }
    for (const id of categories) {
      const category = guild.channels.cache.get(id);
      if ([...guild.channels.cache.values()].some((channel) => channel.parentId === id)) { warnings.push(`kategoria ${category.name}: są w niej jeszcze kanały, zostawiam`); continue; }
      if (await attempt(`kategoria ${category.name}`, async () => { await category.delete(REASON); return true; })) deleted.categories.push(category.name);
    }
    for (const id of roles) {
      const role = guild.roles.cache.get(id);
      if (await attempt(`rola ${role.name}`, async () => { await role.delete(REASON); return true; })) deleted.roles.push(role.name);
    }
    logger.warn(`Clean-up of guild ${guild.id}: ${deleted.channels.length} channels, ${deleted.categories.length} categories, ${deleted.roles.length} roles deleted`);
    return { deleted, warnings, snapshot, messages: path.basename(file) };
  });
}
