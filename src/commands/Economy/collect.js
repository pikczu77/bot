import { SlashCommandBuilder } from 'discord.js';
import { withErrorHandling } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { collectIncome, collectView } from '../../services/roleIncome.js';

// /collect — a daily income from the best paying role. Rules: services/roleIncome.js.

export default {
    data: new SlashCommandBuilder()
        .setName('collect')
        .setDescription('Collect the daily income of your rank'),

    execute: withErrorHandling(async (interaction, config, client) => {
        const deferred = await InteractionHelper.safeDefer(interaction);
        if (!deferred) return;
        const { guild, member } = interaction;
        const result = await collectIncome({ client, guild, member });
        await InteractionHelper.safeEditReply(interaction, collectView(guild.id, result));
    }, { command: 'collect' }),
};
