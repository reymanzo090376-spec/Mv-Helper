import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { logModerationAction, getModerationCases } from '../../utils/moderation.js';
import { ModerationService } from '../../services/moderation/moderationService.js';

import { WarningService } from '../../services/moderation/warningService.js';
import { clearStrikes } from '../../services/security/automod.js';

const record = (i, action, target, reason, userId) => logModerationAction({
  client: i.client, guild: i.guild,
  event: { action, target, executor: `${i.user.tag} (${i.user.id})`, reason, metadata: { userId, moderatorId: i.user.id } },
});

export default command({
  name: 'clearwarnings', description: 'Clear all warnings and AutoMod strikes for a user', permission: P.ModerateMembers,
  build: (b) => b.addUserOption((o) => o.setName('target').setDescription('User').setRequired(true)),
  async run(i) {
    const user = i.options.getUser('target');
    const member = i.options.getMember('target');
    if (user.id === i.user.id) fail('You cannot clear your own warnings.');
    if (member) ModerationService.assertModerationHierarchy(i.member, member, 'clear warnings for');
    const { count } = await WarningService.clearWarnings(i.guildId, user.id);
    await clearStrikes(i.guildId, user.id);
    await record(i, 'Case Updated', `${user.tag} (${user.id})`, `Cleared ${count} warning(s)`, user.id);
    return { title: 'Warnings cleared', description: `Removed ${count} warning(s) for ${user} and reset their AutoMod strikes.` };
  },
});
