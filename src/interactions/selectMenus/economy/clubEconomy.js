// Menus of the club economy (services/club, 2026-12-29): krypto:wybierz:<ownerId>, sklepik:wybierz.

import { getEconomyAccessDenial } from '../../../services/economySettings.js';
import { buyForm, itemOf } from '../../../services/club/clubShop.js';
import { cryptoView } from '../../../services/club/crypto.js';
import { handleInteractionError } from '../../../utils/errorHandler.js';
import { userError } from '../../../utils/featureKit.js';

const menu = (name, run) => ({
  name,
  async execute(interaction, client, args = []) {
    try {
      const denial = await getEconomyAccessDenial(interaction, { category: 'Economy' });
      if (denial) throw userError(denial);
      await run(interaction, client, args);
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'select_menu', customId: interaction.customId });
    }
  },
});

export default [
  menu('krypto', async (interaction, client, [, ownerId]) => {
    if (interaction.user.id !== ownerId) throw userError('To panel kogoś innego. Otwórz swój przez `/crypto`.');
    await interaction.deferUpdate();
    await interaction.editReply({ ...await cryptoView({ client, guildId: interaction.guildId, user: interaction.user, coinId: interaction.values[0] }), attachments: [] });
  }),
  menu('sklepik', async (interaction) => {
    const item = itemOf(interaction.values[0]);
    if (!item) throw userError('Tego przedmiotu nie ma już w sklepie.');
    await interaction.showModal(buyForm(item));
  }),
];
