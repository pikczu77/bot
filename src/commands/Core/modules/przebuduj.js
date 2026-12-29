// /bot przebuduj and /bot cofnij — the server rebuild (services/serverRebuild.js). Only the server owner and the bot's owners.
//
// The command shows the plan and changes nothing. The switches under it (custom id `przebudowa:opcja:<flags>:<flag>`) turn parts on
// and off; the state travels in the custom ids, so a restart does not matter. "Start" opens a form where the owner types RESET.

import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, MessageFlags, ModalBuilder, SlashCommandBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { isBotOwner } from '../../../config/bot.js';
import { createEmbed } from '../../../utils/embeds.js';
import { withErrorHandling } from '../../../utils/errorHandler.js';
import { fullTime, requireGuild, userError } from '../../../utils/featureKit.js';
import { InteractionHelper } from '../../../utils/interactionHelper.js';
import { logger } from '../../../utils/logger.js';
import {
  ALL_FLAGS, DEFAULT_FLAGS, buildPlan, cleanFlags, getRebuildState, inviteLink, isRebuilding, planText, runRebuild, undoRebuild,
} from '../../../services/serverRebuild.js';
import { cleanUp, listLeftovers } from '../../../services/serverUpdate.js';
import { t } from '../../../i18n/index.js';

export const REBUILD_ID = 'przebudowa';
export const CONFIRM_WORD = 'RESET';
export const UNDO_WORD = 'COFNIJ';

const FLAG_LABELS = {
  e: () => t('Reset the economy'),
  l: () => t('Reset the levels'),
  r: () => t('Delete old roles'),
  a: () => t('Archive old channels'),
};

export function requireOwner(interaction) {
  const guild = requireGuild(interaction);
  if (interaction.user.id !== guild.ownerId && !isBotOwner(interaction.user.id)) throw userError(t('Only the owner of the server can do this.'));
  return guild;
}

/** The plan message: numbers, problems, switches, the full list as a file. */
export async function buildPlanView(client, guild, flags = DEFAULT_FLAGS) {
  if (guild.members.cache.size < guild.memberCount) await guild.members.fetch().catch(() => null);
  const plan = await buildPlan(client, guild, { flags });
  const count = (list, test) => list.filter(test).length;
  const { missing, tooHigh } = plan.problems;
  const problems = [
    missing.length ? t`⛔ The bot lacks permissions: ${missing.map((name) => `\`${name}\``).join(', ')}. [Click here to give them](${inviteLink(client.user.id, guild.id)}).` : null,
    tooHigh.length ? t`⛔ The bot's role is too low for: ${tooHigh.map((name) => `**${name}**`).join(', ')}. Server settings, Roles: drag the bot's role to the top.` : null,
  ].filter(Boolean);
  const embed = createEmbed({
    title: t('🏗️ Server rebuild: the plan'),
    description: [
      t('Nothing has changed yet. The full list is in the file above.'),
      '',
      t`💬 Channels: **${count(plan.channels, ({ channel }) => channel)}** stay with their history, **${count(plan.channels, ({ channel }) => !channel)}** new, **${plan.archiveChannels.length}** to the hidden archive`,
      t`🎭 Roles: **${count(plan.roles, ({ role }) => role)}** stay, **${count(plan.roles, ({ role }) => !role)}** new, **${plan.deleteRoles.length}** to delete`,
      plan.loseAdministrator.length ? t`🔑 These roles lose Administrator and get an exact list of rights: ${plan.loseAdministrator.map((name) => `**${name}**`).join(', ')}` : null,
      t`🔒 Not touched: ${plan.keptCategories.map((category) => `**${category.name}**`).join(', ') || '-'}`,
      t`🏆 OG for everyone who is here now: **${count([...guild.members.cache.values()], (member) => !member.user?.bot)}** people (up to an hour in the background)`,
      '',
      ...(problems.length ? problems : [t('✅ The bot has everything it needs. First it saves a copy; `/bot cofnij` brings the old state back.')]),
    ].filter((line) => line !== null).join('\n'),
    color: plan.blocked ? 'error' : 'primary',
    footer: false,
  });
  const switches = new ActionRowBuilder().addComponents([...ALL_FLAGS].map((flag) => new ButtonBuilder()
    .setCustomId(`${REBUILD_ID}:opcja:${flags || '-'}:${flag}`)
    .setLabel(`${flags.includes(flag) ? '✅' : '⬜'} ${FLAG_LABELS[flag]()}`)
    .setStyle(flags.includes(flag) ? ButtonStyle.Primary : ButtonStyle.Secondary)));
  const start = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${REBUILD_ID}:start:${flags || '-'}`).setLabel(t('Start the rebuild')).setStyle(ButtonStyle.Danger).setDisabled(plan.blocked),
    new ButtonBuilder().setCustomId(`${REBUILD_ID}:opcja:${flags || '-'}:-`).setLabel(t('Check again')).setStyle(ButtonStyle.Secondary),
  );
  return { embeds: [embed], components: [switches, start], files: [new AttachmentBuilder(Buffer.from(planText(guild, plan), 'utf8'), { name: 'plan-przebudowy.txt' })] };
}

const confirmForm = (id, title, word) => new ModalBuilder().setCustomId(id).setTitle(title).addComponents(new ActionRowBuilder().addComponents(
  new TextInputBuilder().setCustomId('slowo').setLabel(t`Type ${word} to confirm`).setStyle(TextInputStyle.Short).setMaxLength(12).setRequired(true),
));

const SAVED_LOOK = 'Wygląd serwera jest zapisany dokładnie tak, jak go ustawiłeś, a przebudowa by go zmieniła. Dlatego jest wyłączona.';

/** Buttons `przebudowa:*`. */
export async function handleRebuildButton(interaction, client, [action, value = '-', flag = '-'] = []) {
  const guild = requireOwner(interaction);
  if (action === 'usun') return interaction.showModal(confirmForm(`${REBUILD_ID}:usun`, 'Usuń stare kanały i role', DELETE_WORD));
  if (action === 'cofnij') return interaction.showModal(confirmForm(`${REBUILD_ID}:cofnij`, t('Undo the rebuild'), UNDO_WORD));
  const flags = cleanFlags(value);
  if (action === 'start') return interaction.showModal(confirmForm(`${REBUILD_ID}:start:${flags || '-'}`, t('Server rebuild'), CONFIRM_WORD));
  if (action !== 'opcja') return null;
  const next = ALL_FLAGS.includes(flag) ? cleanFlags(flags.includes(flag) ? flags.replace(flag, '') : flags + flag) : flags;
  await interaction.deferUpdate();
  return interaction.editReply({ ...await buildPlanView(client, guild, next), attachments: [] });
}

const warningLines = (warnings) => (warnings.length
  ? `\n\n${t('⚠️ These pieces failed, the rest is done:')}\n${warnings.slice(0, 15).map((line) => `• ${line}`).join('\n')}`
  : '');

/** Forms `przebudowa:*`: the typed word starts the work. The answer is private and shows the stage. */
export async function handleRebuildModal(interaction, client, [action, value = '-'] = []) {
  const guild = requireOwner(interaction);
  const word = interaction.fields.getTextInputValue('slowo').trim().toUpperCase();
  if (action === 'usun') {
    if (word !== DELETE_WORD) throw userError(t('The word does not match, so nothing was changed.'));
    return deletePicked(interaction, client, guild);
  }
  const undo = action === 'cofnij';
  if (word !== (undo ? UNDO_WORD : CONFIRM_WORD)) throw userError(t('The word does not match, so nothing was changed.'));
  if (isRebuilding(guild.id)) throw userError(t('The rebuild is already running.'));
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const show = (description, color = 'primary') => interaction.editReply({ embeds: [createEmbed({ title: undo ? t('↩️ Undoing the rebuild') : t('🏗️ Server rebuild'), description: description.slice(0, 4000), color, footer: false })] })
    .catch((error) => logger.debug(`Rebuild progress not shown: ${error.message}`));
  const onStep = (text) => show(text);
  try {
    if (undo) {
      const { snapshot, accepted } = await getRebuildState(guild.id);
      if (!snapshot) throw userError(t('There is no copy to go back to.'));
      const result = await undoRebuild(client, guild, snapshot, { look: Boolean(accepted), onStep });
      if (accepted) return show(`✅ Serwer wygląda znowu tak, jak został zapisany.${warningLines(result.warnings)}`, 'success');
      return show(t('✅ The old channels, roles, money and levels are back. New channels and roles stay: delete the ones you do not need.') + warningLines(result.warnings), 'success');
    }
    if ((await getRebuildState(guild.id)).accepted) throw userError(SAVED_LOOK);
    const result = await runRebuild(client, guild, { flags: cleanFlags(value), by: interaction.user.id, onStep });
    const staff = result.channels.staffChat ? `<#${result.channels.staffChat}>` : t('the staff chat');
    return show(t`✅ The server is ready. OG is being given in the background; the result comes on ${staff}, together with a draft of the announcement.` + warningLines(result.warnings), 'success');
  } catch (error) {
    if (error.context?.expected) throw error;
    logger.error(`Rebuild of guild ${guild.id} stopped:`, error);
    return show(t`⛔ The rebuild stopped: ${error.message}`, 'error');
  }
}

// ---------- /bot sprzataj: old channels and roles, picked from two menus ----------

const picked = new Map(); // `${guildId}:${userId}` -> { channels: [], roles: [] }
const pickOf = (interaction) => {
  const key = `${interaction.guildId}:${interaction.user.id}`;
  if (!picked.has(key)) picked.set(key, { channels: [], roles: [] });
  return picked.get(key);
};
export const DELETE_WORD = 'USUŃ';

export async function buildCleanView(client, guild, pick) {
  const left = await listLeftovers(client, guild);
  // Discord shows 25 rows in a menu; the next run of the command brings the rest.
  const channels = left.channels.filter((entry) => !entry.inUse).slice(0, 25);
  const roles = left.roles.filter((entry) => !entry.inUse).slice(0, 25);
  const day = (at) => (at ? new Date(at).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw' }) : 'nigdy');
  const menu = (id, placeholder, options, chosen) => new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`${REBUILD_ID}:${id}`).setPlaceholder(placeholder)
    .setMinValues(0).setMaxValues(options.length).addOptions(options.map((option) => ({ ...option, default: chosen.includes(option.value) }))));
  const rows = [
    channels.length ? menu('kanaly', 'Stare kanały', channels.map((entry) => ({ label: entry.name.slice(0, 100), value: entry.id, description: `${entry.category ?? 'bez kategorii'} · ${entry.voice ? 'głosowy' : `ostatnia wiadomość: ${day(entry.lastMessageAt)}`}`.slice(0, 100) })), pick.channels) : null,
    roles.length ? menu('role', 'Stare role', roles.map((entry) => ({ label: entry.name.slice(0, 100), value: entry.id, description: `osób: ${entry.members}` })), pick.roles) : null,
    new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`${REBUILD_ID}:usun`).setLabel(`Usuń zaznaczone (${pick.channels.length + pick.roles.length})`).setStyle(ButtonStyle.Danger).setDisabled(!(pick.channels.length + pick.roles.length))),
  ].filter(Boolean);
  return {
    embeds: [createEmbed({
      title: '🧹 Sprzątanie',
      description: channels.length + roles.length
        ? `Tego nie ma w planie serwera: **${left.channels.length}** kanałów i **${left.roles.length}** ról. Zaznacz, co ma zniknąć.\n\nUsuniętego kanału **nie da się przywrócić**. Bot zapisze wcześniej na hostingu ostatnie 1000 wiadomości z każdego. Puste stare kategorie znikną razem z kanałami.`
        : 'Czysto! Nie ma żadnych starych kanałów ani ról.',
      color: 'warning', footer: false,
    })],
    components: channels.length + roles.length ? rows : [],
  };
}

/** The menus of /bot sprzataj. */
export async function handleRebuildMenu(interaction, client, [action] = []) {
  const guild = requireOwner(interaction);
  const pick = pickOf(interaction);
  if (action === 'kanaly') pick.channels = interaction.values;
  else if (action === 'role') pick.roles = interaction.values;
  await interaction.deferUpdate();
  return interaction.editReply(await buildCleanView(client, guild, pick));
}

async function deletePicked(interaction, client, guild) {
  const pick = pickOf(interaction);
  if (!(pick.channels.length + pick.roles.length)) throw userError('Nic nie jest zaznaczone. Użyj `/bot sprzataj` jeszcze raz.');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const left = await listLeftovers(client, guild);
  // A category goes when everything in it was picked.
  const categories = left.categories.filter((category) => [...guild.channels.cache.values()].filter((channel) => channel.parentId === category.id).every((channel) => pick.channels.includes(channel.id))).map((category) => category.id);
  const { deleted, warnings } = await cleanUp(client, guild, { ...pick, categories });
  picked.delete(`${interaction.guildId}:${interaction.user.id}`);
  return interaction.editReply({ embeds: [createEmbed({ title: '🧹 Posprzątane', description: `Usunięte kanały: **${deleted.channels.length}**, kategorie: **${deleted.categories.length}**, role: **${deleted.roles.length}**.${warningLines(warnings)}`, color: 'success', footer: false })] });
}

export const sprzataj = {
  data: new SlashCommandBuilder().setName('sprzataj').setDescription('Delete old channels and roles that are not in the plan (server owner)'),
  slashOnly: true,
  execute: withErrorHandling(async (interaction, config, client) => {
    const guild = requireOwner(interaction);
    const deferred = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
    if (!deferred) return;
    await InteractionHelper.safeEditReply(interaction, await buildCleanView(client, guild, pickOf(interaction)));
  }, { command: 'sprzataj' }),
};

export const przebuduj = {
  data: new SlashCommandBuilder().setName('przebuduj').setDescription('Rebuild the channels and roles from the plan (server owner)'),
  slashOnly: true,
  execute: withErrorHandling(async (interaction, config, client) => {
    const guild = requireOwner(interaction);
    if (isRebuilding(guild.id)) throw userError(t('The rebuild is already running.'));
    const deferred = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
    if (!deferred) return;
    // A second run fixes channels and roles; it does not take people's money again unless the owner switches that on.
    const { status, accepted } = await getRebuildState(guild.id);
    if (accepted) throw userError(SAVED_LOOK);
    await InteractionHelper.safeEditReply(interaction, await buildPlanView(client, guild, status === 'done' ? 'ra' : DEFAULT_FLAGS));
  }, { command: 'przebuduj' }),
};

export const cofnij = {
  data: new SlashCommandBuilder().setName('cofnij').setDescription('Undo the last server rebuild (server owner)'),
  slashOnly: true,
  execute: withErrorHandling(async (interaction) => {
    const guild = requireOwner(interaction);
    const deferred = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
    if (!deferred) return;
    const state = await getRebuildState(guild.id);
    if (!state.snapshot) throw userError(t('There is no copy to go back to.'));
    if (state.accepted) {
      await InteractionHelper.safeEditReply(interaction, {
        embeds: [createEmbed({ title: '↩️ Zapisany wygląd serwera', description: `Wróci wygląd zapisany ${fullTime(state.accepted.at)}: nazwy, role, uprawnienia i kolejność. Usunięte od tego czasu kanały wrócą puste. **Pieniądze i poziomy zostają.**`, color: 'warning', footer: false })],
        components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`${REBUILD_ID}:cofnij`).setLabel('Przywróć zapisany wygląd').setStyle(ButtonStyle.Danger))],
      });
      return;
    }
    await InteractionHelper.safeEditReply(interaction, {
      embeds: [createEmbed({
        title: t('↩️ Undo the rebuild'),
        description: t`The copy is from ${fullTime(state.startedAt)}. Old channels get their names, places and permissions back, deleted roles go back to their people. **Money and levels return to that moment**: what members earned later is lost for those who had an account.`,
        color: 'warning',
        footer: false,
      })],
      components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`${REBUILD_ID}:cofnij`).setLabel(t('Undo the rebuild')).setStyle(ButtonStyle.Danger))],
    });
  }, { command: 'cofnij' }),
};
