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
const { getWelcomeConfig, updateWelcomeConfig } = await import('../src/utils/database.js');
const { getTagData, setResponders } = await import('../src/services/tagService.js');
const { getAnnouncer } = await import('../src/services/announcer.js');
const { acceptLook, cleanUp, closeZone, listLeftovers, releaseLook, resetEconomy, runUpdate } = await import('../src/services/serverUpdate.js');
const { getChatSettings } = await import('../src/services/chatEngagement.js');
const { runWithLocale } = await import('../src/i18n/index.js');
const rebuild = await import('../src/services/serverRebuild.js');
const { ROLES, CHANNELS, LEVEL_ROLES, ONBOARDING } = await import('../src/config/serverBlueprint.js');
const { buildPlanView, handleRebuildModal, przebuduj } = await import('../src/commands/Core/modules/przebuduj.js');

const client = { guilds: { cache: new Collection() }, users: { fetch: async () => null, cache: new Collection() }, commands: new Collection() };
const P = PermissionFlagsBits;

client.application = { emojis: { fetch: async () => new Collection(), create: async ({ name }) => ({ id: '123456789012345678', name }) } };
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
        assert.ok(role.editable || (role.managed && !role.tags?.botId), `role ${role.name} is not editable`);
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
      rawPosition: place += 1, sent: [], posts: [], permissionOverwrites: { cache: overwriteMap(options.permissionOverwrites), set: async (list) => { channel.permissionOverwrites.cache = overwriteMap(list); } },
      isTextBased: () => [ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type), isThread: () => false,
      permissionsFor: (target) => {
        if (target?.id === guild.members.me.id) return new PermissionsBitField(PermissionsBitField.All);
        const base = new PermissionsBitField(everyone.permissions);
        const own = channel.permissionOverwrites.cache.get(guild.id);
        return own ? base.remove(own.deny).add(own.allow) : base;
      },
      send: async (payload) => { const message = { id: snowflake(), ...payload, edit: async (next) => Object.assign(message, next), delete: async () => {} }; channel.sent.push(message); return message; },
      messages: {
        fetch: async (id) => (typeof id === 'object' ? new Collection() : channel.sent.find((message) => message.id === id) ?? null), delete: async () => {},
        edit: async (id, next) => { const message = channel.sent.find((one) => one.id === id); if (!message) throw Object.assign(new Error('Unknown Message'), { code: 10008 }); return Object.assign(message, next); },
      },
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
  guild.client = { ...client, db: client.db, rest: { patch: async (url, options) => { guild.patches.push({ path: url, ...options }); return {}; }, put: async (url, { body }) => { if (guild.refuseOnboarding) throw new Error(guild.refuseOnboarding); guild.onboarding = body; return {}; } } };
  guild.members.me.roles.highest = { position: 500, comparePositionTo: () => 1 };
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
    booster: makeRole({ name: 'booster', extra: { managed: true, editable: false, position: 47 } }), // discord.js: every managed role is "not editable"
    supporter: makeRole({ name: 'Pikczu Club Member', extra: { managed: true, editable: false, position: 46, tags: { integrationId: '9' } } }),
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

test('the plan changes nothing, finds channels by name and leaves tickets and the nick channel alone', async () => {
  const { guild, c, r } = pikczuClub();
  await updateWhitelistConfig(guild.id, (data) => { data.channelId = c.whitelist.id; });
  const names = [...guild.channels.cache.values()].map((channel) => channel.name).join();
  const plan = await rebuild.buildPlan(client, guild);
  assert.equal([...guild.channels.cache.values()].map((channel) => channel.name).join(), names);
  assert.equal(plan.blocked, false);
  const found = Object.fromEntries(plan.channels.filter(({ channel }) => channel).map(({ spec, channel }) => [spec.key, channel.id]));
  for (const key of ['counter', 'rules', 'events', 'films', 'roles', 'boosts', 'tickets', 'welcome', 'news', 'team', 'chat', 'klubis', 'night', 'media', 'arts', 'fanart', 'commands', 'funny', 'ideas']) assert.equal(found[{ ideas: 'filmIdeas' }[key] ?? key], c[key].id, key);
  for (const key of ['chat']) assert.equal(found[key], c[key].id, key);
  assert.deepEqual(plan.archiveChannels.map((channel) => channel.name).sort(), ['losowe', '🍏 | clubsmp', '🧻 | stary-kanał', '📜 | regulamin'].sort());
  assert.deepEqual(plan.keptCategories.map((category) => category.name), ['Tickety']);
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
  assert.equal(parentName(guild, c.smpRules), '📦 ARCHIWUM', 'Club SMP goes with the rest');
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

  // One rank for the three of the club: it writes in every zone and on "wyróżnione", nobody else does.
  const zone = channelNamed(guild, '🐺│wolfio');
  for (const channel of [zone, channelNamed(guild, '🏆│wyróżnione')]) {
    assert.ok(channel.permissionOverwrites.cache.get(r.owner.id).allow.has(P.SendMessages), channel.name);
    assert.ok(!channel.permissionsFor(everyone).has(P.SendMessages) && !channel.permissionOverwrites.cache.has(r.admin.id), channel.name);
  }
  assert.ok(c.news.permissionOverwrites.cache.get(r.owner.id).allow.has(P.SendMessages));
  for (const name of ['💌│fanart', '🎨│arty']) assert.ok(channelNamed(guild, name).permissionsFor(everyone).has([P.SendMessages, P.AttachFiles]), name);
  const room = channelNamed(guild, '⚡ Oski');
  assert.ok(room.permissionOverwrites.cache.get(guild.id).deny.has(P.Connect) && room.permissionOverwrites.cache.get(r.owner.id).allow.has(P.Connect));
  const trap = channelNamed(guild, '🍯│nie-pisz-tutaj');
  assert.ok(!trap.permissionsFor(everyone).has(P.SendMessages) && trap.sent.length === 1);
  assert.equal(r.owner.name, 'pikczu club', 'a role above the bot is left as it is');
  const [rulesScreen] = guild.patches;
  assert.match(rulesScreen.path, /member-verification/);
  assert.equal(rulesScreen.body.form_fields[0].values.length, 13);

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
  assert.deepEqual([economy.workCode, economy.currency.symbol, economy.commands.work.max], [true, 'klub coinsów <:klubcoin:123456789012345678>', 300]);
  assert.equal(economy.clubShop.roles.rich, roleNamed(guild, '💰 Bogacz').id);
  assert.equal((await getActivitySettings(guild.id)).enabled, true);
  assert.equal((await getChatSettings(guild.id)).channelId, c.chat.id);
  assert.equal((await getSelfRolePanels(guild.id)).length, 2);
  const welcome = await getWelcomeConfig(client, guild.id);
  assert.deepEqual([welcome.welcomeEmbed.title, welcome.welcomeCard], ['Nowa osoba!!', true]);
  assert.deepEqual([economy.missions.enabled, economy.serverBoost.pack, economy.serverBoost.cashReward, leveling.clearOnLeave], [false, null, 0, false]);
  assert.equal((await getAnnouncer(guild.id)).length, 1);
  assert.deepEqual([r.booster.name, r.booster.hoist, r.booster.permissions.has(P.ChangeNickname), everyone.permissions.has(P.ChangeNickname)], ['🔮 Booster', true, true, false]);
  assert.ok(r.booster.position > roleNamed(guild, 'LVL 100 · Władca Klubu').position && r.supporter.position > r.booster.position);

  // Texts: no placeholder left, the announcement only as a draft for the staff.
  assert.equal(channelNamed(guild, '❓│faq').posts.length, 10);
  const texts = JSON.stringify([channelNamed(guild, '🎁│bonusy').sent, channelNamed(guild, '❓│faq').posts, channelNamed(guild, '🛡️│ekipa-chat').sent, c.tickets.sent]);
  assert.ok(!/\{\w+\}/.test(texts), texts.match(/\{\w+\}/)?.[0]);
  assert.equal(c.news.sent.length, 0);
  assert.ok(guild.onboarding.enabled && guild.onboarding.prompts.length === 4 && guild.onboarding.default_channel_ids.length >= 7);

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
  guild.refuseOnboarding = 'Onboarding wymaga 7 kanałów';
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

test('the update: money stays, deleted things stay deleted, renamed ones keep their name, everything is sorted', async () => {
  const { guild, c, r, people, makeRole, makeChannel } = pikczuClub();
  const zone = makeChannel({ name: 'Wspierający', type: ChannelType.GuildCategory });
  const higher = makeRole({ name: 'Wspierający+', extra: { managed: true, editable: false, position: 48, tags: { integrationId: '9' } } });
  // The chat was open to everyone, to a rank and to one person; the early films were kept from the lowest supporters.
  const vip = makeChannel({ name: '💎｜czat', parent: zone.id, permissionOverwrites: [
    { id: guild.id, allow: [P.ViewChannel] }, { id: r.useless.id, allow: [P.ViewChannel] }, { id: people.ola.id, type: 1, allow: [P.ViewChannel] },
    { id: r.supporter.id, allow: [P.ViewChannel, P.SendMessages, P.AddReactions] },
  ] });
  const early = makeChannel({ name: '🎥｜sneak-peek', parent: zone.id, permissionOverwrites: [{ id: guild.id, deny: [P.ViewChannel, P.SendMessages] }, { id: r.supporter.id, deny: [P.ViewChannel] }, { id: higher.id, allow: [P.ViewChannel] }] });
  const talk = makeChannel({ name: '📞｜Gierki', type: ChannelType.GuildVoice, parent: zone.id, permissionOverwrites: [{ id: r.supporter.id, deny: [P.ViewChannel] }, { id: higher.id, deny: [P.ViewChannel] }] });
  await run(() => rebuild.runRebuild(client, guild, { flags: 'el' }));
  await rebuild.startOg(client, guild);
  // What the version before left behind: own ranks of two people, a film ping, the fan art channel as fan art.
  const [wolfio, oski, films] = ['🐺 Wolfio', '⚡ Oski', 'Ping Filmy'].map((name) => makeRole({ name }));
  people.ola.roles.cache.set(oski.id, oski);
  people.ola.roles.cache.set(films.id, films);
  const { guildStore } = await import('../src/utils/featureKit.js');
  await guildStore('server-rebuild').update(guild.id, (data) => {
    Object.assign(data.roles, { wolfio: wolfio.id, oski: oski.id, pingFilms: films.id });
    data.channels.fanart = data.channels.featured;
    delete data.channels.featured;
  });
  // Posts and answers of that version: the FAQ with the old words, taught answers with commands that are gone, a role for bots.
  const edits = [];
  const faqThread = (name) => ({ name, ownerId: guild.client.user.id, setName: async (next) => { edits.push(next); }, fetchStarterMessage: async () => ({ content: 'stare', edit: async ({ content }) => { edits.push(content); } }) });
  const faq = channelNamed(guild, '❓│faq');
  faq.posts.length = 0;
  faq.threads.fetchActive = async () => ({ threads: new Collection([['1', faqThread('Jak zarabiać monety ❓')], ['2', faqThread('Kiedy nowy film ❓')]]) });
  faq.threads.fetchArchived = async () => ({ threads: new Collection() });
  await guildStore('server-rebuild').update(guild.id, (data) => { data.posts.faq = true; });
  await setResponders(guild.id, [
    { trigger: 'jak zarobić', mode: 'contains', responses: ['Weź `/daily`'] }, { trigger: 'ip serwera', mode: 'word', responses: ['Club SMP to prywatny serwer'] },
    { trigger: 'kto jest szefem', mode: 'contains', responses: ['Pikczu', 'Zobacz `/profil`'] }, { trigger: 'siema', mode: 'word', responses: ['no hej'] },
  ]);
  const forBots = makeRole({ name: 'BOT' });
  await updateWelcomeConfig(client, guild.id, { autoRoleBotRoleIds: [forBots.id] });
  // What the owner did since: deleted a channel and a rank, renamed a room, moved a channel away.
  const old = structuredClone((await rebuild.getRebuildState(guild.id)).channels);
  await channelNamed(guild, '💌│fanart').delete();
  await channelNamed(guild, '🎁│wrapped').delete();
  await roleNamed(guild, '💻 Developer').delete();
  guild.channels.cache.get(old.voice1).name = '🎧 Nora';
  guild.channels.cache.get(old.media).parentId = guild.channels.cache.get(old.economy).parentId;
  await setEconomyData(client, guild.id, people.ola.id, { ...(await getEconomyData(client, guild.id, people.ola.id)), wallet: 777 });

  const result = await run(() => runUpdate(client, guild));
  assert.deepEqual(result.warnings, ['rola ⚡ Oski: ma 1 osób, zostawiam']);
  assert.equal((await getEconomyData(client, guild.id, people.ola.id)).wallet, 777);
  assert.ok(!guild.roles.cache.has(wolfio.id) && !guild.roles.cache.has(films.id) && guild.roles.cache.has(oski.id));
  assert.ok(!channelNamed(guild, '🎁│wrapped') && !roleNamed(guild, '💻 Developer'));
  assert.equal(guild.channels.cache.get(old.voice1).name, '🎧 Nora');
  assert.equal(parentName(guild, guild.channels.cache.get(old.media)), '💬 SPOŁECZNOŚĆ');
  assert.equal(guild.channels.cache.get(old.fanart).name, '🏆│wyróżnione', 'the old channel with its pictures');
  assert.ok(channelNamed(guild, '💌│fanart') && channelNamed(guild, '💌│fanart').id !== old.fanart);
  // The zone: boosters, supporters and the club, nobody else.
  const club = (await rebuild.getRebuildState(guild.id)).roles.club;
  const entry = (channel, id) => channel.permissionOverwrites.cache.get(id);
  for (const channel of [zone, vip, early, talk]) {
    assert.ok(entry(channel, guild.id).deny.has(P.ViewChannel) && !entry(channel, guild.id).allow.has(P.ViewChannel), channel.name);
    for (const id of [higher.id, club, ...(channel === early ? [] : [r.booster.id, r.supporter.id])]) assert.ok(entry(channel, id).allow.has(P.ViewChannel) && !entry(channel, id).deny.has(P.ViewChannel), `${channel.name} ${id}`);
    const others = [...channel.permissionOverwrites.cache.keys()].filter((id) => ![guild.id, r.booster.id, r.supporter.id, higher.id, club, r.owner.id, guild.members.me.id].includes(id));
    assert.deepEqual(others, [], channel.name);
  }
  assert.ok(entry(vip, r.booster.id).allow.has([P.SendMessages, P.AddReactions]), 'boosters get what the supporters have');
  assert.ok(entry(early, r.supporter.id).deny.has(P.ViewChannel) && !entry(early, r.supporter.id).allow.has(P.ViewChannel), 'a limit set by hand stays');
  assert.ok(entry(early, guild.id).deny.has(P.SendMessages) && entry(early, club).allow.has(P.SendMessages) && !entry(early, r.booster.id), 'the early films stay for the higher ranks');
  assert.ok(entry(talk, r.booster.id).allow.has(P.Connect) && entry(talk, guild.id).deny.has(P.Connect));
  assert.deepEqual((await run(() => closeZone(client, guild))).removed, [], 'nothing left to shut out');

  assert.deepEqual([edits.length, edits[0].includes('z pingiem dla wszystkich') || edits.some((text) => text.includes('z pingiem dla wszystkich')), edits.includes('Jak zarabiać klub coinsy ❓'), faq.posts.length], [3, true, true, 8]);
  const answers = Object.fromEntries((await getTagData(guild.id, { fresh: true })).responders.map((entry) => [entry.trigger, entry.responses]));
  assert.ok(answers['jak zarobić'][0].includes('/collect') && !('ip serwera' in answers));
  assert.deepEqual([answers['kto jest szefem'], answers.siema], [['Pikczu'], ['no hej']]);

  const order = [...guild.channels.cache.values()].filter((channel) => channel.type === ChannelType.GuildCategory).sort((a, b) => a.rawPosition - b.rawPosition).map((channel) => channel.name);
  assert.deepEqual(order.slice(0, 6), ['📊 STATYSTYKI', '📋 WAŻNE', '👑 NASZA TRÓJKA', '❓ POMOC', '💬 SPOŁECZNOŚĆ', '💰 EKONOMIA']);
  assert.equal(order.at(-1), '🛡️ EKIPA');
  const inside = (name) => [...guild.channels.cache.values()].filter((channel) => parentName(guild, channel) === name).sort((a, b) => a.rawPosition - b.rawPosition).map((channel) => channel.name);
  assert.deepEqual(inside('📋 WAŻNE').slice(0, 4), ['👋│powitalnia', '📋│regulamin', '📣│ogłoszenia', '📊│ankiety']);
  assert.equal(inside('📋 WAŻNE').at(-1), '🍏 | clubsmp', 'what is not in the plan goes last');
  // A second update has nothing to do.
  const count = guild.channels.cache.size;
  assert.deepEqual((await run(() => runUpdate(client, guild))).warnings, ['rola ⚡ Oski: ma 1 osób, zostawiam']);
  assert.equal(guild.channels.cache.size, count);

  // Only the economy starts again: levels stay, and the snapshot holds what was there.
  const { saveUserLevelData, getUserLevelData } = await import('../src/services/leveling/leveling.js');
  await saveUserLevelData(client, guild.id, people.ola.id, { ...(await getUserLevelData(client, guild.id, people.ola.id)), level: 7 });
  const again = await resetEconomy(client, guild);
  assert.ok(again.accounts >= 1);
  const fresh = await getEconomyData(client, guild.id, people.ola.id);
  assert.notEqual(fresh.wallet, 777);
  assert.equal((await getUserLevelData(client, guild.id, people.ola.id)).level, 7);
  assert.match((await import('node:zlib')).gunzipSync(fs.readFileSync(path.join(process.env.DATA_DIR, 'przebudowa', again.snapshot.replace('serwer-', 'dane-')))).toString(), /"wallet":777/);

  // Clean-up: only what is not in the plan, with the messages written down first.
  const left = await listLeftovers(client, guild);
  assert.deepEqual(left.channels.map((entry) => entry.name).sort(), ['losowe', 'nicki', '📜 | regulamin', '🍏 | clubsmp', '🧻 | stary-kanał'].sort());
  assert.ok(left.roles.some((entry) => entry.name === 'fan kebaba' && entry.members === 1));
  assert.ok(left.roles.every((entry) => entry.name !== 'BOT' || entry.inUse), 'the role every bot gets is in use');
  await assert.rejects(cleanUp(client, guild, { channels: [c.chat.id] }), /nie są na liście/);
  assert.ok(guild.channels.cache.has(c.chat.id));
  c.clubsmp.messages.fetch = async ({ before }) => (before ? new Collection() : new Collection([['1', { createdTimestamp: 1, author: { tag: 'pikczu' }, content: 'ip serwera', attachments: new Collection() }]]));
  const smp = left.categories.find((entry) => entry.name === 'Club SMP');
  const done = await cleanUp(client, guild, { channels: [c.clubsmp.id, c.smpRules.id], categories: [smp.id], roles: [r.useless.id] });
  assert.deepEqual([done.deleted.channels.length, done.deleted.categories, done.deleted.roles, done.warnings], [2, ['Club SMP'], ['fan kebaba'], []]);
  assert.ok(!guild.channels.cache.has(c.clubsmp.id) && guild.channels.cache.has(c.old.id));
  const { gunzipSync } = await import('node:zlib');
  assert.match(gunzipSync(fs.readFileSync(path.join(process.env.DATA_DIR, 'przebudowa', done.messages))).toString(), /ip serwera/);
  // A channel the Community settings name: the setting moves to the staff chat first, then the channel goes.
  const notices = makeChannel({ name: 'stare-pv' });
  const really = notices.delete;
  notices.delete = async () => { if (guild.publicUpdatesChannelId === notices.id) throw new Error('Cannot delete a channel required for community servers'); return really(); };
  guild.publicUpdatesChannelId = notices.id;
  guild.edit = async ({ publicUpdatesChannel }) => { guild.publicUpdatesChannelId = publicUpdatesChannel; };
  assert.deepEqual((await cleanUp(client, guild, { channels: [notices.id] })).warnings, []);
  assert.equal(guild.publicUpdatesChannelId, channelNamed(guild, '🛡️│ekipa-chat').id);
  // No copy of the messages, no deleting.
  c.old.messages.fetch = async () => { throw new Error('Missing Access'); };
  const refused = await cleanUp(client, guild, { channels: [c.old.id] });
  assert.deepEqual([refused.deleted.channels, refused.warnings.length], [[], 1]);
  assert.ok(guild.channels.cache.has(c.old.id));
});

test('a saved look: an update only adds what is new, a rebuild is off, the undo brings back this look and leaves the money', async () => {
  const { guild, c, r, people } = pikczuClub();
  await run(() => rebuild.runRebuild(client, guild, { flags: 'el' }));
  await rebuild.startOg(client, guild);
  // The staff channels are new to a server from before them; the owner changed names, order and rights, and deleted things.
  const staffKeys = ['duties', 'planNights', 'planEvents', 'tasks', 'cases', 'absences', 'staffVoice'];
  const { guildStore } = await import('../src/utils/featureKit.js');
  const first = (await rebuild.getRebuildState(guild.id)).channels;
  for (const key of staffKeys) guild.channels.cache.delete(first[key]);
  await guildStore('server-rebuild').update(guild.id, (data) => { for (const key of staffKeys) delete data.channels[key]; data.posts.staff = {}; });
  await channelNamed(guild, '🎁│wrapped').delete();
  await roleNamed(guild, '💻 Developer').delete();
  const og = roleNamed(guild, '🍏 OG');
  og.name = 'OG';
  const chat = guild.channels.cache.get(first.chat);
  chat.name = 'rozmowy';
  chat.parentId = guild.channels.cache.get(first.economy).parentId;
  const staffChat = guild.channels.cache.get(first.staffChat);
  staffChat.permissionOverwrites.set([{ id: guild.id, deny: [P.ViewChannel] }, { id: r.useless.id, allow: [P.ViewChannel] }]);

  const saved = await run(() => acceptLook(client, guild));
  assert.deepEqual([saved.warnings, saved.gone], [[], { channels: ['wrapped'], roles: ['developer'] }]);
  await assert.rejects(rebuild.runRebuild(client, guild, { flags: '' }), /saved the look/);
  assert.deepEqual(await listLeftovers(client, guild), { channels: [], categories: [], roles: [] });
  await setEconomyData(client, guild.id, people.ola.id, { ...(await getEconomyData(client, guild.id, people.ola.id)), wallet: 555 });

  const { added, warnings } = await run(() => runUpdate(client, guild));
  assert.deepEqual(warnings, []);
  assert.deepEqual(added, ['📌│kto-za-co', '🌙│plan-gamenights', '⭐│plan-eventów', '📝│zadania', '🚨│sprawy', '🏖️│nieobecności', '🔒 Narada ekipy']);
  assert.deepEqual([og.name, chat.name, parentName(guild, chat)], ['OG', 'rozmowy', '💰 EKONOMIA'], 'nothing of the owner is touched');
  assert.ok(!channelNamed(guild, '🎁│wrapped') && !roleNamed(guild, '💻 Developer'));
  const { channels, roles } = await rebuild.getRebuildState(guild.id);
  const entry = (key, id) => guild.channels.cache.get(channels[key]).permissionOverwrites.cache.get(id);
  for (const key of staffKeys) {
    assert.ok(entry(key, guild.id).deny.has(P.ViewChannel) && entry(key, r.useless.id).allow.has(P.ViewChannel) && entry(key, guild.members.me.id), `${key}: whoever sees the staff chat`);
    assert.equal(Boolean(entry(key, roles.host)), key.startsWith('plan'), `${key}: the hosts of the game nights see the plans only`);
  }
  const inside = [...guild.channels.cache.values()].filter((channel) => channel.parentId === staffChat.parentId && channel.type === ChannelType.GuildText).sort((a, b) => a.rawPosition - b.rawPosition).map((channel) => channel.name);
  assert.deepEqual(inside.slice(0, 3), ['🛡️│ekipa-chat', '📌│kto-za-co', '🌙│plan-gamenights']);
  assert.match(JSON.stringify(guild.channels.cache.get(channels.planNights).sent[0].embeds[0]), new RegExp(`<#${channels.gamenights}>`));
  assert.deepEqual((await run(() => runUpdate(client, guild))).added, [], 'once');
  // Old words on #faq: the post that is there gets the new ones, a deleted one does not come back.
  const faq = channelNamed(guild, '❓│faq');
  const words = [];
  faq.posts.length = 0;
  faq.threads.fetchActive = async () => ({ threads: new Collection([['1', { name: 'Jak zarabiać klub coinsy ❓', ownerId: guild.client.user.id, fetchStarterMessage: async () => ({ content: 'przepisz kod', edit: async ({ content }) => { words.push(content); } }) }]]) });
  faq.threads.fetchArchived = async () => ({ threads: new Collection() });
  await guildStore('server-rebuild').update(guild.id, (data) => { data.posts.faq = 1; });
  assert.deepEqual((await run(() => runUpdate(client, guild))).warnings, []);
  assert.ok(words.length === 1 && words[0].includes('/work') && !/kod/i.test(words[0]) && faq.posts.length === 0);

  // The undo now means "as I saved it": a changed name and a deleted channel come back, the money stays.
  chat.name = 'zepsute';
  await guild.channels.cache.get(first.media).delete();
  const { snapshot } = await rebuild.getRebuildState(guild.id);
  assert.deepEqual((await run(() => rebuild.undoRebuild(client, guild, snapshot, { look: true }))).warnings, []);
  assert.equal(chat.name, 'rozmowy');
  assert.ok(channelNamed(guild, '📺│media') && channelNamed(guild, '📌│kto-za-co'));
  assert.equal((await rebuild.getRebuildState(guild.id)).channels.media, channelNamed(guild, '📺│media').id);
  assert.equal((await getEconomyData(client, guild.id, people.ola.id)).wallet, 555);
  assert.equal((await rebuild.getRebuildState(guild.id)).status, 'done');
  await releaseLook(guild);
  assert.ok(!(await rebuild.getRebuildState(guild.id)).accepted && c.old);
});

test('the role list: raw numbers that are too low are numbered again by moving one role first', async () => {
  const { guild, r } = pikczuClub();
  const top = { position: 500, rawPosition: 12, comparePositionTo: () => 1 };
  guild.members.me.roles.highest = top;
  const real = guild.roles.setPositions;
  const calls = [];
  guild.roles.setPositions = async (list) => { calls.push(list.length); top.rawPosition = 500; return real(list); };
  const { warnings } = await run(() => rebuild.runRebuild(client, guild, { flags: '' }));
  assert.deepEqual(warnings, []);
  assert.equal(calls[0], 1);
  assert.ok(calls[1] > 40 && r.admin.position > roleNamed(guild, 'LVL 100 · Władca Klubu').position);
});

test('the role list: too little room under the bot is said in words, nothing is half moved', async () => {
  const { guild, r } = pikczuClub();
  guild.members.me.roles.highest = { position: 12, comparePositionTo: () => 1 };
  const before = r.admin.position;
  const { warnings } = await run(() => rebuild.runRebuild(client, guild, { flags: '' }));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Przeciągnij rolę bota/);
  assert.equal(r.admin.position, before);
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
