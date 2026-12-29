import { SlashCommandBuilder } from 'discord.js';
import { createEmbed } from '../../utils/embeds.js';
import { withErrorHandling } from '../../utils/errorHandler.js';
import { userError } from '../../utils/featureKit.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { getEconomySettings, money } from '../../services/economySettings.js';
import { getActivitySettings, weekRanking } from '../../services/activity.js';
import { nextWeekStart } from '../../utils/warsawTime.js';
import { t } from '../../i18n/index.js';

// /aktywni — the most active members of the running week. Rules: services/activity.js.

export default {
    data: new SlashCommandBuilder()
        .setName('aktywni')
        .setDescription('The most active members of this week')
        .setDMPermission(false),
    category: 'Leveling',

    execute: withErrorHandling(async (interaction) => {
        const deferred = await InteractionHelper.safeDefer(interaction);
        if (!deferred) return;

        const { guild, user } = interaction;
        const settings = await getActivitySettings(guild.id);
        if (!settings.enabled) throw userError(t('The activity ranking is off on this server.'));
        await getEconomySettings(guild.id);
        const list = await weekRanking(guild.id);
        const own = list.findIndex((entry) => entry.userId === user.id);
        const lines = list.slice(0, 10).map((entry, index) => t`${['🥇', '🥈', '🥉'][index] ?? `**${index + 1}.**`} <@${entry.userId}> · **${entry.points}** points`);
        const embed = createEmbed({
            title: t('🔥 Most active this week'),
            description: [
                ...(lines.length ? lines : [t('Nobody has points yet. Write something!')]),
                '',
                own >= 0 ? t`You: place **${own + 1}**, **${list[own].points}** points.` : t('You have no points this week yet.'),
                t`Prizes for the best three: ${settings.prizes.map((amount) => `**${money(guild.id, amount)}**`).join(' · ')}, a rank and x2 XP. The week ends <t:${Math.floor(nextWeekStart() / 1000)}:R>.`,
                t('-# A message is 3 points, a minute on voice is 1. Spam does not count.'),
            ].join('\n'),
            color: '#ff7a1a',
            footer: false,
        });
        await InteractionHelper.safeEditReply(interaction, { embeds: [embed], allowedMentions: { parse: [] } });
    }, { command: 'aktywni' }),
};
