import { Events } from 'discord.js';
import { getSecurity } from '../services/security/settings.js';

// New channels must deny the Muted role too, or a mute could be walked around.
export default {
  name: Events.ChannelCreate,
  async execute(channel) {
    if (!channel.guild || !channel.permissionOverwrites) return;
    const { mutedRole } = await getSecurity(channel.guild.id);
    if (!mutedRole || !channel.guild.roles.cache.has(mutedRole)) return;
    await channel.permissionOverwrites.edit(mutedRole, { SendMessages: false, SendMessagesInThreads: false, AddReactions: false, Speak: false }).catch(() => {});
  },
};
