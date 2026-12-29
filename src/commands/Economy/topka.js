import { SlashCommandBuilder } from 'discord.js';
import { withErrorHandling } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { richestView } from '../../services/club/account.js';

// /topka — the richest members by cash. /topkasa counts the bank too.

export default {
    data: new SlashCommandBuilder()
        .setName('topka')
        .setDescription('The members with the most cash'),

    execute: withErrorHandling(async (interaction, config, client) => {
        const deferred = await InteractionHelper.safeDefer(interaction);
        if (!deferred) return;
        await InteractionHelper.safeEditReply(interaction, await richestView({ client, guildId: interaction.guildId, viewer: interaction.user }));
    }, { command: 'topka' }),
};
