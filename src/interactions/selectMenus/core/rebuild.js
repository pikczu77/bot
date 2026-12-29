import { REBUILD_ID, handleRebuildMenu } from '../../../commands/Core/modules/przebuduj.js';
import { handleInteractionError } from '../../../utils/errorHandler.js';

export default {
  name: REBUILD_ID,
  async execute(interaction, client, args) {
    try {
      await handleRebuildMenu(interaction, client, args);
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'select_menu', customId: interaction.customId });
    }
  },
};
