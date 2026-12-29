import { SlashCommandBuilder } from 'discord.js';
import { createEmbed } from '../../utils/embeds.js';
import { withErrorHandling } from '../../utils/errorHandler.js';
import { userError } from '../../utils/featureKit.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { earningsLine, money } from '../../services/economySettings.js';
import { progressEmbeds } from '../../services/progress.js';
import { collectIncome } from '../../services/roleIncome.js';
import { t } from '../../i18n/index.js';

// /zbierz — money for your ranks every few hours. Rules: services/roleIncome.js.

export default {
    data: new SlashCommandBuilder()
        .setName('zbierz')
        .setDescription('Collect the money your ranks earn'),

    execute: withErrorHandling(async (interaction, config, client) => {
        const deferred = await InteractionHelper.safeDefer(interaction);
        if (!deferred) return;

        const { guild, member } = interaction;
        const result = await collectIncome({ client, guild, member, userError });
        const embed = createEmbed({
            title: t('💰 Collected!'),
            description: [
                ...result.lines.map(({ role, amount }) => `${role} · **${money(guild.id, amount)}**`),
                '',
                t`Together: **${money(guild.id, result.total)}**${earningsLine(result.settings, result.userData)}`,
                t`Cash: **${money(guild.id, result.wallet)}** · next time <t:${Math.floor(result.nextAt / 1000)}:R>`,
            ].join('\n'),
            color: 'success',
            footer: false,
        });
        await InteractionHelper.safeEditReply(interaction, { embeds: [embed, ...progressEmbeds(result.progress, guild.id)], allowedMentions: { parse: [] } });
    }, { command: 'zbierz' }),
};
