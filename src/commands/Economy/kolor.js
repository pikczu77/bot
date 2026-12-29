import { SlashCommandBuilder } from 'discord.js';
import { withErrorHandling } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { setNickColor } from '../../services/club/clubShop.js';
import { clubEmbed, inTime } from '../../services/club/look.js';

// /kolor — a role only for this member in the picked colour. Rules: services/club/clubShop.js.

export default {
    data: new SlashCommandBuilder()
        .setName('kolor')
        .setDescription('Your own nick colour (access from /shop)')
        .addStringOption((option) => option.setName('hex').setDescription('Colour, for example #2ecc71').setRequired(true).setMinLength(6).setMaxLength(7)),

    execute: withErrorHandling(async (interaction, config, client) => {
        const deferred = await InteractionHelper.safeDefer(interaction);
        if (!deferred) return;
        const { role, until } = await setNickColor({ guild: interaction.guild, member: interaction.member, hex: interaction.options.getString('hex') });
        await InteractionHelper.safeEditReply(interaction, { embeds: [clubEmbed({ title: '🎨 Kolor ustawiony', description: `Twój nowy kolor: ${role}. ${until ? `Działa do ${inTime(until)}.` : 'Masz go, dopóki masz rangę.'}`, color: role.hexColor && role.hexColor !== '#000000' ? role.hexColor : undefined })], allowedMentions: { parse: [] } });
    }, { command: 'kolor' }),
};
