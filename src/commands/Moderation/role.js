import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { logModerationAction, getModerationCases } from '../../utils/moderation.js';
import { ModerationService } from '../../services/moderation/moderationService.js';

import { isDangerous } from '../../services/security/common.js';

const record = (i, action, target, reason, userId) => logModerationAction({
  client: i.client, guild: i.guild,
  event: { action, target, executor: `${i.user.tag} (${i.user.id})`, reason, metadata: { userId, moderatorId: i.user.id } },
});

export default command({
  name: 'role', description: 'Give or take a role', permission: P.ManageRoles,
  build: (b) => {
    for (const [name, text] of [['add', 'Give a role'], ['remove', 'Take a role']]) {
      b.addSubcommand((s) => s.setName(name).setDescription(text)
        .addUserOption((o) => o.setName('target').setDescription('Member').setRequired(true))
        .addRoleOption((o) => o.setName('role').setDescription('Role').setRequired(true)));
    }
    return b;
  },
  async run(i) {
    const member = i.options.getMember('target');
    const role = i.options.getRole('role');
    const action = i.options.getSubcommand();
    if (!member) fail('That user is not in this server.');
    const owner = i.guild.ownerId === i.user.id;
    if (!owner && role.position >= i.member.roles.highest.position) fail('You can only manage roles below your highest role.');
    if (!owner && isDangerous(role.permissions) && !i.memberPermissions.has(P.Administrator)) fail('Only an administrator can manage a role with staff permissions.');
    if (!role.editable || role.managed) fail('I cannot manage that role. Move my role above it.');
    await member.roles[action](role, `By ${i.user.tag}`);
    await record(i, 'Case Updated', `${member.user.tag} (${member.id})`, `Role ${action}: ${role.name}`, member.id);
    return { title: 'Role updated', description: `${action === 'add' ? 'Gave' : 'Took'} ${role} ${action === 'add' ? 'to' : 'from'} ${member}.` };
  },
});
