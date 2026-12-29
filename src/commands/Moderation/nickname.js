import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { logModerationAction, getModerationCases } from '../../utils/moderation.js';
import { ModerationService } from '../../services/moderation/moderationService.js';

const record = (i, action, target, reason, userId) => logModerationAction({
  client: i.client, guild: i.guild,
  event: { action, target, executor: `${i.user.tag} (${i.user.id})`, reason, metadata: { userId, moderatorId: i.user.id } },
});

export default command({
  name: 'nickname', description: "Change or reset a member's nickname", permission: P.ManageNicknames,
  build: (b) => b.addUserOption((o) => o.setName('target').setDescription('Member').setRequired(true))
    .addStringOption((o) => o.setName('nickname').setDescription('Leave empty to reset').setMaxLength(32)),
  async run(i) {
    const member = i.options.getMember('target');
    if (!member) fail('That user is not in this server.');
    if (member.id !== i.user.id) ModerationService.assertModerationHierarchy(i.member, member, 'rename');
    const nickname = i.options.getString('nickname');
    await member.setNickname(nickname, `By ${i.user.tag}`);
    await record(i, 'Case Updated', `${member.user.tag} (${member.id})`, `Nickname: ${nickname || 'reset'}`, member.id);
    return { title: 'Nickname updated', description: `${member} is now **${nickname || member.user.username}**.` };
  },
});
