import { SlashCommandBuilder } from 'discord.js';
import { withErrorHandling } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { getEconomySettings } from '../../services/economySettings.js';
import { askForCode } from '../../services/club/workCode.js';
import { runWork } from './modules/work_shift.js';

// With `settings.workCode` the member retypes a code (services/club/workCode.js, 2026-12-29). Without it:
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
        const reply = await (workCode ? askForCode : runWork)({ client, guildId: interaction.guildId, user: interaction.user });
        await InteractionHelper.safeEditReply(interaction, reply);
    }, { command: 'work' })
};
