import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { getTicketData, getGuildTicketStats } from '../../utils/database/tickets.js';
import { updateSecurity } from '../../services/security/settings.js';
import { panel } from '../../services/security/common.js';
import { TICKET_TYPES } from '../../services/security/ticketTypes.js';

export default command({
  name: 'tickettools', description: 'Ticket members, types, statistics and auto-close', permission: P.ManageChannels,
  build: (b) => {
    const user = (o) => o.setName('user').setDescription('Member').setRequired(true);
    return b
      .addSubcommand((s) => s.setName('add').setDescription('Add a member to this ticket').addUserOption(user))
      .addSubcommand((s) => s.setName('remove').setDescription('Remove a member from this ticket').addUserOption(user))
      .addSubcommand((s) => s.setName('panel').setDescription('Post a panel with Support, Report, Appeal and Partnership buttons'))
      .addSubcommand((s) => s.setName('stats').setDescription('Ticket statistics'))
      .addSubcommand((s) => s.setName('autoclose').setDescription('Close tickets that go quiet')
        .addIntegerOption((o) => o.setName('hours').setDescription('0 turns it off').setMinValue(0).setMaxValue(720).setRequired(true)));
  },
  async run(i) {
    const sub = i.options.getSubcommand();
    if (sub === 'add' || sub === 'remove') {
      const ticket = await getTicketData(i.guildId, i.channelId);
      if (!ticket) fail('Run this inside a ticket channel.');
      const user = i.options.getUser('user');
      if (sub === 'remove' && user.id === ticket.userId) fail('The ticket owner cannot be removed. Close the ticket instead.');
      const member = i.options.getMember('user');
      if (!member) fail('That user is not in this server.');
      if (sub === 'add') await i.channel.permissionOverwrites.edit(member, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true });
      else await i.channel.permissionOverwrites.delete(member);
      await i.channel.send(`${user} was ${sub === 'add' ? 'added to' : 'removed from'} this ticket by ${i.user}.`);
      return { title: 'Ticket updated', description: `${user}` };
    }
    if (sub === 'panel') {
      await i.channel.send({
        embeds: [await panel(i.guildId, { title: '🎫 Open a ticket', description: 'Pick the kind of help you need.', timestamp: false })],
        components: [new ActionRowBuilder().addComponents(Object.entries(TICKET_TYPES).map(([id, t]) => new ButtonBuilder().setCustomId(`tickettype:${id}`).setLabel(t.label).setEmoji(t.emoji).setStyle(ButtonStyle.Secondary)))],
      });
      return { title: 'Panel posted', description: 'Staff role and category come from `/ticket setup`.' };
    }
    if (sub === 'autoclose') {
      const hours = i.options.getInteger('hours');
      await updateSecurity(i.guildId, (s) => { s.ticketAutoCloseHours = hours; });
      return { title: 'Auto-close', description: hours ? `Tickets with no messages for ${hours} hours are closed.` : 'Off.' };
    }
    const s = await getGuildTicketStats(i.guildId);
    return { title: 'Ticket statistics', color: 'info', description: [`**Open:** ${s.openCount}`, `**Closed:** ${s.closedCount}`,
      `**Average time to close:** ${s.avgCloseTimeMs == null ? 'n/a' : `${(s.avgCloseTimeMs / 3600000).toFixed(1)} h`}`,
      `**Average rating:** ${s.avgRating ?? 'n/a'} (${s.feedbackCount} responses)`].join('\n') };
  },
});
