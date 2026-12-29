import { SlashCommandBuilder } from 'discord.js';
import { withErrorHandling } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { shopView } from '../../services/club/clubShop.js';

// /shop — ranks and perks with a time and a stock. Tools for earning are in /sklep.

export default {
    data: new SlashCommandBuilder()
        .setName('shop')
        .setDescription('Ranks and perks for a time, with a limited number of pieces'),

    execute: withErrorHandling(async (interaction, config, client) => {
        const deferred = await InteractionHelper.safeDefer(interaction);
        if (!deferred) return;
        await InteractionHelper.safeEditReply(interaction, await shopView(interaction.guild));
    }, { command: 'shop' }),
};
