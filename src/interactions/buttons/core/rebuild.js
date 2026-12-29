import { REBUILD_ID, handleRebuildButton } from '../../../commands/Core/modules/przebuduj.js';
import { handleInteractionError } from '../../../utils/errorHandler.js';

export default {
  name: REBUILD_ID,
  async execute(interaction, client, args) {
    try {
      await handleRebuildButton(interaction, client, args);
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId });
    }
  },
};
