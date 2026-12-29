import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { logModerationAction, getModerationCases } from '../../utils/moderation.js';
import { ModerationService } from '../../services/moderation/moderationService.js';

import { mutedRole } from '../../services/security/muted.js';

const record = (i, action, target, reason, userId) => logModerationAction({
  client: i.client, guild: i.guild,
  event: { action, target, executor: `${i.user.tag} (${i.user.id})`, reason, metadata: { userId, moderatorId: i.user.id } },
});

export default command({
  name: 'mute', description: 'Mute a member until unmuted', permission: P.ModerateMembers,
  build: (b) => b.addUserOption((o) => o.setName('target').setDescription('Member').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason').setMaxLength(400)),
  async run(i) {
    const member = i.options.getMember('target');
    if (!member) fail('That user is not in this server.');
    ModerationService.assertModerationHierarchy(i.member, member, 'mute');
    const reason = i.options.getString('reason') || 'No reason provided';
    await member.roles.add(await mutedRole(i.guild), reason);
    await record(i, 'Member Timed Out', `${member.user.tag} (${member.id})`, `Muted: ${reason}`, member.id);
    return { title: 'Member muted', description: `${member} is muted until you use \`/unmute\`.\n**Reason:** ${reason}` };
  },
});
