// klubisAi.js — Klubiś answers with Claude (2027-01-02, owner: "a jakbysmy uzyli API Claude'a", "jak sie skoncza tokeny, to po prostu
// zrob tak, zeby wylaczylo sie AI i tyle").
//
// On only when .env has ANTHROPIC_API_KEY. Without the key, over the daily limit, without credits or on any error `askClaude` returns null
// and services/klubis.js says the ready line it picked itself, so the bot works the same as before.
//
// .env: ANTHROPIC_API_KEY, KLUBIS_MODEL (default below), KLUBIS_DAILY_LIMIT (answers a day on all servers together, 0 = AI off).
//
// What goes to Anthropic: the message, the name its author shows on the server, what the author once said about likes and games, and the talk
// before it. On a talk channel that is the last messages of the channel; anywhere else only this member's own talk with Klubiś, never what
// other people write there. No ids, no age, no city, no pictures.

import { isRetired } from '../config/commands/clubEconomy.js';
import { PRESET_ALLOWED_WORDS, PRESET_SLURS, PRESET_WORDS } from '../config/automodPresets.js';
import { SILENCE, klubisPrompt } from '../config/klubisPrompt.js';
import { getFromDb, setInDb } from '../utils/database.js';
import { logger } from '../utils/logger.js';
import { findBannedWord, findSlur } from './automodService.js';

export const DEFAULT_MODEL = 'claude-sonnet-5-6';
export const DEFAULT_DAILY_LIMIT = 400;
// One member gets at most this part of the day's answers, so nobody uses them all up.
const MEMBER_SHARE = 0.3;
const MAX_TOKENS = 3000;
const TIMEOUT_MS = 25_000;
// Out of credits or a wrong key: off, and one try an hour, so it comes back by itself after a top-up. A refused request costs nothing.
const PAUSE_ACCOUNT_MS = 3_600_000;
const PAUSE_BUSY_MS = 30_000;
const HISTORY_MESSAGES = 16;
const HISTORY_MS = 2 * 3_600_000;
const KEPT_MESSAGES = 40;
const CHANNELS_KEPT = 100;
const TEXT_MAX = 600;
const NAME_MAX = 32;
const ANSWER_MAX = 1200;
const SAID_SHOWN = 8;
const TIME_ZONE = 'Europe/Warsaw';
const USAGE_KEY = 'bot:klubis-ai';
// Models with Anthropic's own fallback for a declined request (the others answer with a ready line then).
const HAS_FALLBACK = /^claude-(opus-5|sonnet-5-[56]|fable-5)/;
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
const LINK_HOSTS = /^(?:[a-z0-9-]+\.)*(?:pikczu\.pl|youtube\.com|youtu\.be|tiktok\.com|instagram\.com|discord\.gg|discord\.com|tipply\.pl|minecraft\.net|minecraft\.wiki|wikipedia\.org)$/i;

let clientPromise = null;
let clientKey = null;
let pausedUntil = 0;
let lastError = null;
let usage = null; // { day, answers }, kept in the store so a restart does not start the day again
const memberAnswers = new Map(); // user id -> answers today, in memory only
const transcripts = new Map(); // channel id -> [{ id, userId, name, text, bot, to, at }]
const seeded = new Set(); // channels whose older messages were read once
const turns = new Map(); // channel id -> { busy, next }

const apiKey = () => process.env.ANTHROPIC_API_KEY?.trim() || null;
export const klubisModel = () => process.env.KLUBIS_MODEL?.trim() || DEFAULT_MODEL;
export function dailyLimit() {
  const value = Number.parseInt(process.env.KLUBIS_DAILY_LIMIT ?? '', 10);
  return Number.isInteger(value) && value >= 0 ? value : DEFAULT_DAILY_LIMIT;
}

/** The SDK is loaded only when there is a key: a host that did not install it yet still starts the bot. */
async function getClient() {
  const key = apiKey();
  if (!key) return null;
  if (!clientPromise || clientKey !== key) {
    clientKey = key;
    clientPromise = import('@anthropic-ai/sdk').then((sdk) => ({ sdk: sdk.default, client: new sdk.default({ apiKey: key, timeout: TIMEOUT_MS, maxRetries: 1 }) }))
      .catch((error) => {
        clientPromise = null;
        pausedUntil = Date.now() + PAUSE_ACCOUNT_MS;
        lastError = 'sdk';
        logger.warn(`Klubis AI: the package @anthropic-ai/sdk is missing, run npm install (${error.code ?? error.name})`);
        return null;
      });
  }
  return clientPromise;
}

const dayOf = (now) => new Date(now).toLocaleDateString('sv-SE', { timeZone: TIME_ZONE });

async function todaysUsage(now) {
  const day = dayOf(now);
  if (!usage) usage = (await getFromDb(USAGE_KEY, null).catch(() => null)) ?? { day, answers: 0 };
  if (usage.day !== day) {
    usage = { day, answers: 0 };
    memberAnswers.clear();
  }
  return usage;
}

/** Can Claude answer this member now? */
export async function aiReady(userId, now = Date.now()) {
  if (!apiKey() || now < pausedUntil) return false;
  const limit = dailyLimit();
  const today = await todaysUsage(now);
  return today.answers < limit && (memberAnswers.get(userId) ?? 0) < Math.max(1, Math.ceil(limit * MEMBER_SHARE));
}

/** For the panel API. Never the key. */
export async function aiStatus(now = Date.now()) {
  const today = await todaysUsage(now);
  return { on: Boolean(apiKey()) && now >= pausedUntil && today.answers < dailyLimit(), key: Boolean(apiKey()), model: klubisModel(), answersToday: today.answers, dailyLimit: dailyLimit(), lastError };
}

// ---- The talk on a channel.

/** Text a member wrote, without ids and without < >, so it cannot look like the bot's own block. */
function plainText(message) {
  const users = message.mentions?.users;
  const text = String(message.content ?? '')
    .replace(/<@!?(\d{15,22})>/g, (_, id) => {
      const user = users?.get?.(id);
      return `@${message.guild?.members?.cache?.get?.(id)?.displayName ?? user?.globalName ?? user?.username ?? 'ktoś'}`;
    })
    .replace(/<@&\d{15,22}>/g, '@rola')
    .replace(/<#(\d{15,22})>/g, (_, id) => `#${message.guild?.channels?.cache?.get?.(id)?.name ?? 'kanał'}`)
    .replace(/<a?:(\w+):\d+>/g, ':$1:')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const files = message.attachments?.size ? '[wysyła obrazek albo plik, którego nie widzisz]' : message.stickers?.size ? '[wysyła naklejkę]' : '';
  return [text.slice(0, TEXT_MAX), files].filter(Boolean).join(' ');
}

const nameOf = (message) => String(message.member?.displayName ?? message.author?.globalName ?? message.author?.username ?? 'ktoś')
  .replace(/[<>:\n\r]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) || 'ktoś';

function transcriptOf(channelId) {
  const list = transcripts.get(channelId) ?? [];
  transcripts.delete(channelId);
  transcripts.set(channelId, list);
  if (transcripts.size > CHANNELS_KEPT) {
    const oldest = transcripts.keys().next().value;
    transcripts.delete(oldest);
    seeded.delete(oldest);
  }
  return list;
}

function keep(channelId, entry) {
  const list = transcriptOf(channelId);
  if (entry.id && list.some((item) => item.id === entry.id)) return;
  list.push(entry);
  while (list.length > KEPT_MESSAGES) list.shift();
}

/** A message on a talk channel or one that calls Klubiś: part of the talk, also when it gets no answer. */
export function noteTalk(message, now = Date.now()) {
  if (!apiKey()) return;
  const text = plainText(message);
  if (text) keep(message.channelId, { id: message.id, userId: message.author.id, name: nameOf(message), text, bot: false, at: now });
}

/** What Klubiś wrote, ready lines too. Right after the message it answers, also when newer ones came in the meantime. */
export function noteOwnAnswer(message, sent, content, now = Date.now()) {
  if (!apiKey()) return;
  const list = transcriptOf(message.channelId);
  const answered = message.id ? list.findIndex((entry) => entry.id === message.id) : -1;
  list.splice(answered < 0 ? list.length : answered + 1, 0, { id: sent?.id, userId: null, name: 'Klubiś', text: String(content).slice(0, TEXT_MAX), bot: true, to: message.author.id, at: now });
  while (list.length > KEPT_MESSAGES) list.shift();
}

/** After a restart the talk is read from the channel once. Only on talk channels. */
async function seed(message, now) {
  const { channelId } = message;
  if (seeded.has(channelId)) return;
  seeded.add(channelId);
  const older = await message.channel?.messages?.fetch?.({ limit: HISTORY_MESSAGES, before: message.id }).catch(() => null);
  if (!older?.size) return;
  const botId = message.client?.user?.id;
  const known = transcriptOf(channelId);
  const entries = [...older.values()].filter((item) => !known.some((entry) => entry.id === item.id) && (!item.author?.bot || item.author.id === botId))
    .map((item) => ({ id: item.id, userId: item.author.bot ? null : item.author.id, name: item.author.bot ? 'Klubiś' : nameOf(item), text: plainText(item), bot: Boolean(item.author.bot), at: item.createdTimestamp ?? now }))
    .filter((entry) => entry.text);
  known.unshift(...entries.sort((a, b) => a.at - b.at));
}

/** The talk before this message. `whole` = a talk channel; elsewhere only this member and Klubiś's answers to them. */
function historyFor(message, { whole, now }) {
  const list = transcriptOf(message.channelId);
  const here = message.id ? list.findIndex((entry) => entry.id === message.id) : -1;
  const before = here >= 0 ? list.slice(0, here) : list.slice(0, -1);
  return before.filter((entry) => now - entry.at <= HISTORY_MS && (whole || entry.userId === message.author.id || (entry.bot && entry.to === message.author.id)))
    .slice(-HISTORY_MESSAGES);
}

/** What the bot knows, in front of the message. Member text loses < > on the way, so only the bot can write this block. */
function dataBlock(message, { now, member, hint, talk }) {
  const safe = (text) => String(text).replace(/<(?![#@]&?!?\d{15,22}>|https?:)|(?<!<[#@]&?!?\d{15,22}|<https?:[^\s<>]{1,300})>/g, '');
  const notes = [
    member?.name && `mówi o sobie: ${member.name}`,
    member?.likes?.length && `lubi: ${member.likes.join(', ')}`,
    member?.dislikes?.length && `nie lubi: ${member.dislikes.join(', ')}`,
    member?.plays?.length && `gra: ${member.plays.join(', ')}`,
    member?.notes?.length && `prosi, żeby pamiętać: ${member.notes.join('; ')}`,
    member?.said?.length && `mówi o sobie (z perspektywy Klubisia): ${member.said.slice(-SAID_SHOWN).join('; ')}`,
  ].filter(Boolean).join('. ');
  return [
    '<dane_bota>',
    `Teraz jest ${new Date(now).toLocaleString('pl-PL', { timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}.`,
    talk?.replied && talk.said && `To odpowiedź na twoją wiadomość: „${safe(talk.said)}”.`,
    notes && `Notatki o tej osobie: ${safe(notes).replace(/[<>]/g, '')}.`,
    hint && `Podpowiedź: ${safe(hint)}`,
    '</dane_bota>',
  ].filter(Boolean).join('\n');
}

/** The messages of the request: Klubiś's lines are the assistant's, everyone else's start with the name. Exported for the tests. */
export function requestMessages(message, { now = Date.now(), whole = false, member = null, hint = null, talk = null } = {}) {
  const messages = historyFor(message, { whole, now }).map((entry) => (entry.bot ? { role: 'assistant', content: entry.text } : { role: 'user', content: `${entry.name}: ${entry.text}` }));
  while (messages[0]?.role === 'assistant') messages.shift();
  messages.push({ role: 'user', content: `${dataBlock(message, { now, member, hint, talk })}\n${nameOf(message)}: ${plainText(message)}` });
  return messages;
}

let promptCache = null; // { key, text }
/** The same text for the same server and commands, so Anthropic can cache it. */
function systemPrompt(message) {
  const all = [...(message.client?.commands?.values?.() ?? [])].map((command) => command.data?.toJSON?.()).filter(Boolean)
    .filter((command) => !isRetired(command.name) && (command.default_member_permissions === undefined || command.default_member_permissions === null));
  const commands = all.map((command) => `/${command.name}: ${command.description}`).sort().join('\n') || '/pomoc: list of commands';
  const server = String(message.guild?.name ?? 'Pikczu Club').replace(/[<>\n]/g, ' ');
  const key = `${server}\n${commands}`;
  if (promptCache?.key !== key) promptCache = { key, text: klubisPrompt({ server, commands }) };
  return promptCache.text;
}

/** The model's text made fit for the channel, '' when it must not be said. */
export function cleanAnswer(raw) {
  let text = String(raw ?? '').replace(/<\/?dane_bota>/g, '').replace(/^\s*klubi[sś]\s*:\s*/iu, '').trim();
  // Only known addresses, and without a preview.
  text = text.replace(/<?(https?:\/\/[^\s<>)]+[^\s<>).,!?])>?/gi, (whole, url) => {
    try { return LINK_HOSTS.test(new URL(url).hostname) ? `<${url}>` : ''; } catch { return ''; }
  }).replace(/[ \t]{2,}/g, ' ').trim();
  if (text.length > ANSWER_MAX) {
    const part = text.slice(0, ANSWER_MAX);
    const end = Math.max(part.lastIndexOf('. '), part.lastIndexOf('! '), part.lastIndexOf('? '), part.lastIndexOf('\n'));
    text = end > ANSWER_MAX / 2 ? part.slice(0, end + 1).trim() : `${part.trimEnd()}...`;
  }
  return findBannedWord(text, PRESET_WORDS, PRESET_ALLOWED_WORDS) || findSlur(text, PRESET_SLURS) ? '' : text;
}

function noteError(sdk, error, now) {
  const status = error?.status ?? 0;
  lastError = error?.type ?? error?.name ?? 'error';
  // 400 is also what an account without credits gets; 401, 402 and 403 are the key and the billing.
  if ([400, 401, 402, 403, 404].includes(status)) {
    pausedUntil = now + PAUSE_ACCOUNT_MS;
    logger.warn(`Klubis AI is off for an hour (${status} ${lastError}): ${String(error.message).slice(0, 200)}`);
  } else if (error instanceof sdk.RateLimitError || status >= 500) {
    pausedUntil = now + PAUSE_BUSY_MS;
    logger.warn(`Klubis AI is busy (${status} ${lastError})`);
  } else {
    logger.warn(`Klubis AI failed (${lastError})`);
  }
}

/**
 * Claude's answer: { line }, { silent: true } when the message needs none, or null when the ready line must be said.
 * `whole` = a talk channel, `hint` = what the bot's own answers found, `talk` and `member` as in klubis.js.
 */
export async function askClaude(message, { now = Date.now(), whole = false, member = null, hint = null, talk = null } = {}) {
  const loaded = await getClient();
  if (!loaded) return null;
  const { sdk, client } = loaded;
  if (whole) await seed(message, now);
  const model = klubisModel();
  const body = {
    model,
    max_tokens: MAX_TOKENS,
    output_config: { effort: 'low' },
    system: [{ type: 'text', text: systemPrompt(message), cache_control: { type: 'ephemeral' } }],
    messages: requestMessages(message, { now, whole, member, hint, talk }),
  };
  // Counted before the answer, so a burst cannot go over the limit.
  const today = await todaysUsage(now);
  today.answers += 1;
  memberAnswers.set(message.author.id, (memberAnswers.get(message.author.id) ?? 0) + 1);
  await setInDb(USAGE_KEY, { ...today }).catch(() => {});
  try {
    const response = HAS_FALLBACK.test(model)
      ? await client.beta.messages.create({ ...body, betas: [FALLBACK_BETA], fallbacks: 'default' })
      : await client.messages.create(body);
    lastError = null;
    if (response.stop_reason !== 'end_turn') {
      logger.debug?.(`Klubis AI stopped: ${response.stop_reason}`);
      return null;
    }
    const text = response.content.filter((block) => block.type === 'text').map((block) => block.text).join('').trim();
    if (text.includes(SILENCE) || /^\W*cisza\W*$/i.test(text)) return { silent: true };
    const line = cleanAnswer(text);
    return line ? { line } : null;
  } catch (error) {
    noteError(sdk, error, now);
    return null;
  }
}

/**
 * One answer at a time on a channel. While one is being written, only the newest message waits: the older ones are in the talk it will read.
 * Returns what `run` returns, or null for a message that gave way.
 */
export async function inTurn(channelId, run) {
  const slot = turns.get(channelId) ?? { busy: false, next: null };
  turns.set(channelId, slot);
  if (slot.busy) {
    slot.next?.(false);
    if (!await new Promise((resolve) => { slot.next = resolve; })) return null;
  }
  slot.busy = true;
  try {
    return await run();
  } finally {
    const next = slot.next;
    slot.next = null;
    if (next) next(true);
    else turns.delete(channelId);
  }
}

/** For the tests. */
export function resetKlubisAi() {
  clientPromise = null;
  pausedUntil = 0;
  lastError = null;
  usage = null;
  for (const map of [memberAnswers, transcripts, seeded, turns]) map.clear();
}
