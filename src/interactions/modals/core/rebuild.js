import { REBUILD_ID, handleRebuildModal } from '../../../commands/Core/modules/przebuduj.js';
import { handleInteractionError } from '../../../utils/errorHandler.js';

export default {
  name: REBUILD_ID,
  async execute(interaction, client, args) {
    try {
      await handleRebuildModal(interaction, client, args);
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'modal', customId: interaction.customId });
    }
  },
};
