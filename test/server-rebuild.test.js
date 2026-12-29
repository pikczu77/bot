// 2026-12-29: /bot przebuduj (services/serverRebuild.js) on a server that behaves like Discord: roles and channels
// really change, permissions are checked, and the snapshot is written to a temporary data folder.
import './helpers/env.js';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ChannelType, Collection, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { mockGuild, mockInteraction, mockMember, mockUser, replyText, snowflake } from './helpers/mock.js';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'przebudowa-'));

const { initializeDatabase } = await import('../src/utils/database.js');
const { getEconomyData, setEconomyData } = await import('../src/utils/economy.js');
const { getUserLevelData, getLevelingConfig, saveUserLevelData } = await import('../src/services/leveling/leveling.js');
const { getEconomySettings } = await import('../src/services/economySettings.js');
const { getActivitySettings } = await import('../src/services/activity.js');
const { getGuildConfig } = await import('../src/services/config/guildConfig.js');
const { getSelfRolePanels } = await import('../src/services/selfRoleService.js');
const { updateWhitelistConfig } = await import('../src/services/minecraftWhitelist.js');
const { getChatSettings } = await import('../src/services/chatEngagement.js');
const { runWithLocale } = await import('../src/i18n/index.js');
const rebuild = await import('../src/services/serverRebuild.js');
const { ROLES, CHANNELS, LEVEL_ROLES, ONBOARDING } = await import('../src/config/serverBlueprint.js');
const { buildPlanView, handleRebuildModal, przebuduj } = await import('../src/commands/Core/modules/przebuduj.js');

const client = { guilds: { cache: new Collection() }, users: { fetch: async () => null, cache: new Collection() }, commands: new Collection() };
const P = PermissionFlagsBits;

before(async () => { client.db = (await initializeDatabase()).db; });

/** Roles and channels that change like the real ones. */
function liveGuild(name, { botPermissions = [P.Administrator] } = {}) {
  const guild = mockGuild(client, name);
  guild.features = ['COMMUNITY'];
  guild.members.me.permissions = new PermissionsBitField(botPermissions);
  guild.deleted = [];
  const permissionsOf = (value) => new PermissionsBitField(value ?? []);

  const makeRole = (options) => {
    const role = {
      id: snowflake(), managed: false, editable: true, hoist: false, mentionable: false, position: 1, tags: null, guild,
      name: options.name, colors: options.colors ?? { primaryColor: 0 }, permissions: permissionsOf(options.permissions), ...options.extra,
      get members() { return guild.members.cache.filter((member) => member.roles.cache.has(role.id)); },
      edit: async (change) => {
        assert.ok(role.editable, `role ${role.name} is not editable`);
        for (const key of ['name', 'colors', 'hoist', 'mentionable']) if (key in change) role[key] = change[key];
        if ('permissions' in change) role.permissions = permissionsOf(change.permissions);
        return role;
      },
      setPermissions: async (value) => { role.permissions = permissionsOf(value); return role; },
      delete: async () => {
        guild.deleted.push(role.name);
        guild.roles.cache.delete(role.id);
        for (const member of guild.members.cache.values()) member.roles.cache.delete(role.id);
      },
      toString: () => `<@&${role.id}>`,
    };
    if (options.hoist) role.hoist = true;
    guild.roles.cache.set(role.id, role);
    return role;
  };
  const everyone = { id: guild.id, name: '@everyone', permissions: permissionsOf([P.ViewChannel, P.SendMessages, P.AttachFiles]), setPermissions: async (value) => { everyone.permissions = permissionsOf(value); } };
  guild.roles.cache.set(guild.id, everyone);
  guild.roles.everyone = everyone;
  guild.roles.create = async (options) => makeRole(options);
  guild.roles.setPositions = async (list) => { for (const { role, position } of list) guild.roles.cache.get(role).position = position; };

  const overwriteMap = (list) => new Collection((list ?? []).map((entry) => [entry.id, { id: entry.id, type: entry.type ?? 0, allow: permissionsOf(entry.allow), deny: permissionsOf(entry.deny) }]));
  let place = 0;
  const makeChannel = (options) => {
    const channel = {
      id: snowflake(), guild, client, name: options.name, type: options.type ?? ChannelType.GuildText, parentId: options.parent ?? null, topic: options.topic ?? null,
      rawPosition: place += 1, sent: [], posts: [], permissionOverwrites: { cache: overwriteMap(options.permissionOverwrites) },
      isTextBased: () => [ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type), isThread: () => false,
      permissionsFor: (target) => {
        if (target?.id === guild.members.me.id) return new PermissionsBitField(PermissionsBitField.All);
        const base = new PermissionsBitField(everyone.permissions);
        const own = channel.permissionOverwrites.cache.get(guild.id);
        return own ? base.remove(own.deny).add(own.allow) : base;
      },
      send: async (payload) => { const message = { id: snowflake(), ...payload, edit: async (next) => Object.assign(message, next), delete: async () => {} }; channel.sent.push(message); return message; },
      messages: { fetch: async (id) => channel.sent.find((message) => message.id === id) ?? null, delete: async () => {} },
      threads: { create: async (post) => { channel.posts.push(post); return post; } },
      setName: async (next) => { channel.name = next; },
      delete: async () => { guild.deleted.push(channel.name); guild.channels.cache.delete(channel.id); },
      toString: () => `<#${channel.id}>`,
    };
    guild.channels.cache.set(channel.id, channel);
    return channel;
  };
  guild.channels.create = async (options) => makeChannel(options);
  guild.channels.edit = async (channel, options) => {
    if (options.name) channel.name = options.name;
    if ('parent' in options) channel.parentId = options.parent;
    if (options.topic) channel.topic = options.topic;
    if (options.permissionOverwrites) channel.permissionOverwrites.cache = overwriteMap(options.permissionOverwrites);
    return channel;
  };
  guild.channels.setPositions = async (list) => { for (const { channel, position } of list) guild.channels.cache.get(channel).rawPosition = position; };
  guild.setAFKChannel = async (id) => { guild.afkChannelId = id; };
  guild.editOnboarding = async (options) => { guild.onboarding = options; };
  guild.patches = [];
  guild.client = { ...client, db: client.db, rest: { patch: async (url, options) => { guild.patches.push({ path: url, ...options }); return {}; } } };
  return { guild, makeRole, makeChannel };
}

/** Close to the owner's server on the film: names with emoji, a private Club SMP, open tickets, odd leftovers. */
function pikczuClub(options) {
  const { guild, makeRole, makeChannel } = liveGuild('Pikczu Club™', options);
  const cat = (name) => makeChannel({ name, type: ChannelType.GuildCategory }).id;
  const c = {};
  const stats = cat('Statystyki 📊');
  c.counter = makeChannel({ name: 'Ludzie: 2754', type: ChannelType.GuildVoice, parent: stats });
  const important = cat('Ważne');
  for (const [key, name] of Object.entries({ rules: '📋 | regulamin', events: '⭐ | eventy', films: '🎬 | filmy', clubsmp: '🍏 | clubsmp', roles: '📌 | role', boosts: '💸 | boosty', tickets: '✉️ | tickety', welcome: '👋 | powitalnia' })) c[key] = makeChannel({ name, parent: important });
  c.news = makeChannel({ name: '📣 | ogłoszenia', type: ChannelType.GuildAnnouncement, parent: important });
  c.team = makeChannel({ name: '🥺 | szukanie-znajomych', type: ChannelType.GuildForum, parent: important });
  const tickets = cat('Tickety');
  c.ticket = makeChannel({ name: 'ticket-018', parent: tickets });
  const texts = cat('Kanały Tekstowe');
  for (const [key, name] of Object.entries({ chat: '💬 | chat', klubis: '🏠 | klubiś-chat', night: '😡 | nocny-chat', media: '📺 | media', arts: '🎨 | arty', fanart: '💌 | fanart', commands: '⚙️ | komendy', funny: '😆 | głupie-powiedzonka', old: '🧻 | stary-kanał', whitelist: 'nicki' })) c[key] = makeChannel({ name, parent: texts });
  c.ideas = makeChannel({ name: '🎥 | propozycje-filmów', type: ChannelType.GuildForum, parent: texts });
  const smp = cat('Club SMP');
  c.smpRules = makeChannel({ name: '📜 | regulamin', parent: smp, permissionOverwrites: [{ id: guild.id, type: 0, deny: [P.ViewChannel] }] });
  const lonely = cat('Pusta stara');
  c.lonely = makeChannel({ name: 'losowe', parent: lonely });

  const r = {
    owner: makeRole({ name: 'pikczu club', extra: { editable: false, position: 60 } }),
    bot: makeRole({ name: 'klubiś', extra: { managed: true, editable: false, position: 59, tags: { botId: '1' } } }),
    admin: makeRole({ name: 'admin', permissions: [P.Administrator], extra: { position: 50 } }),
    moderator: makeRole({ name: 'moderator', extra: { position: 49 } }),
    media: makeRole({ name: 'media', extra: { position: 48 } }),
    booster: makeRole({ name: 'booster', extra: { managed: true, position: 47 } }),
    supporter: makeRole({ name: 'Pikczu Club Member', extra: { managed: true, position: 46, tags: { integrationId: '9' } } }),
    lvl10: makeRole({ name: 'LVL 10', extra: { position: 20 } }),
    human: makeRole({ name: 'człowiek', extra: { position: 5 } }),
    useless: makeRole({ name: 'fan kebaba', extra: { position: 4 } }),
  };
  guild.roles.premiumSubscriberRole = r.booster;
  const join = (name, roles = [], extra = {}) => { const member = mockMember(guild, mockUser(name, extra), { roles }); member.client = client; return member; };
  const people = { owner: join('pikczu', [r.owner]), vik: join('adminka', [r.admin, r.human]), ola: join('ola', [r.lvl10, r.human, r.useless]), nowy: join('nowy') };
  guild.ownerId = people.owner.id;
  people.robot = join('inny bot', [], { bot: true });
  // Discord gives a member several roles in one call: ids, not role objects.
  for (const member of guild.members.cache.values()) member.roles.add = async (ids) => { for (const id of [].concat(ids)) member.roles.cache.set(id.id ?? id, guild.roles.cache.get(id.id ?? id)); };
  return { guild, c, r, people, makeRole, makeChannel };
}

const channelNamed = (guild, name) => [...guild.channels.cache.values()].find((channel) => channel.name === name);
const roleNamed = (guild, name) => [...guild.roles.cache.values()].find((role) => role.name === name);
const parentName = (guild, channel) => guild.channels.cache.get(channel.parentId)?.name;
const run = (fn) => runWithLocale('pl', fn);

test('blueprint: unique keys, limits of Discord, no dangerous rights outside the staff', () => {
  assert.equal(new Set(ROLES.map((role) => role.key)).size, ROLES.length);
  assert.equal(new Set(ROLES.map((role) => rebuild.foldName(role.name))).size, ROLES.length, 'no two roles may read the same');
  assert.equal(new Set(CHANNELS.map((channel) => channel.key)).size, CHANNELS.length);
  for (const channel of CHANNELS) assert.ok(channel.name.length <= 100 && (channel.topic ?? '').length <= 1024 && (channel.tags ?? []).length <= 20, channel.key);
  for (const role of ROLES) {
    assert.ok(!role.permissions.includes('Administrator') && !role.permissions.includes('ManageGuild'), role.key);
    for (const name of role.permissions) assert.ok(name in P, name);
    if (!role.staff && !role.shop) assert.ok(!role.permissions.some((name) => /^(Ban|Kick|Moderate|ManageRoles|ManageChannels|ManageMessages|Mention)/.test(name)), role.key);
  }
  for (const key of ONBOARDING.channels) assert.ok(CHANNELS.some((channel) => channel.key === key), key);
  const open = ONBOARDING.channels.filter((key) => ['talk', 'open'].includes(CHANNELS.find((channel) => channel.key === key).access));
  assert.ok(ONBOARDING.channels.length >= 7 && open.length >= 5);
  for (const question of ONBOARDING.questions) for (const option of question.options) assert.ok(option.title.length <= 50 && ROLES.some((role) => role.key === option.role));
});

test('the plan changes nothing, finds channels by name and leaves Club SMP, tickets and the nick channel alone', async () => {
  const { guild, c, r } = pikczuClub();
  await updateWhitelistConfig(guild.id, (data) => { data.channelId = c.whitelist.id; });
  const names = [...guild.channels.cache.values()].map((channel) => channel.name).join();
  const plan = await rebuild.buildPlan(client, guild);
  assert.equal([...guild.channels.cache.values()].map((channel) => channel.name).join(), names);
  assert.equal(plan.blocked, false);
  const found = Object.fromEntries(plan.channels.filter(({ channel }) => channel).map(({ spec, channel }) => [spec.key, channel.id]));
  for (const key of ['counter', 'rules', 'events', 'films', 'roles', 'boosts', 'tickets', 'welcome', 'news', 'team', 'chat', 'klubis', 'night', 'media', 'arts', 'fanart', 'commands', 'funny', 'ideas', 'clubsmp']) assert.equal(found[{ clubsmp: 'smp', ideas: 'filmIdeas' }[key] ?? key], c[key].id, key);
  for (const key of ['chat']) assert.equal(found[key], c[key].id, key);
  assert.deepEqual(plan.archiveChannels.map((channel) => channel.name).sort(), ['losowe', '🧻 | stary-kanał'].sort());
  assert.deepEqual(plan.keptCategories.map((category) => category.name), ['Tickety', 'Club SMP']);
  assert.deepEqual(plan.keptChannels.map((channel) => channel.id), [c.whitelist.id]);
  assert.deepEqual(plan.deleteRoles.map((role) => role.name).sort(), ['LVL 10', 'fan kebaba']);
  assert.ok(!plan.deleteRoles.includes(r.booster) && !plan.deleteRoles.includes(r.supporter));
  // Everything off: no role and no channel goes away.
  const gentle = await rebuild.buildPlan(client, guild, { flags: '' });
  assert.equal(gentle.deleteRoles.length + gentle.archiveChannels.length + gentle.emptyCategories.length, 0);
  assert.equal(gentle.roles.find(({ spec }) => spec.key === 'level10').role.id, r.lvl10.id);
});

test('without the permissions or with a low role nothing starts', async () => {
  const { guild } = pikczuClub({ botPermissions: [P.ViewChannel, P.SendMessages] });
  const plan = await rebuild.buildPlan(client, guild);
  assert.ok(plan.blocked && plan.problems.missing.includes('ManageRoles'));
  await assert.rejects(rebuild.runRebuild(client, guild, {}), /permissions/);
  assert.ok(channelNamed(guild, '💬 | chat'));

  const low = pikczuClub();
  low.r.admin.editable = false;
  const second = await rebuild.buildPlan(client, low.guild);
  assert.deepEqual(second.problems.tooHigh, ['admin']);
  const view = await run(() => buildPlanView(client, low.guild));
  assert.equal(view.components[1].components[0].data.disabled, true);
});

test('the whole rebuild: channels, permissions, modules, resets, OG, and back again', async () => {
  const { guild, c, r, people } = pikczuClub();
  await setEconomyData(client, guild.id, people.ola.id, { ...(await getEconomyData(client, guild.id, people.ola.id)), wallet: 300_000 });
  await saveUserLevelData(client, guild.id, people.ola.id, { ...(await getUserLevelData(client, guild.id, people.ola.id)), level: 12, xp: 5, totalXp: 5000 });

  const steps = [];
  const result = await run(() => rebuild.runRebuild(client, guild, { by: guild.ownerId, onStep: async (text) => { steps.push(text); } }));
  assert.deepEqual(result.warnings, []);
  assert.ok(steps[0].includes('kopię'), 'the copy comes first');
  await rebuild.startOg(client, guild);

  // Channels: the old ones keep their id (and so their messages), new ones exist, the rest is hidden and not deleted.
  assert.equal(channelNamed(guild, '💬│chat').id, c.chat.id);
  assert.equal(parentName(guild, c.chat), '💬 SPOŁECZNOŚĆ');
  assert.equal(c.counter.name, '👥 Licznik osób: 321', 'the bot counts people on the old counter channel');
  assert.equal(c.smpRules.name, '📜 | regulamin');
  assert.equal(parentName(guild, c.smpRules), 'Club SMP');
  assert.equal(parentName(guild, c.ticket), 'Tickety');
  assert.equal(parentName(guild, c.old), '📦 ARCHIWUM');
  assert.ok(!c.old.permissionsFor(guild.roles.everyone).has(P.ViewChannel));
  for (const channel of Object.values(c)) assert.ok(guild.channels.cache.has(channel.id), `${channel.name} must not be deleted`);
  assert.ok(!channelNamed(guild, 'Pusta stara'), 'an old category without channels goes');

  // Permissions.
  const everyone = guild.roles.everyone;
  assert.ok(!everyone.permissions.has(P.AttachFiles) && !everyone.permissions.has(P.MentionEveryone));
  assert.ok(c.chat.permissionsFor(everyone).has(P.SendMessages) && !c.chat.permissionsFor(everyone).has(P.AttachFiles));
  assert.ok(c.media.permissionsFor(everyone).has(P.AttachFiles));
  assert.ok(!c.news.permissionsFor(everyone).has(P.SendMessages) && c.news.permissionsFor(everyone).has(P.ViewChannel));
  const logs = channelNamed(guild, '📜│logi');
  assert.ok(!logs.permissionsFor(everyone).has(P.ViewChannel));
  assert.ok(logs.permissionOverwrites.cache.get(r.moderator.id).allow.has(P.ViewChannel));
  const backups = channelNamed(guild, '💾│kopie');
  assert.ok(!backups.permissionOverwrites.cache.has(r.moderator.id), 'copies are for admins only');
  assert.equal(backups.sent.length, 2);

  // Roles: people keep the ones that stay; Administrator is gone; the old level role went with the levels.
  assert.equal(r.admin.name, '🛡️ Admin');
  assert.ok(people.vik.roles.cache.has(r.admin.id) && !r.admin.permissions.has(P.Administrator) && r.admin.permissions.has(P.BanMembers));
  assert.ok(roleNamed(guild, 'LVL 5 · Swojak').permissions.has(P.AttachFiles));
  assert.ok(r.booster.permissions.has(P.EmbedLinks));
  assert.deepEqual(guild.deleted.filter((name) => ['LVL 10', 'fan kebaba'].includes(name)).sort(), ['LVL 10', 'fan kebaba']);
  assert.ok(r.admin.position > r.moderator.position && r.moderator.position > roleNamed(guild, 'LVL 100 · Władca Klubu').position);
  assert.ok(roleNamed(guild, 'LVL 3 · Świeżak').position > roleNamed(guild, '🍏 OG').position);

  // OG and the member role: every person, no bot, not somebody who joins later.
  const og = roleNamed(guild, '🍏 OG');
  for (const person of [people.owner, people.vik, people.ola, people.nowy]) assert.ok(person.roles.cache.has(og.id) && person.roles.cache.has(r.human.id));
  assert.ok(!people.robot.roles.cache.has(og.id));
  const state = await rebuild.getRebuildState(guild.id);
  assert.deepEqual([state.status, state.og.status, state.og.given], ['done', 'done', 4]);
  people.nowy.roles.cache.clear();
  assert.equal(await rebuild.restoreOg(people.nowy), true, 'an OG who comes back gets it again');
  const later = mockMember(guild, mockUser('spozniony'));
  assert.equal(await rebuild.restoreOg(later), false);

  // The three of the club: a zone and a voice room each, only for its owner; the trap is closed.
  const wolfio = roleNamed(guild, '🐺 Wolfio');
  const zone = channelNamed(guild, '🐺│wolfio');
  assert.ok(zone.permissionOverwrites.cache.get(wolfio.id).allow.has(P.SendMessages) && !zone.permissionOverwrites.cache.has(roleNamed(guild, '⚡ Oski').id));
  assert.ok(!zone.permissionsFor(everyone).has(P.SendMessages));
  assert.ok(c.news.permissionOverwrites.cache.get(wolfio.id).allow.has(P.SendMessages));
  const room = channelNamed(guild, '⚡ Oski');
  assert.ok(room.permissionOverwrites.cache.get(guild.id).deny.has(P.Connect) && room.permissionOverwrites.cache.get(roleNamed(guild, '⚡ Oski').id).allow.has(P.Connect));
  const trap = channelNamed(guild, '🍯│nie-pisz-tutaj');
  assert.ok(!trap.permissionsFor(everyone).has(P.SendMessages) && trap.sent.length === 1);
  assert.equal(r.owner.name, 'pikczu club', 'a role above the bot is left as it is');
  const [rulesScreen] = guild.patches;
  assert.match(rulesScreen.path, /member-verification/);
  assert.equal(JSON.parse(rulesScreen.body.form_fields)[0].values.length, 13);

  // Resets.
  assert.notEqual((await getEconomyData(client, guild.id, people.ola.id)).wallet, 300_000);
  assert.equal((await getUserLevelData(client, guild.id, people.ola.id)).level, 0);

  // Modules point at the new channels.
  const config = await getGuildConfig(client, guild.id);
  assert.equal(config.logging.channels.audit, logs.id);
  assert.equal(config.ticketPanelChannelId, c.tickets.id);
  assert.equal(config.ticketCategoryId, c.ticket.parentId);
  const leveling = await getLevelingConfig(client, guild.id);
  assert.equal(Object.keys(leveling.roleRewards).length, LEVEL_ROLES.length);
  assert.equal(leveling.levelUpChannel, channelNamed(guild, '📈│poziomy').id);
  const economy = await getEconomySettings(guild.id);
  assert.deepEqual(economy.channels, { mode: 'allow', list: [channelNamed(guild, '💰│ekonomia').id, c.commands.id] });
  assert.ok(economy.income.roles.some((entry) => entry.roleId === og.id) && economy.income.roles.some((entry) => entry.roleId === r.supporter.id));
  assert.equal(economy.income.bonuses.length, 3);
  assert.deepEqual([economy.workCode, economy.currency.symbol, economy.commands.work.max], [true, 'monet 🪙', 300]);
  assert.equal(economy.clubShop.roles.rich, roleNamed(guild, '💰 Bogacz').id);
  assert.equal((await getActivitySettings(guild.id)).enabled, true);
  assert.equal((await getChatSettings(guild.id)).channelId, c.chat.id);
  assert.equal((await getSelfRolePanels(guild.id)).length, 3);

  // Texts: no placeholder left, the announcement only as a draft for the staff.
  assert.equal(channelNamed(guild, '❓│faq').posts.length, 10);
  const texts = JSON.stringify([channelNamed(guild, '🎁│bonusy').sent, channelNamed(guild, '❓│faq').posts, channelNamed(guild, '🛡️│ekipa-chat').sent, c.tickets.sent]);
  assert.ok(!/\{\w+\}/.test(texts), texts.match(/\{\w+\}/)?.[0]);
  assert.equal(c.news.sent.length, 0);
  assert.ok(guild.onboarding.enabled && guild.onboarding.prompts.length === 5 && guild.onboarding.defaultChannels.length >= 7);

  // A second run: nothing doubled, nothing more in the archive, no second FAQ.
  const count = guild.channels.cache.size;
  const roleCount = guild.roles.cache.size;
  const again = await run(() => rebuild.runRebuild(client, guild, { flags: 'ra' }));
  await rebuild.startOg(client, guild);
  assert.deepEqual(again.warnings, []);
  assert.deepEqual([again.roles, again.channels], [result.roles, result.channels], 'the same roles and channels as before');
  assert.deepEqual([guild.channels.cache.size, guild.roles.cache.size], [count, roleCount]);
  assert.equal(channelNamed(guild, '❓│faq').posts.length, 10);
  assert.equal(channelNamed(guild, '🎁│bonusy').sent.length, 1);

  // Undo of the first run.
  const undone = await run(() => rebuild.undoRebuild(client, guild, result.snapshot));
  assert.deepEqual(undone.warnings, []);
  assert.equal(c.chat.name, '💬 | chat');
  assert.equal(parentName(guild, c.lonely), 'Pusta stara');
  assert.ok(r.admin.permissions.has(P.Administrator));
  const kebab = roleNamed(guild, 'fan kebaba');
  assert.ok(kebab && people.ola.roles.cache.has(kebab.id) && !people.vik.roles.cache.has(kebab.id));
  assert.equal((await getEconomyData(client, guild.id, people.ola.id)).wallet, 300_000);
  assert.equal((await getUserLevelData(client, guild.id, people.ola.id)).level, 12);
  const old = await getEconomySettings(guild.id);
  assert.deepEqual([old.workCode, old.currency.symbol, old.channels.list.length], [false, '$', 0], 'the settings are back too');
  assert.equal((await getLevelingConfig(client, guild.id)).roleRewards?.[100], undefined);
});

test('one broken piece is a warning, the rest is done; a snapshot that cannot be saved stops everything', async () => {
  const { guild, c } = pikczuClub();
  guild.editOnboarding = async () => { throw new Error('Onboarding wymaga 7 kanałów'); };
  const result = await run(() => rebuild.runRebuild(client, guild, { flags: '' }));
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /Onboarding/);
  assert.equal(c.chat.name, '💬│chat');
  await rebuild.startOg(client, guild);

  const other = pikczuClub();
  const list = client.db.list;
  client.db.list = async () => { throw new Error('dysk pełny'); };
  try {
    await assert.rejects(run(() => rebuild.runRebuild(client, other.guild, {})), /dysk pełny/);
  } finally {
    client.db.list = list;
  }
  assert.equal(other.c.chat.name, '💬 | chat', 'nothing was touched');
  assert.equal(rebuild.isRebuilding(other.guild.id), false);
});

test('OG goes on after a restart and stops when Discord refuses every time', async () => {
  const { guild, people } = pikczuClub();
  await run(() => rebuild.runRebuild(client, guild, { flags: '' }));
  await rebuild.startOg(client, guild);
  const og = roleNamed(guild, '🍏 OG');
  people.vik.roles.cache.delete(og.id);
  const { guildStore } = await import('../src/utils/featureKit.js');
  await guildStore('server-rebuild').update(guild.id, (data) => { data.og.status = 'running'; });
  await rebuild.resumeRebuild({ guilds: { cache: new Collection([[guild.id, guild]]) } });
  await rebuild.startOg(client, guild);
  assert.ok(people.vik.roles.cache.has(og.id));

  for (let index = 0; index < 40; index += 1) mockMember(guild, mockUser(`osoba${index}`)).roles.add = async () => { throw new Error('Missing Permissions'); };
  await guildStore('server-rebuild').update(guild.id, (data) => { data.og.status = 'running'; });
  await rebuild.startOg(client, guild);
  const { og: state } = await rebuild.getRebuildState(guild.id);
  assert.deepEqual([state.status, state.failed], ['failed', 25]);
});

test('an undo stops the giving of OG, and a second plan leaves the money alone', async () => {
  const { guild, c, people } = pikczuClub();
  let calls = 0;
  for (let index = 0; index < 60; index += 1) {
    const member = mockMember(guild, mockUser(`osoba${index}`));
    member.roles.add = async (ids) => { calls += 1; await new Promise((resolve) => { setTimeout(resolve, 2); }); for (const id of [].concat(ids)) member.roles.cache.set(id, guild.roles.cache.get(id)); };
  }
  const { snapshot } = await run(() => rebuild.runRebuild(client, guild, { flags: '' }));
  const interaction = mockInteraction({ client, guild, channel: c.chat, member: people.owner, commandName: 'bot', subcommand: 'przebuduj' });
  await run(() => przebuduj.execute(interaction, {}, client));
  assert.equal(interaction.replies.at(-1).components[1].components[0].data.custom_id, 'przebudowa:start:ra');
  await run(() => rebuild.undoRebuild(client, guild, snapshot));
  const stopped = calls;
  await new Promise((resolve) => { setTimeout(resolve, 30); });
  assert.ok(stopped < 60 && calls === stopped, `${stopped} of 60`);
  assert.equal((await rebuild.getRebuildState(guild.id)).og.status, 'stopped');
});

test('/bot przebuduj: only the owner, and only with the typed word', async () => {
  const { guild, c, people } = pikczuClub();
  const ask = async (member) => {
    const interaction = mockInteraction({ client, guild, channel: c.chat, member, commandName: 'bot', subcommand: 'przebuduj' });
    await run(() => przebuduj.execute(interaction, {}, client));
    return interaction;
  };
  await assert.rejects(ask(people.vik), /właściciel/);
  const answer = await ask(people.owner);
  assert.match(replyText(answer), /plan/);
  assert.match(String(answer.replies.at(-1).files[0].attachment), /ROLE DO USUNIĘCIA/);

  const modal = (word, member) => ({ ...mockInteraction({ client, guild, channel: c.chat, member, commandName: 'x' }), guild, fields: { getTextInputValue: () => word } });
  await assert.rejects(run(() => handleRebuildModal(modal('tak', people.owner), client, ['start', 'elra'])), /nic nie zostało zmienione|nothing was changed/);
  await assert.rejects(run(() => handleRebuildModal(modal('RESET', people.vik), client, ['start', 'elra'])));
  assert.equal(c.chat.name, '💬 | chat');
});
