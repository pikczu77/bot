import { DUTY_ID, toggleDuty } from '../../../services/duties.js';
import { handleInteractionError } from '../../../utils/errorHandler.js';

export default {
  name: DUTY_ID,
  async execute(interaction, client, [dutyId] = []) {
    try {
      const payload = await toggleDuty(interaction.guildId, interaction.user.id, dutyId);
      if (payload) await interaction.update(payload);
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId });
    }
  },
};
