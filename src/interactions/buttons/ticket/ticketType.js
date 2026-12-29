import { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } from 'discord.js';
import { TICKET_TYPES } from '../../../services/security/ticketTypes.js';

export default {
  name: 'tickettype',
  async execute(interaction, client, [type]) {
    const info = TICKET_TYPES[type];
    if (!info || !interaction.guild) return;
    const input = new TextInputBuilder().setCustomId('reason').setLabel('What is it about?').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(900);
    await interaction.showModal(new ModalBuilder().setCustomId(`tickettype_modal:${type}`).setTitle(`${info.label} ticket`).addComponents(new ActionRowBuilder().addComponents(input)));
  },
};
