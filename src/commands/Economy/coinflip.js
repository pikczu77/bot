import { SlashCommandBuilder } from 'discord.js';
import { withErrorHandling } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { applyLuck, evenMoney, chanceLine, luckLines, playRound } from '../../services/casino.js';
import { money } from '../../services/economySettings.js';
import { progressEmbeds } from '../../services/progress.js';
import { GREEN, RED, clubEmbed } from '../../services/club/look.js';

const SIDES = { orzel: { name: 'Orzeł', emoji: '🦅' }, reszka: { name: 'Reszka', emoji: '🪙' } };

// /coinflip — even chances, the payout of the other even bets (services/casino.js).

export default {
    data: new SlashCommandBuilder()
        .setName('coinflip')
        .setDescription('Heads or tails for your cash')
        .addIntegerOption((option) => option.setName('stawka').setDescription('Amount of cash to bet').setRequired(true).setMinValue(1))
        .addStringOption((option) => option.setName('wybor').setDescription('Heads or tails').setRequired(true)
            .addChoices({ name: 'Orzeł', value: 'orzel' }, { name: 'Reszka', value: 'reszka' })),

    execute: withErrorHandling(async (interaction, config, client) => {
        const deferred = await InteractionHelper.safeDefer(interaction);
        if (!deferred) return;
        const guildId = interaction.guildId;
        const bet = interaction.options.getInteger('stawka');
        const pick = interaction.options.getString('wybor');
        const round = await playRound({ client, guildId, userId: interaction.user.id, bet }, ({ settings, userData, luck }) => {
            const rate = evenMoney(settings);
            const chance = applyLuck(0.5, luck.total, rate);
            const win = Math.random() < chance;
            const payout = win ? Math.floor(bet * rate) : 0;
            userData.wallet = (userData.wallet || 0) - bet + payout;
            return { chance, win, payout, events: { casinoWin: win ? 1 : 0, casinoPayout: payout } };
        });
        const side = round.win ? pick : pick === 'orzel' ? 'reszka' : 'orzel';
        await InteractionHelper.safeEditReply(interaction, { embeds: [clubEmbed({
            title: '🎲 Coinflip',
            description: `# ${SIDES[side].emoji} WYPADŁO: ${SIDES[side].name.toUpperCase()}\n${round.win ? '✅ Trafione! Wygrywasz.' : '❌ Pudło. Stawka przepada.'}${luckLines(round.luck)}`,
            color: round.win ? GREEN : RED,
            fields: [['Twój wybór', SIDES[pick].name], ['Stawka', money(guildId, bet)], ['Wypłata', money(guildId, round.payout)], ['Saldo po', money(guildId, round.userData.wallet)]],
            footer: `Coinflip • ${chanceLine(0.5, round.chance, round.luck)}`,
        }), ...progressEmbeds(round.progress, guildId)] });
    }, { command: 'coinflip' }),
};
