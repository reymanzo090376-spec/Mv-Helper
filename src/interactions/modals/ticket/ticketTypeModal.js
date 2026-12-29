import { MessageFlags } from 'discord.js';
import { createTicket } from '../../../services/ticket.js';
import { getGuildConfig } from '../../../services/config/guildConfig.js';
import { checkRateLimit } from '../../../utils/rateLimiter.js';
import { TICKET_TYPES } from '../../../services/security/ticketTypes.js';

export default {
  name: 'tickettype_modal',
  async execute(interaction, client, [type]) {
    const info = TICKET_TYPES[type];
    if (!info || !interaction.guild) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await checkRateLimit(`${interaction.user.id}:create_ticket`, 3, 60000))) return interaction.editReply('You are creating tickets too quickly. Wait a minute.');
    const config = await getGuildConfig(client, interaction.guildId);
    const reason = `[${info.label}] ${interaction.fields.getTextInputValue('reason')}`;
    const { channel } = await createTicket(interaction.guild, interaction.member, config.ticketCategoryId || null, reason);
    return interaction.editReply(`Your ticket is open: ${channel}`);
  },
};
