// look.js — the look of the economy messages the owner showed on a film of another server (2026-12-29: "Komunikaty i to,
// jak ten bot działa, ma działać dokładnie tak samo 1 do 1"). Everything in services/club and commands/Economy/club uses it.
// These messages are Polish only, like Klubiś (config/klubisReplies.js).

import { createEmbed } from '../../utils/embeds.js';

export const GREEN = '#2ecc71';
export const DARK_GREEN = '#1f8b4c';
export const RED = '#e74c3c';
export const GOLD = '#f1c40f';
export const ORANGE = '#e67e22';
export const PURPLE = '#7c4dff';
export const BLUE = '#3b5bdb';

/** fields: [name, value, inline = true]; footer gets the date and time from Discord. */
export function clubEmbed({ title, description, color = GREEN, fields = [], footer = null, author = null, thumbnail = null, image = null, stamp = true }) {
  const embed = createEmbed({
    title, description, color, thumbnail, image, author, footer: false,
    fields: fields.filter(Boolean).map(([name, value, inline = true]) => ({ name, value: String(value), inline })),
  });
  if (footer) embed.setFooter({ text: footer });
  if (stamp) embed.setTimestamp();
  return embed;
}

export const authorOf = (user, text) => ({ name: text, iconURL: user.displayAvatarURL?.({ size: 64 }) });
export const inTime = (ms) => `<t:${Math.floor(ms / 1000)}:R>`;
/** 34064.5 -> "34 064,5" */
export const plNumber = (value, digits = 2) => new Intl.NumberFormat('pl-PL', { maximumFractionDigits: digits }).format(value).replace(/\u00a0|\u202f/g, ' ');
