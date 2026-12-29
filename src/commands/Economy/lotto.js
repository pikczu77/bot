import { SlashCommandBuilder } from 'discord.js';
import { withErrorHandling } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { lottoView } from '../../services/club/lotto.js';

// /lotto — a draw every day at 18:00. Rules: services/club/lotto.js.

export default {
    data: new SlashCommandBuilder()
        .setName('lotto')
        .setDescription('Daily LOTTO: buy a ticket with your own code'),

    execute: withErrorHandling(async (interaction, config, client) => {
        const deferred = await InteractionHelper.safeDefer(interaction);
        if (!deferred) return;
        await InteractionHelper.safeEditReply(interaction, await lottoView(interaction.guildId));
    }, { command: 'lotto' }),
};
