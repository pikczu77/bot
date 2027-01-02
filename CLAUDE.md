# Notes for Claude: Klubik Pikcza bot

This is the "Klubik Pikcza" Discord bot, a fork of TitanBot (discord.js 14). The owner (Pikczu)
writes in Polish. Keep this file current: add a dated entry under "Change log" for every
change you make, so the next session knows what was done and why.

## Never do
- Never run `npm start` with the real `.env`. The same token runs on the host, so you would log
  in as the live bot and touch production data.
- Never commit `.env`, `data/`, keys or the bot's address. **This repository is public.**
- Never remove bot commands on your own. List the candidates and let the owner choose.
  Never propose removing economy commands (the owner said the economy is very important).
- Never add a slash command for a setting the web panel can hold (owner, 2026-10-30: "jak moge zrobic cos na stronie
  internetowej to po co mi komenda"). Settings go to the panel; commands are for members and for what the panel cannot do.

## Test and ship
- `npm test` uses in-memory storage and mock Discord objects. All tests must pass.
- Boot check: from an empty folder run `node <repo>/src/app.js` with `DISCORD_TOKEN=invalid`.
  It must reach "Logging into Discord..." and fail only on the token.
- `npm run i18n` lists missing translations. English text in the source is the key. Polish lives
  in `src/i18n/locales/pl*.json`. Every user-facing string goes through `t` from `src/i18n/index.js`.
- Discord allows 100 global slash commands. Add features as subcommands of an existing command
  (see `createCommandGroup` in `src/utils/commandGroup.js`), not as new top-level commands.
- Release: `node scripts/publish.js --message-file <file>` regenerates `release-files.json`, runs
  the tests, commits everything (`git add -A`) and pushes `main`. The host pulls `main` at its next
  restart, which only the owner can do. If other Claude sessions have unfinished files in this
  folder, commit your own files by path and push by hand instead.
- `release-files.json` must match `src/` (`node scripts/release-files.js` rewrites it); a test fails otherwise.

## Economy map
- Upgrades (`/ulepszenia`): `src/services/economyUpgrades.js` (`UPGRADES`, prices, `staminaCooldown`).
- Payout scaling: `scaleEarnings(settings, amount, userData)` in `src/services/economySettings.js`.
  It applies the server multiplier and the Fortune upgrade. Pass `userData` at every payout.
- Casino and luck: `src/services/casino.js` (`applyLuck`, `luckPoints`, `takeLuck`, `checkBet`).
- Jail: `src/services/economyJail.js` (`assertNotJailed`, bail: `bailOffer`, `payBail`), bail button
  `src/interactions/buttons/economy/jail.js` (custom id `wiezienie:wykup`). Pass `{ settings, guildId }`
  to `assertNotJailed` so the jail message offers bail. A user error can carry buttons in
  `context.components`; `handleInteractionError` sends them with the embed.
- Jobs of `/work`: `src/services/economyJobs.js`, `src/commands/Economy/modules/work_shift.js`.
- Shop items and tiers: `src/config/shop/items.js`. Items with `retired: true` are not sold but
  members keep them, and they count as their `sameAs` item (`ownsItem`, `takeConsumable`).
- Collections: `src/services/collections.js` (rarities, golden/diamond versions, the 20 fish, the
  21 Club'o'mony cards, the 3 packs and their odds). `/paczka` and `/index`:
  `src/commands/Economy/modules/collection_view.js`, buttons `paczka:*` / `index:*` in
  `src/interactions/buttons/economy/collection.js`, sell menu `src/interactions/selectMenus/economy/index.js`.
  Member data: `cards` and `fishIndex` maps, key `<id>` / `<id>:golden` / `<id>:diamond`.
- `/pozwij`: `src/commands/Economy/modules/lawsuit.js` (`sueChance`), buttons `pozew:*` in
  `src/interactions/buttons/economy/lawsuit.js`, settings `commands.sue`.
- `/nagraj` (YouTuber job, was `/mine`): `src/commands/Economy/mine.js` (`VIDEO_RARITIES`,
  `rollVideo`). Internally it is still "mine": `settings.commands.mine`, `lastMine`, the `mine`
  upgrade and item chain, the `mine` cooldown type. Do not rename those ids: stored data uses them.
- Guide for the info channel: `src/commands/Economy/modules/economy_guide.js` (`/economy poradnik`),
  menu handler `src/interactions/selectMenus/economy/guide.js` (custom ids `poradnik:pokaz`,
  `poradnik:zmien`). The channel gets one short message with a topic menu; each topic opens as a
  private reply built from the server's settings at that moment, so it never goes stale. When you
  add or change an economy command, update `GUIDE_TOPICS` and the Polish text in `pl.eco-guide.json`.
  Visual check without Discord: dump the views to JSON and render a Discord-like HTML page, then
  screenshot it with headless Edge (`msedge --headless=new --screenshot=...`).
- Missions, badges, stats (since 2026-10-26): `src/services/progress.js`. Every earning command calls
  `recordProgress(userData, events, { settings, now })` before it saves and adds `progressEmbeds(progress, guildId)`
  to its reply (casino: `playRound` does it from `result.events`; blackjack: `finish`). Event keys = stat names:
  work, fish, nagraj, beg, slut, crime, crimeWin, jail, rob, robWin, sue, sueWin, daily, casino, casinoWin, jackpot,
  rouletteNumber, blackjackNatural, packs, earned (job money), fishRare, fishLegendary, videoViral, videoLegendary,
  wordle, quiz, trades. A new earning command must send its events too. Missions: 3 daily (new at Warsaw midnight)
  and 3 weekly (Monday), `MISSIONS`, paid at once times the server multiplier, a full set gives a free pack
  (`BONUS_PACKS`), one swap per period (`misje:zmien`). Badges: `ACHIEVEMENTS` with `progress(userData)`, paid once.
  Views: `modules/progress_view.js` (`/misje`, `/osiagniecia`). Day/week keys: `src/utils/warsawTime.js`.
  `progressOptions.enabled` is false under `NODE_ENV=test` (old tests check exact balances); `test/progress.test.js` turns it on.
  Since 2026-10-30 `/osiagniecia` has two sections and pages (`buildAchievementsView`, buttons `odznaki:<t|p>:<main|event>:<page>:<userId>:<viewerId>`
  in `interactions/buttons/economy/achievements.js`). Holiday badges: `eventBadge` with `startsAt`, `endsAt`; `badgeVisible` shows an unearned one only between them.
  Badge of a year (`YEAR_BADGES` in progress.js, `manual`): hidden until the server opens it on the New Year's Eve tab of the panel (`yearClaim`
  { enabled, startsAt, hours } in that event's store, `yearClaimState`); then a button `odznaki:rok:...` in the event section, `claimYearBadge` needs every
  rank of that year (every event that is on, in that year). A new year = a new entry in `YEAR_BADGES` and `ACHIEVEMENTS`.
  `loadBadges` also gives level badges for levels reached earlier. More events: level, robbed, bail, heistBank, clubWeekWin, eventPodium,
  casinoPayout, casinoDraw; best values `levelBest`, `casinoBiggestWin`, `casinoBestStreak`, `casinoBestLossStreak`; `dailySets`.
- `/napad` (team heist, since 2026-10-26): `modules/heist.js` (`HEIST_TARGETS`, `heistChance`, lobbies in memory),
  buttons `napad:dolacz|zapros|start|wyjdz:<id>` (`interactions/buttons/economy/heist.js`), invite picker `napad:kogo:<id>`
  (`selectMenus/economy/heist.js`). Settings `commands.heist` (cooldownMinutes, payoutPercent). Events heist, heistWin, earned, jail.
- Missions switch: `settings.missions` { enabled, rewardPercent } (`missionsEnabled`, `missionReward` in progress.js).
  Off = no missions are handed out or paid; stats and badges still count.
- Guide: bump `GUIDE_VERSION` in `economy_guide.js` when the channel message or the topic list changes; `refreshEconomyGuides`
  (ready event) edits the posted guides once.
- `/gielda` (since 2026-10-27): `src/services/stockMarket.js` (`COMPANIES`: 6 made-up companies, `advanceMarket` once an hour,
  log-price pulled 3% an hour towards the base, limits 20%-500% of the base, a headline shock 8-25% in 8% of hours; store
  `guild:{id}:stock-market`; job `stock_market`). Member data `stocks = { [id]: { shares, cost } }`. Settings `commands.stocks`
  { feePercent, maxShares }. Events stockTrades, stockProfit. Shares are safe from /rob; no multiplier or Fortune on prices.
- `/klub` (since 2026-10-27): `src/services/clubs.js` (store `guild:{id}:clubs`, lock key `#clubs` before member locks), invite buttons
  `klub:tak|nie:<clubId>:<userId>` (`interactions/buttons/economy/club.js`). Members carry `userData.club = { id, bonus, crew }`
  (`syncMembers`): `clubBonusPercent` in `earningMultiplier` (not /daily), `clubCrewBonus` in /napad. Settings `commands.clubs` { foundPrice }.
  Events clubJoin, clubDeposit. No weekly ranking since 2026-11-02 (owner): no `/klub ranking`, no prizes; stores may still hold `week`, `lastWeek`,
  members' `baseline`, all unused.
- Removed on 2026-11-02 (owner: "tygodniowe loterie i top cluby tygodnia mozna wyjebac"): `/loteria` and `services/lottery.js`. `services/lotteryRefund.js`
  pays back the tickets of the last open round once at start (`initFeatures`) and deletes `guild:<id>:lottery`. Badges `lottery_win` and `league_champ`
  are `retired`: shown only to who has them. The panel API ignores `lottery` and `commands.clubs.weeklyPrize` from an older panel page.
- `/nieruchomosci` (since 2026-10-27): `src/services/properties.js` (`PROPERTIES`, rent by the full hour, at most
  `commands.property.maxHours` waits, 3 upgrades +30% each, sale returns `sellPercent` of everything spent). Member data
  `properties = { [id]: { level, collectedAt, spent } }`. Rent: server multiplier and `incomePercent`, no Fortune or events.
  Events propertyBuy, propertyCollect, propertyIncome.
- Boosts (since 2026-10-29): `src/services/boosts.js`, `/boosty lista|kup`. Member data `boosts = { money: until, xp: until }`.
  `boostFactor` lives in `economySettings.js`: x2 inside `scaleEarnings` (with `userData`, stacks with the "kasa" event);
  XP boost = `xpBoostFactor` in `events/messageCreate.js` (message XP only). Max 24 h ahead. Prices `commands.boosts`.
- Prestige (since 2026-10-29): `src/services/prestige.js`, `/prestiz [osoba]` (private for the member), buttons
  `prestiz:start|tak|nie:<userId>`. `prestigeLevel` + `PRESTIGE_PERCENT_PER_LEVEL` in `economySettings.js`: +10% per level in
  `scaleEarnings`, 10 levels, costs `PRESTIGE_COSTS` (500k ... 30M of own cash + own bank). Reset: cash/bank to the start
  amounts, upgrades, stocks, properties. Kept: items, cards, fish, badges, club, marriage, boosts, candies.
- `/polacz karta [ile]` (since 2026-10-29): `src/services/cardMerge.js`, 5 copies (same version) -> 1 random card of the next
  rarity in the same version; legendary cannot. Event `merges`.
- Holiday events (since 2026-10-29): `src/services/seasonalEvents.js`, `SEASONAL_EVENTS` = Halloween 2026 (🍬, 29.10-2.11),
  Christmas 2026 (`swieta`, 🍪, 19-29.12), New Year's Eve 2026 (`sylwester`, 🎆, 30.12-2.01), Valentine's Day 2027 (`walentynki`, 💌,
  12-16.02), Easter 2027 (`wielkanoc`, 🥚, 25-29.03), Children's Day 2027 (`dzien_dziecka`, 🍭, 29.05-2.06), summer holidays 2027
  (`wakacje`, 🐚, 26.06-31.08, rank 10,000). Each: store `guild:{id}:<id>` (same shape as the first Halloween store, `totals` for the
  ranking, `dailyAmount`, `jobMin`/`jobMax`, `gameCandies`, `year` (the server picks it; `eventOf`), `rev`), member data `<id> = { year, candies, earned, upgrades, lastDaily }`
  (the field is `candies` for every event). One command for all: `commands/Economy/event.js`, `/event sklep|kup|zbierz|ranking|lista`
  (`sklep`, `kup`, `ranking` take an optional `event`; without it the running event, else the one in its extra shop day; prefix
  `!halloween|swieta|wielkanoc` = `!event`). Currency for messages in `handleSeasonMessage` (featureMessages.js, before the chat
  handler), for drops (`catchDrop` -> `seasonDropBonus`), for jobs and chat games (`addSeasonReward(guildId, userData, 'job'|'game'|
  'question')` inside the member's lock, then `noteSeasonGifts` after the save, `seasonGiftText` for the reply; called by work_shift,
  fish, mine, beg, slut, crime on success, quiz, wordle, question of the day), for an accepted `/randka` on Valentine's Day
  (`seasonDateReward`, `dateReward`; `marriedDailyPercent` on the daily). Job `seasonal_events` (announcement, its one-time edit when
  `announcement.rev` < `SEASON_REV`, end). Old stored settings are fixed when read (`migrate`). Event upgrades `SEASON_UPGRADES` (bag,
  daily, drops, lucky) bought with the currency in `/ulepszenia` folder `event` (`openSeason`, buttons `ulepszenia:event:<owner>:<id>`).
  Panel: `seasonal` list in the economy view, PATCH `seasonal.<id>` (and `halloween` = seasonal.halloween).
  Event ranks to wear (since 2026-10-30): `userData.eventRanks = { '<eventId>:<year>': { roleId } }`, `ownedRanks` (also finds old
  purchases: a held role that is an event's `roleId` or is named "<roleBase> <year>"), `wearRank`, `syncRanks`; one worn at a time.
- `/ekwipunek` and `/eq` (same command, `inventoryCommand(name)` in `commands/Economy/inventory.js`): `modules/inventory_view.js`
  (`loadInventory`, `buildInventoryView`, tabs przedmioty | boosty | eventowe), buttons `ekwipunek:tab:<ownerId>:<tab>`
  (`interactions/buttons/economy/inventory.js`), rank menu `ekwipunek:ranga:<ownerId>` (`selectMenus/economy/inventory.js`). Tests: `test/inventory.test.js`.
  A new year/holiday = a new entry in `SEASONAL_EVENTS` (+ texts in `pl.halloween.json`, a badge in progress.js).
- Tests: `test/economy.test.js`, `test/economy-views.test.js`, `test/economy-rules.test.js`, `test/progress.test.js`, `test/heist.test.js`,
  `test/market.test.js` (stocks, clubs, buildings, open trade offers), `test/halloween.test.js` (event, boosts, prestige, merging),
  `test/seasonal-events.test.js` (the later events, /event, jobs and chat games, Valentine's dates, old settings).

- `/wisielec` (since 2026-11-01): `src/services/hangman.js`, passwords `src/config/hangmanWords.js` (category = hint; only Polish letters without q, v, x, spaces, hyphens; a test checks it).
  Select `wisielec:litera:<gameId>:<1|2>`, button `wisielec:haslo:<gameId>`, modal `wisielec:odp:<gameId>`. One game per server, in memory (a restart ends it). Settings `commands.hangman` { reward, cooldownMinutes }. Event hangman, member field `lastHangman`.
- `/przypomnienia` (since 2026-11-01): `src/services/reminders.js` (`REMINDER_KINDS`, each `ready()` returns a marker or null), store `guild:{id}:reminders`, job `reminders`, menu `przypomnienia:wybierz:<ownerId>`, button `przypomnienia:wylacz:<guildId>` (also works in a DM, where there is no guild). Opt-in per member and kind. A new job with a break: add a kind here. Server switch `settings.reminders.enabled`.
- Economy statistics (since 2026-11-01): `src/services/economyStats.js`. `setEconomyData` reports every change of cash + bank through `noteMoneyChange`, so a new command needs nothing extra. Source = the trace context (`command` of `runWithTraceContext`: slash name or custom id, `job:<name>` from `startFeatureJobs`, `panel` from the panel API, the command name for prefix commands, no trace = `chat`). Add an alias in `SOURCE_ALIASES` when a custom id's first word is not the command's name, and a label in `ESRC` in pikczu `bot.html` for a job or a special source. Store `guild:{id}:economy-stats`, job `economy_stats`, `GET /api/v1/guilds/:id/economy/stats`. Member deletions (leaving, panel reset) are not counted as money out, only the snapshot sees them.
- Boosting the server (since 2026-11-01): `src/services/serverBoost.js`, `/booster info`, panel module "Boost serwera" (API `serverboost`, id `boost` in `bot.html`). Not `/boosty` (x2 potions, `services/boosts.js`): different thing, similar word. Settings `settings.serverBoost` { enabled, channelId, message, cashReward, pack, moneyPercent, xpPercent, eventMinutes }. Member flag `userData.serverBooster`: read by `serverBoostPercent` in `scaleEarnings` and `earningsLine`, and by `xpBoostFactor`. Store `guild:{id}:server-boost` (`members[id]` = active, since, nextRewardAt, rewards, lastThanksAt, lastEventAt, roleId, roleChangedAt). `processBooster` is the one place that decides; it is called from `guildMemberUpdate`, the system message of a boost in `featureMessages.js` (`BOOST_MESSAGE_TYPES`) and the job `server_boost` (every 10 min; `guild.members.fetch()` once an hour, because `guildMemberUpdate` does not fire for an uncached member). All can fire for one boost, so decisions are made and saved inside the `#server-boost` lock, before the member's lock. `nextRewardAt` survives the end of a boost, so off and on pays nothing extra. Money is traced as `job:server_boost` for the statistics. Stat `boostRewards` drives the badges `server_booster` and `loyal_booster`. No own role: `/booster rola` was removed on 2026-11-01, see the change log; do not offer it again. Info message "Co daje boost serwera?" (`boostInfoMessage`, `postBoostInfo`, `refreshBoostInfo`; store field `info` { channelId, messageId }): posted from the panel (`postInfo: channelId`), every other panel save edits it, button `booster:status` (`interactions/buttons/economy/booster.js`) = `/booster info` privately. `perkLines` lives in the service and feeds both. Tests: `test/server-boost.test.js`.

## Server rebuild map
- `/bot przebuduj` and `/bot cofnij` (since 2026-12-29, server owner and bot owners only): `src/commands/Core/modules/przebuduj.js`, custom ids `przebudowa:*`
  (`interactions/buttons/core/rebuild.js`, `interactions/modals/core/rebuild.js`). Engine `src/services/serverRebuild.js`; what the server looks like
  (channels, roles, permissions, texts, prices) is data in `src/config/serverBlueprint.js`, Polish only.
  Newer plan on a server that was already rebuilt: `src/services/serverUpdate.js` (`runUpdate`, `listLeftovers`, `cleanUp`), started from the API
  (`GET`/`POST /guilds/:id/rebuild`, body `{ action: 'update' | 'cleanup', confirm: <guild id> }`) or, for the clean-up, from `/bot sprzataj`.
- **Club economy** (`settings.workCode` on): the commands of the old economy are off (`src/config/commands/clubEconomy.js`), coin picture `services/club/coin.js`.
- **Announcements by the bot**: `src/services/announcer.js`, panel module `announcements`. **Who leaves and comes back** gets roles and nick back:
  `src/services/memberMemory.js` (staff roles never by themselves; a note goes to the staff chat).
- `buildPlan` changes nothing. Channels are matched by folded name (`aliases`), then by the job a module gives them (`readBindings`), so their history stays.
  Nothing with messages is deleted: unknown channels go to the hidden `📦 ARCHIWUM`. `KEEP_CATEGORIES` (Club SMP, tickets) and `keepSet` (whitelist, console,
  counting, temporary rooms, event ranks) are never touched. Flags `e` economy, `l` levels, `r` old roles, `a` archive.
- First step = snapshot in `data/przebudowa/` (read back before anything changes) and a copy on #kopie. `undoRebuild` uses it: deleted roles get new IDs.
- Modules are wired through `PANEL_MODULES` in `panelApi.js` (the same checks as a save in the panel). A failed piece is a warning, the rest goes on.
- OG: everyone who joined before `og.cutoff`, in the background, resumed at start (`resumeRebuild`), given back to those who return (`restoreOg` in `guildMemberAdd`).
- Settings the rebuild changes are in the snapshot by name (`settingKeys`), never by prefix: the copy goes to a channel and the Minecraft panel key must not be in it.
- A rerun finds its pieces by saved id, then exact name, then `aliases`. Two roles must never fold to the same name (a test checks it): "Pikczu" is a rank, "Ping Pikczu" a ping.
- Activity (`src/services/activity.js`, `/aktywni`): message 3 points, voice minute 1; Monday 18:00 the best three get role, money, x2 XP; channels "Król dnia" and
  "Zielony" (newest member); the role "Najbogatszy" once a day. `/wyzwanie`: `src/services/challenge.js`.
- The club economy (`src/services/club/`, look in `look.js`), copied from the owner's film "1 do 1", Polish only, no `t`: `/work` paid at once (`clubWork.js`, on when
  `settings.workCode`; job contracts otherwise), `/saldo` = `/balans` = `/hajs` and `/topka`, `/topkasa` (`account.js`, `history.js`), `/lotto` (`lotto.js`, 18:00), `/crypto`
  (`crypto.js`, real prices from CoinGecko, no price = no trade), `/shop` with stock and time (`clubShop.js`, `tempRoles.js`; tools stay in `/sklep`), `/kolor`, GIF archive
  (`gifs.js`), spam trap (`trap.js`, closed until the owner opens the channel). `/collect`, `/autocollect`: `src/services/roleIncome.js`. Buttons, forms and menus: the
  `clubEconomy.js` files. The files `club.js` belong to `/klub`, `shop.js` to `/sklep`: do not mix them up.
- Level-up picture: `renderLevelCard` in `profileCard.js`, only on the picked level channel; text tokens `{xpLeft}`, `{next}`. Level role names: "LVL 10 · Title".
- Tests: `test/server-rebuild.test.js` (a mock server that really changes), `test/activity.test.js`, `test/club-economy.test.js`.

## Klubiś (the bot answers messages)
- Since 2026-11-01: `src/services/klubis.js`, skills `src/config/klubisReplies.js` (Polish only, clean for young members), panel module "Klubiś pisze"
  (API `klubis`). Store `guild:{id}:klubis` { enabled, mentions, phrases, chance, cooldownMinutes, channels }. Called = a mention (also of the bot's
  own role), a reply to the bot, or its name (`klubiś`, `klubisiu` ... folded; NOT `klubik`, the server's name, and not `klubie`): a skill answers,
  else a "still learning" line; one answer per member per 5 s. Since 2026-11-02 a called ordinary answer goes out with `replyChance` % (15), a skill with
  `important` / `serious` or a fact, a memory question or something learned always; on a `talkChannels` channel every message is answered, without a call or
  the chance (owner). A held back answer still keeps what the member said (`silent`). Not called: only `alone` skills (hello, morning, evening, good night, bye, back, meal, bored, gg, "co tam", "co robicie"), only
  messages of at most 8 words, with `chance` % (not for `always` skills: "co robicie") and `cooldownMinutes` per channel and skill. Breaks live in memory. Typing shown for up to 2.5 s (0 in tests).
- Taught answers = the old auto-responders of `tagService.js` (`responders` in store `guild:{id}:tags`), now edited only in the panel (whole list
  in `PATCH /klubis`): `responses` = several answers, one at random (older entries with one `response` still work). They run first
  (`handleTagMessage`), behind Klubiś's switch and channel list; Klubiś answers only when they did not. Order in `featureMessages.js`: after
  automod, Minecraft, picture channels, events and the chat channel (question of the day replies and drops are never answered by Klubiś).
- Answers about the server: `KLUBIS_STARTER`, added once by `loadTags` (`starterVersion`, see the change log 2026-11-01). Tests: `test/klubis.test.js`.
- What it remembers (since 2026-11-01, comment at the top of `klubis.js`). A talk = { skillId, said, asked, at }, in memory only: `sentTalks` by the id of Klubiś's message (a reply, also by another member), `lastTalks` per member and channel (a call by name, 10 min). `followUp` reads a short reply against the talk: `KLUBIS_FOLLOW_KINDS` (recall, more, why, what, really, yes, no, laugh, good, bad), lines in `KLUBIS_FOLLOW_SKILLS[skillId][kind]`, then `KLUBIS_FOLLOW[kind]`, else the normal skills. {asked} = `quoteOf` of the member's words, {said} = Klubiś's line. A skill with `serious: true` (`crisis`, `sad`) answers every reply with its own lines, never a joke. A new skill that makes a joke or a claim can add its own follow-ups there.
- Long memory: store `guild:{id}:klubis-memory` { members: { [id]: { talks, firstAt, lastAt, name, age, city, likes, dislikes, plays } } }, written through `writeMemory` (one write at a time per server), only for a call, only with the panel switch `memory`. `factsOf` in `klubisBrain.js` reads the sentence; never a phone number, address or password (`SECRET`), because Klubiś says what it knows on the channel. `recalledLine` and `aboutLine` say it back to the member; `klubisFact` tells someone else only likes, games, level and join date. A given name replaces {user}. `forgetKlubisMember`: "zapomnij o mnie" and `/wipedata`. Taught answers (`handleTagMessage`) are not part of a talk: they are sent without a reply and Klubiś does not know them.
- Reading a sentence: `src/services/klubisBrain.js`, words and lines `src/config/klubisGrammar.js`. `parseSentence` finds who it is about (me, you, other), the verb from `VERB_GROUPS`, a negation, the past form, a question; `reflect` says it from the other side ("lubię pizzę" -> "lubisz pizzę"); `understand` picks lines for that kind of sentence. No AI: it reads the shape of a sentence, not its meaning. To teach it a verb, add a pair to `VERB_GROUPS`. Order in `klubisAnswer`: a real fact, a follow-up to the talk, the member's memory, a skill without `broad`, a `topic` skill for a question, `understand`, the rest. `broad`: 'topic' lines answer questions, 'talk' lines also fit a sentence, 'catch' is last.
- Relationships and notes (`relationshipOf` in `klubisBrain.js`): "jestem w związku z @kto", "chodzę z Anią", "moja dziewczyna to Ania" keep the sentence said back in `partner`, mentions included; "kocham X" goes to `loves`; "zapamiętaj, że ..." to `notes`. Asked by "kogo kocham", "z kim jestem", "co zapamiętałeś". Marriage from `/slub` answers first.
- The notebook: `member.said`, the last 60 sentences a member said about themselves, kept as said back (`notebookLine`), searched by `searchNotebook` when they ask about themselves. No phone numbers, addresses, passwords or touchy words (`SECRET`, `touchyKind`). Only said back to that member. Real skills in `klubisFacts.js`: dice, coin, a number, "na ile procent" (always the same for the same words), days to a holiday (`DATES`), reminders in memory (`setReminder`: 3 per member, 24 h, a restart forgets them), role names, join date. `choiceOf` picks one of the member's own short options.
- Polish forms (`klubisBrain.js`): `verbFrom` conjugates: the table `VERB_GROUPS`, then the past, the conditional, "we", then any verb by its ending (`YOU_TO_ME`, `ME_TO_YOU`; "I" only when the ending is clear, because "szkołę" also ends in ę). `plural` = 1 rok, 2 lata, 5 lat: use it for every number with a noun. `wordStem` strips case endings and knows k/c, g/dz, r/rz, for finding knowledge in any case. `WITH_ACCENTS` writes common words typed without Polish letters properly when they are said back. Nouns said back keep the member's own case, because the verb stays the same.
- Bait (`touchyKind`, `TOUCHY_WORDS` in `klubisGrammar.js`): Klubiś says a member's words back, so a message with a touchy word gets `WONT_TOUCH`, is never quoted and never stored, before any skill. Questions to Klubiś about itself ("lubisz X?") get a yes only for `SAFE_LIKES` or a topic, otherwise `ASKED_UNKNOWN` without the words back. Lines that agree (`likeSafe`, `wantSafe`) are for those too. The list can only catch what it names, which is why the second rule exists: do not bring back a yes to unknown words.
- Knowledge: `src/services/klubisKnowledge.js` (`knowledgeAnswer`), texts `src/config/klubisKnowledge.js` (`FACTS`, `NAMED`, `RECIPES`, `CAPITALS`: only what does not go out of date), `src/config/klubisKnowledgeData.js` (Club SMP items and recipes, videos; made by `node scripts/klubis-knowledge.js ../../pikczu/tools/pikczu-pl`, run it again after the site's data changes), plus `QUIZ_QUESTIONS` and `DAILY_TRIVIA`. A word group = alternatives by |, each the beginning of a folded word. It answers only questions: not a sentence about the member, not a question about Klubiś itself. While a quiz question or the question of the day pays, the same question gets "nie podpowiadam" (`asksLiveQuestion`). To add a fact, add a line to `FACTS`.
- Questions about the server (since 2026-11-02): `src/services/klubisServer.js` (`serverAnswer`, called inside `klubisFact` after the role names): boost perks from the panel settings, who boosts, how and what it costs; channels found by their names (`TOPICS`: a question word plus a topic, the member must see the channel); tickets, reports and appeals; who is staff (permissions); the warning ladder and when warnings go; "czy można ..." for rule topics gets no; level roles; the Minecraft whitelist; giveaways running; who is on voice; `QA` = common questions with one right line. Members rarely write "?", so `ASKS` takes question words without it (and `ASKS_TOPIC` in `klubis.js` for the topic skills). `pikczuLine`: a yes/no about Pikczu nothing knew is never a coin toss. Topic skills pick the line that shares a word with the question (`fittingLines`). To check a change, run many phrasings through `klubisAnswer` and read them; the test "server questions in many forms" holds the main ones.
- Claude (since 2027-01-02): `src/services/klubisAi.js`, instructions `src/config/klubisPrompt.js`, on only with `ANTHROPIC_API_KEY` in `.env` (also `KLUBIS_MODEL`, default `claude-sonnet-5-6`, and `KLUBIS_DAILY_LIMIT`, default 400 answers a day, one member at most 30% of them). `handleKlubisMessage` first does everything as before; the line it picked is said when Claude gives none (no key, limit, no credits, error, refusal, a banned word in the answer) and goes along as a hint when it holds data. Never worded by Claude: the helpline, "zapomnij o mnie", slurs, `info.exact` from `klubisFact`. Errors 400-404 (credits, key) turn it off for an hour, then one try. `inTurn` = one answer at a time per channel, the newest waiting message wins. Talk context: a talk channel sends its last 16 messages, any other channel only this member's own talk. Sent to Anthropic: text, the nick, likes and notes; not ids, age, city, pictures. `aiStatus` is in the panel API under `klubis.ai`. Tests use the real SDK against a local fake server (`test/klubis-ai.test.js`).
- Without Claude (2027-01-02): `klubisFactsMore.js` (about 200 more facts, a small English dictionary), `NOT_KNOWN` instead of a made-up joke for a question about the world, `UNSURE_WORDS` (a pet's name or an innuendo, decided by animal words in the talk), skill `looks`.
- Nick colours: `src/services/club/colorRoles.js` puts every `/kolor` role right under the lowest staff role, or right above the holder's own rank when that is higher. Checked every minute in `runClubShop`.
- Real answers: `src/services/klubisFacts.js` (`klubisFact`): money, level, warnings, cards, the daily, member count, owner, date and time, sums (`sumOf`), the running event, another member by a mention, what the channel talks about (in memory, 40 messages per channel). Add a question there when the bot has the data.

## Data copy
- `src/services/dataBackup.js`: once a day (`hour`, Warsaw time, default 4:00) one gzipped JSON with this server's keys only (`guild:<id>:*`, `user:<id>:*`) goes to the channel picked in the panel (module "Kopia danych", API `backup`, `sendNow`). Channel open to @everyone = refused when saving and again before every send. Secrets are removed by field name (`SECRET_FIELD`); **a new secret field in a store must match that pattern**. Over 8 MiB the file goes as parts, one part per message. Old copies stay on the channel. TTL of a key is not kept.
- Restore (bot stopped): `node scripts/restore-backup.js <copy or parts> --storage data/storage.json`. Replaces that server's keys, keeps other servers and a Minecraft key still in the file, saves the old file as `storage.before-restore-<time>.json`. Key `bot:warnings-reset:*` is not in a copy: on an empty file also set it, or `resetAllWarningsOnce` wipes the warnings at the next start.

## Economy rules the owner set (keep them)
- `/rob` takes 80% of the victim's cash and 50% of the bank. Each "Bank security" level takes
  10 points off the bank share, down to 10%.
- Luck adds percentage points to the win chance (40% with luck +3 is 43%). Luck upgrade:
  +1 point per level, 15 levels. All luck sources together give at most +25 (cap); since 2026-10-26 +20 (owner). Since
  2026-10-15 the Diamond Clover gives +5 (owner), so the real best is 15 + 5 + 4 = 24.
  Bets that pay more than x2 get fewer points, `(2 / payout)^2` of them; the owner wanted big
  payouts (roulette number x36) to get "an even smaller chance".
- Fortune: 5 levels, +10% of every payout per level (max +50%), expensive (25,000 doubling to
  400,000). It multiplies work, mine, fish, crime, slut, beg, `/daily`, chat money and level-up money.
- Stamina: 10 levels, -5% per level (max -50%). It shortens the breaks of every earning command
  and the casino. Not `/daily`, not jail.
- Jail (after a failed `/crime`) blocks `/work`, `/mine`, `/fish`, `/beg`, `/crime`, `/slut`,
  `/rob` and the casino. `/daily`, bank, `/pay`, shop and upgrades still work.
- Bail: leave jail at once for 2,000 (owner: "wykupic sie z wiezienia za 2000").
- `/nagraj` works like `/fish`: each video has a rarity and a view count; common pays little,
  legendary a lot. Items: Computer (needed), Internet +50%, Better Internet +100%. `/work` items:
  Pen +50%, Suit +100%. What members bought before stays with them and counts as the new item.
- Club'o'mony packs (`/paczka`): Starter 1,500 (1 card), Collector 5,000 (2), Legend 10,000 (3).
  A common card is worth about $2, a legendary 15,000-30,000. Legendary chance: highest in the
  Legend pack, tiny but real in the Starter pack. Packs must stay "not too OP": on average a pack
  returns less than it costs. Golden x1.2, diamond x1.6 (cards and fish).
- `/pozwij`: any amount; the higher it is, the lower the chance (shown before the case starts,
  with buttons to raise or lower the amount). "Street smarts" (upgrade id `crime`) counts for it.

## Automod map
- `src/services/automodService.js` (`checkMessage`, rules, free hours), lists in `src/config/automodPresets.js`.
- Rule `slurs` (owner: slurs like the n-word or "cwel" are never allowed, "nawet po 22"): on by
  default, checked before every other rule, ignores the words rule's free hours and free channels,
  reads digits/symbols as letters (`findSlur`). Keep it that way. Since 2026-10-26 its preset also
  holds sexual words that are never allowed on a server with young members (nudes, pedofil, porn).
- `rules.words.freeChannels`: channels where swearing is allowed (the owner's #wulgarny-chat).
- Who is checked (since 2026-11-01, owner): slurs and banned words apply to everyone, moderators (Manage Messages),
  administrators and exempt roles too (`swearingOnly` in `runAutomod`, option of `checkMessage`). Those people still
  skip the other rules (links, caps, spam ...). Exempt channels skip everything. Test: `test/automod-staff.test.js`.
- Night channels: `src/services/nightChannel.js`, settings `nightChannels: [{ channelId, from, to }]`
  (max 10, text or voice) in the automod config, job `night_channel` every minute
  (`src/services/features.js`), also run after a panel save. Remembers who could see each channel
  before closing (store `night-channel`, `{ channels: { [id]: state } }`) and restores it.

## Minecraft whitelist map
- `src/services/minecraftWhitelist.js`: Pterodactyl client API (default panel `https://ptero.mathost.eu`,
  the owner's paid MatHost server), channel handler `handleWhitelistMessage` (called from
  `src/events/featureMessages.js` after automod), `releaseMemberOnLeave` (from `guildMemberRemove.js`).
  Store `guild:{id}:minecraft-whitelist`: `enabled, channelId, roleId, removeOnLeave, panelUrl,
  serverId, apiKey, members: { [userId]: { name, at } }`.
- Commands: `/minecraft whitelista ustaw|dodaj|usun|lista|wylacz` in
  `src/commands/Minecraft/modules/whitelist.js`; the `ustaw` form is modal `whitelista:ustaw:<channel>:<role|->:<1|0>`
  (`src/interactions/modals/minecraft/whitelist.js`).
- The API key is secret: it is typed only into the private form, never returned by any reply, panel
  endpoint or log, and a saved key is never sent to a different panel address. `wylacz` deletes it.
- Web panel (pikczu.pl/bot, module "Minecraft"): `GET` / `PATCH /api/v1/guilds/:guildId/minecraft` in
  `src/api/panelApi.js` (`minecraftView`, `applyMinecraft`), also `modules.minecraft` in `GET /guilds/:guildId`.
  The view has `hasKey` instead of the key; `members[userId] = { name, at, user }` (`user` = Discord name).
  PATCH takes `enabled, channelId, roleId, removeOnLeave, panelUrl, serverId, postGuide`; `apiKey` in the body
  is refused (400). A different `panelUrl` is refused while a key is saved; a new `serverId` is first opened
  with the saved key (same panel). A new channel (while on) or `postGuide: true` posts the guide message.
  Saves go through `updateWhitelistSettings` (same lock as the member changes).
- Console channel: `src/services/minecraftConsole.js` (`handleConsoleMessage`, called from
  `featureMessages.js` after the whitelist handler), channel picked in the web panel (the command went on 2026-10-30)
  (no channel = off). Same store and panel key as the
  whitelist, field `consoleChannelId`. Only Administrator / server owner / bot owners may run
  commands (and set the channel): the console can op players and stop the server. Output is read
  from the panel websocket (`GET /websocket`, `ws` with `origin` = panel address, Wings checks it;
  confirmed on the real MatHost panel 2026-10-23), for `consoleTiming.outputMs` after the commands.
- Chat link (since 2026-10-26): `src/services/minecraftChat.js`, channel picked in the web panel (the command went on 2026-10-30)
  (no channel = off). Same store and panel key, fields
  `chatChannelId`, `chatEvents`. One long-lived panel websocket per guild reads the console (`parseChatLine`:
  vanilla/Paper chat, joins, leaves, advancements, deaths, start/stop); chat goes out through a "Minecraft"
  webhook with the player's name and mc-heads.net head (plain bot messages without Manage Webhooks), never pings.
  Discord messages on the channel become `tellraw @a` (`handleChatBridgeMessage`, after the console handler;
  bot and webhook messages are skipped earlier, so no loop). Job `minecraft_chat` every minute opens/closes the
  sockets (`syncChatBridges`), a dropped socket retries after 30 s ... 5 min. Panel API: `chatChannelId`,
  `chatEvents` in `minecraftView` / `applyMinecraft`. Chat plugins that change the console format are not read.
- Tests: `test/minecraft-whitelist.test.js` (fake panel and fake Mojang API through `globalThis.fetch`),
  `test/minecraft-panel.test.js` (panel API over HTTP, fake hosting panel), `test/minecraft-console.test.js`
  (fake websocket through `consoleSocket.create`), `test/minecraft-chat.test.js`, `test/minecraft-server.test.js`.
- Power and backups (since 2026-10-26): `src/services/minecraftServer.js` (`serverStatus`, `sendPower`, `createBackup`,
  `tickBackup`), `/minecraft serwer` in `src/commands/Minecraft/modules/server.js` (backup schedule: panel only since 2026-10-30), buttons
  `mcserwer:start|restart|stop[:tak]|kopia|odswiez` (`src/interactions/buttons/minecraft/server.js`). Administrator only
  (`canUseConsole`). Store fields `backupEveryHours`, `lastAutoBackupAt`, `lastBackup`. Job `minecraft_backup` every minute.
  Automatic backups are named `Discord auto ...`; a full plan deletes only the oldest unlocked automatic backup. Panel API:
  `backupEveryHours` (0-168) in PATCH, `chatRecent` (last 30 chat lines, memory) and `lastBackup` in the view.
- Public status for pikczu.pl/smp (since 2026-10-26): `src/services/minecraftLive.js`, job `minecraft_live` every minute
  for each guild with a connected whitelist panel: panel `/resources` (state, uptime) + mcsrvstat.us ping at the address of a
  `/minecraft track` server on that guild, else the panel's default allocation (`GET ''`, cached 1 h; `0.0.0.0` = no
  address, the poll fails). "Since" in memory (a chat-bridge join line gives the exact minute), "last seen" in the store
  `guild:<id>:minecraft-live` (`seen`). A sample of names (names < count) never marks anyone as gone. Panel API
  `GET /api/v1/minecraft/live` -> `{ servers: [{ guildId, checkedAt, state, startedAt, count, players }] }`, players =
  online first (longest playing first), then the whitelist nicks with `lastSeen`. Since 2026-10-30 the whitelist nicks are the
  server's `whitelist.json` (panel file API, `readWhitelist`, read at most every `liveTiming.whitelistMs` = 5 min, names only,
  kept in the store field `whitelist`; a failed read keeps the old list) plus the nicks signed up through the bot, each nick once. The owner's rule: the Club SMP is a private
  SMP of YouTubers - this view must never carry the address, version, player limit, Discord names or chat
  (`test/minecraft-live.test.js` checks the response text).

## Music map
- Riffy 1.0.12 + public Lavalink v4 nodes from `lavalink/nodes.json` (no own Lavalink server).
  `src/services/music/riffySetup.js` subclasses Riffy: node order from `nodeHealth.js` (`rankNodes`:
  playing players per core, CPU, lost audio frames, 3 min penalty after a failure) instead of Riffy's
  REST call count; endless reconnects (Riffy deleted a node after 3 tries); no 30 s retry on 5xx;
  `prepareNode` drops events from a node a player has left.
- `playerRecovery.js`: a failed or stuck track moves to another node and continues at the same second
  (max 2 moves per track), a dropped node's players move, a node losing >4% of frames is left
  (checked every minute). `movePlayer` sends `channelId` with the voice data (Lavalink 4.2 needs it).
- `musicActions.js`: `resolveTracks` asks the player's node, then the others; plain text tries
  ytmsearch, ytsearch, scsearch. `cleanQuery` cuts YouTube Mix (`list=RD`) links to the song.
- Look: `musicEmbeds.js` (player message, `/play` answer, queue). Text in `pl.music.json`.
- Volume default 100 and max 100: any other volume makes the node re-encode the audio.
- Before changing nodes: probe them (`/v4/info`, `/v4/loadtracks`, and a player without voice:
  `TrackStartEvent` = the node can stream, `TrackExceptionEvent` = it cannot).
- Own Lavalink server (since 2026-10-26, owner's guide in `lavalink/README.md`): `LAVALINK_HOST` in `.env` adds a
  node named `LAVALINK_NAME` (default `Wlasny`) before the public ones; `rankNodes` puts it first while it is not
  cooling down and loses at most 4% of frames. `LAVALINK_ONLY_OWN=true` drops the public nodes.
- Tests: `test/music.test.js`. Voice itself cannot be tested without the live bot (owner checked it 2026-10-26).

## Change log
- **2026-10-14 evening** (not yet live; the owner must restart the bot after the push):
  - Luck model changed from a relative multiplier to percentage points (owner's request).
    Luck upgrade 10 to 15 levels. Total luck capped at +25 (owner's answer). To keep each source
    useful under the cap I lowered the items (my decision): golden clover 10 to 4, diamond clover
    15 to 6, Lucky Clover 10 to 4, Lucky Charm 5 to 2. Max = 15 + 6 + 4 = 25.
  - New upgrade "Fortune" (💰, id `fortune`). My decisions: it does not apply to casino wins,
    robberies or `/daily` interest; it is counted last, after all other bonuses.
  - Stamina 8 to 10 levels, now also on `/crime`, `/slut`, `/rob` and the casino.
  - Jail now blocks all earning and the casino (owner: "wiezienie ma powodowac ze nie mozesz pracowac").
  - `/work` job offers show the member's server level in the title, and how many levels are
    missing to the next job.
  - New `/economy poradnik [kanal]`: posts the economy guide (7 embeds, 2 messages). Running it
    again in the same channel edits the same messages. Message ids are stored in
    `guild:{id}:economy-guide`. The owner wants it in `#ekonomia-info`.
  - Note for balance: with the live server's `/gamble` at 50% and x2, +25 luck gives 75% and a
    profit on every bet. A max bet or a lower win chance would limit that; the owner has not chosen.
- **2026-10-14 ~19:15** (owner: the first guide "wygląda jak sraka", wants to pick a tutorial):
  - `/economy poradnik` now posts ONE message with a topic menu (10 topics: first steps, earning,
    bank and robberies, casino, luck, upgrades, shop, jail and breaks, dates and marriage, all
    commands). A pick opens the tutorial privately (ephemeral) with its own menu to switch topics.
    The channel menu is reset by answering with `update`, the tutorial comes as a `followUp`.
  - Re-running the command replaces the old 2-message guide (stored ids) with the new message.
  - Breaks read "1 h 30 min" / "24 h" instead of "1d".
  - Upgrade effects name their command ("+30% /work pay" instead of "+30% earnings"), also in
    `/ulepszenia` and the earning messages.
- **2026-10-15** (owner: "zrob zeby mozna bylo wykupic sie z wiezienia za 2000"; live after the
  owner restarts the bot):
  - Bail: every jail message (the failed `/crime` and each blocked command) shows
    "🔓 Wykup się ($2,000)". Pressing it pays from cash first, then bank, and ends jail at once.
  - New setting `commands.crime.bailPrice` (default 2000, 0 = no bail). The panel shows the field
    "Wykup z więzienia" under /crime only when the bot returns it, so an older bot never gets it.
  - My decisions: no new command (the button is enough and keeps the command count); whoever
    presses the button pays their own bail (no owner id in the custom id, because the jail check
    does not know the member's id everywhere); the price is fixed (no server multiplier, no
    Discount upgrade, no Fortune); the guide's jail topic shows the price.
- **2026-10-15 ~07:00** (owner: change the miner job to a YouTuber job, keep what members bought,
  sell computer, internet and better internet; `/work` items become pen and suit; like fishing,
  show the views, legendary pays a lot, common little). Live after the owner restarts the bot:
  - `/mine` is now `/nagraj` (owner picked the name). Prefix `!mine`, `!yt`, `!youtube` still work.
    Same file `mine.js`, same internal id "mine" (settings, cooldown, upgrade, item chain).
  - Rarity chances 50/25/15/8/2% (common, uncommon, rare, epic, legendary), pay multipliers
    x0.4 / x0.8 / x1.5 / x3 / x8 of a base between the server's min and max (average ≈ x1.03, so
    the economy stays where it was). Views: 50-2,000 / 2k-25k / 25k-250k / 250k-1M / 1M-10M.
    Within a rarity more views also pay more (one random position drives both). My numbers.
  - New items: `pc` Computer 2,500 (needed), `internet` 18,000 (+50%), `fiber_internet` Better
    Internet 50,000 (+100%); `pen` 8,000 (+50% /work), `suit` 25,000 (+100% /work, needs the pen);
    `clickbait` Clickbait Thumbnail (next video: double views and pay, priced like the old dynamite).
  - Retired (not sold, kept, owner chose "count as the new ones"): pickaxe = pc, steel pickaxe =
    internet, diamond pickaxe = better internet, laptop = pen, gaming computer (`computer`) = suit,
    dynamite = clickbait. `/ekwipunek` shows "→ works as ...". Shop price overrides stored for the
    old ids are ignored; the new items start at the default prices.
  - The "Mining" upgrade is now "YouTube" (🎬), same id, levels kept. Guide, `/ulepszenia` and the
    panel (pikczu.pl/bot, Ekonomia > Zarobki: card "/nagraj") updated. Tests: `test/nagraj.test.js`.
- **2026-10-15 ~07:20** (owner, three messages: a card collection job where you spend to earn,
  "Club'o'mony", 3 packs from weak to best, 1/2/3 cards, common $2, legendary 15-30k, starter pack
  1,500, best 10,000, not too OP but a chance to get rich; then "niech będzie /index", fish collected
  there too, more fish, golden x1.2, diamond x1.6; then `/pozwij`). Live after the owner restarts the bot:
  - `/paczka [rodzaj]`: buys and opens a pack (cash first, then bank; blocked in jail). Without a
    choice it lists the packs with odds. After opening: "Sell these cards", "Your index", and a
    button per pack. Packs and card names are mine: Starter (📦 1,500, 1 card), Collector (🎁 5,000,
    2), Legend (👑 10,000, 3). 21 cards (parody names, e.g. Bulwazaur, Iwi, Czaryzard, Król Pikczu
    30,000). Average return 84% / 88% / 92%; a legendary in 0.6% / 3.4% / 11% of packs (my numbers,
    checked by `test/collections.test.js`). Card values are fixed: no multiplier, Fortune or Discount.
  - Golden (5%, x1.2) and diamond (1%, x1.6) versions for cards and fish (the owner said "etc.";
    I applied it to both).
  - `/index [osoba] [zakladka]`: cards tab (X/21, value, ❔ ??? for missing ones, sell menu for one
    card, "Sell duplicates" keeps one of each version, pack buttons) and fish tab (X/20 species).
    Someone else's index can only be looked at.
  - `/fish`: 20 species (was 9). My change: the fish now sets the pay like `/nagraj` videos
    (common x0.4 ... legendary x8 of the server's min-max, average ≈ x1); before, the rarity was
    only a label. The owner's earlier message assumed fish already worked that way.
  - `/pozwij osoba kwota`: private preview with the chance and buttons -50% / -10% / +10% / +50%,
    "Sue (X%)" and "Cancel"; the result is posted in the channel. Chance = 60% x (1 - amount /
    defendant's cash+bank)^2, at least 1%; the amount can never be more than they have. Won: the
    defendant pays (cash first, then bank), the plaintiff gets the amount + Street smarts bonus.
    Lost: 20% court costs to the defendant (Insurance pays them once). Break 60 min (Stamina
    shortens it), defendant needs at least 500, no spouse, blocked in jail. Settings
    `commands.sue` (panel card "/pozwij", shown only when the bot returns it). My decisions: no
    jail for a lost case, no Fortune or server multiplier on the payout.
  - 74 commands now (was 71).
- **2026-10-15 ~16:00** (owner, three Discord messages: admin option to reset one member's
  money, get someone out of jail or remove upgrades one by one or all; Diamond Clover 5%; in
  the upgrades show that the full fish deck gives +50% fishing money and all cards +20% from
  all jobs). Live after the owner restarts the bot:
  - `/economy gracz osoba` (Manage Server): private view with cash, bank, jail, upgrades; buttons
    "Reset money" (asks first; cash/bank = the server's starting amounts, the member's own account
    only - items, cards, fish and upgrades stay), "Free from jail", "Remove every upgrade" (asks
    first), menu "Remove one upgrade". Code: `modules/economy_admin.js`, custom ids `ekoadmin:*`.
  - Diamond Clover +6 -> +5 (luck best 24 now, under the cap 25).
  - Collection bonuses (`services/collections.js`, read in `earningMultiplier`): every fish species
    caught once = +50% on `/fish`; at least one copy of every card = +20% on `/work`, `/nagraj`,
    `/fish`, `/beg`, `/crime`, `/slut`, `/pozwij` (not `/daily`, my reading of "all jobs").
    Added to the upgrade bonus, not multiplied. Shown in `/ulepszenia` (field "📖 Kolekcje"),
    `/index` and the guide; the sell menu warns before the last copy of a card goes. My decision:
    the card bonus needs the cards held now, the fish bonus counts every catch ever.
    `/beg` now also uses `earningMultiplier(userData, 'beg')` (only the card bonus applies there).
  - Tests: `test/admin-bonus.test.js`.
- **2026-10-16 morning** (owner, Discord messages: "na nigger, cwel i tego typu podobne słownictwo
  nie pozwalam nawet po 22"; #wulgarny-chat visible only 22:00-6:00 with swearing allowed there).
  Live after the owner restarts the bot; the web panel part is deployed:
  - New automod rule "Wyzwiska" (`slurs`), on by default with `PRESET_SLURS` (racist and
    homophobic words; asfalt/bambus left out because they are normal words), action "delete +
    warning". Works also in the free hours and on free channels. Exempt roles/channels and
    Manage Messages still skip automod as before.
  - Words rule: "Kanały, gdzie wolno przeklinać" (`freeChannels`).
  - Panel Automoderacja: card "Wyzwiska" (list + ready list), free-channel chips in "Zakazane
    słowa", tab "Noc" (channel, opens at, closes at). The owner still has to pick #wulgarny-chat
    there twice: as the night channel and as a free channel (my split: one is visibility, the
    other swearing). I did not set it on the live server myself.
  - My decisions: closing denies View Channel to @everyone and every overwrite that allowed it,
    the bot keeps itself an allow; Administrators always see every channel (Discord rule).
- **2026-10-16 ~06:20, finished 2026-10-17** (owner: "więcej haczyków i więcej kamer, żeby można
  było kilka razy pod rząd używać fish i nagrywaj, tak samo jak work"; "jak masz dalej użycia, to po
  użyciu jednym daj guzik pracuj ponownie"). One session wrote the code on 2026-10-16 and stopped
  before testing; the next session added the Polish text, `test/hooks.test.js` and pushed it.
  Live after the owner restarts the bot:
  - Two new item chains in `src/config/shop/items.js` (field `inARow` = uses before the break):
    hooks for `/fish` - Spare Hook 6,000 (2), Hook Set 15,000 (3), Tackle Box 35,000 (4); cameras
    for `/nagraj` - Second Camera 8,000 (2), Camera Kit 20,000 (3), Recording Studio 45,000 (4).
    Names and prices are mine. They appear in `/sklep`, `/ulepszenia` (Items folder), the guide
    and the panel's shop list (the panel reads the catalog, no panel change needed).
  - `takeUseInARow` in `src/services/economyUpgrades.js` works like the `/work` Overtime row:
    stored `fishStreak` / `mineStreak` next to `lastFish` / `lastMine`; after the row an Energy
    Drink skips the break. Members who used the command before rows existed count as 1 use.
  - Button "Pracuj / Łów / Nagrywaj ponownie (N)" (`modules/again_button.js`, handler
    `src/interactions/buttons/economy/again.js`, custom id `ponownie:<work|fish|nagraj>:<ownerId>`)
    under `/work`, `/fish` and `/nagraj` while uses are left, or while an Energy Drink / Extra Work
    Shift could skip the break (then the label shows how many). It replaces the message; only the
    owner can press it, a break or jail answers privately. `/fish` and `/nagraj` now run inside
    `withEconomyLock` (`runFish`, `runRecord`), so a double click cannot use one break twice.
- **2026-10-17** (owner: channel 1560399575481589822 must appear at 22:00 and disappear daily;
  "niech bedzie w automoderacji jako kanaly do ustawienia z godzinami na stronie"). Live after the
  owner restarts the bot; panel deployed:
  - The single `nightChannel` became a list `nightChannels` (each channel its own hours). An old
    stored `nightChannel` and its closed state are read as the first list entry.
  - Panel Automoderacja, tab "Godziny": rows channel / od / do, "+ Dodaj kanał", "Usuń". An older
    bot still gets the old "Noc" card.
  - My decisions: closing remembers permissions before editing and retries if it fails half-way;
    one run per guild at a time; voice channels allowed; same from/to rejected.
  - Not done: the channel itself is not set on the live server (the panel key on disk did not
    match the host). The owner picks it in the panel; disappear hour default 6:00 (my guess).
- **2026-10-21** (owner, Discord message: "dodaj drugi serwer pod bota, to ma być bot połączony z
  serwerem minecraft ... automatycznie dodawał na whiteliste nicki które napisze się na danym kanale";
  answers: the same bot on a second Discord server, the Minecraft server is a paid MatHost server, Java).
  Live after the owner restarts the bot:
  - No new top-level command: `/minecraft whitelista` group (see "Minecraft whitelist map").
    The bot is already multi-server; the second Discord server only needs the bot invited.
  - MatHost runs Pterodactyl (`ptero.mathost.eu`, found through their `MatHost-Node` npm module),
    so the bot uses the panel client API instead of RCON: console command `whitelist add` when the
    server runs (then reads `whitelist.json` back to confirm), direct edit of `whitelist.json` when
    it is stopped (UUID from Mojang, or the offline UUID when `online-mode=false`).
  - My decisions: one nick per member (a new one replaces the old one), a nick held by someone else
    is refused, 10 s pause per member, answers in the channel disappear after 20 s (the ✅/❌
    reaction stays), nick removed when the member leaves (on by default, option
    `usun_po_wyjsciu`), optional role for whitelisted members, the guide message is posted when
    `ustaw` is saved.
  - Not done: the web panel (pikczu.pl/bot) still serves only Klubik Pikcza (`SERWER` in
    `pikczu/tools/serwer/bot.js`), so the second server is configured with commands only.
- **2026-10-22** (site only, no bot code changed; live on pikczu.pl): the web panel now has a
  server picker. The site asks for the bot's servers and sends `serwer` with every request, so the
  existing `/api/v1/guilds/:guildId/...` routes serve the second Discord server too. Access is
  checked per server on the site side (details in `pikczu/README.md`, "WYBOR SERWERA W PANELU").
  Still no panel view for the Minecraft whitelist: `panelApi.js` has no endpoint for it, and one
  must never return `apiKey`.
- **2026-10-22 afternoon** (task from the session that built the server picker: a "Minecraft" module in
  pikczu.pl/bot so the owner sees and changes the whitelist settings of the second Discord server without
  slash commands). Live after the owner restarts the bot; the page side is in the site project
  (`pikczu/CLAUDE.md`, 2026-10-22 "Minecraft" entry). Until the restart the panel says the bot lacks the module:
  - New `GET` / `PATCH /api/v1/guilds/:guildId/minecraft` and `modules.minecraft` in the guild overview
    (details in "Minecraft whitelist map"). No new command, no new translation.
  - The panel key stays Discord-only: the view says `hasKey`, PATCH refuses `apiKey`, and a different panel
    address is refused while a key is saved (the owner changes the address with `/minecraft whitelista ustaw`).
  - My decisions: turning the whitelist on needs a saved key and a channel; a new server ID is checked with
    the saved key before it is stored; the guide message is posted for a new channel (while on) or on the
    panel's "send the guide again" button; turning it off from the panel keeps the key (only `wylacz` deletes
    it); the panel shows who holds which nick but cannot add or remove nicks (still `/minecraft whitelista`).
- **2026-10-23** (owner: "dodaj zebym mogl wpisywac komendy na jakims czacie"). Live after the owner
  restarts the bot:
  - `/minecraft konsola kanal:#...` makes a Discord channel the server console: each line of a message
    is sent as a console command through the panel API, and the bot replies with the console lines
    printed in the next 2.5 s (code block, colour codes removed, newest lines kept, no pings).
  - My decisions: Administrator only (Manage Server is not enough), also for setting the channel; at
    most 5 commands of 400 characters per message; it cannot be the whitelist channel; a warning when
    @everyone can see the channel; every run is logged with the member and the commands; refusals
    disappear after 20 s, output stays. `wylacz` of the whitelist deletes the key, so it stops the
    console too. No panel (pikczu.pl/bot) field for the console channel yet.
  - New dependency `ws` (was already installed through discord.js and riffy).
- **2026-10-26** (owner: "na glownym czacie dalej da sie pisac przeklenstwa od 22 a nie powinno tak byc").
  No code change; live setting changed through the panel API with the owner's yes:
  - Cause: on pikczu club™ the words rule had `freeHours` on (22-6). Free hours allow banned words on
    EVERY channel, so #chat let members swear after 22. 🤬｜nocny-chat was already in `freeChannels`
    and in `nightChannels` (visible 22-6).
  - Set `rules.words.freeHours` to false (PATCH sent only that field). Now swearing is allowed only on
    🤬｜nocny-chat; slurs stay banned everywhere. Read back after the change: other settings unchanged.
  - If the owner asks for swearing "after 22" again: that is `freeChannels` (+ a night channel), not
    `freeHours`, unless they want it on all channels.
- **2026-10-26, later** (owner, Discord: "stulejka i takie nieodpowiednie słowa dla młodszej widowni też
  usuwaj", "dih", "na chacie ma nie być nigdy można pisać, ma być można tylko na tym przekleństwa",
  "nudes itp", "pedofil"). Live lists changed through the panel API (owner's words kept, new ones
  appended: words 54 to 87, slurs 21 to 36); presets in `src/config/automodPresets.js` updated for the
  panel's "Gotowa lista" buttons and new servers:
  - `PRESET_WORDS` + sexual words (stulej*, dih, dick*, cycki, seks, masturb*, "wal* konia", zboczeniec
    ...): deleted everywhere except the free channel (🤬｜nocny-chat).
  - `PRESET_SLURS` + nudes*, pedofil*, porn*, hentai*, r34, onlyfans*, dickpic* ...: never allowed,
    also on the night chat. My call: the server has young members and these are not swearing.
    The panel card still describes this list as "rasistowskie i homofobiczne" (site text not changed).
  - Test: `test/automod-night.test.js` ("words for a young audience"), innocent words checked (nudy,
    pedagog, zboczenie z trasy, cyklon, stulecie).
- **2026-10-17, finished 2026-10-26** (owner: "nie dziala w ogole odtwarzanie muzyki, popraw jak wyglada
  i zeby dzialal, jak juz dziala to mega zacina"; the session was interrupted on 2026-10-17 and resumed
  with "try again"). Live after the owner restarts the bot. Details in "Music map":
  - Causes found: 2 of 4 public nodes were dead (Jirayu: REST 500, 1025 players on 2 cores, lost
    frames; TriniumHost: 502) and Riffy rotated players and searches onto them; a 5xx search waited
    30 s; after 3 failed reconnects Riffy deleted a node for good, so a long-running bot ended with no
    nodes; default volume 75% forced re-encoding on busy nodes (stutter); the idle timer never left
    the channel (Riffy keeps `player.current`); auto-pause in an empty channel never ran because
    `voiceStateUpdate.js` returned before the music call.
  - Nodes now: Nazha (Lavalink 4.2.2), Serenetia, MilloHost; all three streamed YouTube in a test on
    2026-10-17 and again on 2026-10-26. Spotify links and YouTube playlists resolve (Nazha).
  - YouTube links are allowed again (were refused); Mix links play only the song.
  - New look: one player message with a progress bar, artwork, requester, volume, loop, next song,
    emoji control buttons (one play/pause toggle), Polish text; nicer `/play` answer and queue.
  - My decisions: volume max stays 100% (above it the node re-encodes); a failed track gets two
    other nodes before it is skipped; a stuttering player moves at most once per 4 minutes.
  - Confirmed by the owner on 2026-10-26 after the restart: music plays without stutter.
    If it stutters again, the real fix is an own Lavalink server near Europe (`lavalink/application.yml`).
- **2026-10-26 afternoon** (owner: "kasyno dajemy zeby dawalo x1.7", after I showed that `/gamble` at 50% x2
  with +25 luck wins on every bet). Live after the owner restarts the bot:
  - `/gamble` default payout x2 -> x1.7. A stored x2 (the live server had 50% / x2) becomes x1.7 once:
    `BALANCE_VERSION` 3 in `economySettings.js`. A payout picked in the panel after that stays as picked.
    The shop price reset of version 2 still runs only for settings older than version 2.
  - Roulette colour, even/odd and halves (`EVEN_MONEY_PAYOUT` in `casino.js`) and a won blackjack hand pay
    x1.7 too (my reading of "kasyno"). Blackjack 3:2, dozens x3, number x36 and slots are unchanged.
  - I could not change the live setting through the panel API myself (reading the key file was blocked).
  - Math for the owner: 50% x1.7 = 85% return; with the best luck (+24) 74% x1.7 = 126%, still a profit.
    Break-even at 50% base is about +9 luck.
  - Panel (pikczu.pl/bot, Minecraft): card "Konsola serwera". `minecraftView` returns `consoleChannelId` and
    `consolePublic` (@everyone sees the channel); PATCH takes `consoleChannelId` (null = off) with the same rules
    as `/minecraft konsola`: a saved key, not the nick channel while the whitelist is on, bot permissions; a new
    channel gets the console guide. Running commands still needs Administrator on Discord.
  - Own Lavalink (owner: "zrob" on my idea list): code and guide only. The owner still has to create the Java
    server, upload `Lavalink.jar` + `lavalink/application.yml` and add `LAVALINK_HOST/PORT/PASSWORD` to the bot's
    `.env`. Until then nothing changes (public nodes).
  - `/misje` and `/osiagniecia` (owner: "6 zrob", "7,8 zrob" on my list; details in "Economy map"). 76 commands.
    My decisions: rewards and goals (`MISSIONS`, `ACHIEVEMENTS`), a free Starter pack for all daily missions and a
    Collector pack for all weekly ones, one free swap a day and a week, badges reached before the release (fish
    already in /index) are given on the next action, "earned" counts job money only (not casino, robbery, /daily).
  - `/wymiana osoba [daje] [chce] [doplacam] [chce_kasy]` (`modules/trade.js`, buttons `wymiana:ok|nie|anuluj:<offerId>`):
    cards (autocomplete from each side's cards) and money one way; posted in the channel, only the partner accepts,
    both sides are checked again at the swap. My decisions: only cards and money (fish are sold when caught, so
    there is nothing to trade); offers live 15 min in memory (gone after a restart); own accounts only, no joint
    bank of a marriage. 77 commands.
  - Economy events (owner: "9 fajne, niech bedzie info na osobnym kanale i niech usuwa sie po skonczeniu"):
    `src/services/economyEvents.js`, `/economy event start|stop|ustaw` (`modules/economy_events.js`), job
    `economy_events` every minute. Settings `events` in the economy settings (channel, role ping, automatic
    events every ~`everyHours` for `durationMinutes`, the running one in `active`). Types: kasa (x2 every payout
    to a member through `scaleEarnings` with `userData`, not prices or rewards), ryby (/fish x2, golden and diamond
    x3 as often), youtube (/nagraj x2), szczescie (+5 casino luck, above the 25 cap), paczki (packs half price).
    The announcement is deleted when the event ends or is stopped. My decisions: the types, one event at a time,
    automatic events off by default (random type, the next one 0.75-1.25 x `everyHours` later).
  - `/wordle` (owner: "zrobmy wordle za kase, ze mozna raz dziennie zrobic wordle"): `src/services/wordle.js`, views
    `modules/wordle_game.js`, button `wordle:zgaduj:<owner>`, modal `wordle:odp:<owner>`, words
    `src/config/wordleWords.js` (243 common Polish five-letter words, my list). One word a day per server (Warsaw
    midnight, a different order per server, no repeat until the list is used up), six guesses, private board,
    the finished result posted in the channel as squares only. Reward `commands.wordle.reward` (default 3,000) x
    1 / 0.85 / 0.7 / 0.55 / 0.4 / 0.25 by guesses, then the server multiplier, Fortune and a "kasa" event.
    My decisions: any five Polish letters count as a guess (no dictionary check), streak for days in a row. 78 commands.
  - `/quiz pytanie|ustaw` (owner picked idea 13; Manage Server): `src/services/quiz.js`, 123 Polish questions in
    `src/config/quizQuestions.js` (`a[0]` is right, shuffled when posted), buttons `quiz:<questionId>:<0-3>`
    (`interactions/buttons/fun/quiz.js`), job `quiz` every minute, `noteQuizActivity` in `featureMessages.js`.
    Store `guild:{id}:quiz` (channel, auto, everyMinutes, reward 1,500, recent questions). My decisions: one try per
    member, 45 s per question, the first right answer wins (prize x server multiplier, Fortune, "kasa" event),
    automatic questions only when a member wrote on the channel since the last one, the running question lives in
    memory (a restart ends it). 79 commands.
- **2026-10-26 ~12:00, finished ~14:30** (owner picked idea 14: Minecraft chat on Discord). One session wrote the
  code and tests and stopped before translating and committing; the next session (asked to "continue where the
  other session stopped") added the Polish text (`pl.minecraft-chat.json`), checked it and pushed it.
  Live after the owner restarts the bot. Details in "Minecraft whitelist map":
  - `/minecraft czat kanal:#... [wydarzenia]`: game chat comes to the channel as the player (name + head), Discord
    messages go to the game as "[Discord] Name: text" (blue/aqua, max 200 characters, attachments as
    "[załącznik]"). Joins, leaves, deaths, advancements, server on/off as short lines unless `wydarzenia:false`.
  - Panel API takes `chatChannelId` (null = off) and `chatEvents`, same rules as the command: a saved key, not
    the whitelist or console channel. The pikczu.pl/bot page has no card for it yet (site project).
  - Decisions of the first session: Manage Server (not Administrator) because the link cannot run commands;
    consecutive lines of one player go in one message (1 s window); a failed send to the game reacts ❌.
  - Not tested against the real MatHost server (no access); the websocket part is the one the console already
    uses there. Each Discord message is one panel API call (Pterodactyl allows about 240 a minute).
  - 79 commands (a subcommand, no new top-level command).
- **2026-10-26 ~15:00** (owner picked from my list: "2,3,9 (dodaj przed rozpoczeciem napadu ze mozna kogos zaprosic),
  15,16 - dodaj tez zeby o tych grach bylo wiadomo w tej wiadomosci info o ekonomii"). Live after the owner restarts the bot:
  - 2: `/minecraft serwer`: private status (state, CPU, RAM, disk, uptime, backups) with Start / Restart / Stop (Stop and
    Restart ask a second time) and "Kopia teraz". Administrator only, like the console.
  - 3: `/minecraft kopie co_ile:` automatic backups every 1-168 h (first one after a full period). My decision: when the
    plan's backup slots are full, the oldest unlocked automatic backup is deleted (what Pterodactyl's own schedules do);
    hand-made and locked backups are never deleted, a backup by hand on a full plan is refused with an explanation.
    A failed automatic backup is retried after 30 min and shown in `/minecraft serwer`.
  - 9: `/napad cel:sklep|kantor|bank [tylko_zaproszeni]`: lobby with Join / Invite / Start / Leave; the leader invites up
    to 4 people at a time from a private picker, they are pinged in the channel under the lobby. My numbers: crew 1+/2+/3+,
    chance 55/45/35% +8 per extra member (max 85%), loot per person 2-4k / 5-9k / 12-22k (x Street smarts, server
    multiplier, Fortune), gear 500 / 1,500 / 4,000 each paid at the start, caught = gear lost + `/crime` jail time for
    everyone (bail works), break 180 min (Stamina). Lobby 5 min in memory. New missions: daily "take part in a heist",
    weekly "2-3 successful heists". 80 commands.
  - 15: panel API for games: `commands.heist`, `missions` { enabled, rewardPercent 0-1000 }, `quiz` { channelId, auto,
    everyMinutes, reward } (quiz store, validated before anything is saved). `commands.wordle` was already there.
  - 16: `chatRecent` for the panel's chat preview (both directions, events when `chatEvents` is on, memory only).
  - Guide: new topics "🎮 Gry i napady" and "🎯 Misje i odznaki", games in "Wszystkie komendy" and on the channel message;
    the posted message in #ekonomia-info is edited at the next start (`GUIDE_VERSION` 2), no repost needed.
  - Not tested against the real MatHost server (power and backups use the documented Pterodactyl client API).
- **2026-10-26 evening** (owner: "jak mam wlaczone powiadomienia discordowe o boostach to bot tam pisze o levelach
  napraw to"). Live after the owner restarts the bot; panel text deployed with the next site deploy:
  - Cause: with no level-up channel chosen, `sendLevelUpAnnouncement` (`services/leveling/xpSystem.js`) used
    `guild.systemChannel`, the channel where Discord posts boosts and joins.
  - Now: the chosen channel, otherwise the channel where the member wrote; never the system channel. A level
    from voice XP has no channel, so without a chosen channel it is not announced (my decision).
  - Panel API returns `levelUpChannel: 'same'` when none is chosen; the panel lost its "Kanał systemowy serwera"
    option (pikczu `tools/serwer/bot.html`).
  - `/profil [osoba]` (owner picked idea 11): `src/services/profileCard.js` draws a 1000x420 PNG with
    `@napi-rs/canvas` 1.0.11 (new dependency, prebuilt binaries; the host must run `npm install`, which a
    Pterodactyl Node server does at start) and Inter from `assets/fonts` (SIL OFL, `OFL.txt`; the container has no
    fonts). Avatar, level + XP bar, cash, bank, cards x/21, fish x/20, the 6 newest badges, spouse. No emoji on
    the picture (the font has none). Buttons `profil:odznaki|misje:<userId>` open the lists privately. When the
    canvas module does not load, the command answers with an embed. Command in `commands/Leveling` (no economy
    channel rules). 81 commands.
  - Panel API for five more modules (owner: "5 zrob" on my list; the site cards are in pikczu `bot.html`), all in
    `src/api/panelApi.js`, also in `modules` of `GET /guilds/:guildId`:
    `birthdays` (PATCH `channelId`, `roleId`, `remove: userId`; list read-only), `giveaways` (PATCH
    `start: { channelId, prize, minutes, winners, pingRoleId? }`, `end: messageId` = due now, the giveaway job ends
    it within a minute), `counting` (PATCH `channelId` (null = off), `system`, `reset: startNumber`; top 10),
    `serverstats` (PATCH `add: { type, categoryId, voice, name? }` creates the channel, `rename: { id, name }`,
    `remove: id` (+ `deleteChannel: true`)), `modmail` (PATCH `enabled, categoryId, staffRoleId, logChannelId,
    greeting, anonymous`; on needs a category). Tests: `test/panel-modules.test.js`.
  - Economy events in the panel (Ekonomia > Gry > "Eventy"; before only `/economy event`): `economyView` adds
    `eventTypes` and limits `eventEveryHours`, `eventMinutes`; `PATCH /economy` takes `events: { channelId, roleId,
    auto, everyHours, durationMinutes }` (saved with the rest; turning `auto` on plans the first one) and the actions
    `eventStart: { type, minutes }` / `eventStop: true` (run after the save; they post or delete the announcement).
- **2026-10-26 evening, second list** (owner: "1. +20", "2. koniecznie - zresetuj wszystkie warny, i ogarnij pokolei co
  robi ile warnow", "3. rob", "4. klasa", "8 fajne"). Live after the owner restarts the bot:
  - Casino luck cap 25 -> **20** (`MAX_LUCK`). Best permanent luck is now 15 + 5 = 20, so luck consumables add nothing
    at the cap. The "szczescie" event still goes 5 above it. Break-even at 50% / x1.7 is +9, so max luck still profits.
  - Warning punishments: `src/services/moderation/warningPunishments.js`. Every warning (`/warn` and automod rules with
    the "warn" action) goes through `warnMember`: stored, warnings of the last `expireDays` (30) counted, the step for
    that count runs, the member gets a DM (reason, count, punishment, next step). My ladder: 1 only a warning, 2 timeout
    10 min, 3 1 h, 4 6 h, 5 1 day, 6 3 days, 7 kick, 8 ban 7 days, 9+ ban 30 days (bans lift through `scheduleUnban`).
    No automatic permanent ban (moderators decide). A longer timeout already running is not shortened. Settings
    `guild:{id}:warning-punishments` (enabled, expireDays, steps), panel module "Ostrzeżenia" (`warnings` in the
    overview, `PATCH /warnings`, `POST /warnings/reset`).
  - Every warning on every server is deleted once at the next start (`resetAllWarningsOnce` in `initFeatures`, marker
    `bot:warnings-reset:2026-10-26`; owner's request).
  - `/loteria kup|info|ustaw` (owner: "3. rob"): `src/services/lottery.js`, job `lottery` every minute. Tickets all week
    (cash then bank), draw on Sunday 20:00 Polish time (`nextDrawTime`), one ticket wins the whole pot = tickets sold +
    `bonus` (server multiplier). Store `guild:{id}:lottery` (channelId, ticketPrice 500, maxTickets 50, bonus 2,000,
    round, last). Result on the lottery channel (or where the last ticket was bought) + DM. My numbers and rules.
  - `/pojedynek osoba kwota` (owner: "4. klasa"): rock, paper, scissors for money, `modules/duel.js`, buttons
    `pojedynek:ok|nie|pick:<id>[:r|p|s]`. Picks are private until both chose; a tie replays (3 ties = nobody pays);
    60 s to pick (the one who picked wins). No money is held during the duel: the loser pays at the end (cash then
    bank, at most what they have). Blocked in jail, min stake 50, max = the casino's highest bet. 83 commands.
  - `/daily` streak (owner: "8 fajne"): `src/services/dailyStreak.js`. `dailyStreak` +1 when claimed within the break
    plus one day, else 1; every 7th day a chest: 3x the daily amount + Starter pack 50% / Collector 25% / 2 Lucky
    Clovers 15% / Legend pack 10% (my odds). Shown under /daily.
  - New missions (daily: win a duel; weekly: lottery tickets, duels) and badges (lottery win, 10 duels, /daily 30 days
    in a row). Guide: duels, lottery, chest (`GUIDE_VERSION` 3, the posted guide refreshes at start).
  - Panel: module "Ostrzeżenia" (ladder, days, who has warnings, "Wyzeruj wszystkie" = `POST /warnings/reset`, site
    operation `warny-reset`) and the lottery card in Ekonomia > Gry (`lottery` in the economy view and PATCH).
  - Picture channels (owner, mid-task: "na fanarty jak sie wrzuci zdjecie to sa emotki serdusza a wiadomosci usuwaja
    sie automatycznie"): `src/services/mediaChannels.js`, `handleMediaMessage` in `featureMessages.js` (after automod and
    the Minecraft channels), `/channel zdjecia [kanal] [emotki] [usuwaj] [watki] [wylacz]` (Manage Channels), panel module
    "Kanały na zdjęcia" (`mediachannels`, PATCH takes the whole list). A message with a picture or video (file or link)
    gets the reactions (❤️ by default, up to 5, custom emoji allowed); any other message is deleted with a notice that
    disappears after 6 s; members with Manage Messages may write. My reading of "wiadomości usuwają się": text
    without a picture is removed, pictures stay. Optional thread for comments under every picture (off by default).
    The owner still has to pick the fan art channel (command or panel).
- **2026-10-26 night** (owner picked from my chat ideas "1,2,3,5 - zrob i ja chce zeby deadchat byl po 30 minutach bez
  gadania"). Live after the owner restarts the bot; panel module "Aktywność czatu" deployed:
  - `src/services/chatEngagement.js` (texts in `src/config/chatPrompts.js`), job `chat_engagement` every minute,
    `handleChatMessage` in `featureMessages.js`. One chat channel (`channelId`, picked in the panel) for all of it.
  - Drops: when someone wrote in the last 5 min, at least 15 messages since the last drop and 20-60 min passed: "the
    first to type <word> gets $500" (server multiplier, Fortune); 60 s, the message is edited with the winner.
  - Dead Chat: 30 min without a member message (owner) between 9:00 and 23:00 (my hours): ping of the Dead Chat role
    (picked, or the role named like "Dead Chat") with a topic; once until someone writes, at least 60 min apart.
    After a restart the quiet time counts from the start.
  - Question of the day at 18:00 with a thread "Odpowiedzi"; at the next question the answer with the most reactions
    wins 2,000. Happy hour 20:00-21:00: messages give x2 XP (`happyHourState.js`, read in `applyXpMultipliers`, not
    voice XP), announcement deleted at the end. Panel API `chat` (PATCH parts + `dropNow`, `questionNow`).
  - New daily mission "catch a chat drop", badge "Gwiazda czatu" (5 best answers). My numbers everywhere above.
- **2026-10-26 night, later** (owner: "chujowe z pytaniem dnia ze emotki, to ma byc odpowiedz i kto szybciej odpowie w
  odpowiedzi do wiadomosci czy cos to wygrywa, jedna odpowiedz"). Live after the owner restarts the bot:
  - Question of the day reworked: 68 short questions with accepted answers (`DAILY_TRIVIA` in `src/config/chatPrompts.js`,
    answers compared by `foldAnswer`: no case, Polish letters or punctuation). Members answer by **replying** to the bot's
    message; one answer per person (❌ wrong, ⛔ a second try); the first right one wins `question.reward`, the message is
    edited with the winner. No right answer within `question.minutes` (default 120, my number): the answer is shown.
    No more thread and no reactions vote. Panel field "Czas na odpowiedź".
- **2026-10-27** (owner sent a screenshot of a crash: `TypeError: Cannot read properties of undefined (reading 'a')`
  at `closeQuestion`, from `postQuestion` / `applyChat`). Live after the owner restarts the bot:
  - Cause: the live store still held a question saved by 4092fcc (thread + reactions), which has no `index`;
    `closeQuestion` read `DAILY_TRIVIA[undefined].a` while editing the old message.
  - `knownQuestion` in `chatEngagement.js`: a question without a valid `index` is only marked closed (nothing to
    reveal, its message is left as it is) and replies to it are ignored; the next question is posted normally.
  - Test "a question saved by the old version (no index) ..." in `test/chat-engagement.test.js` (fails without the fix).
- **2026-10-27 evening** (owner picked from my idea list: "8,9(nazwij kluby),10,11(ale wole zebys zrobil to jako trade zwykle)").
  Live after the owner restarts the bot; panel cards deployed with the site. Details in "Economy map". 86 commands:
  - 8 `/gielda ceny|kup|sprzedaj|portfel`: six made-up companies (Kebab u Stefana, Creeper Corp, Club'o'mony, Pikczu Media,
    Diamentowa Kopalnia, Ender Energia; names, base prices and moves are mine), prices every hour with a 24 h sparkline and news,
    buy by count or by budget (`za_kwote`), 1% fee each way, at most 10,000 shares of one company per member.
  - 9 `/klub zaloz|info|zapros|wplac|wyplac|ulepsz|ranking|wyrzuc|oddaj|wyjdz` (owner: call them clubs, not gangs). Founding 25,000,
    5 members (+3 per Clubhouse level, max 20), any member invites (24 h), the owner pays out, upgrades and kicks; upgrades from the
    treasury: Clubhouse, Club bonus (+2% job pay per level, max +10%), Heist crew (+4% /napad chance with 2+ members, max +12%).
    Weekly ranking = job money since Monday; prizes 25,000 / 10,000 / 5,000 to the treasury (x server multiplier). The owner who
    leaves hands the club to the earliest member; the last member closes it and gets the treasury. All numbers mine.
  - 10 `/nieruchomosci lista|kup|odbierz|ulepsz|sprzedaj`: Tent 5,000 (250 a day) ... Castle 1,000,000 (36,000 a day), each owned
    once, pays back in about 20-28 days; rent waits at most 48 h; upgrades 50/75/100% of the price for +30% each; sale 60%.
  - 11 (owner: card auctions, but "as a normal trade"): `/wymiana` without `osoba` is an open offer for everyone in the channel
    for 60 min; the first member who has the wanted part gets it (sell a card for money, buy one, swap). The wanted card can be
    any card (`catalogChoices`). A taker without the part gets a private note and the offer stays open. No Decline button there.
  - Missions: daily "trade on /gielda", "collect rent"; weekly club deposit, stock profit, rent. Badges: Club member, Market shark
    (50,000 stock profit), Landlord (3 buildings), Lord of the castle. Guide topic "📈 Giełda, kluby, budynki" (`GUIDE_VERSION` 4).
  - Panel API: `commands.stocks|clubs|property` through `COMMAND_LIMITS` (no new endpoint); site cards in Ekonomia > Gry.
- **2026-10-27, later** (owner: "dodaj wiecej ogolnych pytan i ogloszenia ze dostepne jest wordle i daily questy, wiecej ogolnych
  wordle i ogolnych pytan"; they first said the Dead Chat pings do not work, then "jednak pomin to o deadchat" - not looked into).
  Live after the owner restarts the bot; panel card deployed:
  - Daily announcement: new part `announce` { enabled, hour 10, channelId } of `chatEngagement.js` (`postAnnouncement`,
    `announcementEmbed`, `tickAnnounce`): "new Wordle #N, up to <reward>", new daily missions (Monday: daily and weekly, title
    "new week"), `/daily`, the question-of-the-day hour, on Sunday the lottery draw. Posted on `announce.channelId` or the chat
    channel; yesterday's announcement is deleted. State `announce: { day, messageId, channelId }`. Panel: card "Ogłoszenie dnia"
    in Aktywność czatu (`announce` in PATCH, `announceNow`). On by default (owner asked for it), 10:00 is my pick.
  - Question of the day: 95 more general questions (`DAILY_TRIVIA` 68 -> 163). Quiz: 67 more general questions (123 -> 190).
  - Wordle: 161 more everyday words (243 -> 404), appended. `LIST_SIZES` in `services/wordle.js` keeps days before 2026-10-28 on the
    first 243 words, so today's word does not change when the bot restarts mid-day. New words only at the end + a new LIST_SIZES line.
- **2026-10-29** (owner: "1 zrobmy event halloween, ale ja chce z tego eventu duzo za pisanie, mimo wszystko w sklepie
  halloweenowym maja byc boosty potem /boosty - mozna kupic 2x hajs na godzine np. no i najdrozsza ranga Halloween 2026";
  mid-task "4,3 - 10 prestizy"). Live after the owner restarts the bot; panel cards deployed. 90 commands. Details in "Economy map":
  - Halloween 2026 event until 2 Nov (shop one more day): 5 🍬 per message (at most every 20 s, needs two letters or a file),
    +30 🍬 for a caught chat drop. Shop: x2 money 1 h 150 / 3 h 400, x2 XP 1 h 100 / 3 h 250, Collector pack 300, 10,000 money
    400, rank "Halloween 2026" 3,000 (role picked in the panel, else found by name, else created; given once). Announcement on
    the picked channel, else the events channel, else the chat channel; deleted at the end, then the top three. Badge for 1,000
    candies. All numbers mine; an active member earns about 2,500 candies in the event.
  - `/boosty`: x2 money 10,000 / h, x2 XP 5,000 / h (1, 3, 6 h), panel card. My prices.
  - `/prestiz` (owner: idea 3, 10 levels) and `/polacz` (idea 4). Badges: Fresh start, Server legend, Card smith.
  - Guide topic "⭐ Prestiż, boosty, łączenie" (`GUIDE_VERSION` 5).
- **2026-10-29, later** (owner: "napisz ladne ogloszenie o tym ze jest halloween i daj mi do dodania i ew. zedytowania na strone, tak
  samo na stronie daj eventy i ze moge wlaczyc wylaczyc"; mid-task "i niech zajebiscie nie usuwa"). Live after the owner restarts
  the bot; the panel module "Eventy" is deployed:
  - Halloween announcement: built-in text (`defaultAnnouncement` in `services/halloween.js`, Polish in `pl.halloween.json`) with
    variables {cukierki} {co_ile} {drop} {koniec} {ranga} (`fillAnnouncement`). The panel stores its own `title` / `text`
    (null = built in); `halloween.announceNow` posts it again (`repostAnnouncement`, refused while the event is off); any other
    change edits the posted announcement in place.
  - Panel: new module "Eventy" (the Halloween card with on/off, its announcement editor with a live preview, and the timed events
    card, both moved out of Ekonomia > Gry). Same economy API, nothing new on the bot side for it.
  - Automod words rule: `allow` list (`PRESET_ALLOWED_WORDS` = zajebisc*, zajebist*) taken out of the message before the list is
    checked, so "zajebiście" passes `*jeb*` while "jebać", "wyjebane" and other words in the same message are still caught.
    Defaults merge into saved settings, so it works on the live server at once. Panel field "Dozwolone mimo listy". My reading:
    "zajebisty/zajebista" too (same word). Test: `test/automod-allow.test.js`.
- **2026-10-29, evening** (owner: "zrob odrazu swieta i wielkanoc"; mid-task "dodajmy do tego zeby byla komenda /cukierki itp pod to ze
  codziennie mozna zbierac x cukierkow, za to mozna ulepszac (/ulepszenia i do wyboru eventowe)"). Live after the owner restarts the bot;
  panel deployed. 95 commands:
  - `services/halloween.js` became `services/seasonalEvents.js` (Halloween data and settings kept: same store and member field).
  - Christmas 2026 (🎄, gingerbread 🍪, rank "Święta 2026", 19 Dec - 1 Jan) and Easter 2027 (🐣, eggs 🥚, rank "Wielkanoc 2027",
    25-29 Mar 2027; Easter Sunday is 28 Mar) with their own shops, rankings, announcements and badges. On by default; they start by
    themselves on their days. Dates, names, currencies and texts are mine.
  - Daily `/cukierki`, `/pierniczki`, `/pisanki`: once a Warsaw day while the event runs, `dailyAmount` (50) of its currency.
  - Event upgrades in `/ulepszenia` (third folder while an event shop is open): Bigger bag (+1 per message per level, 5 levels),
    Sweeter daily (+20 daily per level, 5), Drop hunter (+50% drop currency per level, 4), Lucky find (5% double per level, 4); prices
    80-800 of the event currency; they last for that event. All my numbers.
  - Announcements got the daily command and the upgrades ({dziennie} variable). Panel: module Eventy has a tab per event (first and
    last day, per message, break, drop, daily, channel, rank, announcement editor + preview) and "Na czas"; an older bot (only
    `halloween`) still gets one Halloween tab.
- **2026-10-29, late evening** (another Claude session started "12,13" from my idea list - more events and one command - and
  stopped with only `seasonalEvents.js` changed and broken (line breaks inside strings, `/event` not written); the owner then wrote
  "dokoncz co zaczal poprzedni claude, dodatkowo zrob zeby w czasie halloween te czatowe gierki byly za cukierki, tam 50 cukierkow itp
  zeby te 3000 sie zbieralo latwiej ..., dodatkowo do kazdej pracy dolicz po 5-10"). Live after the owner restarts the bot; panel
  fields deployed with the site. 90 commands (was 95). Details in "Economy map":
  - Finished the first session's plan: New Year's Eve 2026 (30.12-2.01; Christmas now ends 29.12), Valentine's Day 2027 (12-16.02,
    an accepted `/randka` gives both 30 love letters, x2 for a married couple; married members get x2 from the daily), Children's Day
    2027, summer holidays 2027 (rank 10,000). Their texts, ranks, badges (summer: 5,000) and dates are that session's and mine.
  - `/event sklep|kup|zbierz|ranking|lista` replaces `/halloween`, `/swieta`, `/wielkanoc`, `/cukierki`, `/pierniczki`, `/pisanki`.
    The shop now lists how to collect. A running event comes before the extra shop day of the one before (`openSeason`).
  - Owner's request: every job (`/work`, `/fish`, `/nagraj`, `/beg`, `/slut`, a successful `/crime`) gives 5-10 of the event currency
    per use; a won `/quiz` question or a solved `/wordle` gives 50, the question of the day 100 (my x2, it is once a day); the chat drop
    50 (was 30). Panel fields "Za pracę od / do" and "Za wygraną gierkę" (shown only when the bot returns `jobMin` / `gameCandies`).
    Event upgrades do not change these (my decision). A failed `/beg`, `/slut` or `/crime` gives nothing (my reading of "pracy").
  - Stored settings from before: a drop of exactly 30 becomes 50, a Christmas end of 2 January becomes 30 December; the Halloween
    announcement already posted on the live server is edited once at the next start, so it names `/event` and the new ways to collect.
  - Guide: `/event` in the prestige topic and the command lists (`GUIDE_VERSION` 6).
  - Mid-task the owner wrote "pamietaj zeby eventy te swieta itp dac tez jako osobne i zeby moc ustawiac sobie rok". My reading:
    every holiday is its own event (own tab in the panel module Eventy, own store, rank and ranking; that was already so) and
    each can be moved to another year. Each definition has `days(year)` (Easter by the computus in `easterSunday`, summer from
    the day after the first Friday after 20 June) and `roleBase`; `eventOf(event, settings)` gives the event in the server's
    `year` (store field, default `defaultYear`); every function that reads settings uses it. Panel: `year` + `years` (default
    year ... +10) in the view, PATCH `year`: `moveSeasonToYear` sets that year's days, a new rank "<roleBase> <year>", an empty
    ranking, deletes the posted announcement; member currency and event upgrades are per year, so they start from zero. Panel
    field "Rok" (days of a new year are set by the bot; fix them after the save). With 7 events the tabs show only the emoji
    (name in the tooltip). The year does not change by itself (my decision: the owner asked to set it). Badges stay for the
    default years. Owner confirmed afterwards: tabs are fine, keep the single /event (no separate slash commands).
- **2026-10-30** (owner: "niech eventy maja ping @dodatkowy ping (ja ustale na stronie)"). Live after the owner restarts the bot; panel
  field deployed. Holiday events got `pingRoleId` (default none): a new announcement (start of the event, "Wyślij teraz" in the panel)
  pings only that role (`announcementMessage`, `allowedMentions.roles`); editing a posted announcement never pings again. Panel: view
  and PATCH `pingRoleId` (`requireRole`, not @everyone), field "Ping przy ogłoszeniu" per event tab with the mention in the preview.
  The owner picks the role (their "dodatkowy ping") in each event tab. Discord pings a role only when it is mentionable or the bot may
  mention every role. The timed economy events already had their own ping (`events.roleId`).
- **2026-10-30, later** (owner: "git, zrob /ekwipunek i /eq i tam daj te wszystkie boosty, potki, rangi etc, niech mozna sobie wybierac
  jaka range sie chce miec bo one wszystkie maja customowy kolorek, daj tam eventowe i tam niech beda role do wyboru, mozna miec tylko jedna
  naraz"). Live after the owner restarts the bot. 91 commands (`/eq` is new; the prefix alias `!eq` already existed):
  - `/ekwipunek` = `/eq`, three tabs: 🎒 Przedmioty (lasting items, upgrades, job), ⚡ Boosty i potki (running boosts with their end,
    one-use items with counts), 🎃 Eventowe (event currencies, owned event ranks, a menu to wear one or none).
  - Event ranks: one worn at a time. Buying a rank in `/event kup` records it and takes the other event ranks off (they stay owned and
    can be picked again). Ranks bought before today are found from the member's roles. Picking needs the bot's role above the ranks.
  - My decisions: tab names, potions = shop items of type consumable, the event currency list shows running events and non-zero ones,
    shop roles bought in `/sklep` (premium) are not part of the rank picker (the owner talked about the coloured event ranks).
- **2026-10-30, evening** (owner: "na stronie sa tylko tworcy, ktorzy wpisali sie przez bota, niech beda wszyscy z whitelisty").
  Live after the owner restarts the bot. `src/services/minecraftLive.js`: every poll (at most every 5 minutes) also reads the server's
  `whitelist.json` through the panel file API (`readWhitelist`, now exported from `minecraftWhitelist.js`) and keeps the nicks in the
  store `guild:<id>:minecraft-live` (`whitelist`), so a restart or a failed read does not empty the list. `liveView` lists those nicks
  plus the nicks signed up through the bot, each nick once (the server's spelling wins), offline ones sorted by "last seen" as before.
  Only names leave the bot: no UUIDs, no whitelist count of its own, no address, version, limit, Discord names or chat
  (`test/minecraft-live.test.js` checks it; 3 new tests). The website (pikczu.pl/smp, `/api/smp`) needed no change.
- **2026-10-30, night** (owner: new badges and a list of ones to remove; "usun tez komendy ktore sa niepotrzebne, jak moge zrobic cos na stronie
  internetowej to po co mi komenda"; "dopisz ... pytania dnia, ze trzeba mu ODPISAC"). Owner picked from my lists. Live after the owner restarts the bot:
  - Commands gone, 91 -> 83: `/logi`, `/liczenie`, `/statystyki`, `/jointocreate`, `/reactroles`, `/xp`, `/configwizard`, `/say`. Subcommands gone:
    `/ticket setup|dashboard` (the file is now `Ticket/modules/ticket_panel.js`), `/modmail setup|wylacz|status`, `/urodziny kanal`, `/zaproszenia settings`,
    `/channel zdjecia`, `/konkurs zakoncz`, `/minecraft konsola|czat|kopie`, `/economy dashboard|rola-premium|event *`, `/loteria ustaw`, `/quiz ustaw`.
    The features run as before; everything is set in pikczu.pl/bot. Tests moved to the services and panel API. No site change was needed.
  - Lost with them: changing the prefix (only `/configwizard` did it; the panel has no field, the stored prefix stays); editing old `/reactroles` panels
    (the messages keep working through `interactions/selectMenus/reactionRoles`; new ones are "Role na przycisk").
  - Kept against the owner's pick: `/konkurs utworz`. The owner picked it on my word that the panel starts giveaways, but only the command has entry
    requirements and bonus entries (`required_role`, `min_level`, `min_invites`, `min_account_age`, `min_member_days`, `bonus_role`, `bonus_entries`).
    It can go when the panel has them. Also kept because the panel lacks them: `/minecraft serwer` (power), `/minecraft whitelista ustaw` (API key),
    `/economy gracz`, `/economy poradnik`, `/quiz pytanie`, `/zaproszenia bonus|reset|nagroda-*|synchronizuj`, `/konkurs losuj-ponownie|usun|list`, `/zglos setchannel`.
    `/ban /unban /kick /mute /unmute` stayed by the owner's choice (the panel can do them; I advised keeping them for moderators in chat).
  - Badges 44 -> 77 (33 new, numbers mine, full list in `ACHIEVEMENTS`). None removed: I proposed six, the owner kept the first-time ones, Blackjack! and
    Mistrz Wordle ("37 fajne", my reading: keep it); Klubowicz was not named, I kept it too as a first-time badge. "Na maksa" now needs one upgrade at its
    top level, not level 10 (owner). Fixes: badges of a finished holiday event are hidden unless earned, Bogacz/Milioner count own money only (not a
    spouse's bank), duplicate emoji changed (Misjonarz 🧭, Ani dnia przerwy 📆). Owner: holiday badges in their own section "Eventowe".
  - Question of the day says loudly that members must REPLY to the bot's message; a normal chat message does not count. The quiz uses buttons, so it is unchanged.
  - Later the same night (owner: "niech narazie inne nie beda wyswietlane, caly rok swiat zrob za klikniecie reakcji 2026 i daj jako Rok 2026"): a holiday badge
    shows only from its event's first day. "Cały rok świąt" became "Rok 2026". Discord reactions are emoji only, so it is a button "2026" in the event section
    (my reading). My calls: reward 2,000 (was 50,000, too much for one click), until 31 Dec 2026, "Podium eventu" stays visible.
  - Later still (owner on my question about `/konkurs utworz`: "tak tak wjeb to na strone wszystko"; mid-task about the year badge: "nie dodawaj do klikniecia
    teraz, daj mi w eventy zebym mogl sobie sam dodac kiedy mozna kliknac i na jak dlugo (najlepiej jakby to bylo po prostu w sylwestrze jako dodatek, ci co
    maja wszystkie rangi danego roku moga odebrac Rok 2026)"). This replaces the button-for-everyone above. 82 commands:
    - `/konkurs` is gone completely (my reading of "wszystko"). Panel API `giveaways`: `start.requirements` { roleId, minLevel, minInvites, minAccountAgeDays,
      minMemberDays }, `start.bonus` { roleId, entries }, `reroll: id`, `remove: id` (`services/giveawayActions.js`), `features` tells the site what the bot has.
      The list carries `requirements` and `bonusEntries`. Site: boxes "Kto może się zapisać", "Dodatkowe losy", buttons "Losuj ponownie", "Usuń" (two clicks).
    - "Rok 2026": off by default, `seasonal.sylwester.yearClaim` { enabled, day, hour, hours } in `PATCH /economy`, view adds `badgeName`, `ranks`. Button only in
      `/osiagniecia` > Eventowe while open. Reward 50,000 again (my call: it is no longer free). Moving New Year's Eve to another year turns the window off.
  - Found, not changed: in `/modmail`, `ADMIN_SUBCOMMANDS` lists English names (`block`, `snippet-add` ...) while the commands are Polish, so any modmail
    staff can block and edit snippets; and `/modmail szablony` answers "not recognised" because the code checks for `snippets`.
- **2026-10-31** (owner: "za latwo zdobywa sie walute z eventow przy ekonomii, niech to dziala raz na minute ze sie dostaje walute").
  Live after the owner restarts the bot. A job (`/work`, `/fish`, `/nagraj`, `/beg`, `/slut`, `/crime`) gives the holiday currency at most once
  a minute per member and event (`JOB_REWARD_COOLDOWN_MS` in `addSeasonReward`, time kept as `lastJob` in the member's event data, so a restart
  does not reset it). A job inside that minute still pays money, only without the currency. `/event sklep` says "(raz na minutę)". My reading of
  "przy ekonomii": job rewards only. Messages keep their own break (`cooldownSeconds`, 20 s by default, set in the panel), chat games, drops and
  the daily are unchanged. The posted announcements were not edited.
  - Same day, later (owner: "to niech na ekonomii tez co 20 s"): the job break is 20 s instead of one minute (`JOB_REWARD_COOLDOWN_MS` = 20,000),
    the same as the default message break. It is a constant, not a panel field. `/event sklep` shows "(raz na 20 s)".
- **2026-11-01** (owner picked from my list: "1,2,3 git napraw, 6,7,8,9 gowno, 10 klasa, 11 klasa, 15 klasa"; 4, 5, 12, 13, 14 not named, so not done). Live after the owner restarts the bot; panel deployed. 84 commands:
  - 1 Modmail: `ADMIN_SUBCOMMANDS` and the list branch still had the English names, so any modmail staff could block people and edit snippets, and `/modmail szablony` answered "not recognised". Fixed; tests added.
  - 2 Data copy: see "Data copy". My decisions: one server per file, so a panel user of one server never gets another server's data (not the whole storage file as I first proposed in the list); channel closed to @everyone; 4:00; old copies never deleted. The owner must pick the channel in the panel: until then nothing is copied.
  - 3 Prefix: panel module "Prefiks" (was the only "soon" module), API `prefix`. Besides the old rule (1-10 characters, no spaces) it refuses / @ # ` and a colon.
  - 10 `/przypomnienia`: my decisions: kinds daily, work, fish, nagraj, beg, crime, slut, rob, full rent, new Wordle, event collection; jail holds back the job kinds; no DM 22:00-8:00 (young members); at most one DM per 10 min and 20 per server per minute; the first choice sends a DM to check they are open; rent reminds only when a building is full, because until then nothing is lost.
  - 11 Statistics: panel Ekonomia > Statystyki. Starts counting at the first start with this code: no history before that.
  - 15 `/wisielec`: my decisions: everyone on the channel plays, the one who finishes wins; 7 lives; prize 1,000 at all lives down to 40% at the last, break 60 min per member for starting (panel); a wrong password costs a life and ends that member's password tries; without Polish letters a password still counts; 3 min without a move ends the game; 215 passwords mine. New daily and weekly mission, badge "Kat" (25 wins). No jail check, same as the quiz. Guide: `GUIDE_VERSION` 8.
- **2026-11-01, afternoon** (owner: "9. trzeba cos wymyslic dla boostow wlasnie", item 9 on my idea list: nothing in the bot reacted to boosts). Live after the owner restarts the bot; panel deployed. 85 commands. Map: "Boosting the server" in the Economy map.
  - The owner asked me to come up with it, so the whole package and all numbers are my decisions, every one a field in the panel: thanks on a picked channel; 50,000 and a Legend pack at once and every 30 days of boosting; +25% money and +25% XP while boosting; a 30-minute x2 money event for the whole server; an own role through `/booster rola`; two badges (5,000 and 25,000); "server booster" on `/profil`; guide bump to `GUIDE_VERSION` 9.
  - Limits, also mine: thanks once a day and event once a week per member; an event that already runs is never replaced; own role can change once per 10 minutes, its name goes through the slur and banned word lists and may not look like staff, a link or an existing role; a moderator removes it in the panel.
  - A second boost by a member who already boosts gets thanks and the event but no money: Discord does not say how many boosts a member has, and moving a boost away cannot be seen.
  - Members who boosted before this code get the first reward at the first job run after the restart, silently, without an event; a boost is called new for 2 hours.
  - Owner must: pick the thanks channel in the panel (until then rewards work with no message); keep the bot's role above the Server Booster role, or own roles are refused with that message in the panel and in `/booster rola`.
- **2026-11-01, later** (owner: "zbyt rygorystyczne kary za warny"). Live after the owner restarts the bot; no panel change. Softer default ladder in `warningPunishments.js`, numbers mine: 1-2 only a warning, 3 timeout 10 min, 4 30 min, 5 1 h, 6 3 h, 7 12 h, 8-9 1 day, 10-11 kick, 12+ ban 7 days; warnings count for 14 days instead of 30. Before: 2 timeout 10 min, up to 3 days at 6, kick at 7, bans of 7 and 30 days at 8 and 9.
  - A panel save used to store the whole ladder, so a stored copy of the old one reads as the new one (`migrate`, also the 30 days as 14). I could not read the live settings. A ladder the server changed itself stays as it is, and so does any save after this change (`rev`): the old ladder typed in by hand is respected.
  - Warnings already given stay, timeouts and bans already running stay. "Wyzeruj wszystkie" in the panel is still the owner's call.
  - The same day the owner restarted the bot with the boost rewards: `/health` healthy, 85 commands.
- **2026-11-01, evening** (owner: "ban na przeklenstwa maja dzialac na wszystkich, nie tylko ludzi zwyklych, moderacje tez"). Live after the owner restarts
  the bot. Before, `isExempt` skipped automod completely for Manage Messages and for exempt roles. Now the slurs and banned words rules check everyone,
  administrators and the server owner included: the message is deleted and the rule's action runs (a warning counts on the ladder; a timeout, kick or ban
  is skipped when the bot's role is not above that person, `moderatable` / `kickable` / `bannable`). The other rules still skip moderators and exempt roles,
  so they can post links, use caps and mention many people. Exempt channels and the free channel of the words rule (🤬｜nocny-chat) work as before.
  My reading: "na wszystkich" includes exempt roles and administrators, not only Manage Messages. Panel text of the "Wyjątki" tab changed in pikczu
  `tools/serwer/bot.html` (not deployed yet: another session had unsent /donate changes in the site bundle).
- **2026-11-01, night** (owner: "dodaj wiadomosc na pewno do wstawienia na boosty co daje booster"). Live after the owner restarts the bot; panel deployed.
  My reading: a message on the boosts channel listing what a booster gets, sent by the bot from the panel (owner's rule: settings in the panel, no new command).
  - Panel module "Boost serwera", card "Wiadomość „Co daje boost”": pick a channel (the thanks channel by default), "Wyślij na kanał" saves the whole form and
    sends `postInfo`, so the channel never gets old numbers. A live preview shows it. Sending again to the same channel edits the message; another channel
    deletes the old one. Every later save of the module edits the posted message; a message someone deleted is forgotten (the button says "Wyślij" again).
  - The message: the perks as set now (the same lines as `/booster info`), Discord's own boost perks in one line, how to boost, a note that rewards come by
    themselves, and a button "💎 Mój boost" that shows the presser's status privately (no economy channel rules, it only shows their own data). Text mine.
  - The owner must: pick the boosts channel in that card and press "Wyślij na kanał" once after the restart.
- **2026-11-01, late night** (owner: "niech klubis nauczy sie pisac moze, daj mu odpowiedzi na jakies wiadomosci"). Live after the owner restarts
  the bot; panel module "Klubiś pisze" deployed. Map: "Klubiś" above. My reading: the bot (Klubiś) chats back with ready answers, and the owner can
  teach it more in the panel. No AI model: answers are fixed lines, so nothing costs money and nothing unexpected reaches young members.
  - My decisions: on by default; answers when called, and by itself only to short greetings and the like with a 30% chance and 3 minutes per
    channel; all 14 skills and their lines (who, how are you, compliments, teasing, thanks, jokes, what are you doing, bored, hello, good morning,
    good night, bye, gg, yes/no questions); one answer per member per 5 s; "klubik" does not count as its name (it is the server's name).
  - The auto-responders of TitanBot had no command left to set them; they are now the panel list "Naucz Klubisia" and follow Klubiś's switch.
  - Not done: an AI chat (it would need a paid API key and a filter for a young audience). If the owner wants it, ask about the key and the budget.
- **2026-11-01, late night, later** (owner on my note that they can teach Klubiś in the panel: "dobra, napisz sam te rzeczy"). Live after the owner
  restarts the bot; no panel change. `KLUBIS_STARTER` in `src/config/klubisReplies.js`: 28 answers about the server (earning, levels, ranks, staff,
  new videos, Pikczu's YouTube / TikTok / Instagram, Club SMP is private (no address, owner's rule), donate codes on pikczu.pl/donate, music,
  tickets, commands, rules, events, boost, Wordle, birthdays). `loadTags` in `tagService.js` adds them once per server (`starterVersion` in the
  tags store; bump `STARTER_VERSION` to add new ones; a trigger the server already has is skipped; deleted in the panel = never back).
  Triggers are questions ("jak zarobić", "kiedy film"), never one common word, so Klubiś does not answer every message about money.
  - `matchResponder` now compares folded text (no Polish letters, no punctuation) on both sides: "jak zarobic?" matches "jak zarobić".
  - My texts; facts I could not check on the live server: the rules channel name (the answer says "kanał z zasadami"), a ticket channel.
- **2026-11-01, late night, last** (owner: "odpisuj na jakies siema @klubis itp albo co robicie (daj mu 20 odpowiedzi na co robicie)"). Live after the
  owner restarts the bot; panel text deployed. "siema @Klubiś" / "elo klubiś" already went to the greeting skill when called; it now has 10 lines
  (was 4) and more greetings (cze, siemson, eluwa, elowina). New skill `doingAll` ("co robicie", "co porabiacie", "co tam robicie", "co dziś
  robimy"): works without a call and with `always: true`, so the server's chance does not apply (my reading of "odpisuj"); 20 lines (`DOING`,
  mine), shared with "co robisz" to Klubiś. The break without a call is now per channel AND skill (a "siema" does not hold back "co robicie").
  "Sam z siebie" off still silences it. Panel: "zawsze" tag in "Co już umie sam" (`always` in the skills view).
- **2026-11-01, evening** (owner sent a screenshot without words: "@Klubiś kiedy update", answer "Ciekawe... opowiedz więcej!"). My reading: the "still learning" line is a poor answer to that question. Live after the owner restarts the bot; no panel change, the skill shows up in "Co już umie sam" by itself. New skill `update` in `KLUBIS_SKILLS`, only when Klubiś is called: "kiedy update", "kiedy będzie update", "kiedy wyjdzie aktualizacja", "update kiedy". It stands before `question`, so "kiedy update?" no longer risks a yes/no answer.
  - A skill, not a `KLUBIS_STARTER` entry: a `STARTER_VERSION` bump walks the whole starter list and adds every trigger the server lacks, so it would bring back answers the owner deleted in the panel (the comment in `tagService.js` promises the opposite only while the version stays).
  - The three lines are mine and give no date, because I have none.
- **2026-11-01, night** (owner, screenshot of the TempVoice message: "to nie dziala, nie maja permisji do tego ludzie"). Live after the owner restarts the bot; panel part in pikczu `tools/serwer/bot.html`.
  - No code checks a member's permissions on these buttons, so the cause is on the bot's side or on the channel. I could not see the live role, the channel permissions or the message people get, so this is my reading. Confirmed by the owner the same evening: no warning in the panel, then "dziala juz". Which part fixed it is unknown.
  - Found: Discord refuses an overwrite that gives something the bot itself lacks. A room asked for Priority Speaker, so a bot role without it made no room at all, and every button then said "join your temporary channel first". A bot without Manage Channels, Move Members or Connect on the trigger channel did nothing and said nothing.
  - `roomOverwrites` in `tempVoiceInterface.js`: only permissions the bot holds; the owner also gets View Channel; the bot gets its own overwrite (View, Connect, Manage Channels, Move Members), because a room with its own overwrites inherits nothing from the category. Manage Roles stays out: only server administrators can set it on one channel, so it must come from the bot's role on the server. "Claim" filters the same way.
  - `missingRoomPermissions` names what is lacking. A member who enters the trigger channel gets a DM with the names (a missing Manage Roles alone does not stop a room). The button error used to say "I am missing permissions", now it says the bot lacks exactly these and that it is not the member's fault.
  - Panel module TempVoice: `botMissing` and `everyoneBlocked` (@everyone lacks View or Connect on the trigger channel; a role may still allow it) in the view, red text at the top of the module. Polish permission names are in `TV_PERM` in `bot.html`.
  - Not changed: rooms still do not copy the category's overwrites, so a mute role denied on the category is not denied in a room.
- **2026-11-01, night, after the restart** (owner, with screenshots of members talking to Klubiś: "dodaj wiecej odpowiedzi", "wiecej w chuj dodaj tak z 200-300"). Live after the owner restarts the bot; panel list scrolls, deployed. 112 skills, 930 different lines (was 16 skills and about 90 lines), all mine.
  - Cause of the odd answers: any message that called Klubiś and ended with "?" got a random yes or no ("Co chcesz?" got "Na sto procent!", "jest regulamin?" got "Nie."), and a reply like "Okej" got the "still learning" lines. Now: the `ask*` skills answer question words (kiedy, kto, gdzie, czemu, ile, jak, jaki, co) with lines that fit, and only the rest is a yes/no question. `fold` cuts stretched letters ("seriooo" = "serio").
  - Order in `KLUBIS_SKILLS` matters: `crisis`, `choice` ("kot czy pies"), short replies (whole message only), topics, server topics, greetings, sentence starts (`know`, `have`, `youAre`, `doYou`, `me`), `ask*`, `question` last. Add a new topic before the sentence starts.
  - My decision, not asked for: `crisis` (clear words like "nie chcę żyć", only when called) gives the youth helpline 116 111 and 112, never a joke. `sad` lines are gentle for the same reason. Lines avoid he/she forms for the member.
  - Tests in `test/klubis.test.js`: the real messages from the screenshots; every command a line names exists (`loadCommands`), which caught a made-up `/serverinfo`; no line breaks `PRESET_WORDS` or `PRESET_SLURS`. A line with {user} needs `filled()` in a test or the test fails at random.
  - Merged with f83f860 of another session (skill `update`, its narrow match stays: "zrobilem update" is not a question). Klubiś is still fixed lines, so it can only sound right, not understand. Owner asked what Grok would cost (about $13-41 a month at 300 answers a day, my token guess); nothing built.
- **2026-11-01, late evening** (owner: "./booster rola nie dziala jak cos, dodatkowo nie chce tego wcale dodawac, wiec wyjeb info o roli itp w wiadomosci boostow"). Live after the owner restarts the bot; panel deployed. The own role is gone as a whole: `/booster rola` and `/booster usun-role` (`/booster info` stays, the button and the texts point to it), the setting `customRole`, the panel switch, "Usuń rolę" in the list of boosters, the line in the perk list, Klubiś's two answers about it. My reading of the message: "nie chce tego wcale" = the feature, not only the line in the message.
  - Why the command failed was not looked into, since it is gone. The owner saw it fail on the live server; no error text was given.
  - A role someone made earlier is deleted by the next job run (`dropOldRole`), so nothing stays behind. A stored `customRole` field does nothing.
  - The "what a boost gives" message already posted is edited once by the job, at most 10 minutes after the start (`INFO_REV`). Bump `INFO_REV` when that text changes again.
- **2026-11-01, late night** (owner: "szkoda ze on nie ma pamieci, brakuje mi takiego czegos ze on wie na co odpowiada"). Live after the owner restarts the bot; panel switch deployed. No AI, no cost. Map: "What it remembers" under Klubiś. My reading: replies to Klubiś must fit what it just said.
  - Now "czemu" after "Nie." gets "Bo tak wypadł rzut monetą", "jeszcze" after a joke gets another joke, "na co odpowiadasz?" quotes both sides, a reply nothing understood says half of the time which talk it belongs to. Lines mine.
  - My decisions, not asked for: the long memory (talks, since when, what they like), on by default with a panel switch "Pamięta ludzi", because the owner said "pamięci"; "kocham ..." is not stored, because it can name a person; likes are said back only to that member, when they ask, because members are young. Quotes pass the ready word lists, so Klubiś repeats no listed word even where automod lets it through.
  - It still does not understand sentences. A follow-up works for short replies and known topics; anything else falls back to the skills. Real understanding needs an AI model (see the Grok note above). A restart forgets the talks, the long memory stays.
  - `pickFresh`: a skill does not repeat its last 6 lines. Bug found and fixed on the way: the `recall` regex and `lost` overlap, so `recall` stands after `lost` and "rozumiesz co napisales" without a talk stays a complaint.
- **2026-11-01, late night, later** (owner: "mozesz brac wszystkie informacje bez bezpieczenstwa mlodych osob bo to serwer 16+, dodaj tez wiecej odpowiedzi i rozwin to tak zeby te odpowiedzi mialy sens prawie zawsze, sprobuj zrobic tak zeby on rozumial"; mid-task "dodac tez jakies teksty na podryw, poderwij x to jakis glupi podryw"). Live after the owner restarts the bot; panel text deployed. Map: "Reading a sentence", "Real answers" under Klubiś.
  - No AI and no cost: no key was given. It answers sentences it has never seen, because it says them back and picks lines by their kind, and it answers real questions from data. It still does not know what words mean: "czy pikczu ma psa" gets a yes or no, always the same side for the same words. The honest next step for real understanding is a model (Grok note above).
  - Limits lifted (owner): quotes pass only the slurs list, not the banned words (automod runs first, so what reaches Klubiś is allowed on that channel); "kocham ..." is stored; name, age, city, dislikes and games are stored too.
  - Kept, my decisions: no sexual content in any line, also the pick-up lines, because 16+ includes 16 and 17; no phone numbers, addresses or passwords in the memory; name, age and city are said only to that member, someone else asking gets likes, games, level and join date; `crisis` stays, it is not about age. The owner may lift the second-to-last one.
  - Pick-up lines: skill `flirt`, 42 silly lines (mine). "Klubiś, poderwij @Kuba" -> "Podrywam @Kuba: ..." without a ping, "poderwij mnie", "daj tekst na podryw", "jeszcze" gives another.
  - Insults count as being about Klubiś only when they are ("jesteś głupi", "głupi bot"): "kuba to debil" and "ten film jest słaby" used to get its hurt lines.
  - Checked by reading about 200 sample answers from `handleKlubisMessage`, which found most of the bad fits; the tests keep those. Not seen on the live server yet.
- **2026-11-01, late night, last** (owner: "dodaj mu wieksza wiedze", then with screenshots from the live server "popraw"). Live after the owner restarts the bot; no panel change. Maps: "Bait", "Knowledge" under Klubiś.
  - The fault, mine, from the sentence reader of the entry above: "lubisz małe dzieci?" got "Czy lubię małe dzieci? A jak myślisz? Pewnie, że tak". Echo plus a default yes means anyone could make the bot agree to anything. Also a yes or no answered "czy mam się zabić?" in my head before I checked: `crisis` now catches those words. Tests in `test/klubis.test.js` ("bait"), read them before touching this.
  - Touchy topics are mine: children, sexual words, violence against people, nazis and hate, politicians, drugs and alcohol, the pope. On the 16+ server the owner lifted limits on what is remembered, not on what the bot may agree with.
  - Knowledge: 132 Club SMP items, 16 groups and 18 recipes from the site, Pikczu's facts from `o-mnie.json` (public on pikczu.pl, the real name too), his videos, about 350 quiz questions, and my own facts (Minecraft, recipes, capitals, Polish history, science, internet words, every command). Facts mine, checked by reading, not against a source: Minecraft numbers hold for 1.18+.
  - The quiz and the question of the day pay money, so Klubiś does not answer the question that is running.
  - Live answers added: who has the most money and the highest level, lottery pot, stock prices, your marriage, channel and role counts, Pikczu's age counted today, subscribers, latest and most viewed video (the site's data, dated). A mention in "co myślisz o @kto" is read now; quotes are taken out of quotes.
  - Still fixed lines without AI: what is not in the knowledge gets a joke or a question back.
- **2026-11-01, late night, odmiana** (owner: "odmiany polskie go naucz", after "Serio ty mnie bije?" on the live server). Live after the owner restarts the bot; no panel change. Map: "Polish forms" under Klubiś. All persons of any verb, numbers with nouns, knowledge found in any case, Polish letters in what it says back. It does not decline names: Polish chat keeps them in the nominative ("Siema, Kacper"), and a mention cannot change anyway.
  - Same evening (owner, screenshot of "A czy ty możesz zapamiętać że kocham szeldis?" and "kogo kocham" not working): relationships and "zapamiętaj". See the map. My decision: love and likes are told to someone who asks about that member, name, age and city are not.
  - Same night (owner: "niech pamieta duzo o ludziach, dodaj mu wiecej umiejetnosci, wiekszy mozg, wiecej rozumienia"): the notebook and the real skills above. All my choices. Still no AI: the notebook finds words, it does not reason. "Mam psa" answers "czy mam psa" but not "czy mam zwierzę".
- **2026-11-02 morning** (owner: "tygodniowe loterie i top cluby tygodnia mozna wyjebac"). Live after the owner restarts the bot; panel deployed. 84 commands.
  - Gone: `/loteria` (command, service, job, daily mission "buy lottery tickets", the guide line, the Sunday line in the daily announcement, the panel card,
    Klubiś's answers about it) and the club week (`/klub ranking`, `settleClubWeek`, job `clubs_week`, the prizes and `weeklyPrize`, the "this week" line in
    `/klub info`, the guide field). Clubs themselves stay. Guide `GUIDE_VERSION` 10.
  - My decisions: tickets bought this week go back to their buyers at the next start (`lotteryRefund.js`; the server's bonus was never paid in, so it
    is not paid out); the two badges stay with who earned them; an open panel page with the old fields still saves.
- **2026-11-02** (owner: "daj mu jakies ograniczenia, zeby na zwykle odpowiedzi odpisywal raz na 30%, a na te wazne zwiazane z serwerem zawsze, troche zasmieca czat,
  zrob zebym mogl mu wyznaczyc czat gdzie na wszystko odpowiada, ale na glownym raz na 30%"). Live after the owner restarts the bot; panel deployed. Map: "Klubiś".
  - `replyChance` (15, panel "Odpisuje na zwykłe wiadomości"; owner first said 30, then "na glownym czacie raz na 15%, na wyznaczonym zawsze") for ordinary
    answers when called; always: real facts and knowledge, skills marked `important`
    (rules, help, economy, levels, events, videos, Club SMP, tickets, donate, boosts, update, Pikczu, ranks, bans, memory) and `serious` ones. My list.
  - `talkChannels` (up to 5, panel "Kanał do gadania z Klubisiem"): every message there is answered, no call and no chance; such a channel is allowed even
    when "Gdzie może pisać" lists others.
  - "co robicie" lost `always`: it follows the server's chance like the other answers without a call (my reading of "zasmieca czat").
- **2026-11-02, later** (owner, screenshot of "klubis co jest za boost" with a poor answer: "wiecej odmian pytan o boosty, kanal itp. ciezko sie wstrzelic", then
  "wiecej odmian waznych pytan"). Live after the owner restarts the bot; no panel change. Map: "Questions about the server" under Klubiś.
  - Before, 40 of 175 ways of asking about the server got a fitting answer (my list of phrasings); now all of them, plus 46 more phrasings and 20 messages
    that must not be taken as server questions. All answers and patterns are mine.
  - From real data: the boost perks as set in the panel (was a random one of three lines, one of them about `/boosty` potions), boost count and level,
    boosters, channels by name (rules, tickets, fan art, memes, roles, chat, announcements, videos, commands, suggestions, giveaways, own voice room ...),
    moderators, the warning ladder, level roles, running giveaways, voice channels in use, the Minecraft whitelist channel.
  - My decisions: "czy można wysyłać linki / przeklinać / spamić" gets "Lepiej nie" with the rules channel, never a yes; a yes/no about Pikczu gets no
    guess (only a nice one gets a yes); "jak zostać modem" says the owner picks the staff (no recruitment feature is set up: applications have no command);
    the cost of a boost names no price (Discord shows it).
  - Fixed on the way: "jak wygrać konkurs" got the horse taming fact (`kon` matched "konkurs"); "co umiesz" got "Mogę spróbować"; a topic skill (donate,
    economy) lost to a chat topic or a question word ("jak wspierać pikczu", "jak zarobić kasę").
- **2026-11-06** (owner: "dodaj wiecej mozliwosci mutow i temp banow, narazie sa tylko discordowe a chcialbym np 3 tygodnie, 2 dni etc."). Live after the owner restarts the bot; panel deployed. 84 commands, no new one.
  - `parseDuration` (`utils/featureKit.js`) reads Polish and English words: "3 tygodnie", "2 dni", "1 dzień i 12 godzin", "tydzień", "3tyg", "1 miesiąc" (30 days), "rok" (365 days), and the old "2h30m". `durationWords` writes them back ("3 tygodnie", accusative "1 godzinę", because they follow "na"). `durationChoices` feeds autocomplete: "3" offers 3 minutes, hours, days, weeks ...; Discord still takes text that was not suggested.
  - `/mute`: `duration` is now text with autocomplete, not a fixed list, 1 minute to 28 days (Discord's limit: over it the error points to `/ban`). `timeoutUser` stays a minute under 28 days, because Discord counts from its own clock. A lone number is refused in the slash command, so nobody mutes for 3 minutes instead of 3 days; `!mute @x 60` still means minutes.
  - `/ban` got an optional `duration` (empty = permanent), last among the options because the prefix mapping is positional; it runs `/mod tempban`'s code. `!ban @x spam hard` stays a permanent ban: only a real duration makes it temporary. `/mod tempban` got the same autocomplete, up to 365 days.
  - Bug found and fixed: `cancelScheduledUnban` was called from nowhere, so a member temp banned, unbanned by hand and later banned for good was unbanned at the old time. `banUser` without `durationText` and `unbanUser` now cancel it.
  - Panel Moderacja: 10 mute times, 8 ban times (each ban needs two clicks), field "Inny czas" with a live reading under it, end of a temporary ban in the list. The site bans through Discord itself, so it first registers the end with the bot (`PUT /guilds/:id/tempbans/:userId`; also `GET`, `DELETE`). A bot without that route answers 404 and nobody is banned: never a ban that silently stays forever.
  - My decisions: mute cap 28 days kept (a longer mute would need re-applying the timeout from a job; not asked for), a month is 30 days, preset lists. Not tested against the real Discord: the 28-day limit and autocomplete on the live server.
- **2026-11-10** (owner: the old host expired, the bot runs on a new bot-hosting server and "nie ma nic co bylo"; on my offer "Tak, zrób").
  Live after the owner restarts the bot. 84 commands, no new one.
  - What happened: `POSTGRES_URL` was empty and the "Kopia danych" channel was never picked, so `data/storage.json` was the only copy and it went
    with the old host. Every level, balance, item, badge, warning and setting is gone. The site's Supabase holds no bot data. The site's
    `PIKCZU_BOT_API` (Vercel) was changed to the new address and the site redeployed; the address itself stays out of this public file.
  - `src/services/leveling/levelRestore.js` (`restoreLevelsOnce`, called in `ready.js` before `reconcileLevelRoles`): members kept their
    "LVL 3/5/10/15/25/50" roles, so each member gets the level of the highest level role they hold (XP 0 inside it), never lower than now.
    Level roles = reward roles of the leveling settings plus roles whose whole name is "LVL n" / "Level n" / "Poziom n". With no reward roles
    in the settings, the roles found by name become the rewards again. Runs once per data file (marker `bot:levels-from-roles` in the same
    file), so a lost file means a new run at the next start.
  - My decisions: XP 0 inside the level (the real XP is unknown); if most members above the lowest level role hold a single level role,
    "keep only the highest role" (`removePreviousRoles`) is turned on, so the start does not hand out every lower role. `reconcileLevelRoles`
    now respects that switch (it gave every lower reward before, also on servers with the switch on).
  - Not coming back: money, items, cards, fish, upgrades, badges, marriages, clubs, warnings, every panel setting (the owner sets them again).
    Tests: `test/level-restore.test.js`. Not run against the live server: the summary is in the start log ("Levels restored from level roles").
  - After the restart (rewards LVL 3 ... 50 came back in the panel view), owner: "daj kazdemu po 300k hajsu jeszcze". `src/services/moneyGift.js`
    (`payGiftsOnce` in `initFeatures`, list `GIFTS`): every human member of every server gets 300,000 in cash once, marker `bot:gift:<id>`
    saved per server. My decisions: cash, not bank (the bank holds 10,000 without upgrades); both servers (the owner said "każdemu");
    members who join later get nothing. Tried first without a restart (Discord member list + panel API `mode: add`), but the bot token
    in the owner's key file is an old one. Test: `test/money-gift.test.js`.
- **2026-12-29** (owner, voice message plus a film of other servers, the first one = Wyspa xDeusha: "Przerób wszystkie kanały, wszystkie role, zrób w ogóle cały
  reset Discorda, ekonomii ... Wszystkim, którzy są na Discordzie teraz, daj rangę OG ... przerób wszystkie rangi, żeby miały dobre permisje"). Live after the owner
  restarts the bot and runs `/bot przebuduj`. 87 commands, new: `/zbierz`, `/wyzwanie`, `/aktywni`; `/bot` got `przebuduj` and `cofnij`.
  - Taken from the film: few categories, ping roles picked by members, onboarding questions, perks per level (pictures from 5, links from 10), money for ranks,
    an hourly challenge, prizes for activity, a "king of the day" channel, level-up pictures, FAQ as a forum.
  - Why a command and not a script: the bot token on the owner's PC is an old one, so only the live bot can change the server. The owner sees the plan first.
  - My decisions: archive instead of deleting channels; admin and moderator without Administrator; no age or sex question in the onboarding (public roles of
    minors); no trap channel that kicks; the announcement is only a draft on the staff chat; all names, amounts and prices in the blueprint.
  - `GET /guilds/:id` of the panel API also returns `bot` { id, name, avatar }: pikczu.pl/bot uses it when the site's own Discord token is out of date.
  - Not tested against real Discord: onboarding limits, forum creation, role order, the speed of giving OG to about 2,700 people.
- **2026-12-29, later** (owner: "dużo nowych rang ... stare rangi są odświeżone ... jest nas 3, więc dodaj kanał Pikczu, Wolfio i Oski ... te takie, że jak się klika dołącz ...
  czy jest połączony z YouTube'em, czy jest regulamin ... ma działać dokładnie tak samo 1 do 1"). Live after the restart; the server changes with `/bot przebuduj`. 96 commands.
  - Join: the three questions of the film (age optional, sex with "Nie chcę podawać", notifications) plus ours (whom you watch, what you play), then the rules to accept.
  - Three zones and voice rooms (Pikczu, Wolfio, Oski), each only for its role; the owner hands the roles out by hand, the bot never guesses an account by its nick.
  - Against older decisions, because of "1 do 1": a daily LOTTO (the weekly lottery went on 2026-11-02) and `/zbierz` became `/collect`, once a day, best role only.
  - Kept against the film: casino pays x1.7 (owner, 2026-10-26); no place on Club SMP in the shop (a private server of creators); no AI answers (needs a paid key).
  - By hand, bots cannot: Server Guide, the YouTube requirement of a role, server tag. The rebuild posts this list on the staff chat.
  - Address of the bot changed with the new host; the site's `PIKCZU_BOT_API` was updated and pikczu.pl/bot works again.
- **2026-12-29, round 3** (owner, after seeing the rebuilt server: "Usuń mi stare kanały", "Bot ma rolę najwyżej jak się tylko da ... zrób wszystko", "Zamiast monet niech będą klub
  coinsy", "mamy jakieś paczki i to wywalić w ogóle", "co daje boost serwera, zrobić tak samo jak miał Zeftis", "Kanały też są nieposortowane", "Kogo oglądasz ... wywalone").
  - **Economy**: packs, bank, robbing, missions, badges, fishing, seasonal money and the other old commands are not registered any more (`RETIRED_COMMANDS`; the files stay, tests load them).
    Coin = "klub coins" with three Polish forms and the owner's picture as an application emoji. Even bets pay x2 in the club economy (x1.7 stays for the old one).
  - **Boosters and supporters**: 1.3x to 2x pay and XP, 400 to 2000 a day, own nick and colour, the supporters' chat. Texts follow the film. `ChangeNickname` is off for @everyone.
  - **Roles**: one shared "💚 Pikczu Club" for the three of the club. The role order failed live with "Missing Permissions" because Discord compares raw position numbers and many new roles
    shared one number: `orderRoles` now moves one role first, which makes Discord number them again, and says in words when there is still no room under the bot.
  - **Channels**: `runUpdate` sorts everything, makes only what is missing and remembers what the owner deleted (`gone` in the store), so it never comes back. "wyróżnione" (only the club
    writes) took over the old fan art channel, "fanart" is new and open. Club SMP is no longer kept.
  - **Clean-up**: only things outside the plan can be deleted; the last 1000 messages of each channel are written to `data/przebudowa/` first, and a channel whose copy failed stays.
  - **Fixed**: the welcome title and colour were sent under wrong names; the join questions carry ids now and fall back to plainer shapes; errors from Discord name the field.
  - Films ping @everyone (`feed.roleId === guild.id`); the film ping role and "Kogo oglądasz" are gone. Panel: module "Ogłoszenia bota" (pikczu.pl/bot).
  - **After the first live update**: join questions, rules screen and the role order went through. Booster and supporter ranks had been skipped, because discord.js calls every managed role
    "not editable": `canEdit` in `serverRebuild.js` compares places instead. `FAQ_REV` and `DRAFT_REV` edit posts that are already on the server, `refreshStarter` (tagService) replaces taught
    answers that name a command that is gone.
  - **Clean-up done live** (owner's yes to the full list): 19 old channels, 3 categories and 10 roles deleted. One channel was named in the Community settings and Discord kept it:
    `freeCommunityChannels` moves such a setting to the channel of the plan first.
  - **Temporary rooms** (owner: "nie działa na przykład autokanał"): 128 kbps was saved while the server had more boosts, the limit is 96 now and Discord refuses the whole channel. `roomBitrate`
    (tempVoiceInterface.js) cuts it to `guild.maximumBitrate` at every room. `POST /guilds/:id/tempvoice/test` makes one room and deletes it, so a failure shows without anyone joining.
  - **Supporters' category** (owner: "tylko dla boosterów i faktycznych wspierających"): `limitZone` in `serverUpdate.js`, part of every update, or alone with `{ action: 'zone' }`. `GET .../rebuild` lists
    under `zone` who sees each channel and who would lose it.
  - **Economy reset** (owner: "Zresetuj wszystkim konta bankowe, zresetuj wszystko, co mają w swoim ekwipunku"): `{ action: 'economy' }`, snapshot first, levels stay. /saldo is "KONTO BANKOWE KLUBU".
  - **The owner's look is saved** ("teraz jest wszystko tak jak chcę ... możesz zapisać to tak"): `{ action: 'accept' }` = `acceptLook` in `serverUpdate.js`. From then on the server is the plan, not the
    blueprint: `runUpdate` only adds pieces that are new in the blueprint, `/bot przebuduj` is off, nothing counts as left over and `/bot cofnij` brings back the saved look without touching money,
    levels or settings. NEVER change names, order, colours or rights of what is there. After adding something, accept again so the copy holds it. `{ action: 'release' }` ends this.
  - **Staff channels** (owner: "więcej kanałów dla administracji ... żeby było wiadomo, kto robi game nights"): kto-za-co (board with buttons, `services/duties.js`), plan-gamenights, plan-eventów, zadania,
    sprawy, nieobecności, Narada ekipy. They copy the rights of the staff chat; the hosts of the game nights also see the two plans.
  - **/work without a code** (owner: "Totalnie bez sensu, że trzeba wpisać kod, żeby odebrać pieniądze"). Do not bring it back, although the film has it.
  - Announcements skip a text that names a deleted channel (`leadsSomewhere` in `announcer.js`).
- **2027-01-02** (owner: "Klubis ma slabo z odpisywaniem", screenshot "Pusia szeldis / Ładna cb? / Stawiam na nie", then "a jakbysmy uzyli API Claude'a", "jak sie skoncza tokeny, to zeby
  wylaczylo sie AI i tyle", "role, ktore maja dac kolorek, nad wszystkimi rolami"). Live after the restart; AI after the owner puts the key in `.env`. Maps: "Claude", "Without Claude", "Nick colours" under Klubiś.
  - My decisions: Opus 5.6 at low effort, 200 answers a day, silence allowed on its own channel, colours under the staff and not above it (Discord lets nobody mute a member whose highest role is higher).
  - Cause of the colour bug: the colour was made under "Aktywny Tygodnia", which stands below the booster role.
  - Fixed on the way: Klubiś sent members to `/komendy` (staff only), now `/pomoc`; saved starter answers are corrected once (`starterTexts`). Knowledge about retired commands is never said.
  - Not tested with the real Anthropic API (no key here) or on the live server.
  - Same day (owner on the prices: "zrobmy tego Sonneta", "ja bym zrobil wiecej troche" than 200 a day; they say their plan has 100-200 dollars of API credits a month): Sonnet 5.6, 400 answers a day (my number).
