// trap.js — the channel that catches spam bots and stolen accounts (2026-12-29, from the owner's film): whoever writes there is
// kicked and their messages of the last day are deleted (a "soft ban": they can come back at once). The rebuild makes the
// channel CLOSED, like on the film today: nobody can write, so nobody is kicked. The owner opens it when spam comes, by
// allowing Send Messages for @everyone on that channel. Staff and the owner are never touched.
// Store guild:{id}:trap = { channelId, messageId, caught }.

import { PermissionFlagsBits } from 'discord.js';
import { guildStore } from '../../utils/featureKit.js';
import { logger } from '../../utils/logger.js';
import { RED, clubEmbed } from './look.js';

const store = guildStore('trap', { channelId: null, messageId: null, caught: 0 });
export const getTrap = (guildId) => store.get(guildId);
export const updateTrap = (guildId, mutate) => store.update(guildId, mutate);

export const trapMessage = (caught) => ({ embeds: [clubEmbed({
  title: '🍯 NIE WYSYŁAJ ŻADNYCH WIADOMOŚCI NA TYM KANALE!',
  description: `Ten kanał to pułapka przeznaczona do wyłapywania botów i zhakowanych kont. Każda wiadomość wysłana w tym miejscu będzie skutkowała **soft banem**.\n\n👢 Wyrzuceni: **${caught}**`,
  color: RED, stamp: false,
})] });

/** messageCreate: true when the message was on the trap channel. */
export async function handleTrapMessage(message) {
  const { guild, member, channelId } = message;
  const trap = await getTrap(guild.id);
  if (!trap.channelId || channelId !== trap.channelId) return false;
  if (!member || member.id === guild.ownerId || member.permissions.has(PermissionFlagsBits.ManageMessages)) return true;
  try {
    await guild.members.ban(member.id, { deleteMessageSeconds: 86_400, reason: 'Pułapka na boty: soft ban' });
    await guild.members.unban(member.id, 'Pułapka na boty: soft ban');
    const { caught, messageId } = await updateTrap(guild.id, (data) => { data.caught += 1; });
    const note = messageId ? await message.channel.messages.fetch(messageId).catch(() => null) : null;
    await note?.edit(trapMessage(caught));
  } catch (error) {
    logger.warn(`Trap in guild ${guild.id}: ${error.message}`);
    await message.delete().catch(() => {});
  }
  return true;
}
