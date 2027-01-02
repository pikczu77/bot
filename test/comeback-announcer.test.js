// 2026-12-29: who comes back finds their roles (services/memberMemory.js), announcements by the bot (services/announcer.js),
// the booster perks, the coin, films with @everyone and the commands that are gone.
import './helpers/env.js';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { Collection, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { mockChannel, mockGuild, mockMember, mockRole, mockUser } from './helpers/mock.js';
import { initializeDatabase } from '../src/utils/database.js';
import { getEconomyData } from '../src/utils/economy.js';
import { runWithLocale } from '../src/i18n/index.js';
import { RETIRED_COMMANDS, isRetired, mentionsRetired } from '../src/config/commands/clubEconomy.js';
import { loadCommands } from '../src/handlers/loaders/commandLoader.js';
import { getEconomySettings, money, moneyPlain, updateEconomySettings } from '../src/services/economySettings.js';
import { getMemory, rememberMember, restoreMember, updateMemory } from '../src/services/memberMemory.js';
import { getAnnouncer, nextTime, runAnnouncer, saveAnnouncer } from '../src/services/announcer.js';
import { buildNotification } from '../src/services/notifications/youtube.js';
import { progressOptions, recordProgress } from '../src/services/progress.js';
import { boostInfoMessage } from '../src/services/serverBoost.js';
import { setNickColor, runClubShop } from '../src/services/club/clubShop.js';
import { placeColorRoles } from '../src/services/club/colorRoles.js';
import { saveTempRole } from '../src/services/club/tempRoles.js';
import { clubWork } from '../src/services/club/clubWork.js';
import { evenMoney } from '../src/services/casino.js';

const client = { guilds: { cache: new Collection() }, users: { fetch: async () => null, cache: new Collection() }, commands: new Collection() };
before(async () => { client.db = (await initializeDatabase()).db; });
const pl = (fn) => runWithLocale('pl', fn);
const NOON = Date.UTC(2026, 11, 30, 11, 0, 0); // 12:00 in Warsaw
const HOUR = 3_600_000;
const role = (guild, name, permissions = [], extra = {}) => mockRole(guild, name, { permissions: new PermissionsBitField(permissions), ...extra });
const holds = (member) => { member.roles.add = async (ids) => { for (const id of [].concat(ids)) member.roles.cache.set(id, member.guild.roles.cache.get(id)); }; return member; };

test('who leaves or is banned gets roles and nick back; staff rights and ranks with a time do not come back', async () => {
  const guild = mockGuild(client, 'Powroty');
  const staff = mockChannel(guild, 'ekipa');
  const level = role(guild, 'LVL 10');
  const mod = role(guild, 'Moderator', [PermissionFlagsBits.BanMembers]);
  const rich = role(guild, 'Bogacz');
  const booster = role(guild, 'Booster', [], { managed: true });
  const gone = role(guild, 'Usunięta');
  await updateEconomySettings(guild.id, (data) => { data.clubShop.roles = { rich: rich.id }; });
  await updateMemory(guild.id, (data) => { data.staffChannelId = staff.id; });
  const ola = mockMember(guild, mockUser('ola'), { roles: [level, mod, rich, booster, gone] });
  ola.nickname = 'Olka';
  assert.equal(await rememberMember(ola), true);
  assert.deepEqual((await getMemory(guild.id)).members[ola.id].roles.sort(), [level.id, mod.id, rich.id, gone.id].sort());
  guild.roles.cache.delete(gone.id);

  const back = holds(mockMember(guild, ola.user));
  let nick = null;
  back.setNickname = async (name) => { nick = name; };
  const result = await restoreMember(back);
  assert.deepEqual([result.roles, result.staff, nick], [[level.id], [mod.id], 'Olka']);
  assert.ok(!back.roles.cache.has(mod.id));
  assert.match(staff.sent[0].content, /Moderator/);
  assert.equal(await restoreMember(back), null, 'once');
  assert.equal(await restoreMember(mockMember(guild, mockUser('nowy'))), null);
});

test('announcements: the time, the next text, pings only from the setting, once and never twice', async () => {
  const guild = mockGuild(client, 'Ogłoszenia');
  const news = mockChannel(guild, 'ogłoszenia');
  const only = { guilds: { cache: new Collection([[guild.id, guild]]) } };
  const base = { name: 'Klubiś', enabled: true, channelId: news.id, ping: 'none', everyDays: 2, day: null, hour: 17, color: '#2ecc71', deleteOld: false, texts: [{ title: 'A', text: 'pierwszy @everyone' }, { title: 'B', text: 'drugi' }] };
  assert.equal(nextTime(base, NOON), Date.UTC(2026, 11, 30, 16));
  assert.equal(nextTime(base, NOON + 6 * HOUR), Date.UTC(2027, 0, 1, 16));
  assert.equal(nextTime({ everyDays: 0, day: '2027-01-02', hour: 9 }, NOON), Date.UTC(2027, 0, 2, 8));
  assert.equal(nextTime({ everyDays: 0, day: '2026-12-01', hour: 9 }, NOON), null, 'a day that is over never fires');

  await saveAnnouncer(guild.id, [{ id: 'a', ...base }, { id: 'b', ...base, everyDays: 0, day: '2026-12-30', hour: 13, ping: 'everyone', texts: [{ title: '', text: 'raz' }] }], NOON);
  await runAnnouncer(only, NOON);
  assert.equal(news.sent.length, 0);
  await runAnnouncer(only, NOON + HOUR);
  await runAnnouncer(only, NOON + HOUR + 60_000);
  assert.deepEqual(news.sent.map((message) => [message.content, message.allowedMentions.parse]), [['@everyone', ['everyone']]]);
  await runAnnouncer(only, NOON + 5 * HOUR);
  await runAnnouncer(only, NOON + 6 * HOUR);
  assert.deepEqual(news.sent.slice(1).map((message) => [message.embeds[0].data.title, message.content, message.allowedMentions.parse]), [['A', undefined, []]]);
  await runAnnouncer(only, NOON + 53 * HOUR);
  assert.equal(news.sent.at(-1).embeds[0].data.title, 'B');
  const [first, once] = await getAnnouncer(guild.id);
  assert.deepEqual([first.next, once.enabled], [0, false]);
  // Saving other words in the panel does not move the clock.
  const saved = await saveAnnouncer(guild.id, [{ ...first, texts: [{ title: 'C', text: 'c' }] }], NOON + 54 * HOUR);
  assert.equal(saved[0].nextAt, first.nextAt);
});

test('an announcement never sends people to a channel that is gone', async () => {
  const guild = mockGuild(client, 'Usunięte kanały');
  const news = mockChannel(guild, 'ogłoszenia');
  const chat = mockChannel(guild, 'chat');
  const { guildStore } = await import('../src/utils/featureKit.js');
  await guildStore('server-rebuild').update(guild.id, (data) => { data.channels = { chat: chat.id, filmIdeas: '999999999999999999' }; });
  const only = { guilds: { cache: new Collection([[guild.id, guild]]) } };
  const text = (words) => ({ title: '', text: words });
  const entry = { id: 'a', name: 'x', enabled: true, channelId: news.id, ping: 'none', everyDays: 1, day: null, hour: 17, color: '#2ecc71', deleteOld: false };
  await saveAnnouncer(guild.id, [{ ...entry, texts: [text('Pomysły na {filmIdeas}'), text('Team na {team}'), text('Pisz na {chat}, a {nawias} zostaje'), text('stary <#999999999999999999>')] }], NOON);
  await runAnnouncer(only, NOON + 5 * HOUR);
  await runAnnouncer(only, NOON + 29 * HOUR);
  assert.deepEqual(news.sent.map((message) => message.embeds[0].data.description), Array(2).fill(`Pisz na <#${chat.id}>, a {nawias} zostaje`));
  await saveAnnouncer(guild.id, [{ ...entry, texts: [text('Pomysły na {filmIdeas}')] }], NOON + 30 * HOUR);
  await runAnnouncer(only, NOON + 80 * HOUR);
  assert.equal(news.sent.length, 2, 'nothing left to say');
});

test('kto za co: a click signs in, a second one out, leaving the server clears it', async () => {
  const { default: button } = await import('../src/interactions/buttons/core/duties.js');
  const { getDuties, leaveDuties, postDuties } = await import('../src/services/duties.js');
  const guild = mockGuild(client, 'Dyżury');
  const channel = mockChannel(guild, 'kto-za-co');
  await postDuties(guild, channel.id);
  assert.equal(channel.sent.length, 1);
  assert.equal(channel.sent[0].components.flatMap((row) => row.components).length, 8);
  let shown = null;
  const click = (userId, id) => button.execute({ guildId: guild.id, user: { id: userId }, update: async (payload) => { shown = payload; } }, client, [id]);
  await click('11', 'gamenights');
  await click('22', 'gamenights');
  assert.match(shown.embeds[0].data.description, /GameNights\*\* · prowadzi wieczory gier\n<@11>, <@22>/);
  assert.deepEqual(shown.allowedMentions, { parse: [] });
  await click('11', 'gamenights');
  assert.deepEqual((await getDuties(guild.id)).people.gamenights, ['22']);
  shown = null;
  await click('11', 'nieznane');
  assert.equal(shown, null);
  assert.equal(await leaveDuties(guild, '22'), true);
  assert.deepEqual((await getDuties(guild.id)).people.gamenights, []);
  assert.equal(await leaveDuties(guild, '22'), false);
});

test('boosters: 1.3x pay, the own colour while they boost, the message in the words of the film', async () => {
  const guild = mockGuild(client, 'Boosty');
  const booster = role(guild, 'Booster');
  await updateEconomySettings(guild.id, (data) => {
    data.workCode = true;
    data.currency = { symbol: 'klub coinsów <:klubcoin:123456789012345678>', forms: ['klub coins', 'klub coinsy', 'klub coinsów'], position: 'right', separator: ' ' };
    data.commands.work = { min: 200, max: 200, cooldownMinutes: 60 };
    data.income.earnings = [{ roleId: booster.id, percent: 130 }];
    data.clubShop.colorRoles = [booster.id];
  });
  const skurcz = holds(mockMember(guild, mockUser('skurcz'), { roles: [booster] }));
  const done = await pl(() => clubWork({ client, guildId: guild.id, user: skurcz.user, member: skurcz }));
  assert.equal(done.earned, 260);
  assert.equal((await getEconomyData(client, guild.id, skurcz.id)).wallet, 260 - done.tax);

  const own = { id: '900000000000000001', editable: true, delete: async () => { guild.roles.cache.delete(own.id); } };
  guild.roles.create = async (look) => { Object.assign(own, look); guild.roles.cache.set(own.id, own); return own; };
  assert.equal((await setNickColor({ guild, member: skurcz, hex: '#ff00ff' })).until, null);
  const only = { guilds: { cache: new Collection([[guild.id, guild]]) } };
  await runClubShop(only);
  assert.ok(guild.roles.cache.has(own.id));
  skurcz.roles.cache.delete(booster.id);
  await runClubShop(only);
  assert.ok(!guild.roles.cache.has(own.id), 'the boost ended');

  const settings = await getEconomySettings(guild.id);
  const text = pl(() => boostInfoMessage(guild, settings)).embeds[0].data;
  assert.equal(text.title, '🔮 Bonusy za bycie Boosterem');
  for (const part of ['Priorytetowa kolejka', 'Możliwość zmiany nicku', '(1.3x)', '400 klub coinsów']) assert.ok(text.description.includes(part), part);
  assert.equal(evenMoney(settings), 2);

  assert.deepEqual([1, 2, 5, 12, 22, 25].map((count) => moneyPlain(guild.id, count)), ['1 klub coins', '2 klub coinsy', '5 klub coinsów', '12 klub coinsów', '22 klub coinsy', '25 klub coinsów']);
  assert.match(money(guild.id, 34_064), /^34 064 klub coinsy <:klubcoin:\d+>$/);
});

test('the economy from the film: no missions, badges or packs; the old commands are not on Discord', async () => {
  progressOptions.enabled = true;
  const userData = { wallet: 0 };
  const result = recordProgress(userData, { work: 1000 }, { settings: { workCode: true } });
  progressOptions.enabled = false;
  assert.deepEqual([result, userData.wallet, userData.missions, userData.stats.work], [{ missions: [], bonuses: [], achievements: [] }, 0, undefined, 1000]);

  const loaded = { commands: new Collection(), guilds: { cache: new Collection() } };
  await loadCommands(loaded);
  assert.deepEqual([...RETIRED_COMMANDS].filter((name) => !loaded.commands.has(name)), [], 'every name on the list is a real command');
  for (const name of ['work', 'collect', 'autocollect', 'saldo', 'topka', 'shop', 'lotto', 'crypto', 'roulette', 'blackjack', 'coinflip', 'pay', 'wyzwanie', 'gielda', 'kolor']) assert.ok(loaded.commands.has(name) && !isRetired(name), name);
  assert.ok(mentionsRetired('Idź do `/paczka` po karty') && !mentionsRetired('Idź do `/work`') && !mentionsRetired('https://pikczu.pl/bank'));
});

test('a film pings everyone when the setting says so, and only then', async () => {
  const feed = { id: 'UCx', name: 'Pikczu', roleId: '55', message: '{role} {title} {url}' };
  const video = { id: 'abc', title: 'Film @everyone', url: 'https://youtu.be/abc' };
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 404 });
  try {
    const all = await buildNotification(feed, video, {}, '55');
    assert.ok(all.content.startsWith('@everyone'));
    assert.deepEqual(all.allowedMentions, { parse: ['everyone'] });
    const one = await buildNotification(feed, video, {}, '99');
    assert.ok(one.content.startsWith('<@&55>'));
    assert.deepEqual(one.allowedMentions, { roles: ['55'], parse: [] });
  } finally {
    globalThis.fetch = real;
  }
});

test('nick colours stand above every rank that is not staff, and nobody gets above the staff with them', async () => {
  const guild = mockGuild(client, 'Kolory');
  const names = [['Klub', 9], ['Admin', 8, 'BanMembers'], ['Helper', 7, 'ModerateMembers'], ['YouTuber', 6], ['Booster', 5], ['Aktywny', 4], ['Ola kolor', 3], ['Hela kolor', 2], ['Szef kolor', 1]];
  const r = {};
  for (const [name, position, right] of names) r[name] = mockRole(guild, name, { position, permissions: new PermissionsBitField(right ? [PermissionFlagsBits[right]] : []), managed: name === 'Booster', editable: name !== 'Booster' });
  guild.members.me.roles.highest = { id: '1', position: 30, comparePositionTo: () => 1 };
  const calls = [];
  guild.roles.setPositions = async (list) => { calls.push(list); for (const { role: id, position } of list) guild.roles.cache.get(id).position = position; };
  const ola = mockMember(guild, mockUser('ola'), { roles: [r.Booster, r.Aktywny, r['Ola kolor']] });
  const hela = mockMember(guild, mockUser('hela'), { roles: [r.Helper, r['Hela kolor']] });
  const boss = mockMember(guild, mockUser('szef'), { roles: [r.Klub, r['Szef kolor']] });
  for (const [member, name] of [[ola, 'Ola kolor'], [hela, 'Hela kolor'], [boss, 'Szef kolor']]) await saveTempRole(guild.id, { userId: member.id, item: 'kolor', roleId: r[name].id, own: true, until: Date.now() + 1e9 });
  const list = () => [...guild.roles.cache.values()].filter((one) => one.id !== guild.id).sort((a, b) => b.position - a.position).map((one) => one.name);

  assert.equal(await placeColorRoles(guild), true);
  assert.deepEqual(list(), ['Szef kolor', 'Klub', 'Admin', 'Hela kolor', 'Helper', 'Ola kolor', 'YouTuber', 'Booster', 'Aktywny']);
  assert.ok(calls.flat().every(({ position }) => position < 30));
  assert.equal(await placeColorRoles(guild), false, 'nothing to move, nothing sent');
  assert.equal(calls.length, 1);

  // A rank moved up later: fixed by the check of every minute.
  r.Booster.position = 50 / 10 + 0.5;
  r['Ola kolor'].position = 0.5;
  await updateEconomySettings(guild.id, (data) => { data.clubShop.colorRoles = [r.Booster.id]; });
  await runClubShop({ guilds: { cache: new Collection([[guild.id, guild]]) } });
  assert.ok(list().indexOf('Ola kolor') < list().indexOf('Booster'));

  // A refusal is not repeated every minute.
  r['Ola kolor'].position = 0.5;
  let refused = 0;
  guild.roles.setPositions = async () => { refused += 1; throw new Error('Missing Permissions'); };
  const now = Date.now();
  assert.equal(await placeColorRoles(guild, now), false);
  assert.equal(await placeColorRoles(guild, now + 60_000), false);
  assert.equal(refused, 1);
});
