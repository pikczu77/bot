import { SlashCommandBuilder } from 'discord.js';
import { formatDuration } from '../../utils/embeds.js';
import { GREEN, RED, authorOf, clubEmbed } from '../../services/club/look.js';
import { withErrorHandling, createError, ErrorTypes } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { progressEmbeds } from '../../services/progress.js';
import { t, tr } from '../../i18n/index.js';
import { money } from '../../services/economySettings.js';
import { EVEN_MONEY_PAYOUT, ROULETTE_BETS, chanceLine, evenMoney, luckLines, playRound, rouletteColor, spinRoulette } from '../../services/casino.js';

const COLOURS = { '🔴': ['🟥', 'Czerwone'], '⚫': ['⬛', 'Czarne'], '🟢': ['🟩', 'Zielone'] };
const KINDS = { czerwone: 'Kolor', czarne: 'Kolor', zielone: 'Kolor', parzyste: 'Parzystość', nieparzyste: 'Parzystość', liczba: 'Dokładny numer' };

// European roulette: colours, even/odd, halves and dozens, zero or one number. /ruletka and /roulette are the same.
export const rouletteCommand = (commandName) => ({
    data: new SlashCommandBuilder()
        .setName(commandName)
        .setDescription('Roulette - bet on a colour, a range or a number')
        .addIntegerOption(option =>
            option
                .setName('stawka')
                .setDescription('Amount of cash to bet')
                .setRequired(true)
                .setMinValue(1)
        )
        .addStringOption(option =>
            option
                .setName('zaklad')
                .setDescription('What you bet on')
                .setRequired(true)
                .addChoices(
                    { name: 'Red (x2)', value: 'czerwone' },
                    { name: 'Black (x2)', value: 'czarne' },
                    { name: 'Even (x2)', value: 'parzyste' },
                    { name: 'Odd (x2)', value: 'nieparzyste' },
                    { name: '1-18 (x2)', value: 'niskie' },
                    { name: '19-36 (x2)', value: 'wysokie' },
                    { name: '1-12 (x3)', value: 'tuzin1' },
                    { name: '13-24 (x3)', value: 'tuzin2' },
                    { name: '25-36 (x3)', value: 'tuzin3' },
                    { name: 'Zero (x36)', value: 'zielone' },
                    { name: 'One number (x36) - type it in "liczba"', value: 'liczba' },
                )
        )
        .addIntegerOption(option =>
            option
                .setName('liczba')
                .setDescription('Your number for the "one number" bet (0-36)')
                .setRequired(false)
                .setMinValue(0)
                .setMaxValue(36)
        ),

    execute: withErrorHandling(async (interaction, config, client) => {
        const deferred = await InteractionHelper.safeDefer(interaction);
        if (!deferred) return;

        const guildId = interaction.guildId;
        const bet = interaction.options.getInteger('stawka');
        const betId = interaction.options.getString('zaklad');
        const number = interaction.options.getInteger('liczba');

        if (!ROULETTE_BETS[betId]) {
            throw createError(`Unknown roulette bet ${betId}`, ErrorTypes.VALIDATION, t('Pick a bet from the list.'), { betId, expected: true });
        }
        if (betId === 'liczba' && number === null) {
            throw createError("Roulette number missing", ErrorTypes.VALIDATION,
                t('For the "one number" bet also fill in `liczba` (0-36).'), { expected: true });
        }

        const round = await playRound({ client, guildId, userId: interaction.user.id, bet }, ({ settings, userData, luck }) => {
            const spin = spinRoulette(betId, number, luck.total);
            const rate = spin.bet.payout === EVEN_MONEY_PAYOUT ? evenMoney(settings) : spin.bet.payout;
            const payout = spin.win ? Math.floor(bet * rate) : 0;
            userData.wallet = (userData.wallet || 0) - bet + payout;
            return { ...spin, payout, rate, events: { casinoWin: spin.win ? 1 : 0, casinoPayout: payout, rouletteNumber: spin.win && spin.bet.payout === 36 ? 1 : 0 } };
        });

        const target = betId === 'liczba' ? String(number) : tr(round.bet.name);
        const [square, colour] = COLOURS[rouletteColor(round.result)];
        const embed = clubEmbed({
            author: authorOf(interaction.user, `${interaction.user.username} zagrał w ruletkę`),
            title: '🎡 Ruletka',
            description: `${round.win ? 'Koło się uśmiechnęło. Prawdziwe szczęście.' : 'Tym razem ruletka zabrała wszystko.'}${luckLines(round.luck)}`,
            color: round.win ? GREEN : RED,
            fields: [
                ['Rodzaj zakładu', KINDS[betId] ?? 'Przedział'], ['Twój wybór', target], ['Wynik koła', `${square} ${round.result} (${colour})`],
                ['Stawka', money(guildId, bet)], ['Wypłata', money(guildId, round.payout)], ['Saldo po', money(guildId, round.userData.wallet)],
                ['Informacja', `Ten zakład płaci ${round.rate}x przy trafieniu. Zielony oznacza trafienie w 0.`, false],
            ],
            footer: `Ruletka • 0-36, kolory i dokładny numer\n${chanceLine(round.base, round.chance, round.luck)}\n${t`Next game in ${formatDuration(round.cooldown)}.`}`,
        });

        await InteractionHelper.safeEditReply(interaction, { embeds: [embed, ...progressEmbeds(round.progress, guildId)] });
    }, { command: commandName }),
});

export default rouletteCommand('ruletka');
