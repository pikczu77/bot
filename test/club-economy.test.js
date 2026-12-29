// 2026-12-29: the economy messages from the owner's film: /work with a code, /saldo, /topka, /lotto, /crypto, /shop, /kolor,
// the GIF archive, the trap, the welcome card, the newest member and the richest rank.
import './helpers/env.js';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { Collection, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { mockChannel, mockGuild, mockInteraction, mockMember, mockRole, mockUser, replyText, snowflake } from './helpers/mock.js';
import { initializeDatabase } from '../src/utils/database.js';
import { getEconomyData, setEconomyData } from '../src/utils/economy.js';
import { runWithTraceContext } from '../src/utils/logger.js';
import { runWithLocale } from '../src/i18n/index.js';
import { updateEconomySettings } from '../src/services/economySettings.js';
import { xpBoostFactor } from '../src/services/boosts.js';
import { tickActivity, updateActivitySettings } from '../src/services/activity.js';
import { accountView, historyView, richestView } from '../src/services/club/account.js';
import { SHOP, buyItem, runClubShop, setNickColor, shopView } from '../src/services/club/clubShop.js';
import { FEE_PERCENT, clearCryptoCache, cryptoView, source, trade } from '../src/services/club/crypto.js';
import { describeGif, download, handleGifMessage, updateGifs } from '../src/services/club/gifs.js';
import { toggleHidden } from '../src/services/club/history.js';
import { PRIZES, buyTicket, drawLotto, getLotto, lottoView, matches, nextDraw, runLotto, updateLotto } from '../src/services/club/lotto.js';
import { getTrap, handleTrapMessage, updateTrap } from '../src/services/club/trap.js';
import { WORK_TAX_PERCENT, askForCode, codeOf, finishWork } from '../src/services/club/workCode.js';
import { buildGreetingMessage } from '../src/utils/welcome.js';
import work from '../src/commands/Economy/work.js';

const client = { guilds: { cache: new Collection() }, users: { fetch: async () => null, cache: new Collection() }, commands: new Collection() };
before(async () => { client.db = (await initializeDatabase()).db; });
const pl = (fn) => runWithLocale('pl', fn);
const NOON = Date.UTC(2026, 11, 30, 11, 0, 0); // 12:00 in Warsaw
const HOUR = 3_600_000;
const text = (view) => (view.embeds ?? []).map((embed) => JSON.stringify(embed.toJSON())).join('\n');

async function town(name) {
  const guild = mockGuild(client, name);
  await updateEconomySettings(guild.id, (data) => { Object.assign(data, { workCode: true, currency: { symbol: 'monet 🪙', position: 'right', separator: ' ' } }); data.commands.work = { min: 200, max: 200, cooldownMinutes: 60 }; });
  const person = async (nick, wallet = 0, extra = {}) => {
    const member = mockMember(guild, mockUser(nick));
    member.client = client;
    await setEconomyData(client, guild.id, member.id, { ...(await getEconomyData(client, guild.id, member.id)), wallet, ...extra });
    return member;
  };
  const walletOf = async (member) => (await getEconomyData(client, guild.id, member.id)).wallet;
  return { guild, person, walletOf };
}

test('/work: a code to retype, the tax, the break; a wrong code can be typed again', async () => {
  const { guild, person, walletOf } = await town('Praca');
  const ola = await person('ola');
  const interaction = mockInteraction({ client, guild, channel: mockChannel(guild, 'ekonomia'), member: ola, commandName: 'work' });
  await pl(() => work.execute(interaction, {}, client));
  assert.match(replyText(interaction), /Przepisz kod/);
  const { code } = codeOf(guild.id, ola.id);
  const finish = (typed) => pl(() => finishWork({ client, guildId: guild.id, user: ola.user, typed }));
  await assert.rejects(finish('ZZZZZ'), /Zły kod/);
  const done = await finish(` ${[...code.toLowerCase()].join(' ')} `);
  const tax = Math.floor(200 * WORK_TAX_PERCENT / 100);
  assert.deepEqual([done.earned, done.tax, await walletOf(ola)], [200, tax, 200 - tax]);
  for (const part of ['Praca ukończona!', 'Kod przepisany poprawnie', 'Wypłata', 'Podatek', 'Na rękę', 'Nowe saldo', '184 monet 🪙']) assert.ok(text(done).includes(part), part);
  await assert.rejects(finish(code), /wygasł/, 'one code, one pay');
  await assert.rejects(pl(() => askForCode({ client, guildId: guild.id, user: ola.user })), /Odpocznij/);
});

test('/saldo and /topka: the look from the film, private access, history of changes', async () => {
  const { guild, person } = await town('Konta');
  const ola = await person('ola', 34_064);
  const jan = await person('jan', 27_456, { bank: 50_000 });
  const view = await pl(() => accountView({ client, guildId: guild.id, viewer: ola.user, target: ola.user }));
  for (const part of ['KONTO BANKOWE KLUBU', 'Portfel CRYPTO', 'Portfel STOCK', 'Majątek netto + inwestycje', '34 064 monet 🪙']) assert.ok(text(view).includes(part), part);
  assert.equal(view.components[0].components[1].data.label, 'Dostęp: Publiczne');
  await toggleHidden(guild.id, ola.id);
  await assert.rejects(pl(() => accountView({ client, guildId: guild.id, viewer: jan.user, target: ola.user })), /dostęp prywatny/);
  assert.equal((await pl(() => accountView({ client, guildId: guild.id, viewer: ola.user, target: ola.user }))).components[0].components[1].data.label, 'Dostęp: Prywatne');

  const cash = await pl(() => richestView({ client, guildId: guild.id, viewer: ola.user }));
  assert.ok(cash.embeds[0].data.description.startsWith(`**1.** <@${ola.id}> - 34 064 monet 🪙`));
  assert.equal(cash.embeds[0].data.footer.text, 'Ranking oparty o gotówkę w portfelu');
  const total = await pl(() => richestView({ client, guildId: guild.id, viewer: ola.user, by: 'total' }));
  assert.ok(total.embeds[0].data.description.startsWith(`**1.** <@${jan.id}>`));

  await runWithTraceContext({ traceId: 'x', command: 'kod:1' }, async () => {
    const data = await getEconomyData(client, guild.id, ola.id);
    await setEconomyData(client, guild.id, ola.id, { ...data, wallet: data.wallet + 184 });
  });
  assert.match((await pl(() => historyView(guild.id, ola.user))).embeds[0].data.description, /^🟢 \+184 monet 🪙 · \/work/);
});

test('LOTTO: tickets, limits, digits on their place, one draw a day at 18:00', async () => {
  const { guild, person, walletOf } = await town('Lotto');
  const channel = mockChannel(guild, 'ekonomia');
  const ola = await person('ola', 1_050);
  const jan = await person('jan', 500);
  const buy = (member, code) => pl(() => buyTicket({ client, guildId: guild.id, userId: member.id, code }));
  assert.equal(matches('332448', '332441'), 5);
  assert.equal(matches('123456', '654321'), 0);
  assert.equal(await buy(ola, '332448'), 1);
  await assert.rejects(buy(ola, '332448'), /już masz/);
  await assert.rejects(buy(ola, '12a456'), /6 cyfr/);
  for (let index = 0; index < 9; index += 1) await buy(ola, `00000${index}`);
  await assert.rejects(buy(ola, '111111'), /Masz już 10/);
  await buy(jan, '999999');
  assert.equal(await walletOf(ola), 50);
  assert.match(text(await pl(() => lottoView(guild.id, NOON))), /332448|losy: \*\*10\*\*/);
  assert.equal(nextDraw(NOON), Date.UTC(2026, 11, 30, 17, 0, 0));
  assert.equal(nextDraw(NOON + 7 * HOUR), Date.UTC(2026, 11, 31, 17, 0, 0));

  await runLotto({ guilds: { cache: new Collection([[guild.id, guild]]) }, db: client.db }, NOON + 8 * HOUR);
  assert.equal(channel.sent.length, 0, 'no channel picked, no draw');
  await updateLotto(guild.id, (data) => { data.channelId = channel.id; });
  const only = { ...client, guilds: { cache: new Collection([[guild.id, guild]]) } };
  await runLotto(only, NOON);
  assert.equal(channel.sent.length, 0, 'not before 18:00');
  const { winners } = await pl(() => drawLotto(client, guild, { now: NOON + 6 * HOUR, code: '332441' }));
  assert.deepEqual(winners.map((winner) => [winner.userId, winner.prize, winner.best]), [[ola.id, PRIZES[5], 5]]);
  assert.equal(await walletOf(ola), 50 + PRIZES[5]);
  assert.match(text(channel.sent[0]), /WYGRANY KOD.*3 3 2 4 4 1/);
  await runLotto(only, NOON + 7 * HOUR);
  assert.equal(channel.sent.length, 1, 'once a day');
  assert.deepEqual((await getLotto(guild.id)).tickets, {});
});

test('/crypto: real prices or no trade, 1% fee on a sale, no money out of nothing', async () => {
  const { guild, person, walletOf } = await town('Krypto');
  const ola = await person('ola', 1_000);
  clearCryptoCache();
  source.get = async (path) => {
    if (path.startsWith('/simple/price')) return { bitcoin: { usd: 50_000, pln: 200_000 }, litecoin: { usd: 42.3, pln: 174.71 } };
    if (path.includes('/market_chart')) return { prices: Array.from({ length: 30 }, (_, index) => [NOON - (30 - index) * 6 * HOUR, 42 + Math.sin(index)]) };
    return { tickers: [{ base: 'LTC', target: 'USDT', last: 42.35, market: { name: 'Binance' } }, { base: 'LTC', target: 'EUR', last: 40, market: { name: 'Kraken' } }] };
  };
  const run = (action, value) => pl(() => trade({ client, guildId: guild.id, userId: ola.id, action, coinId: 'LTC', text: value }));
  await assert.rejects(run('kup', '5000'), /tylko 1 000/);
  await assert.rejects(run('kup', '-5'), /za ile klub coinsów/);
  await assert.rejects(run('sprzedaj', '50'), /Nie masz LTC/);
  assert.match(await run('kup', 'wszystko'), /Kupiono/);
  assert.equal(await walletOf(ola), 0);
  const view = await pl(() => cryptoView({ client, guildId: guild.id, user: ola.user, coinId: 'LTC' }));
  for (const part of ['Litecoin (LTC)', '174,71 PLN', 'Binance (LTC/USDT) - $42.35', 'Sprzedaż: 1% prowizji']) assert.ok(text(view).includes(part), part);
  assert.ok(!text(view).includes('Kraken'));
  assert.equal(view.files[0].attachment.subarray(1, 4).toString(), 'PNG');
  await assert.rejects(run('sprzedaj', '150'), /od 1 do 100/);
  await run('sprzedaj', '100');
  const back = await walletOf(ola);
  assert.ok(back <= 1_000 - 1_000 * FEE_PERCENT / 100 && back >= 985, String(back));
  assert.deepEqual((await getEconomyData(client, guild.id, ola.id)).crypto, {});
  clearCryptoCache();
  source.get = async () => { throw new Error('429'); };
  await assert.rejects(run('kup', '100'), /Nie udało się pobrać kursów/);
  assert.equal(await walletOf(ola), back);
});

test('/shop: typed confirmation, stock, time, longer time for the same thing, the piece comes back', async () => {
  const { guild, person, walletOf } = await town('Sklep');
  const rich = mockRole(guild, 'Bogacz');
  const active = mockRole(guild, 'Aktywny', { position: 30 });
  await updateEconomySettings(guild.id, (data) => { data.clubShop = { roles: { rich: rich.id }, colorBelow: active.id }; });
  const ola = await person('ola', 60_000);
  const poor = await person('jan', 10);
  const buy = (member, itemId, word = 'Kupuję', now = NOON) => pl(() => buyItem({ client, guild, member, itemId, word, now }));
  const shelf = async () => text(await pl(() => shopView(guild)));
  assert.ok((await shelf()).includes('80 szt.') && !(await shelf()).includes('Doradca'), 'a rank without its role is not sold');
  await assert.rejects(buy(ola, 'rich', 'nie'), /anulowany/);
  await assert.rejects(buy(poor, 'rich'), /tyle nie masz/);
  assert.ok(!poor.roles.cache.has(rich.id) && (await shelf()).includes('80 szt.'));
  const first = await buy(ola, 'rich', 'kupuje');
  assert.ok(ola.roles.cache.has(rich.id) && (await shelf()).includes('79 szt.'));
  const longer = await buy(ola, 'rich');
  assert.equal(longer.until - first.until, 14 * 24 * HOUR);
  assert.ok((await shelf()).includes('79 szt.'), 'longer time takes no second piece');
  assert.equal(await walletOf(ola), 60_000 - 2 * SHOP.find((item) => item.id === 'rich').price);

  await buy(ola, 'xp', 'Kupuję', Date.now());
  assert.equal(await xpBoostFactor(client, guild.id, ola.id), 1.5);

  const role = { id: snowflake(), hexColor: '#2ecc71', editable: true, delete: async () => { guild.roles.cache.delete(role.id); }, edit: async (look) => Object.assign(role, look) };
  let made = 0;
  guild.roles.create = async (look) => { made += 1; Object.assign(role, look); guild.roles.cache.set(role.id, role); return role; };
  const colour = (hex) => pl(() => setNickColor({ guild, member: ola, hex, now: NOON }));
  await assert.rejects(colour('#2ecc71'), /Najpierw kup/);
  await buy(ola, 'kolor');
  await assert.rejects(colour('zielony'), /HEX/);
  await colour('2ecc71');
  await colour('#ff0000');
  assert.deepEqual([made, role.colors.primaryColor], [1, '#ff0000']);

  const only = { guilds: { cache: new Collection([[guild.id, guild]]) } };
  await runClubShop(only, NOON + 29 * 24 * HOUR);
  assert.ok(!ola.roles.cache.has(rich.id) && guild.roles.cache.has(role.id));
  assert.ok((await shelf()).includes('80 szt.'));
  await runClubShop(only, NOON + 31 * 24 * HOUR);
  assert.ok(!guild.roles.cache.has(role.id), 'the own colour role is deleted at the end');
});

test('GIF archive: put up again by the bot, words only from the sender, foreign addresses never fetched', async () => {
  const { guild, person } = await town('Gify');
  const channel = mockChannel(guild, 'gify');
  channel.messages.fetch = async () => null;
  const ola = await person('ola');
  await updateGifs(guild.id, (data) => { data.channelId = channel.id; });
  const fetched = [];
  download.get = async (url) => { fetched.push(url); return Buffer.from('GIF89a'); };
  const message = (extra) => { const one = { id: snowflake(), guild, channel, channelId: channel.id, author: ola.user, member: ola, content: '', attachments: new Collection(), embeds: [], deleted: false, delete: async () => { one.deleted = true; }, ...extra }; return one; };
  const good = message({ attachments: new Collection([['1', { contentType: 'image/gif', url: 'https://cdn.discordapp.com/attachments/1/2/kot.gif', name: 'kot tańczy.gif' }]]) });
  assert.equal(await handleGifMessage(good), true);
  assert.ok(good.deleted);
  const [post] = channel.sent;
  assert.match(text(post), new RegExp(`Wysłane przez:\\*\\* <@${ola.id}>`));
  const bad = message({ embeds: [{ image: { proxyURL: 'https://evil.example/discordapp.com/x.gif' } }] });
  await handleGifMessage(bad);
  assert.equal(fetched.length, 1);
  assert.ok(bad.deleted);
  const words = await describeGif({ guildId: guild.id, message: { id: post.id, attachments: new Collection(), embeds: [] }, userId: ola.id, text: 'kot *tańczy*', tags: 'kot, taniec #kot' });
  assert.match(text(words), /Opis:\*\* kot tańczy.*#kot #taniec #kot/);
  await assert.rejects(describeGif({ guildId: guild.id, message: { id: post.id }, userId: 'ktos', text: 'x', tags: '' }), /tylko osoba/);
  assert.equal(await handleGifMessage(message({ channelId: 'inny' })), false);
});

test('the trap kicks a stranger once and never the staff', async () => {
  const { guild, person } = await town('Pułapka');
  const channel = mockChannel(guild, 'nie-pisz-tutaj');
  const calls = [];
  guild.members.ban = async (id) => { calls.push(['ban', id]); };
  guild.members.unban = async (id) => { calls.push(['unban', id]); };
  const spam = await person('spam');
  const mod = mockMember(guild, mockUser('mod'), { permissions: [PermissionFlagsBits.ManageMessages] });
  const write = (member, target = channel) => handleTrapMessage({ guild, member, channel: target, channelId: target.id, delete: async () => {} });
  assert.equal(await write(spam), false, 'no trap set');
  await updateTrap(guild.id, (data) => { data.channelId = channel.id; });
  assert.equal(await write(mod), true);
  assert.equal(await write(spam, mockChannel(guild, 'chat')), false);
  assert.equal(calls.length, 0);
  assert.equal(await write(spam), true);
  assert.deepEqual(calls, [['ban', spam.id], ['unban', spam.id]]);
  assert.equal((await getTrap(guild.id)).caught, 1);
});

test('welcome card, newest member and the richest rank', async () => {
  const { guild, person } = await town('Powitanie');
  const ola = await person('ola', 500);
  const card = pl(() => buildGreetingMessage('welcome', { welcomeStyle: 'embed', welcomeCard: true, welcomeMessage: 'Hej {user}!!! Witamy!', welcomeEmbed: { title: 'Nowa osoba!!' } }, { user: ola.user, guild, member: ola }));
  const embed = card.embeds[0].toJSON();
  assert.deepEqual([embed.title, embed.footer.text, embed.fields ?? []], ['Nowa osoba!!', 'Jesteś 321. członkiem!', []]);
  assert.ok(embed.thumbnail.url);

  const newest = mockChannel(guild, 'zielony', { setName: async (name) => { newest.name = name; } });
  const role = mockRole(guild, 'Najbogatszy');
  const jan = await person('jan', 900);
  jan.joinedTimestamp = Date.now();
  await updateActivitySettings(guild.id, (data) => { Object.assign(data, { enabled: true, newestChannelId: newest.id, richRoleId: role.id }); });
  await pl(() => tickActivity(client, guild, NOON));
  assert.equal(newest.name, '🌱 Zielony: jan');
  assert.ok(jan.roles.cache.has(role.id) && !ola.roles.cache.has(role.id));
  await setEconomyData(client, guild.id, ola.id, { ...(await getEconomyData(client, guild.id, ola.id)), wallet: 5_000 });
  await pl(() => tickActivity(client, guild, NOON + HOUR));
  assert.ok(jan.roles.cache.has(role.id), 'once a day');
  await pl(() => tickActivity(client, guild, NOON + 24 * HOUR));
  assert.ok(ola.roles.cache.has(role.id) && !jan.roles.cache.has(role.id));
});
