// Buttons of the club economy (services/club, 2026-12-29):
//   kod:<ownerId>                                   type the code of /work
//   lotto:kup                                       buy a LOTTO ticket
//   krypto:<kup|sprzedaj|odswiez>:<ownerId>:<coin>  /crypto
//   konto:<historia|dostep>:<ownerId>               /saldo
//   gif:opis:<ownerId>                              words for a GIF in the archive

import { MessageFlags } from 'discord.js';
import { getEconomyAccessDenial } from '../../../services/economySettings.js';
import { accountView, historyView } from '../../../services/club/account.js';
import { cryptoView, tradeForm } from '../../../services/club/crypto.js';
import { getGifs, gifForm } from '../../../services/club/gifs.js';
import { toggleHidden } from '../../../services/club/history.js';
import { ticketForm } from '../../../services/club/lotto.js';
import { codeForm } from '../../../services/club/workCode.js';
import { handleInteractionError } from '../../../utils/errorHandler.js';
import { userError } from '../../../utils/featureKit.js';

const owned = (interaction, ownerId) => {
  if (interaction.user.id !== ownerId) throw userError('Ten przycisk jest dla kogoś innego. Użyj komendy sam.');
};

const button = (name, { economy = true, run }) => ({
  name,
  async execute(interaction, client, args = []) {
    try {
      const denial = economy ? await getEconomyAccessDenial(interaction, { category: 'Economy' }) : null;
      if (denial) throw userError(denial);
      await run(interaction, client, args);
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'button', customId: interaction.customId });
    }
  },
});

export default [
  button('kod', { run: (interaction, client, [ownerId]) => { owned(interaction, ownerId); return interaction.showModal(codeForm(ownerId)); } }),
  button('lotto', { run: (interaction) => interaction.showModal(ticketForm()) }),
  button('krypto', {
    run: async (interaction, client, [action, ownerId, coinId]) => {
      owned(interaction, ownerId);
      if (action === 'kup' || action === 'sprzedaj') return interaction.showModal(tradeForm(action, coinId));
      await interaction.deferUpdate();
      return interaction.editReply({ ...await cryptoView({ client, guildId: interaction.guildId, user: interaction.user, coinId }), attachments: [] });
    },
  }),
  button('konto', {
    economy: false,
    run: async (interaction, client, [action, ownerId]) => {
      owned(interaction, ownerId);
      if (action === 'historia') return interaction.reply({ ...await historyView(interaction.guildId, interaction.user), flags: MessageFlags.Ephemeral });
      await toggleHidden(interaction.guildId, ownerId);
      return interaction.update(await accountView({ client, guildId: interaction.guildId, viewer: interaction.user, target: interaction.user }));
    },
  }),
  button('gif', {
    economy: false,
    run: async (interaction) => {
      if ((await getGifs(interaction.guildId)).posts[interaction.message?.id] !== interaction.user.id) throw userError('Opis dodaje tylko osoba, która wysłała tego GIF-a.');
      return interaction.showModal(gifForm());
    },
  }),
];
