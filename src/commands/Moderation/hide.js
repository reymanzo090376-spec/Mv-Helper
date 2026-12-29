import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { logModerationAction, getModerationCases } from '../../utils/moderation.js';
import { ModerationService } from '../../services/moderation/moderationService.js';

const record = (i, action, target, reason, userId) => logModerationAction({
  client: i.client, guild: i.guild,
  event: { action, target, executor: `${i.user.tag} (${i.user.id})`, reason, metadata: { userId, moderatorId: i.user.id } },
});

export default command({
  name: 'hide', description: 'Hide a channel from @everyone', permission: P.ManageChannels,
  build: (b) => b.addChannelOption((o) => o.setName('channel').setDescription('Defaults to this channel')),
  async run(i) {
    const channel = i.options.getChannel('channel') || i.channel;
    if (!channel.permissionOverwrites) fail('Threads follow their parent channel. Pick a channel.');
    await channel.permissionOverwrites.edit(i.guild.roles.everyone, { ViewChannel: false }, { reason: `By ${i.user.tag}` });
    await record(i, 'Case Updated', `#${channel.name}`, 'Channel hidden');
    return { title: 'Channel hidden', description: `${channel} updated.` };
  },
});
