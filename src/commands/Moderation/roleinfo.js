import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

export default command({
  name: 'roleinfo', description: 'Details about a role', permission: P.ModerateMembers,
  build: (b) => b.addRoleOption((o) => o.setName('role').setDescription('Role').setRequired(true)),
  async run(i) {
    const role = i.options.getRole('role');
    return { title: `Role: ${role.name}`, color: role.hexColor === '#000000' ? 'info' : role.hexColor, description: [
      `**ID:** \`${role.id}\``, `**Members:** ${role.members.size}`, `**Position:** ${role.position}`,
      `**Color:** ${role.hexColor}`, `**Mentionable:** ${role.mentionable ? 'yes' : 'no'}`, `**Shown separately:** ${role.hoist ? 'yes' : 'no'}`,
      `**Created:** <t:${Math.floor(role.createdTimestamp / 1000)}:R>`,
      `**Permissions:** ${role.permissions.toArray().join(', ') || 'none'}`,
    ].join('\n').slice(0, 4000) };
  },
});
