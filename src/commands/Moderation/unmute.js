import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { logModerationAction, getModerationCases } from '../../utils/moderation.js';
import { ModerationService } from '../../services/moderation/moderationService.js';

import { getSecurity } from '../../services/security/settings.js';

const record = (i, action, target, reason, userId) => logModerationAction({
  client: i.client, guild: i.guild,
  event: { action, target, executor: `${i.user.tag} (${i.user.id})`, reason, metadata: { userId, moderatorId: i.user.id } },
});

export default command({
  name: 'unmute', description: 'Unmute a member', permission: P.ModerateMembers,
  build: (b) => b.addUserOption((o) => o.setName('target').setDescription('Member').setRequired(true)),
  async run(i) {
    const member = i.options.getMember('target');
    if (!member) fail('That user is not in this server.');
    ModerationService.assertModerationHierarchy(i.member, member, 'unmute');
    const { mutedRole } = await getSecurity(i.guildId);
    if (!mutedRole || !member.roles.cache.has(mutedRole)) fail('That member is not muted. Use /untimeout for timeouts.');
    await member.roles.remove(mutedRole, `By ${i.user.tag}`);
    await record(i, 'Member Untimeouted', `${member.user.tag} (${member.id})`, 'Unmuted', member.id);
    return { title: 'Member unmuted', description: `${member} can talk again.` };
  },
});
