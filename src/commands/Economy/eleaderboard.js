import { SlashCommandBuilder } from 'discord.js';
import { withErrorHandling } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { richestView } from '../../services/club/account.js';

export default {
    data: new SlashCommandBuilder()
        .setName('topkasa')
        .setDescription("View the server's top 10 richest users.")
        .setDMPermission(false),

    execute: withErrorHandling(async (interaction, config, client) => {
        const deferred = await InteractionHelper.safeDefer(interaction);
        if (!deferred) return;
        await InteractionHelper.safeEditReply(interaction, await richestView({ client, guildId: interaction.guildId, viewer: interaction.user, by: 'total' }));
    }, { command: 'topkasa' }),
};
