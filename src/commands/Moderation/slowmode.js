import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { logModerationAction, getModerationCases } from '../../utils/moderation.js';
import { ModerationService } from '../../services/moderation/moderationService.js';

const record = (i, action, target, reason, userId) => logModerationAction({
  client: i.client, guild: i.guild,
  event: { action, target, executor: `${i.user.tag} (${i.user.id})`, reason, metadata: { userId, moderatorId: i.user.id } },
});

export default command({
  name: 'slowmode', description: 'Set slowmode in a channel (0 turns it off)', permission: P.ManageChannels,
  build: (b) => b
    .addIntegerOption((o) => o.setName('seconds').setDescription('Delay between messages').setMinValue(0).setMaxValue(21600).setRequired(true))
    .addChannelOption((o) => o.setName('channel').setDescription('Defaults to this channel').addChannelTypes(ChannelType.GuildText, ChannelType.GuildVoice)),
  async run(i) {
    const channel = i.options.getChannel('channel') || i.channel;
    const seconds = i.options.getInteger('seconds');
    await channel.setRateLimitPerUser(seconds, `By ${i.user.tag}`);
    await record(i, 'Case Updated', `#${channel.name}`, `Slowmode ${seconds}s`);
    return { title: 'Slowmode updated', description: seconds ? `${channel}: one message every ${seconds}s.` : `Slowmode is off in ${channel}.` };
  },
});
