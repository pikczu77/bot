import { SlashCommandBuilder } from 'discord.js';
import { withErrorHandling } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { accountView } from '../../services/club/account.js';

// /balans, /hajs and /saldo are one command under three names (the owner asked for the first two, the film has the third).
export const balanceCommand = (name) => ({
    data: new SlashCommandBuilder()
        .setName(name)
        .setDescription("Check your or someone else's balance")
        .addUserOption((option) => option.setName('user').setDescription('User to check balance for').setRequired(false)),

    execute: withErrorHandling(async (interaction, config, client) => {
        const deferred = await InteractionHelper.safeDefer(interaction);
        if (!deferred) return;
        const target = interaction.options.getUser('user') || interaction.user;
        await InteractionHelper.safeEditReply(interaction, await accountView({ client, guildId: interaction.guildId, viewer: interaction.user, target }));
    }, { command: name }),
});

export default balanceCommand('balans');
