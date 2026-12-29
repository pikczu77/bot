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
  { level: 100, title: 'Władca Klubu', color: '#ff4fd8', income: 8000 },
  { level: 75, title: 'Król Klubu', color: '#ff6b3d', income: 5500 },
  { level: 50, title: 'Legenda', color: '#ffb020', income: 3500 },
  { level: 25, title: 'Elita', color: '#b57bff', income: 1800 },
  { level: 15, title: 'Weteran', color: '#4aa8ff', income: 1000 },
  { level: 10, title: 'Stały Bywalec', color: '#2fd6c3', income: 600 },
  { level: 5, title: 'Swojak', color: '#57d977', income: 300 },
  { level: 3, title: 'Świeżak', color: '#a7dd8a', income: 150 },
]);

export const ROLES = Object.freeze([
  { key: 'owner', name: '👑 Pikczu', aliases: ['pikczu club', 'pikczu'], color: '#2ecc40', hoist: true, permissions: [], optional: true },
  { key: 'admin', name: '🛡️ Admin', aliases: ['admin', 'administrator', 'administracja'], color: '#ff4d4d', hoist: true, permissions: ADMIN, staff: true },
  { key: 'moderator', name: '⚔️ Moderator', aliases: ['moderator', 'mod', 'moderacja'], color: '#3fa7ff', hoist: true, permissions: MODERATOR, staff: true },
  { key: 'helper', name: '🤝 Helper', aliases: ['helper', 'pomocnik', 'support'], color: '#35d0ba', hoist: true, permissions: HELPER, staff: true },
  { key: 'host', name: '🌙 Prowadzący GameNight', aliases: ['prowadzacy gamenight', 'gamenight host'], color: '#8f7bff', permissions: ['ManageEvents', 'AttachFiles', 'EmbedLinks'] },
  { key: 'creator', name: '🎬 Twórca', aliases: ['media', 'tworca', 'tworcy', 'youtuber'], color: '#c77dff', hoist: true, permissions: LINKS },
  { key: 'artist', name: '🎨 Artysta', aliases: ['artysta', 'artysci'], color: '#ffc53d', hoist: true, permissions: LINKS },
  { key: 'active', name: '🔥 Aktywny Tygodnia', aliases: ['aktywny tygodnia'], color: '#ff7a1a', hoist: true, permissions: LINKS },
  ...LEVEL_ROLES.map((entry) => ({
    key: `level${entry.level}`, name: `LVL ${entry.level} · ${entry.title}`, level: entry.level, aliases: [], color: entry.color, hoist: true,
    permissions: entry.level >= 10 ? LINKS : entry.level >= 5 ? PICTURES : [], income: entry.income,
  })),
  { key: 'og', name: '🏆 OG', aliases: ['og'], color: '#f5c542', permissions: PICTURES, income: 400 },
  { key: 'rich', name: '💎 Milioner', aliases: ['milioner'], color: '#7ee8fa', permissions: [], income: 6000, price: 1_000_000, shopText: 'Najwyższa ranga za kasę. +6000 do każdego /zbierz.' },
  { key: 'boss', name: '💰 Bogacz', aliases: ['bogacz'], color: '#f0e06a', permissions: [], income: 2000, price: 250_000, shopText: '+2000 do każdego /zbierz.' },
  { key: 'business', name: '💼 Biznesmen', aliases: ['biznesmen'], color: '#c8b48a', permissions: [], income: 500, price: 50_000, shopText: '+500 do każdego /zbierz.' },
  { key: 'member', name: '👤 Klubowicz', aliases: ['czlowiek', 'klubowicz', 'ludzie', 'user', 'uzytkownik'], color: '#b9c0c9', hoist: true, permissions: [] },
  { key: 'pingNews', name: '🔔 Ogłoszenia', aliases: ['ping ogloszenia', 'ogloszenia'], permissions: [] },
  { key: 'pingFilms', name: '🔔 Filmy', aliases: ['ping filmy', 'filmy', 'ping film'], permissions: [] },
  { key: 'pingEvents', name: '🔔 Eventy', aliases: ['ping eventy', 'eventy', 'dodatkowy ping'], permissions: [] },
  { key: 'pingGames', name: '🔔 GameNight', aliases: ['ping gamenights', 'ping gamenight', 'gamenight'], permissions: [] },
  { key: 'pingGiveaway', name: '🔔 Giveaway', aliases: ['ping giveaway', 'giveaway'], permissions: [] },
  { key: 'pingPolls', name: '🔔 Ankiety', aliases: ['ping ankiety', 'ankiety'], permissions: [] },
  { key: 'pingDead', name: '🔔 Dead Chat', aliases: ['ping dead chat', 'dead chat', 'deadchat', 'martwy czat'], permissions: [] },
  { key: 'gameMinecraft', name: '⛏️ Minecraft', aliases: ['minecraft'], permissions: [] },
  { key: 'gameRoblox', name: '🧱 Roblox', aliases: ['roblox'], permissions: [] },
  { key: 'gameFortnite', name: '🔫 Fortnite', aliases: ['fortnite'], permissions: [] },
  { key: 'gameOther', name: '🎮 Inne gry', aliases: ['inne gry', 'gry'], permissions: [] },
]);

export const BOOSTER_INCOME = 1500;
/** Paying members of the YouTube channel (a role Discord manages). */
export const SUPPORTER_INCOME = 3000;
export const STAFF_KEYS = ROLES.filter((role) => role.staff).map((role) => role.key);

// ---------- channels ----------
// access: read  = everyone reads, only the staff and the bot write
//         talk  = everyone writes (pictures from level 5, links from level 10)
//         open  = like talk, and everyone may add pictures and links
//         events = like read, and the GameNight hosts write and ping there
//         staff = only the staff sees it, admin = only admins
//         keep  = permissions stay as they are (channels a bot module opens and closes)

export const CATEGORIES = Object.freeze([
  {
    key: 'stats', name: '📊 STATYSTYKI', aliases: ['statystyki'],
    channels: [
      { key: 'counter', name: '👥 Ludzie: …', type: GuildVoice, aliases: ['ludzie*', 'licznik*', 'czlonkowie*'], access: 'counter', keepName: true },
      { key: 'king', name: '🔥 Król dnia: —', type: GuildVoice, aliases: ['krol dnia*'], access: 'counter', keepName: true },
    ],
  },
  {
    key: 'start', name: '📌 START', aliases: ['wazne', 'start', 'informacje'],
    channels: [
      { key: 'welcome', name: '👋│powitalnia', type: GuildText, aliases: ['powitalnia', 'witamy', 'powitania', 'lobby'], access: 'read', topic: 'Tu witamy nowych klubowiczów 👋' },
      { key: 'rules', name: '📋│regulamin', type: GuildText, aliases: ['regulamin', 'zasady'], access: 'read', topic: 'Przeczytaj, zanim zaczniesz pisać 📋' },
      { key: 'news', name: '📣│ogłoszenia', type: GuildAnnouncement, aliases: ['ogloszenia'], access: 'read', topic: 'Najważniejsze info od Pikcza 📣' },
      { key: 'films', name: '🎬│filmy', type: GuildAnnouncement, aliases: ['filmy', 'nowe filmy', 'film'], access: 'read', topic: 'Nowe filmy, shorty i streamy 🎬' },
      { key: 'events', name: '⭐│eventy', type: GuildText, aliases: ['eventy', 'event'], access: 'events', topic: 'Eventy, GameNighty i wyniki Aktywnych Tygodnia ⭐' },
      { key: 'giveaway', name: '🎉│giveaway', type: GuildText, aliases: ['giveaway', 'giveaways', 'konkursy'], access: 'read', topic: 'Darmowe konkursy 🎉' },
      { key: 'polls', name: '📊│ankiety', type: GuildText, aliases: ['ankiety', 'ankieta'], access: 'read', topic: 'Ty decydujesz, co robimy 📊' },
      { key: 'perks', name: '🎁│bonusy', type: GuildText, aliases: ['bonusy', 'nagrody'], access: 'read', topic: 'Co dostajesz za poziomy, OG i boosty 🎁' },
      { key: 'roles', name: '📌│role', type: GuildText, aliases: ['role', 'rangi', 'wybierz role'], access: 'read', topic: 'Wybierz pingi i swoje gry 📌' },
      { key: 'smp', name: '🍏│clubsmp', type: GuildText, aliases: ['clubsmp', 'club smp'], access: 'read', optional: true },
      { key: 'boosts', name: '💎│boosty', type: GuildText, aliases: ['boosty', 'boost'], access: 'read', topic: 'Dzięki za każdego boosta 💎' },
    ],
  },
  {
    key: 'help', name: '❓ POMOC', aliases: ['pomoc'],
    channels: [
      { key: 'tickets', name: '🎫│tickety', type: GuildText, aliases: ['tickety', 'ticket', 'pomoc'], access: 'read', topic: 'Masz problem? Otwórz ticket 🎫' },
      { key: 'faq', name: '❓│faq', type: GuildForum, aliases: ['faq', 'pytania'], access: 'read', topic: 'Najczęstsze pytania. Zajrzyj tu, zanim otworzysz ticket.' },
    ],
  },
  {
    key: 'community', name: '💬 SPOŁECZNOŚĆ', aliases: ['kanaly tekstowe', 'spolecznosc', 'tekstowe'],
    channels: [
      { key: 'chat', name: '💬│chat', type: GuildText, aliases: ['chat', 'czat', 'publiczny', 'ogolny'], access: 'talk', slowmode: 2, topic: 'Główny czat. Od 5 poziomu wysyłasz zdjęcia, od 10 linki i GIF-y.' },
      { key: 'klubis', name: '🏠│klubiś-chat', type: GuildText, aliases: ['klubis chat', 'klubis'], access: 'talk', slowmode: 2, topic: 'Gadaj z Klubisiem 🏠' },
      { key: 'night', name: '😡│nocny-chat', type: GuildText, aliases: ['nocny chat', 'wulgarny chat', 'nocny czat'], access: 'keep' },
      { key: 'media', name: '📺│media', type: GuildText, aliases: ['media', 'memy', 'zdjecia'], access: 'open', slowmode: 5, topic: 'Memy, screeny i klipy 📺' },
      { key: 'arts', name: '🎨│arty', type: GuildText, aliases: ['arty', 'wasze prace'], access: 'open', slowmode: 5, topic: 'Twoje rysunki i projekty 🎨' },
      { key: 'fanart', name: '💌│fanart', type: GuildText, aliases: ['fanart', 'fanarty'], access: 'open', topic: 'Fanarty dla Pikcza. Komentarze w wątku pod pracą 💌' },
      { key: 'funny', name: '😆│głupie-pomysły', type: GuildText, aliases: ['glupie po*'], access: 'talk', slowmode: 5, keepName: true, optional: true },
      { key: 'forum', name: '🗣️│forum', type: GuildForum, aliases: ['forum'], access: 'talk', topic: 'Własne tematy na dłużej. Jeden temat = jeden post, dodaj chociaż jeden tag.', tags: ['💡 Pomysł', '❓ Pytanie', '⛏️ Minecraft', '🎮 Gry', '🏆 Osiągnięcie', '🌍 Ogólne'] },
      { key: 'ideas', name: '💡│propozycje', type: GuildForum, aliases: ['propozycje*', 'pomysly na filmy'], access: 'talk', topic: 'Pomysł na film, kanał albo event? Jeden pomysł = jeden post.', tags: ['🎬 Film', '⭐ Event', '🤖 Bot', '💬 Discord', '✅ Dodane'] },
      { key: 'team', name: '🤝│szukanie-ekipy', type: GuildForum, aliases: ['szukanie*'], access: 'talk', topic: 'Szukasz kogoś do gry? Napisz, w co i o której.', tags: ['⛏️ Minecraft', '🧱 Roblox', '🔫 Fortnite', '🎮 Inne'] },
    ],
  },
  {
    key: 'economy', name: '💰 EKONOMIA', aliases: ['ekonomia'],
    channels: [
      { key: 'guide', name: '📖│poradnik', type: GuildText, aliases: ['ekonomia info', 'poradnik', 'ekonomia poradnik'], access: 'read', topic: 'Jak zarabiać: wybierz temat z listy 📖' },
      { key: 'economy', name: '💰│ekonomia', type: GuildText, aliases: ['ekonomia', 'zarabianie'], access: 'talk', topic: '/zbierz · /wyzwanie · /work · /daily · /sklep 💰' },
      { key: 'commands', name: '⚙️│komendy', type: GuildText, aliases: ['komendy', 'bot', 'boty'], access: 'talk', topic: 'Reszta komend: /profil, /aktywni, /wordle, /quiz ⚙️' },
      { key: 'levels', name: '📈│poziomy', type: GuildText, aliases: ['poziomy', 'level', 'levele', 'lvl'], access: 'read', topic: 'Kto wbił poziom 📈' },
    ],
  },
  {
    key: 'voice', name: '🔊 GADANIE', aliases: ['kanaly glosowe', 'glosowe', 'gadanie', 'voice'],
    channels: [
      { key: 'voicePanel', name: '🎛️│ustawienia-vc', type: GuildText, aliases: ['ustawienia vc', 'ustawienia', 'tempvoice', 'interfejs'], access: 'read', topic: 'Przyciski do Twojego kanału głosowego 🎛️' },
      { key: 'voiceNew', name: '➕ Stwórz kanał', type: GuildVoice, aliases: ['stworz kanal', 'stworz*', 'join to create', 'dolacz aby*'], access: 'voice' },
      { key: 'voice1', name: '🎧 Pogaduchy', type: GuildVoice, aliases: ['pogaduchy', 'publiczny', 'ogolny', 'general', 'gadanie'], access: 'voice' },
      { key: 'voiceGames', name: '🌙 GameNight', type: GuildVoice, aliases: ['gamenight', 'gamenights'], access: 'voice' },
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

export const CHANNELS = CATEGORIES.flatMap((category) => category.channels.map((channel) => ({ ...channel, category: category.key })));

/** Categories nobody touches: the private Minecraft server of the creators and the open tickets. */
export const KEEP_CATEGORIES = Object.freeze(['club smp*', 'clubsmp*', 'tickety', 'tickets', 'zamkniete tickety', 'modmail']);
export const TICKET_CATEGORY = Object.freeze({ name: '🎫 TICKETY', aliases: ['tickety', 'tickets'] });
export const ARCHIVE_CATEGORY = '📦 ARCHIWUM';

// ---------- role buttons on #role ----------

export const ROLE_PANELS = Object.freeze([
  {
    title: '🔔 O czym mam Ci dawać znać?',
    description: 'Klikasz raz, dostajesz pingi. Klikasz drugi raz, wyłączasz.\nDzięki temu nie pingujemy wszystkich o wszystko.',
    color: '#2ecc71',
    buttons: [
      { role: 'pingNews', emoji: '📣', label: 'Ogłoszenia' }, { role: 'pingFilms', emoji: '🎬', label: 'Filmy' },
      { role: 'pingEvents', emoji: '⭐', label: 'Eventy' }, { role: 'pingGames', emoji: '🌙', label: 'GameNight' },
      { role: 'pingGiveaway', emoji: '🎉', label: 'Giveaway' }, { role: 'pingPolls', emoji: '📊', label: 'Ankiety' },
      { role: 'pingDead', emoji: '💀', label: 'Dead Chat' },
    ],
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

// ---------- questions for new members (Discord onboarding) ----------
// No question about age or sex: the answer would be a public role, and many members are minors.

export const ONBOARDING = Object.freeze({
  // Discord asks for at least seven channels everyone sees, five of them open for writing.
  channels: ['rules', 'news', 'films', 'events', 'perks', 'roles', 'chat', 'klubis', 'media', 'arts', 'economy', 'commands', 'forum', 'ideas', 'team'],
  questions: [
    {
      title: '🔔 O czym mam Ci dawać znać?', single: false, required: true,
      options: [
        { title: 'Ogłoszenia', description: 'Najważniejsze info', emoji: '📣', role: 'pingNews' },
        { title: 'Filmy', description: 'Nowy film, short albo stream', emoji: '🎬', role: 'pingFilms' },
        { title: 'Eventy', description: 'Eventy na serwerze', emoji: '⭐', role: 'pingEvents' },
        { title: 'GameNight', description: 'Wspólne granie', emoji: '🌙', role: 'pingGames' },
        { title: 'Giveaway', description: 'Konkursy z nagrodami', emoji: '🎉', role: 'pingGiveaway' },
        { title: 'Ankiety', description: 'Głosowania', emoji: '📊', role: 'pingPolls' },
      ],
    },
    {
      title: '🎮 W co grasz?', single: false, required: false,
      options: [
        { title: 'Minecraft', emoji: '⛏️', role: 'gameMinecraft' }, { title: 'Roblox', emoji: '🧱', role: 'gameRoblox' },
        { title: 'Fortnite', emoji: '🔫', role: 'gameFortnite' }, { title: 'Coś innego', emoji: '🎮', role: 'gameOther' },
      ],
    },
  ],
});

// ---------- texts ----------

export const TICKET_PANEL = Object.freeze({
  title: '🎫 Potrzebujesz pomocy?',
  message: 'Kliknij przycisk i opisz problem. Odpisze ktoś z ekipy.\n\n**Pisz od razu konkretnie:** co się stało, kiedy i kto brał w tym udział. Screeny pomagają.\n\n-# Ticket bez powodu = warn.',
  button: 'Otwórz ticket',
});

export const FAQ = Object.freeze([
  { title: 'Jak wysyłać zdjęcia na czacie? 📷', text: 'Zdjęcia na {chat} odblokowuje **5 poziom**, a GIF-y i linki **10 poziom**. Rangi **OG** wysyłają zdjęcia od razu.\nPoziom wbijasz pisaniem i siedzeniem na kanałach głosowych.\n\nNa {media}, {arts} i {fanart} zdjęcia wysyła każdy, bez poziomu.' },
  { title: 'Co daje ranga OG? 🏆', text: '**OG** ma każdy, kto był na serwerze przed wielką przebudową. Już jej nie rozdajemy.\n\n• zdjęcia na czacie od razu\n• +400 do każdego `/zbierz`\n• 10% więcej XP' },
  { title: 'Jak zarabiać kasę? 💰', text: 'Wszystko robisz na {economy}.\n\n• `/zbierz` co 6 godzin: wypłata za Twoje rangi\n• `/wyzwanie`: zadanie na godzinę, na przykład 25 wiadomości\n• `/work`, `/fish`, `/nagraj`, `/daily`\n\nPełny poradnik: {guide}' },
  { title: 'Kim są Aktywni Tygodnia? 🔥', text: 'W każdy poniedziałek o 18:00 nagradzamy trzy najaktywniejsze osoby z poprzedniego tygodnia: ranga **🔥 Aktywny Tygodnia**, kasa i XP x2.\n\nLiczą się wiadomości i rozmowy głosowe. Spam się nie liczy. Swoje miejsce sprawdzisz przez `/aktywni`.' },
  { title: 'Kiedy nowy film? 🎬', text: 'Każdy film pojawia się od razu na {films}. Weź rolę **🔔 Filmy** na {roles}, a dostaniesz ping.' },
  { title: 'Jak zostać w ekipie? 🤝', text: 'Rekrutacje ogłaszamy na {news}. Aktywne osoby, które pomagają innym, mają dużo większe szanse. O rangę nie prosimy na czacie ani w ticketach.' },
  { title: 'Ktoś łamie zasady. Co robić? 🚨', text: 'Otwórz ticket na {tickets} i dodaj screena. Nie kłóć się z tą osobą na czacie.' },
]);

/** The #bonusy message: one embed per block. `money` formats an amount in the server's currency. */
export function perksEmbeds(money) {
  const perks = { 3: [], 5: ['wysyłasz **zdjęcia** na czacie'], 10: ['wysyłasz **GIF-y i linki**', 'robisz **ankiety**'] };
  return [
    {
      title: '📈 Bonusy za poziomy',
      description: [...LEVEL_ROLES].reverse().map((entry) => [`**LVL ${entry.level} · ${entry.title}**`, ...(perks[entry.level] ?? []).map((line) => `• ${line}`), `• **${money(entry.income)}** z każdego \`/zbierz\``].join('\n')).join('\n\n'),
      color: '#2ecc71',
    },
    {
      title: '🏆 OG',
      description: ['Dla wszystkich, którzy byli tu przed wielką przebudową. Tej rangi już nie da się zdobyć.', '• **zdjęcia** na czacie od razu', `• **+${money(ROLES.find((role) => role.key === 'og').income)}** z każdego \`/zbierz\``, '• **10%** więcej XP'].join('\n'),
      color: '#f5c542',
    },
    {
      title: '💎 Booster',
      description: [`• **+${money(BOOSTER_INCOME)}** z każdego \`/zbierz\``, '• **GIF-y, linki i zdjęcia** od razu', '• reszta nagród na {boosts}'].join('\n'),
      color: '#f47fff',
    },
    {
      title: '⭐ Wspierający kanał',
      description: [`• **+${money(SUPPORTER_INCOME)}** z każdego \`/zbierz\``, '• **GIF-y, linki i zdjęcia** od razu'].join('\n'),
      color: '#9be564',
    },
    {
      title: '🔥 Aktywny Tygodnia',
      description: ['Trzy najaktywniejsze osoby tygodnia dostają rangę, kasę i **XP x2**. Wyniki w poniedziałek o 18:00 na {events}.', 'Swoje miejsce sprawdzisz przez `/aktywni`.'].join('\n'),
      color: '#ff7a1a',
    },
  ];
}

/** Draft for the owner: goes to the staff chat, never to the public channel by itself. */
export const ANNOUNCEMENT_DRAFT = `# 🎉 NOWY PIKCZU CLUB
Zrobiliśmy cały serwer od nowa.

🏆 **Każdy, kto był tu przed zmianą, dostaje rangę OG.** Już nigdy jej nie rozdamy.
📈 Nowe rangi za poziomy, a z każdą bonusy: {perks}
💰 Ekonomia od zera, wszyscy startują równo. Nowe komendy \`/zbierz\` i \`/wyzwanie\` na {economy}
🔥 Co tydzień nagradzamy trzy najaktywniejsze osoby
🔔 Wybierz swoje pingi: {roles}

Widzimy się na {chat}!`;
