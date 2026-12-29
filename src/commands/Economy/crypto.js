import { SlashCommandBuilder } from 'discord.js';
import { withErrorHandling } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { COINS, cryptoView } from '../../services/club/crypto.js';

// /crypto — pretend trading at real prices. Rules: services/club/crypto.js.

export default {
    data: new SlashCommandBuilder()
        .setName('crypto')
        .setDescription('Buy and sell crypto at real prices, for the coins of this server')
        .addStringOption((option) => option.setName('waluta').setDescription('Which coin').setRequired(false)
            .addChoices(...COINS.map((coin) => ({ name: `${coin.name} (${coin.id})`, value: coin.id })))),

    execute: withErrorHandling(async (interaction, config, client) => {
        const deferred = await InteractionHelper.safeDefer(interaction);
        if (!deferred) return;
        await InteractionHelper.safeEditReply(interaction, await cryptoView({ client, guildId: interaction.guildId, user: interaction.user, coinId: interaction.options.getString('waluta') ?? 'BTC' }));
    }, { command: 'crypto' }),
};
