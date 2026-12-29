import { SlashCommandBuilder } from 'discord.js';
import { withErrorHandling } from '../../utils/errorHandler.js';
import { userError } from '../../utils/featureKit.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { getEconomySettings } from '../../services/economySettings.js';
import { challengeEmbed, openChallenge } from '../../services/challenge.js';

// /wyzwanie — an hour-long task with a prize. Rules: services/challenge.js.

export default {
    data: new SlashCommandBuilder()
        .setName('wyzwanie')
        .setDescription('Take an hour-long challenge, or check how yours is going'),

    execute: withErrorHandling(async (interaction) => {
        const deferred = await InteractionHelper.safeDefer(interaction);
        if (!deferred) return;

        const guildId = interaction.guild.id;
        await getEconomySettings(guildId);
        const { entry, fresh } = await openChallenge({ guildId, userId: interaction.user.id, userError });
        await InteractionHelper.safeEditReply(interaction, { embeds: [challengeEmbed(guildId, entry, { fresh })] });
    }, { command: 'wyzwanie' }),
};
