import { SlashCommandBuilder } from 'discord.js';
import { withErrorHandling } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { toggleAutoCollect } from '../../services/roleIncome.js';
import { clubEmbed } from '../../services/club/look.js';

// /autocollect — turns the daily machine on or off. Rules: services/roleIncome.js.

export default {
    data: new SlashCommandBuilder()
        .setName('autocollect')
        .setDescription('Collect the daily income automatically (Biznesmen rank)'),

    execute: withErrorHandling(async (interaction, config, client) => {
        const deferred = await InteractionHelper.safeDefer(interaction);
        if (!deferred) return;
        const on = await toggleAutoCollect(interaction.guild, interaction.member);
        await InteractionHelper.safeEditReply(interaction, { embeds: [clubEmbed({
            title: on ? '✅ Automat włączony' : '⏸️ Automat wyłączony',
            description: on ? 'Klubiś będzie sam odbierał Twój dzienny dochód, dopóki masz rangę.' : 'Od teraz odbierasz dochód sam przez `/collect`.',
            footer: 'Automatyczny dochód pasywny',
        })] });
    }, { command: 'autocollect' }),
};
