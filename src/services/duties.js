// duties.js — "kto za co": a message on a staff channel where everybody clicks what they look after (2026-12-29, owner: "więcej kanałów
// dla administracji ... żeby było wiadomo, kto robi game nights i tak dalej"). A second click signs the person out again. Only people who
// see the channel can click, so the channel's permissions are the only gate.
// Store guild:{id}:duties = { channelId, messageId, people: { [dutyId]: [userIds] } }.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { getColor } from '../config/bot.js';
import { guildStore } from '../utils/featureKit.js';

export const DUTY_ID = 'dyzury';
export const DUTIES = Object.freeze([
  { id: 'gamenights', emoji: '🌙', name: 'GameNights', text: 'prowadzi wieczory gier' },
  { id: 'eventy', emoji: '⭐', name: 'Eventy', text: 'wymyśla i prowadzi eventy' },
  { id: 'giveaway', emoji: '🎉', name: 'Giveaway', text: 'robi konkursy i pilnuje nagród' },
  { id: 'ogloszenia', emoji: '📣', name: 'Ogłoszenia', text: 'pisze ogłoszenia' },
  { id: 'tickety', emoji: '🎫', name: 'Tickety', text: 'odpowiada na tickety' },
  { id: 'czat', emoji: '💬', name: 'Czat', text: 'pilnuje porządku na czacie' },
  { id: 'glosowe', emoji: '🔊', name: 'Głosowe', text: 'pilnuje kanałów głosowych' },
  { id: 'nowi', emoji: '👋', name: 'Nowi', text: 'wita nowych i im pomaga' },
]);
const PER_ROW = 4;

const store = guildStore('duties', { channelId: null, messageId: null, people: {} });
export const getDuties = (guildId) => store.get(guildId);

export function dutiesMessage(people = {}) {
  const rows = [];
  for (let from = 0; from < DUTIES.length; from += PER_ROW) {
    rows.push(new ActionRowBuilder().addComponents(DUTIES.slice(from, from + PER_ROW).map((duty) => new ButtonBuilder().setCustomId(`${DUTY_ID}:${duty.id}`).setEmoji(duty.emoji).setLabel(duty.name).setStyle(ButtonStyle.Secondary))));
  }
  return {
    embeds: [new EmbedBuilder().setTitle('📌 Kto za co odpowiada').setColor(getColor('#2ecc71')).setDescription([
      'Kliknij to, czym się zajmujesz. Drugie kliknięcie Cię wypisuje.',
      ...DUTIES.map((duty) => `${duty.emoji} **${duty.name}** · ${duty.text}\n${people[duty.id]?.length ? people[duty.id].map((id) => `<@${id}>`).join(', ') : '*nikt jeszcze*'}`),
    ].join('\n\n').slice(0, 4096))],
    components: rows,
    allowedMentions: { parse: [] },
  };
}

/** Posts the message, or brings the one that is already there up to date. */
export async function postDuties(guild, channelId) {
  const channel = guild.channels.cache.get(channelId);
  const data = await store.get(guild.id);
  const payload = dutiesMessage(data.people);
  const old = data.messageId && data.channelId === channelId ? await channel.messages.fetch(data.messageId).catch(() => null) : null;
  const message = old ? await old.edit(payload) : await channel.send(payload);
  await store.update(guild.id, (own) => { Object.assign(own, { channelId, messageId: message.id }); });
  return message;
}

/** One click. Returns the message to show, or null for an unknown button. */
export async function toggleDuty(guildId, userId, dutyId) {
  if (!DUTIES.some((duty) => duty.id === dutyId)) return null;
  const data = await store.update(guildId, (own) => {
    const list = own.people[dutyId] ?? [];
    own.people[dutyId] = list.includes(userId) ? list.filter((id) => id !== userId) : [...list, userId];
  });
  return dutiesMessage(data.people);
}

/** Who leaves the server leaves the list too. */
export async function leaveDuties(guild, userId) {
  const { people, channelId } = await store.get(guild.id);
  if (!Object.values(people).some((list) => list.includes(userId))) return false;
  await store.update(guild.id, (own) => { for (const key of Object.keys(own.people)) own.people[key] = own.people[key].filter((id) => id !== userId); });
  if (guild.channels.cache.has(channelId)) await postDuties(guild, channelId);
  return true;
}
