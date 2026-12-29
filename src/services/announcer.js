// announcer.js — announcements the bot sends by itself (2026-12-29, owner: "Zrób, żeby bot też potrafił robić ogłoszenia ... żeby
// sam to co jakiś czas mógł robić"). Set in the web panel (module "Ogłoszenia bota").
//
// One entry = a channel, a ping, an hour and one or more texts. With several texts the bot takes the next one each time, so
// the same words do not come back at once. `everyDays` 0 = once, on `day`. In a text {chat}, {economy} ... become the channels
// the rebuild made; a plain <#id> works too. Pings come only from the `ping` field, never from the text.
//
// Store guild:{id}:announcer = { list: [{ id, name, enabled, channelId, ping, everyDays, day, hour, texts: [{ title, text }], color,
// deleteOld, next, nextAt, lastAt, lastMessage }] }.

import crypto from 'node:crypto';
import { EmbedBuilder } from 'discord.js';
import { getColor } from '../config/bot.js';
import { CHANNELS } from '../config/serverBlueprint.js';
import { guildStore } from '../utils/featureKit.js';
import { logger } from '../utils/logger.js';
import { dayKey, midnightOf } from '../utils/warsawTime.js';

export const MAX_ENTRIES = 10;
export const MAX_TEXTS = 20;
export const TITLE_MAX = 200;
export const TEXT_MAX = 2000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const store = guildStore('announcer', { list: [] });
const names = guildStore('server-rebuild', { channels: {} });
export const getAnnouncer = async (guildId) => (await store.get(guildId)).list;
export const newEntryId = () => crypto.randomBytes(5).toString('hex');

/** The next time this entry is due: today at its hour when that is still ahead, otherwise after its days. Null = never again. */
export function nextTime(entry, now = Date.now(), { after = false } = {}) {
  if (!entry.everyDays) {
    const at = entry.day ? midnightOf(entry.day) + entry.hour * HOUR : null;
    return at && !after && at > now - HOUR ? at : null;
  }
  const today = midnightOf(dayKey(now)) + entry.hour * HOUR;
  if (!after && today > now) return today;
  // Noon of the target day, so a change of the clocks never lands on the day before.
  return midnightOf(dayKey(midnightOf(dayKey(now)) + entry.everyDays * DAY + 12 * HOUR)) + entry.hour * HOUR;
}

/** Saves the whole list from the panel. What the bot keeps itself (next text, last message) stays with its entry. */
export async function saveAnnouncer(guildId, list, now = Date.now()) {
  const saved = await store.update(guildId, (data) => {
    data.list = list.map((entry) => {
      const old = data.list.find((one) => one.id === entry.id);
      const same = old && ['everyDays', 'day', 'hour', 'enabled'].every((key) => (old[key] ?? null) === (entry[key] ?? null));
      return {
        ...entry, next: Math.min(old?.next ?? 0, entry.texts.length - 1), lastAt: old?.lastAt ?? 0, lastMessage: old?.lastMessage ?? null,
        nextAt: !entry.enabled ? null : same && old.nextAt ? old.nextAt : nextTime(entry, now),
      };
    });
  });
  return saved.list;
}

const fill = (text, channels) => String(text ?? '').replace(/\{(\w+)\}/g, (whole, key) => (channels[key] ? `<#${channels[key]}>` : whole));

const PLAN_KEYS = new Set(CHANNELS.map((spec) => spec.key));
/** False for a text that sends people to a channel that is gone: it waits until the channel is back or the text is changed. */
export function leadsSomewhere(guild, text, channels = {}) {
  const words = `${text.title ?? ''} ${text.text}`;
  return [...words.matchAll(/\{(\w+)\}/g)].every(([, key]) => !PLAN_KEYS.has(key) || guild.channels.cache.has(channels[key]))
    && [...words.matchAll(/<#(\d+)>/g)].every(([, id]) => guild.channels.cache.has(id));
}

export function messageOf(entry, text, channels = {}) {
  const everyone = entry.ping === 'everyone';
  const role = !everyone && entry.ping && entry.ping !== 'none' ? entry.ping : null;
  const embed = new EmbedBuilder().setDescription(fill(text.text, channels).slice(0, 4096)).setColor(getColor(entry.color || '#2ecc71'));
  if (text.title) embed.setTitle(text.title.slice(0, 256));
  return { content: everyone ? '@everyone' : role ? `<@&${role}>` : undefined, embeds: [embed], allowedMentions: { parse: everyone ? ['everyone'] : [], roles: role ? [role] : [] } };
}

/** Sends the entry now and moves it to its next text and time. Returns the message or null. */
export async function sendEntry(guild, entry, now = Date.now()) {
  const channel = guild.channels.cache.get(entry.channelId);
  const { channels } = await names.get(guild.id);
  const start = entry.next ?? 0;
  const steps = entry.texts.findIndex((_, step) => leadsSomewhere(guild, entry.texts[(start + step) % entry.texts.length], channels));
  const text = steps < 0 ? null : entry.texts[(start + steps) % entry.texts.length];
  // Moved on before sending: a failure waits for its next time instead of trying every minute.
  await store.update(guild.id, (data) => {
    const own = data.list.find((one) => one.id === entry.id);
    if (!own) return;
    Object.assign(own, { next: ((own.next ?? 0) + Math.max(steps, 0) + 1) % own.texts.length, lastAt: now, nextAt: nextTime(own, now, { after: true }) });
    if (!own.everyDays) own.enabled = false;
  });
  if (!channel?.send) { logger.warn(`Announcement "${entry.name}" in guild ${guild.id}: no channel`); return null; }
  if (!text) { logger.warn(`Announcement "${entry.name}" in guild ${guild.id}: every text names a channel that is gone`); return null; }
  const message = await channel.send(messageOf(entry, text, channels)).catch((error) => {
    logger.warn(`Announcement "${entry.name}" in guild ${guild.id}: ${error.message}`);
    return null;
  });
  if (!message) return null;
  if (entry.deleteOld && entry.lastMessage) await guild.channels.cache.get(entry.lastMessage.channelId)?.messages.delete(entry.lastMessage.id).catch(() => {});
  await store.update(guild.id, (data) => { const own = data.list.find((one) => one.id === entry.id); if (own) own.lastMessage = { id: message.id, channelId: channel.id }; });
  return message;
}

/** Every minute. */
export async function runAnnouncer(client, now = Date.now()) {
  for (const guild of client.guilds.cache.values()) {
    for (const entry of await getAnnouncer(guild.id)) {
      if (!entry.enabled || !entry.nextAt || now < entry.nextAt) continue;
      await sendEntry(guild, entry, now).catch((error) => logger.warn(`Announcement in guild ${guild.id}: ${error.message}`));
    }
  }
}
