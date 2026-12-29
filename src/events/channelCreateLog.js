import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';

export default {
  name: Events.ChannelCreate,
  async execute(channel) {
    if (!channel.guild) return;
    await logEvent({
      client: channel.client,
      guildId: channel.guild.id,
      eventType: EVENT_TYPES.CHANNEL_CREATE,
      data: { title: 'Channel created', lines: [`**Name:** #${channel.name}`, `**ID:** \`${channel.id}\``, `**Category:** ${channel.parent?.name || 'None'}`] },
    });
  },
};
