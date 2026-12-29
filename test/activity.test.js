// 2026-12-29: /aktywni with the prizes of the week, /wyzwanie and /zbierz.
import './helpers/env.js';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { Collection } from 'discord.js';
import { mockChannel, mockGuild, mockInteraction, mockMember, mockRole, mockUser, replyText } from './helpers/mock.js';
import { initializeDatabase } from '../src/utils/database.js';
import { getEconomyData } from '../src/utils/economy.js';
import { runWithLocale } from '../src/i18n/index.js';
import { boostUntil } from '../src/services/boosts.js';
import { updateEconomySettings } from '../src/services/economySettings.js';
import { GAP_MS, PRIZES, getActivity, noteMessage, ranking, tickActivity, updateActivitySettings, weekRanking } from '../src/services/activity.js';
import { CHALLENGE_MS, CHALLENGES, challengeEmbed, currentChallenge, noteChallengeMessage, openChallenge } from '../src/services/challenge.js';
import { autoUsers, collectIncome, runAutoCollect, toggleAutoCollect } from '../src/services/roleIncome.js';
import { userError } from '../src/utils/featureKit.js';
import featureMessages from '../src/events/featureMessages.js';
import aktywni from '../src/commands/Leveling/aktywni.js';
import wyzwanie from '../src/commands/Economy/wyzwanie.js';
import collectCommand from '../src/commands/Economy/collect.js';

const client = { guilds: { cache: new Collection() }, users: { fetch: async () => null, cache: new Collection() }, commands: new Collection() };
before(async () => { client.db = (await initializeDatabase()).db; });

const inPolish = (fn) => runWithLocale('pl', fn);
// Wednesday 2026-12-30 12:00 in Warsaw; the week began on Monday the 28th.
const NOON = Date.UTC(2026, 11, 30, 11, 0, 0);
const HOUR = 3_600_000;
let words = 0;
const say = (guild, channel, member, extra = {}) => ({
  guild, channel, channelId: channel.id, client, author: member.user, member, content: `wiadomość numer ${words += 1}`, attachments: new Collection(), mentions: {}, replies: [],
  reply(payload) { this.replies.push(payload); return Promise.resolve({}); }, ...extra,
});

test('a message counts once in a while, with words, without repeats, not on skipped channels', async () => {
  const guild = mockGuild(client, 'Aktywni 1');
  const chat = mockChannel(guild, 'chat');
  const commands = mockChannel(guild, 'komendy');
  const ola = mockMember(guild, mockUser('ola'));
  await updateActivitySettings(guild.id, (data) => { Object.assign(data, { enabled: true, skipChannels: [commands.id] }); });
  assert.equal(await noteMessage(say(guild, chat, ola, { content: 'siema wszystkim' }), NOON), true);
  assert.equal(await noteMessage(say(guild, chat, ola), NOON + GAP_MS - 1), false, 'too soon');
  assert.equal(await noteMessage(say(guild, chat, ola, { content: 'Siema wszystkim' }), NOON + GAP_MS), false, 'the same text');
  assert.equal(await noteMessage(say(guild, chat, ola, { content: '<:xd:123456789012345678> 12' }), NOON + GAP_MS), false, 'no words');
  assert.equal(await noteMessage(say(guild, commands, ola), NOON + GAP_MS), false, 'a skipped channel');
  assert.equal(await noteMessage(say(guild, chat, ola), NOON + GAP_MS), true);
  assert.deepEqual(await weekRanking(guild.id, NOON + GAP_MS), [{ userId: ola.id, points: 6 }]);
});

test('ranking adds days, best first', () => {
  const days = { '2026-12-27': { a: 100 }, '2026-12-28': { a: 3, b: 9 }, '2026-12-29': { a: 3 } };
  assert.deepEqual(ranking(days, '2026-12-28'), [{ userId: 'b', points: 9 }, { userId: 'a', points: 6 }]);
  assert.deepEqual(ranking(days, '2026-12-21', '2026-12-28'), [{ userId: 'a', points: 100 }]);
});

test('Monday 18:00: three winners, once, the owner and bots left out, the role moves on', async () => {
  const guild = mockGuild(client, 'Aktywni 2');
  const events = mockChannel(guild, 'eventy');
  const king = mockChannel(guild, 'krol', { setName: async (name) => { king.name = name; } });
  const chat = mockChannel(guild, 'chat');
  const role = mockRole(guild, 'Aktywny Tygodnia');
  const people = ['szef', 'ola', 'jan', 'ewa', 'iga'].map((name) => mockMember(guild, mockUser(name)));
  const [boss, ola, jan, ewa, iga] = people;
  guild.ownerId = boss.id;
  iga.roles.cache.set(role.id, role);
  await updateActivitySettings(guild.id, (data) => { Object.assign(data, { enabled: true, channelId: events.id, roleId: role.id, kingChannelId: king.id }); });
  await inPolish(() => tickActivity(client, guild, NOON)); // the first tick only marks the week
  const { guildStore } = await import('../src/utils/featureKit.js');
  await guildStore('activity').update(guild.id, (data) => { data.winners = [iga.id]; });
  for (const [count, person] of [[9, boss], [7, ola], [5, jan], [3, ewa], [1, iga]]) {
    for (let index = 0; index < count; index += 1) await noteMessage(say(guild, chat, person), NOON + index * GAP_MS);
  }
  await inPolish(() => tickActivity(client, guild, NOON + HOUR));
  assert.equal(king.name, 'krol', 'nobody was active the day before');
  await inPolish(() => tickActivity(client, guild, NOON + 24 * HOUR));
  assert.equal(king.name, '🔥 Król dnia: szef');

  const monday = Date.UTC(2027, 0, 4, 16, 59, 0); // 17:59 in Warsaw
  assert.equal(await inPolish(() => tickActivity(client, guild, monday)), null);
  assert.equal(events.sent.length, 0);
  const winners = await inPolish(() => tickActivity(client, guild, monday + 60_000));
  assert.deepEqual(winners.map(({ userId }) => userId), [ola.id, jan.id, ewa.id]);
  assert.equal(events.sent.length, 1);
  assert.match(events.sent[0].embeds[0].data.description, /21/);
  assert.ok(ola.roles.cache.has(role.id) && !iga.roles.cache.has(role.id));
  const account = await getEconomyData(client, guild.id, ola.id);
  assert.ok(account.wallet >= PRIZES[0] && boostUntil(account, 'xp', monday + 60_000) > 0);
  assert.equal(await inPolish(() => tickActivity(client, guild, monday + 120_000)), null, 'paid once');
  assert.equal((await getActivity(guild.id)).prizeWeek, '2027-01-04');
});

test('/aktywni shows the week and the own place; off = a clear message', async () => {
  const guild = mockGuild(client, 'Aktywni 3');
  const chat = mockChannel(guild, 'chat');
  const ola = mockMember(guild, mockUser('ola'));
  const ask = async () => { const interaction = mockInteraction({ client, guild, channel: chat, member: ola, commandName: 'aktywni' }); await inPolish(() => aktywni.execute(interaction, {}, client)); return replyText(interaction); };
  await assert.rejects(ask(), /wyłączony/);
  await updateActivitySettings(guild.id, (data) => { data.enabled = true; });
  await noteMessage(say(guild, chat, ola));
  assert.match(await ask(), /miejsce \*\*1\*\*, \*\*3\*\* pkt/);
});

test('/wyzwanie: goal, prize once, a break, another kind next time, lost after an hour', async () => {
  const guild = mockGuild(client, 'Wyzwania');
  const chat = mockChannel(guild, 'chat');
  const ola = mockMember(guild, mockUser('ola'));
  const jan = mockMember(guild, mockUser('jan'));
  const open = (now, random = () => 0) => inPolish(() => openChallenge({ guildId: guild.id, userId: ola.id, userError, now, random }));
  const { entry, fresh } = await open(NOON);
  assert.deepEqual([entry.kind, fresh], ['messages', true]);
  assert.equal((await open(NOON + 1000)).fresh, false, 'the same one, not a new one');
  assert.match(inPolish(() => challengeEmbed(guild.id, entry)).data.description, /Napisz \*\*25\*\*/);
  const wallet = (await getEconomyData(client, guild.id, ola.id)).wallet;
  let won = null;
  for (let index = 0; index < entry.goal + 3; index += 1) {
    const message = say(guild, chat, ola);
    const result = await inPolish(() => noteChallengeMessage(message, NOON + index * 60_000));
    if (result) { assert.equal(won, null, 'one prize'); won = result; assert.equal(message.replies.length, 1); }
  }
  assert.equal((await getEconomyData(client, guild.id, ola.id)).wallet, wallet + won.paid);
  await assert.rejects(open(NOON + HOUR), /Następne wyzwanie/);

  const later = NOON + 6 * HOUR;
  const next = (await open(later)).entry;
  assert.equal(next.kind, 'replies');
  const reply = (target) => say(guild, chat, ola, { reference: { messageId: '1' }, mentions: { repliedUser: target } });
  await noteChallengeMessage(say(guild, chat, ola), later + 1000);
  await noteChallengeMessage(reply(ola.user), later + 2000);
  assert.equal(next.done, 0, 'only replies to other people');
  await noteChallengeMessage(reply(jan.user), later + 3000);
  assert.equal(next.done, 1);
  await noteChallengeMessage(reply(jan.user), later + CHALLENGE_MS);
  assert.equal((await currentChallenge(guild.id, ola.id, later + CHALLENGE_MS)).state, 'lost');
  assert.ok(CHALLENGES.every((challenge) => challenge.goal > 0 && challenge.reward > 0));
  const interaction = mockInteraction({ client, guild, channel: chat, member: jan, commandName: 'wyzwanie' });
  await inPolish(() => wyzwanie.execute(interaction, {}, client));
  assert.match(replyText(interaction), /Nowe wyzwanie/);
});

test('commands do not count, a chat message reaches the challenge through the event', async () => {
  const guild = mockGuild(client, 'Zdarzenie');
  const chat = mockChannel(guild, 'chat');
  const ola = mockMember(guild, mockUser('ola'));
  await updateActivitySettings(guild.id, (data) => { data.enabled = true; });
  const { entry } = await inPolish(() => openChallenge({ guildId: guild.id, userId: ola.id, userError, random: () => 0 }));
  await featureMessages.execute(say(guild, chat, ola, { content: '!work teraz', type: 0 }), client);
  assert.equal(entry.done, 0);
  await featureMessages.execute(say(guild, chat, ola, { content: 'co tam u was słychać', type: 0 }), client);
  assert.equal(entry.done, 1);
});

test('/collect: the best role pays once a day, bonus roles add percent; /autocollect needs its rank', async () => {
  const guild = mockGuild(client, 'Zbieranie');
  const chat = mockChannel(guild, 'ekonomia');
  const [level, og, business] = ['LVL 10', 'OG', 'Biznesmen'].map((name) => mockRole(guild, name));
  const ola = mockMember(guild, mockUser('ola'), { roles: [level, og] });
  const jan = mockMember(guild, mockUser('jan'));
  const collect = (member, now) => inPolish(() => collectIncome({ client, guild, member, now }));
  await assert.rejects(collect(ola, NOON), /nie jest jeszcze ustawiony/);
  await updateEconomySettings(guild.id, (data) => { data.income = { roles: [{ roleId: og.id, amount: 60 }, { roleId: level.id, amount: 100 }], bonuses: [{ roleId: og.id, percent: 10 }], autoRoleId: business.id }; });
  const first = await collect(ola, NOON);
  assert.deepEqual([first.role.id, first.base, first.percent, first.total], [level.id, 100, 10, 110]);
  await assert.rejects(collect(ola, NOON + 23 * HOUR), /już odebrany/);
  assert.equal((await collect(ola, NOON + 24 * HOUR)).total, 110);
  await assert.rejects(collect(jan, NOON), /Żadna z Twoich ról/);

  await assert.rejects(toggleAutoCollect(guild, ola), /Automat jest dla rangi/);
  ola.roles.cache.set(business.id, business);
  assert.equal(await toggleAutoCollect(guild, ola), true);
  const before = (await getEconomyData(client, guild.id, ola.id)).wallet;
  const only = { ...client, guilds: { cache: new Collection([[guild.id, guild]]) } };
  await inPolish(() => runAutoCollect(only, NOON + 48 * HOUR));
  assert.equal((await getEconomyData(client, guild.id, ola.id)).wallet, before + 110);
  ola.roles.cache.delete(business.id);
  await inPolish(() => runAutoCollect(only, NOON + 72 * HOUR));
  assert.deepEqual(await autoUsers(guild.id), [], 'without the rank it is off');

  jan.roles.cache.set(og.id, og);
  const interaction = mockInteraction({ client, guild, channel: chat, member: jan, commandName: 'collect' });
  await inPolish(() => collectCommand.execute(interaction, {}, client));
  assert.match(replyText(interaction), /Dochód pasywny odebrany/);
});

test('a level-up on the picked level channel carries a picture; on the chat it is text only', async () => {
  const { addXp } = await import('../src/services/leveling/xpSystem.js');
  const { getLevelingConfig, saveLevelingConfig } = await import('../src/services/leveling/leveling.js');
  const guild = mockGuild(client, 'Poziomy');
  const chat = mockChannel(guild, 'chat');
  const levels = mockChannel(guild, 'poziomy');
  const ola = mockMember(guild, mockUser('ola'));
  ola.displayAvatarURL = () => null;
  const config = { ...(await getLevelingConfig(client, guild.id)), enabled: true, announceLevelUp: true };
  await saveLevelingConfig(client, guild.id, { ...config, levelUpChannel: levels.id });
  await inPolish(() => addXp(client, guild, ola, 60, { channel: chat }));
  assert.equal(levels.sent.length, 1);
  assert.equal(levels.sent[0].files[0].attachment.subarray(1, 4).toString(), 'PNG');
  await saveLevelingConfig(client, guild.id, { ...config, levelUpChannel: null });
  await inPolish(() => addXp(client, guild, ola, 200, { channel: chat }));
  assert.deepEqual(chat.sent[0].files, []);
});
