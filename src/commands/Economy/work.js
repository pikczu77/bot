import { SlashCommandBuilder } from 'discord.js';
import { withErrorHandling } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { getEconomySettings } from '../../services/economySettings.js';
import { clubWork } from '../../services/club/clubWork.js';
import { runWork } from './modules/work_shift.js';

// In the club economy (`settings.workCode`) one /work = one pay (services/club/clubWork.js, 2026-12-29). Without it:
// the first /work offers 3 jobs for the member's server level; each job lasts 5 shifts.
// See src/services/economyJobs.js and modules/work_shift.js.
export default {
    data: new SlashCommandBuilder()
        .setName('work')
        .setDescription('Work to earn some money'),

    execute: withErrorHandling(async (interaction, config, client) => {
        const deferred = await InteractionHelper.safeDefer(interaction);
        if (!deferred) return;

        const { workCode } = await getEconomySettings(interaction.guildId);
        const reply = await (workCode ? clubWork : runWork)({ client, guildId: interaction.guildId, user: interaction.user, member: interaction.member });
        await InteractionHelper.safeEditReply(interaction, reply);
    }, { command: 'work' })
};
