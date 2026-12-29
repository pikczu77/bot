// serverBlueprint.js — how the server looks after `/bot przebuduj` (services/serverRebuild.js).
//
// 2026-12-29, owner: "Przerób wszystkie kanały, wszystkie role, zrób w ogóle cały reset Discorda, ekonomii ...
// Wszystkim, którzy są na Discordzie teraz, daj rangę OG". Modelled on the server the owner showed in a film
// (Wyspa xDeusha: few categories, ping roles, perks for levels, a passive income from ranks, activity events).
//
// This is content, not code: names, texts and numbers in Polish, like config/klubisReplies.js.
// `aliases` find the channel or role that already does this job, so its history and members stay. They are
// compared folded (no emoji, no Polish letters, lower case); a trailing * means "begins with".

import { ChannelType } from 'discord.js';

const { GuildText, GuildAnnouncement, GuildForum, GuildVoice } = ChannelType;

// ---------- permissions ----------

/** What every member can do anywhere. Pictures, links and polls come with a level (see LEVEL_ROLES). */
export const EVERYONE_PERMISSIONS = Object.freeze([
  'ViewChannel', 'ReadMessageHistory', 'SendMessages', 'SendMessagesInThreads', 'AddReactions', 'UseExternalEmojis',
  'UseExternalStickers', 'UseApplicationCommands', 'ChangeNickname', 'CreateInstantInvite', 'Connect', 'Speak', 'Stream', 'UseVAD',
]);

const HELPER = ['ModerateMembers', 'ManageMessages', 'ManageThreads', 'AttachFiles', 'EmbedLinks'];
const MODERATOR = [...HELPER, 'KickMembers', 'BanMembers', 'ManageNicknames', 'ViewAuditLog', 'MoveMembers', 'MuteMembers', 'DeafenMembers'];
// No Administrator on purpose: a stolen admin account cannot delete the server or hand out roles above its own.
const ADMIN = [...MODERATOR, 'ManageChannels', 'ManageRoles', 'ManageEvents', 'ManageWebhooks', 'ManageGuildExpressions', 'MentionEveryone'];
const PICTURES = ['AttachFiles'];
const LINKS = ['AttachFiles', 'EmbedLinks', 'SendPolls'];

// ---------- roles, from the top of the list down ----------

export const LEVEL_ROLES = Object.freeze([
  { level: 100, title: 'Władca Klubu', color: '#ff2e63', income: 500 },
  { level: 75, title: 'Król Klubu', color: '#ff6b3d', income: 400 },
  { level: 50, title: 'Legenda', color: '#ffb020', income: 320 },
  { level: 40, title: 'Strażnik Klubu', color: '#e056fd', income: 260 },
  { level: 30, title: 'Pogromca Smoka', color: '#9b6bff', income: 210 },
  { level: 25, title: 'Elita', color: '#6c8cff', income: 170 },
  { level: 20, title: 'Netherytowy', color: '#4aa8ff', income: 130 },
  { level: 15, title: 'Weteran', color: '#22c7e8', income: 100 },
  { level: 10, title: 'Stały Bywalec', color: '#2fd6c3', income: 75 },
  { level: 5, title: 'Swojak', color: '#57d977', income: 50 },
  { level: 3, title: 'Świeżak', color: '#a7dd8a', income: 30 },
  { level: 1, title: 'Zielony', color: '#c8e6a0', income: 15 },
]);

/** The three people of the club: each has a rank, an own channel, an own voice room and a ping. */
export const CREATORS = Object.freeze([
  { key: 'owner', id: 'pikczu', name: 'Pikczu', emoji: '👑', color: '#2ecc40', aliases: ['pikczu club', 'pikczu'], topic: 'Strefa Pikcza: filmy, kulisy i to, co wpadnie do głowy 👑' },
  { key: 'wolfio', id: 'wolfio', name: 'Wolfio', emoji: '🐺', color: '#8ea2b8', aliases: ['wolfio'], topic: 'Strefa Wolfia: filmy, kulisy i to, co wpadnie do głowy 🐺' },
  { key: 'oski', id: 'oski', name: 'Oski', emoji: '⚡', color: '#ffd23f', aliases: ['oski'], topic: 'Strefa Oskiego: filmy, kulisy i to, co wpadnie do głowy ⚡' },
]);
export const CREATOR_KEYS = CREATORS.map((creator) => creator.key);

export const ROLES = Object.freeze([
  ...CREATORS.map((creator) => ({ key: creator.key, name: `${creator.emoji} ${creator.name}`, aliases: creator.aliases, color: creator.color, hoist: true, permissions: LINKS })),
  { key: 'admin', name: '🛡️ Admin', aliases: ['admin', 'administrator', 'administracja'], color: '#ff4d4d', hoist: true, permissions: ADMIN, staff: true },
  { key: 'moderator', name: '⚔️ Moderator', aliases: ['moderator', 'mod', 'moderacja'], color: '#3fa7ff', hoist: true, permissions: MODERATOR, staff: true },
  { key: 'helper', name: '🤝 Helper', aliases: ['helper', 'pomocnik', 'support'], color: '#35d0ba', hoist: true, permissions: HELPER, staff: true },
  { key: 'trial', name: '🧪 Test Helper', aliases: ['test helper', 'trial helper', 'trial support'], color: '#8fe3d6', hoist: true, permissions: ['ModerateMembers', 'AttachFiles', 'EmbedLinks'], staff: true },
  { key: 'famous', name: '⭐ Sława', aliases: ['slawa'], color: '#ffe14d', hoist: true, permissions: LINKS },
  { key: 'creator', name: '🎬 YouTuber', aliases: ['media', 'tworca', 'tworcy', 'youtuber'], color: '#ff5c5c', hoist: true, permissions: LINKS },
  { key: 'streamer', name: '🟣 Streamer', aliases: ['streamer'], color: '#a970ff', hoist: true, permissions: LINKS },
  { key: 'developer', name: '💻 Developer', aliases: ['developer', 'programista'], color: '#5ad1ff', hoist: true, permissions: LINKS },
  { key: 'editor', name: '✂️ Montażysta', aliases: ['montazysta', 'grafik', 'montazysci'], color: '#ff9f6b', hoist: true, permissions: LINKS },
  { key: 'artist', name: '🎨 Artysta', aliases: ['artysta', 'artysci'], color: '#ffc53d', hoist: true, permissions: LINKS },
  { key: 'host', name: '🌙 GameNights Host', aliases: ['prowadzacy gamenight', 'gamenight host', 'gamenights host'], color: '#8f7bff', permissions: ['ManageEvents', 'AttachFiles', 'EmbedLinks'] },
  { key: 'winner', name: '🏆 Zwycięzca Eventu', aliases: ['zwyciezca eventu', 'zwyciezca eventu aktywnosci'], color: '#ffd700', hoist: true, permissions: LINKS },
  { key: 'active', name: '🔥 Aktywny Tygodnia', aliases: ['aktywny tygodnia'], color: '#ff7a1a', hoist: true, permissions: LINKS },
  { key: 'richest', name: '🤑 Najbogatszy', aliases: ['najbogatszy'], color: '#7ee787', hoist: true, permissions: LINKS },
  ...LEVEL_ROLES.map((entry) => ({
    key: `level${entry.level}`, name: `LVL ${entry.level} · ${entry.title}`, level: entry.level, aliases: [], color: entry.color, hoist: true,
    permissions: entry.level >= 10 ? LINKS : entry.level >= 5 ? PICTURES : [], income: entry.income,
  })),
  { key: 'og', name: '🍏 OG', aliases: ['og'], color: '#f5c542', permissions: PICTURES, income: 60, bonus: 10 },
  { key: 'rich', name: '💰 Bogacz', aliases: ['bogacz'], color: '#f0e06a', permissions: [], bonus: 20, shop: true },
  { key: 'advisor', name: '🧠 Doradca', aliases: ['doradca'], color: '#a8d8ff', permissions: [], bonus: 10, shop: true },
  { key: 'business', name: '💼 Biznesmen', aliases: ['biznesmen'], color: '#c8b48a', permissions: [], shop: true },
  { key: 'youtube', name: '▶️ Połączony z YouTube', aliases: ['polaczony z youtube'], color: '#ff8080', permissions: [] },
  { key: 'member', name: '👤 Klubowicz', aliases: ['czlowiek', 'klubowicz', 'ludzie', 'user', 'uzytkownik'], color: '#b9c0c9', hoist: true, permissions: [] },
  { key: 'boy', name: '♂️ Chłopak', aliases: ['chlopak', 'mezczyzna'], permissions: [] },
  { key: 'girl', name: '♀️ Dziewczyna', aliases: ['dziewczyna', 'kobieta'], permissions: [] },
  { key: 'unsaid', name: '🟪 Nie podaję', aliases: ['nie podaje', 'nieznana', 'nie chce podawac'], permissions: [] },
  { key: 'teen', name: '14-17', aliases: ['14 17'], permissions: [] },
  { key: 'adult', name: '18+', aliases: ['18'], permissions: [] },
  { key: 'pingNews', name: 'Ping Ogłoszenia', aliases: ['ping ogloszenia', 'powiadomienia ogloszenia'], permissions: [] },
  { key: 'pingFilms', name: 'Ping Filmy', aliases: ['ping filmy', 'ping film'], permissions: [] },
  { key: 'pingPolls', name: 'Ping Ankiety', aliases: ['ping ankiety'], permissions: [] },
  { key: 'pingStuff', name: 'Ping Materiały', aliases: ['ping materialy'], permissions: [] },
  { key: 'pingGiveaway', name: 'Ping Giveaway', aliases: ['ping giveaway'], permissions: [] },
  { key: 'pingGames', name: 'Ping GameNights', aliases: ['ping gamenights', 'ping gamenight'], permissions: [] },
  { key: 'pingEvents', name: 'Ping Eventy', aliases: ['ping eventy', 'dodatkowy ping'], permissions: [] },
  { key: 'pingDead', name: 'Ping Dead Chat', aliases: ['ping dead chat', 'dead chat', 'deadchat', 'martwy czat'], permissions: [] },
  { key: 'ping_owner', name: 'Ping Pikczu', aliases: ['ping pikczu'], permissions: [] },
  { key: 'ping_wolfio', name: 'Ping Wolfio', aliases: ['ping wolfio'], permissions: [] },
  { key: 'ping_oski', name: 'Ping Oski', aliases: ['ping oski'], permissions: [] },
  { key: 'gameMinecraft', name: '⛏️ Minecraft', aliases: ['minecraft'], permissions: [] },
  { key: 'gameRoblox', name: '🧱 Roblox', aliases: ['roblox'], permissions: [] },
  { key: 'gameFortnite', name: '🔫 Fortnite', aliases: ['fortnite'], permissions: [] },
  { key: 'gameOther', name: '🎮 Inne gry', aliases: ['inne gry', 'gry'], permissions: [] },
]);

export const BOOSTER_INCOME = 500;
/** Paying members of the YouTube channel (a role Discord manages). */
export const SUPPORTER_INCOME = 600;
export const STAFF_KEYS = ROLES.filter((role) => role.staff).map((role) => role.key);

/** The coin of the server and the pay of /work, like on the film. */
export const CURRENCY = Object.freeze({ symbol: 'monet 🪙', position: 'right', separator: ' ' });
export const WORK = Object.freeze({ min: 70, max: 300, cooldownMinutes: 60 });

// ---------- channels ----------
// access: read  = everyone reads, only the staff and the bot write
//         talk  = everyone writes (pictures from level 5, links from level 10)
//         open  = like talk, and everyone may add pictures and links
//         events = like read, and the GameNight hosts write and ping there
//         zone:<role>, room:<role> = a channel to write / a voice room only for that person; everyone sees it
//         trap = closed for everyone until the owner opens it (services/club/trap.js)
//         staff = only the staff sees it, admin = only admins
//         keep  = permissions stay as they are (channels a bot module opens and closes)

export const CATEGORIES = Object.freeze([
  {
    key: 'stats', name: '📊 STATYSTYKI', aliases: ['statystyki'],
    channels: [
      { key: 'counter', name: '👥 Ludzie: …', type: GuildVoice, aliases: ['ludzie*', 'licznik*', 'czlonkowie*'], access: 'counter', keepName: true },
      { key: 'newest', name: '🌱 Zielony: —', type: GuildVoice, aliases: ['zielony*'], access: 'counter', keepName: true },
      { key: 'king', name: '🔥 Król dnia: —', type: GuildVoice, aliases: ['krol dnia*'], access: 'counter', keepName: true },
    ],
  },
  {
    key: 'start', name: '📋 WAŻNE', aliases: ['wazne', 'start', 'informacje'],
    channels: [
      { key: 'welcome', name: '👋│powitalnia', type: GuildText, aliases: ['powitalnia', 'witamy', 'powitania', 'lobby'], access: 'read', topic: 'Powiadomienia o nowych członkach 👋' },
      { key: 'rules', name: '📋│regulamin', type: GuildText, aliases: ['regulamin', 'zasady'], access: 'read', topic: 'Przeczytaj, zanim zaczniesz pisać 📋' },
      { key: 'news', name: '📣│ogłoszenia', type: GuildAnnouncement, aliases: ['ogloszenia'], access: 'read', topic: 'Najważniejsze info od Pikcza 📣' },
      { key: 'polls', name: '📊│ankiety', type: GuildText, aliases: ['ankiety', 'ankieta'], access: 'read', topic: 'Super ważne ankiety 📊' },
      { key: 'stuff', name: '📁│materiały', type: GuildText, aliases: ['materialy', 'pliki'], access: 'read', topic: 'Materiały używane w filmach i nie tylko 📁' },
      { key: 'films', name: '🎬│filmy', type: GuildAnnouncement, aliases: ['filmy', 'nowe filmy', 'film'], access: 'read', topic: 'Nowe filmy, shorty i streamy 🎬' },
      { key: 'events', name: '⭐│eventy', type: GuildText, aliases: ['eventy', 'event'], access: 'events', topic: 'Eventy i wyniki Aktywnych Tygodnia ⭐' },
      { key: 'gamenights', name: '🌙│gamenights', type: GuildAnnouncement, aliases: ['gamenights', 'gamenight'], access: 'events', topic: 'Ogłoszenia o GameNightach 🌙' },
      { key: 'giveaway', name: '🎉│giveaway', type: GuildText, aliases: ['giveaway', 'giveaways', 'konkursy'], access: 'read', topic: 'Darmowe konkursy 🎉' },
      { key: 'perks', name: '🎁│bonusy', type: GuildText, aliases: ['bonusy', 'nagrody'], access: 'read', topic: 'Co dostajesz za poziomy, OG i boosty 🎁' },
      { key: 'roles', name: '📌│role', type: GuildText, aliases: ['role', 'rangi', 'wybierz role'], access: 'read', topic: 'Wybierz pingi i swoje gry 📌' },
      { key: 'smp', name: '🍏│clubsmp', type: GuildText, aliases: ['clubsmp', 'club smp'], access: 'read', optional: true },
      { key: 'boosts', name: '💎│boosty', type: GuildText, aliases: ['boosty', 'boost'], access: 'read', topic: 'Wzmocnienia serwera 💎' },
    ],
  },
  {
    key: 'creators', name: '👑 NASZA TRÓJKA', aliases: ['nasza trojka', 'tworcy'],
    channels: CREATORS.map((creator) => ({ key: creator.id, name: `${creator.emoji}│${creator.id}`, type: GuildAnnouncement, aliases: [creator.id], access: `zone:${creator.key}`, topic: creator.topic })),
  },
  {
    key: 'help', name: '❓ POMOC', aliases: ['pomoc'],
    channels: [
      { key: 'tickets', name: '🎫│tickety', type: GuildText, aliases: ['tickety', 'ticket', 'pomoc'], access: 'read', topic: 'Masz problem? Otwórz ticket 🎫' },
      { key: 'faq', name: '❓│faq', type: GuildForum, aliases: ['faq', 'pytania'], access: 'read', topic: 'Najczęstsze pytania. Zajrzyj tu, zanim otworzysz ticket.' },
      { key: 'trap', name: '🍯│nie-pisz-tutaj', type: GuildText, aliases: ['nie pisz tutaj'], access: 'trap' },
    ],
  },
  {
    key: 'community', name: '💬 SPOŁECZNOŚĆ', aliases: ['kanaly tekstowe', 'spolecznosc', 'tekstowe'],
    channels: [
      { key: 'chat', name: '💬│chat', type: GuildText, aliases: ['chat', 'czat', 'publiczny', 'ogolny'], access: 'talk', slowmode: 2, topic: 'Główny czat. Od 5 poziomu wysyłasz zdjęcia, od 10 linki i GIF-y.' },
      { key: 'klubis', name: '🏠│klubiś-chat', type: GuildText, aliases: ['klubis chat', 'klubis'], access: 'talk', slowmode: 2, topic: 'Gadaj z Klubisiem 🏠' },
      { key: 'night', name: '😡│nocny-chat', type: GuildText, aliases: ['nocny chat', 'wulgarny chat', 'nocny czat'], access: 'keep' },
      { key: 'media', name: '📺│media', type: GuildText, aliases: ['media', 'memy', 'zdjecia'], access: 'open', slowmode: 5, topic: 'Memy, screeny i klipy 📺' },
      { key: 'gifs', name: '🖼️│gify', type: GuildText, aliases: ['gify', 'gif'], access: 'open', topic: 'Archiwum GIF-ów! Aby dodać swojego, po prostu wyślij go na ten kanał.' },
      { key: 'arts', name: '🎨│arty', type: GuildText, aliases: ['arty', 'wasze prace'], access: 'open', slowmode: 5, topic: 'Twoje rysunki i projekty 🎨' },
      { key: 'fanart', name: '💌│fanart', type: GuildText, aliases: ['fanart', 'fanarty'], access: 'open', topic: 'Fanarty dla Pikcza. Komentarze w wątku pod pracą 💌' },
      { key: 'funny', name: '😆│głupie-pomysły', type: GuildText, aliases: ['glupie po*'], access: 'talk', slowmode: 5, keepName: true, optional: true },
      { key: 'forum', name: '🗣️│forum', type: GuildForum, aliases: ['forum'], access: 'talk', topic: 'Własne tematy na dłużej. Jeden temat = jeden post, dodaj chociaż jeden tag.', tags: ['💡 Pomysł', '❓ Pytanie', '⛏️ Minecraft', '🎮 Gry', '🏆 Osiągnięcie', '🌍 Ogólne'] },
      { key: 'filmIdeas', name: '🎥│pomysły-na-filmy', type: GuildForum, aliases: ['pomysly na filmy', 'propozycje film*', 'propozycje na film*', 'pomysly*'], access: 'talk', topic: 'Co mamy nagrać? Napisz pomysł i oznacz, dla kogo.', tags: ['👑 Pikczu', '🐺 Wolfio', '⚡ Oski', '👥 Razem', '✅ Nagrane'] },
      { key: 'ideas', name: '💡│propozycje', type: GuildForum, aliases: ['propozycje*'], access: 'talk', topic: 'Pomysł na kanał, event albo bota? Jeden pomysł = jeden post.', tags: ['🎬 Film', '⭐ Event', '🤖 Bot', '💬 Discord', '✅ Dodane'] },
      { key: 'team', name: '🤝│szukanie-ekipy', type: GuildForum, aliases: ['szukanie*'], access: 'talk', topic: 'Szukasz kogoś do gry? Napisz, w co i o której.', tags: ['⛏️ Minecraft', '🧱 Roblox', '🔫 Fortnite', '🎮 Inne'] },
      { key: 'minecraft', name: '⛏️│minecraft', type: GuildText, aliases: ['minecraft'], access: 'talk', slowmode: 2, topic: 'Budowle, redstone, serwery i wszystko o Minecrafcie ⛏️' },
      { key: 'wrapped', name: '🎁│wrapped', type: GuildText, aliases: ['wrapped', 'checkpoint'], access: 'open', slowmode: 5, topic: 'Pochwal się swoim podsumowaniem roku: Discord, Spotify, YouTube 🎁' },
    ],
  },
  {
    key: 'economy', name: '💰 EKONOMIA', aliases: ['ekonomia'],
    channels: [
      { key: 'guide', name: '📖│poradnik', type: GuildText, aliases: ['ekonomia info', 'poradnik', 'ekonomia poradnik'], access: 'read', topic: 'Jak zarabiać: wybierz temat z listy 📖' },
      { key: 'economy', name: '💰│ekonomia', type: GuildText, aliases: ['ekonomia', 'zarabianie'], access: 'talk', topic: '/work · /collect · /saldo · /topka · /lotto · /shop · /crypto 💰' },
      { key: 'commands', name: '⚙️│komendy', type: GuildText, aliases: ['komendy', 'bot', 'boty'], access: 'talk', topic: 'Reszta komend: /profil, /aktywni, /wordle, /quiz ⚙️' },
      { key: 'levels', name: '📈│poziomy', type: GuildText, aliases: ['poziomy', 'level', 'levele', 'lvl'], access: 'read', topic: 'Kto wbił poziom 📈' },
    ],
  },
  {
    key: 'voice', name: '🔊 GADANIE', aliases: ['kanaly glosowe', 'glosowe', 'gadanie', 'voice'],
    channels: [
      { key: 'voicePanel', name: '🎛️│ustawienia-vc', type: GuildText, aliases: ['ustawienia vc', 'ustawienia', 'tempvoice', 'interfejs'], access: 'read', topic: 'Przyciski do Twojego kanału głosowego 🎛️' },
      { key: 'voiceNew', name: '➕ Stwórz kanał', type: GuildVoice, aliases: ['stworz kanal', 'stworz*', 'join to create', 'dolacz aby*'], access: 'voice' },
      ...CREATORS.map((creator) => ({ key: `room_${creator.key}`, name: `${creator.emoji} ${creator.name}`, type: GuildVoice, aliases: [creator.id], access: `room:${creator.key}` })),
      { key: 'voice1', name: '🎧 Pogaduchy', type: GuildVoice, aliases: ['pogaduchy', 'publiczny', 'ogolny', 'general', 'gadanie'], access: 'voice' },
      { key: 'voiceGames', name: '🌙 GameNights', type: GuildVoice, aliases: ['gamenight', 'gamenights'], access: 'room:host' },
      { key: 'voiceAfk', name: '😴 AFK', type: GuildVoice, aliases: ['afk'], access: 'voice' },
    ],
  },
  {
    key: 'staff', name: '🛡️ EKIPA', aliases: ['administracja', 'ekipa', 'admin', 'moderacja', 'staff'], staff: true,
    channels: [
      { key: 'staffChat', name: '🛡️│ekipa-chat', type: GuildText, aliases: ['ekipa chat', 'admin chat', 'administracja', 'mod chat', 'czat administracji'], access: 'staff', topic: 'Rozmowy ekipy' },
      { key: 'logs', name: '📜│logi', type: GuildText, aliases: ['logi', 'logs', 'log'], access: 'staff', topic: 'Logi serwera, automoda i ticketów' },
      { key: 'backups', name: '💾│kopie', type: GuildText, aliases: ['kopie', 'kopia danych', 'backup'], access: 'admin', topic: 'Codzienna kopia danych bota. Nie kasuj.' },
    ],
  },
]);

/** The two names the bot itself keeps up to date once it has the channels. */
export const COUNTER_NAME = '👥 Licznik osób: {count}';

export const CHANNELS = CATEGORIES.flatMap((category) => category.channels.map((channel) => ({ ...channel, category: category.key })));

/** Categories nobody touches: the private Minecraft server of the creators and the open tickets. */
export const KEEP_CATEGORIES = Object.freeze(['club smp*', 'clubsmp*', 'tickety', 'tickets', 'zamkniete tickety', 'modmail']);
export const TICKET_CATEGORY = Object.freeze({ name: '🎫 TICKETY', aliases: ['tickety', 'tickets'] });
export const ARCHIVE_CATEGORY = '📦 ARCHIWUM';

// ---------- role buttons on #role ----------

export const ROLE_PANELS = Object.freeze([
  {
    title: '🔔 Jakie powiadomienia chcesz otrzymywać?',
    description: 'Klikasz raz, dostajesz pingi. Klikasz drugi raz, wyłączasz.',
    color: '#2ecc71',
    buttons: [
      { role: 'pingNews', emoji: '📣', label: 'Ogłoszenia' }, { role: 'pingPolls', emoji: '📊', label: 'Ankiety' }, { role: 'pingStuff', emoji: '📁', label: 'Materiały' },
      { role: 'pingGiveaway', emoji: '💵', label: 'Giveaway' }, { role: 'pingGames', emoji: '🌙', label: 'GameNights' }, { role: 'pingFilms', emoji: '🎬', label: 'Filmy' },
      { role: 'pingEvents', emoji: '⭐', label: 'Eventy' }, { role: 'pingDead', emoji: '💀', label: 'Dead Chat' },
    ],
  },
  {
    title: '👑 Kogo oglądasz?',
    description: 'Dostaniesz ping, gdy ta osoba wrzuci coś w swojej strefie.',
    color: '#ffd23f',
    buttons: CREATORS.map((creator) => ({ role: `ping_${creator.key}`, emoji: creator.emoji, label: creator.name })),
  },
  {
    title: '🎮 W co grasz?',
    description: 'Wybierz swoje gry. Łatwiej znajdziesz kogoś do ekipy.',
    color: '#5865f2',
    buttons: [
      { role: 'gameMinecraft', emoji: '⛏️', label: 'Minecraft' }, { role: 'gameRoblox', emoji: '🧱', label: 'Roblox' },
      { role: 'gameFortnite', emoji: '🔫', label: 'Fortnite' }, { role: 'gameOther', emoji: '🎮', label: 'Inne gry' },
    ],
  },
]);

// ---------- what a new member sees after "Dołącz" ----------
// The three questions, their order and what is required are the ones from the owner's film ("1 do 1", 2026-12-29); the last two are ours.
// Age stays optional and sex has "Nie chcę podawać", as on the film: both answers are roles other people can see.

export const ONBOARDING = Object.freeze({
  // Discord asks for at least seven channels everyone sees, five of them open for writing.
  channels: ['welcome', 'rules', 'news', 'pikczu', 'wolfio', 'oski', 'polls', 'stuff', 'films', 'events', 'gamenights', 'giveaway', 'perks', 'roles', 'boosts', 'tickets', 'faq',
    'chat', 'klubis', 'media', 'gifs', 'arts', 'fanart', 'economy', 'commands', 'guide', 'levels', 'forum', 'ideas', 'filmIdeas', 'team', 'minecraft', 'wrapped'],
  questions: [
    {
      title: '👦 Ile masz lat?', single: true, required: false,
      options: [{ title: '14-17', description: 'Młodzież', emoji: '👦', role: 'teen' }, { title: '18+', description: 'Pełnoletni', emoji: '🧓', role: 'adult' }],
    },
    {
      title: '👀 Jakiej jesteś płci?', single: true, required: true,
      options: [
        { title: 'Chłopak', description: 'Mężczyzna', emoji: '♂️', role: 'boy' }, { title: 'Dziewczyna', description: 'Kobieta', emoji: '♀️', role: 'girl' },
        { title: 'Nie chcę podawać', description: 'Nieznana', emoji: '🟪', role: 'unsaid' },
      ],
    },
    {
      title: '🔔 Jakie powiadomienia chcesz otrzymywać?', single: false, required: true,
      options: [
        { title: 'Ogłoszenia', description: 'Powiadomienia o wszystkich ważnych informacjach (zalecane)', emoji: '📣', role: 'pingNews' },
        { title: 'Ankiety', description: 'Nowe ankiety o zmianach na serwerze i kanałach YouTube', emoji: '📊', role: 'pingPolls' },
        { title: 'Materiały', description: 'Nowe materiały używane w filmach', emoji: '📁', role: 'pingStuff' },
        { title: 'Giveaway', description: 'Konkursy i rozdania', emoji: '💵', role: 'pingGiveaway' },
        { title: 'GameNights', description: 'Wieczorne gry społeczności', emoji: '🌙', role: 'pingGames' },
        { title: 'Filmy', description: 'Nowy film, short albo stream', emoji: '🎬', role: 'pingFilms' },
      ],
    },
    { title: '👑 Kogo oglądasz?', single: false, required: false, options: CREATORS.map((creator) => ({ title: creator.name, description: `Ping, gdy ${creator.name} coś wrzuci`, emoji: creator.emoji, role: `ping_${creator.key}` })) },
    {
      title: '🎮 W co grasz?', single: false, required: false,
      options: [
        { title: 'Minecraft', emoji: '⛏️', role: 'gameMinecraft' }, { title: 'Roblox', emoji: '🧱', role: 'gameRoblox' },
        { title: 'Fortnite', emoji: '🔫', role: 'gameFortnite' }, { title: 'Coś innego', emoji: '🎮', role: 'gameOther' },
      ],
    },
  ],
});

/** The rules a new member has to accept before writing. #regulamin itself is not changed when it already has messages. */
export const RULES = Object.freeze([
  'Zakaz rasizmu, seksizmu, homofobii, transfobii i uprzedzeń.', 'Zakaz spamu i floodu.', 'Zakaz oszukiwania, obrażania, nękania i zastraszania innych.',
  'Zakaz wysyłania nieodpowiednich treści.', 'Zakaz udostępniania prywatnych informacji, zdjęć i danych osobowych.', 'Zakaz reklam i zaproszeń na inne serwery.',
  'Zakaz korzystania z multikont.', 'Zakaz nadmiernego przeklinania.', 'Używaj kanałów do tego, do czego służą.', 'Nie poruszaj kontrowersyjnych tematów, takich jak polityka.',
  'Nie pinguj twórców ani moderacji bez ważnego powodu.', 'Nie bądź nachalny.', 'Nie wykorzystuj luk w regulaminie.',
]);

export const WELCOME = Object.freeze({
  title: 'Nowa osoba!!', color: '#2ecc71', message: 'Hej {user}!!! Witamy w Pikczu Clubie!\nPamiętaj, żeby być miłym dla wszystkich :3',
});
export const LEVEL_UP_MESSAGE = 'Gratulacje {user} {level} poziomu! Brakuje Ci teraz {xpLeft} xp do poziomu {next}.';

// ---------- texts ----------

export const TICKET_PANEL = Object.freeze({
  title: 'Stwórz ticket!',
  message: 'Jeśli potrzebujesz pomocy, kliknij przycisk poniżej, aby utworzyć ticket.\n\n-# Otworzenie ticketa bez powodu skutkuje warnem.',
  button: 'Stwórz ticket!',
});

export const FAQ = Object.freeze([
  { title: 'Co to faq ❓', text: 'FAQ to skrót od „Frequently Asked Questions”, czyli „Często Zadawane Pytania”. Zanim zapytasz na czacie albo otworzysz ticket, zajrzyj tutaj.' },
  { title: 'Dlaczego nie widzę niektórych kanałów ❓', text: 'Kliknij nazwę serwera i zaznacz **Pokaż wszystkie kanały**. Możesz też wejść w **Kanały i role** na górze listy i sam wybrać, co widzisz.' },
  { title: 'Jak wysyłać zdjęcia na czacie ❓', text: 'Zdjęcia na {chat} odblokowuje **5 poziom**, a GIF-y i linki **10 poziom**. Ranga **OG** wysyła zdjęcia od razu.\n\nNa {media}, {gifs}, {arts} i {fanart} wysyła każdy, bez poziomu.' },
  { title: 'Jak działają tutaj role ❓', text: 'Role za poziomy wbijasz pisaniem i rozmową na głosowych. Pingi i gry wybierasz na {roles}. Wszystkie bonusy są na {perks}.' },
  { title: 'Co daje ranga OG ❓', text: '**OG** ma każdy, kto był na serwerze przed wielką przebudową. Już jej nie rozdajemy.\n\n• zdjęcia na czacie od razu\n• +10% do każdego `/collect`\n• 10% więcej XP' },
  { title: 'Jak zarabiać monety ❓', text: 'Wszystko robisz na {economy}.\n\n• `/work`: przepisz kod, dostań wypłatę\n• `/collect`: raz dziennie dochód z Twojej rangi\n• `/wyzwanie`: zadanie na godzinę\n• `/lotto`: losowanie codziennie o 18:00\n• `/shop`: rangi i dodatki na czas\n\nPełny poradnik: {guide}' },
  { title: 'Kim są Aktywni Tygodnia ❓', text: 'W każdy poniedziałek o 18:00 nagradzamy trzy najaktywniejsze osoby: ranga, monety i XP x2. Swoje miejsce sprawdzisz przez `/aktywni`. Spam się nie liczy.' },
  { title: 'Kiedy nowy film ❓', text: 'Każdy film pojawia się na {films}. Weź rolę **Ping Filmy** na {roles}, a dostaniesz ping. Co robi nasza trójka, sprawdzisz na {pikczu}, {wolfio} i {oski}.' },
  { title: 'Jak mogę być w ekipie ❓', text: 'Rekrutacje ogłaszamy na {news}. Aktywne osoby mają dużo większe szanse. O rangę nie prosimy na czacie ani w ticketach.' },
  { title: 'Co zrobić, jeśli widzę błąd albo ktoś łamie zasady ❓', text: 'Otwórz ticket na {tickets} i dodaj screena. Nie kłóć się z tą osobą na czacie.' },
]);

/** The #bonusy message: one embed per block. `money` formats an amount in the server's currency. */
export function perksEmbeds(money) {
  const perks = { 5: ['Możliwość wysyłania **zdjęć** na czacie'], 10: ['Możliwość wysyłania **GIF-ów i linków**', 'Możliwość robienia **ankiet**'] };
  return [
    {
      title: '🐸 Bonusy za poziomy',
      description: [...LEVEL_ROLES].reverse().map((entry) => [`**LVL ${entry.level} · ${entry.title}**`, ...(perks[entry.level] ?? []).map((line) => `• ${line}`), `• ${money(entry.income)} dziennie z \`/collect\``].join('\n')).join('\n'),
      color: '#2ecc71',
    },
    {
      title: '⭐ Bonusy za bycie Wspierającym',
      description: [`• ${money(SUPPORTER_INCOME)} dziennie z \`/collect\``, '• GIF-y, linki i zdjęcia od razu', '• Osobna ranga na liście'].join('\n'),
      color: '#9be564',
    },
    {
      title: '🔮 Bonusy za bycie Boosterem',
      description: [`• ${money(BOOSTER_INCOME)} dziennie z \`/collect\``, '• GIF-y, linki i zdjęcia od razu', '• Reszta nagród na {boosts}'].join('\n'),
      color: '#f47fff',
    },
    {
      title: '🍏 OG',
      description: ['Dla wszystkich, którzy byli tu przed wielką przebudową. Tej rangi nie da się już zdobyć.', '• Zdjęcia na czacie od razu', '• +10% do każdego `/collect`', '• 10% więcej XP'].join('\n'),
      color: '#f5c542',
    },
    {
      title: '🔥 Rangi, które można zdobyć',
      description: ['**🔥 Aktywny Tygodnia**: trzy najaktywniejsze osoby, wyniki w poniedziałek o 18:00 na {events}', '**🤑 Najbogatszy**: osoba z największą gotówką w `/topka`, zmienia się codziennie', '**💰 Bogacz, 🧠 Doradca, 💼 Biznesmen**: na czas, do kupienia w `/shop`', '**🏆 Zwycięzca Eventu**: za wygrany event'].join('\n'),
      color: '#ff7a1a',
    },
  ];
}

/** Draft for the owner: goes to the staff chat, never to the public channel by itself. */
export const ANNOUNCEMENT_DRAFT = `# 🎉 NOWY PIKCZU CLUB
Zrobiliśmy cały serwer od nowa.

🍏 **Każdy, kto był tu przed zmianą, dostaje rangę OG.** Już nigdy jej nie rozdamy.
👑 Każdy z nas ma swoją strefę: {pikczu} {wolfio} {oski}
📈 12 nowych rang za poziomy i bonusy: {perks}
💰 Ekonomia od zera, wszyscy startują równo: \`/work\`, \`/collect\`, \`/lotto\`, \`/shop\` i \`/crypto\` na {economy}
🔥 Co tydzień nagradzamy trzy najaktywniejsze osoby
🔔 Wybierz swoje powiadomienia: {roles}

Widzimy się na {chat}!`;

/** What Discord lets only a person do; posted on the staff chat after the rebuild. */
export const BY_HAND = `🖐️ **Do zrobienia ręcznie (Discord nie daje tego botom):**
1. Nadaj role **🐺 Wolfio** i **⚡ Oski** ich kontom. Dopiero wtedy piszą w swoich strefach.
2. **Połączenie z YouTube:** Ustawienia serwera → Role → **▶️ Połączony z YouTube** → Połączenia → Dodaj wymaganie → YouTube.
3. **Przewodnik po serwerze:** Ustawienia serwera → Onboarding → Przewodnik po serwerze. Powitanie, zadania: {rules} „Zapoznaj się z regulaminem serwera”, {chat} „Przywitaj się!”, {commands} „Jeśli chcesz użyć komend, zrób to tutaj”. Zasoby: {rules} {faq} {roles} {perks}
4. **Tag serwera** (jak DEUS): Ustawienia serwera → Tag serwera (potrzebne boosty).
5. Pułapka na boty {trap} jest zamknięta. Otwórz ją dopiero, gdy pojawi się spam: pozwól @everyone wysyłać tam wiadomości.`;
