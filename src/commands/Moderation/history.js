import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { logModerationAction, getModerationCases } from '../../utils/moderation.js';
import { ModerationService } from '../../services/moderation/moderationService.js';

const row = (c) => `\`#${c.caseId}\` <t:${Math.floor(Date.parse(c.createdAt) / 1000)}:d> **${c.action}** ${c.target || ''} by ${String(c.executor || '').split(' (')[0]}: ${String(c.reason || 'no reason').slice(0, 120)}`;

export default command({
  name: 'history', description: "A user's punishment history", permission: P.ModerateMembers,
  build: (b) => b.addUserOption((o) => o.setName('target').setDescription('User').setRequired(true)),
  async run(i) {
    const user = i.options.getUser('target');
    const cases = await getModerationCases(i.guildId, { userId: user.id, limit: 200 });
    return lines(`History for ${user.tag}`, cases.map(row), 'Clean record.');
  },
});
