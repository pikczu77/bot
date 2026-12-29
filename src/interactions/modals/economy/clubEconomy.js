// Forms of the club economy (services/club, 2026-12-29): kod, lotto:kup, krypto:<action>:<coin>, sklepik:kup:<item>, gif:opis.

import { MessageFlags } from 'discord.js';
import { getEconomyAccessDenial } from '../../../services/economySettings.js';
import { buyItem } from '../../../services/club/clubShop.js';
import { cryptoView, trade } from '../../../services/club/crypto.js';
import { describeGif } from '../../../services/club/gifs.js';
import { buyTicket, lottoView } from '../../../services/club/lotto.js';
import { finishWork } from '../../../services/club/workCode.js';
import { handleInteractionError } from '../../../utils/errorHandler.js';
import { userError } from '../../../utils/featureKit.js';

const field = (interaction, name) => interaction.fields.getTextInputValue(name).trim();

const form = (name, { economy = true, run }) => ({
  name,
  async execute(interaction, client, args = []) {
    try {
      const denial = economy ? await getEconomyAccessDenial(interaction, { category: 'Economy' }) : null;
      if (denial) throw userError(denial);
      await run(interaction, client, args);
    } catch (error) {
      await handleInteractionError(interaction, error, { type: 'modal', customId: interaction.customId });
    }
  },
});

export default [
  form('kod', {
    run: async (interaction, client) => {
      const { embeds, components } = await finishWork({ client, guildId: interaction.guildId, user: interaction.user, member: interaction.member, typed: field(interaction, 'kod') });
      return interaction.update({ embeds, components });
    },
  }),
  form('lotto', {
    run: async (interaction, client) => {
      const { guildId, user } = interaction;
      await buyTicket({ client, guildId, userId: user.id, code: field(interaction, 'kod') });
      return interaction.update(await lottoView(guildId));
    },
  }),
  form('krypto', {
    run: async (interaction, client, [action, coinId]) => {
      const { guildId, user } = interaction;
      await interaction.deferUpdate();
      const notice = await trade({ client, guildId, userId: user.id, action, coinId, text: field(interaction, 'ile') });
      return interaction.editReply({ ...await cryptoView({ client, guildId, user, coinId, notice }), attachments: [] });
    },
  }),
  form('sklepik', {
    run: async (interaction, client, [, itemId]) => {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const { embed } = await buyItem({ client, guild: interaction.guild, member: interaction.member, itemId, word: field(interaction, 'slowo') });
      return interaction.editReply({ embeds: [embed] });
    },
  }),
  form('gif', {
    economy: false,
    run: async (interaction) => interaction.update(await describeGif({ guildId: interaction.guildId, message: interaction.message, userId: interaction.user.id, text: field(interaction, 'opis'), tags: field(interaction, 'tagi') })),
  }),
];
