// gifs.js — the GIF archive from the owner's film (2026-12-29): on the archive channel the bot puts every GIF up again as its
// own message (so it stays when the link dies), with who sent it, a description and tags to search by. The sender adds
// the words with the button. Store guild:{id}:gifs = { channelId, posts: { [messageId]: userId } }.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { guildStore, userError } from '../../utils/featureKit.js';
import { logger } from '../../utils/logger.js';
import { hasMedia } from '../mediaChannels.js';
import { GREEN, clubEmbed } from './look.js';

const MAX_BYTES = 8 * 1024 * 1024;
const NOTICE_MS = 8000;
const store = guildStore('gifs', { channelId: null, posts: {} });
export const getGifs = (guildId) => store.get(guildId);
export const updateGifs = (guildId, mutate) => store.update(guildId, mutate);

/** Only addresses Discord itself hosts or proxies are fetched, never one typed by a member. */
const trusted = (url) => { try { return /(^|\.)(discordapp\.(com|net)|discord\.com)$/.test(new URL(url).hostname); } catch { return false; } };

function fileOf(message) {
  const attachment = [...(message.attachments?.values() ?? [])].find((file) => /^(image|video)\//.test(file.contentType ?? ''));
  if (attachment) return { url: attachment.url, name: attachment.name ?? 'gif.gif' };
  for (const embed of message.embeds ?? []) {
    const url = embed.video?.proxyURL ?? embed.image?.proxyURL ?? embed.thumbnail?.proxyURL;
    if (url) return { url, name: /\.mp4(\?|$)/.test(url) ? 'gif.mp4' : 'gif.gif' };
  }
  return null;
}

export const download = { get: async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok || Number(response.headers.get('content-length')) > MAX_BYTES) return null;
  const buffer = Buffer.from(await response.arrayBuffer());
  return buffer.length <= MAX_BYTES ? buffer : null;
} };

const cardOf = (userId, name, text = 'brak', tags = 'brak') => clubEmbed({
  description: `**Wysłane przez:** <@${userId}>\n**Opis:** ${text}\n**Tagi:** ${tags}`, color: GREEN, image: /\.mp4$/.test(name) ? null : `attachment://${name}`,
});
const buttonFor = (userId) => [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`gif:opis:${userId}`).setLabel('Dodaj opis i tagi').setEmoji('🏷️').setStyle(ButtonStyle.Secondary))];

/** messageCreate: true when the message was on the archive channel and is handled. */
export async function handleGifMessage(message) {
  const { channelId } = await getGifs(message.guild.id);
  if (!channelId || message.channelId !== channelId) return false;
  // Discord adds the preview of a link a moment after the message.
  if (!fileOf(message) && /https?:\/\//.test(message.content ?? '')) {
    await new Promise((resolve) => { setTimeout(resolve, 2500).unref?.(); });
    message = await message.channel.messages.fetch(message.id).catch(() => null) ?? message;
  }
  const file = fileOf(message);
  const buffer = file && trusted(file.url) ? await download.get(file.url).catch(() => null) : null;
  if (!buffer) {
    const notice = await message.channel.send({ content: hasMedia(message) ? `${message.author}, nie udało się zapisać tego GIF-a. Pobierz go i wyślij jako plik (do 8 MB).` : `${message.author}, tu wrzucamy tylko GIF-y.`, allowedMentions: { users: [message.author.id] } }).catch(() => null);
    setTimeout(() => notice?.delete().catch(() => {}), NOTICE_MS).unref?.();
    await message.delete().catch(() => {});
    return true;
  }
  const name = file.name.replace(/[^\w.-]/g, '_').slice(-60);
  try {
    const sent = await message.channel.send({ embeds: [cardOf(message.author.id, name)], files: [{ attachment: buffer, name }], components: buttonFor(message.author.id), allowedMentions: { parse: [] } });
    await updateGifs(message.guild.id, (data) => { data.posts[sent.id] = message.author.id; });
    await message.delete().catch(() => {});
  } catch (error) {
    logger.warn(`GIF archive of ${message.guild.id}: ${error.message}`);
  }
  return true;
}

export const gifForm = () => new ModalBuilder().setCustomId('gif:opis').setTitle('Opis i tagi').addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('opis').setLabel('Opis').setPlaceholder('kot tańczy').setStyle(TextInputStyle.Short).setMaxLength(150).setRequired(true)),
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('tagi').setLabel('Tagi (po spacji)').setPlaceholder('kot taniec').setStyle(TextInputStyle.Short).setMaxLength(100).setRequired(false)),
);
const plain = (text) => String(text ?? '').replace(/[`*_~|<>@#]/g, '').trim();

/** The form: writes the words into the message. Only the sender. */
export async function describeGif({ guildId, message, userId, text, tags }) {
  if ((await getGifs(guildId)).posts[message.id] !== userId) throw userError('Opis dodaje tylko osoba, która wysłała tego GIF-a.');
  const file = [...(message.attachments?.values() ?? [])][0];
  const words = plain(tags).split(/[\s,]+/).filter(Boolean).slice(0, 10).map((tag) => `#${tag}`).join(' ');
  const image = message.embeds?.[0]?.image?.url;
  const embed = cardOf(userId, 'x.mp4', plain(text) || 'brak', words || 'brak');
  if (image) embed.setImage(image);
  return { embeds: [embed], components: buttonFor(userId), ...(file ? { attachments: [file] } : {}) };
}
