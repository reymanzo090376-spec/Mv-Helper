import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { logModerationAction, getModerationCases } from '../../utils/moderation.js';
import { ModerationService } from '../../services/moderation/moderationService.js';

const row = (c) => `\`#${c.caseId}\` <t:${Math.floor(Date.parse(c.createdAt) / 1000)}:d> **${c.action}** ${c.target || ''} by ${String(c.executor || '').split(' (')[0]}: ${String(c.reason || 'no reason').slice(0, 120)}`;

export default command({
  name: 'modlogs', description: 'Recent moderation actions, optionally by one moderator', permission: P.ModerateMembers,
  build: (b) => b.addUserOption((o) => o.setName('moderator').setDescription('Only this moderator')),
  async run(i) {
    const moderator = i.options.getUser('moderator');
    const cases = await getModerationCases(i.guildId, { moderatorId: moderator?.id, limit: 200 });
    return lines(moderator ? `Actions by ${moderator.tag}` : 'Moderation log', cases.map(row));
  },
});
