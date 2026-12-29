import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { updateWelcomeConfig } from '../../utils/database.js';
import { isDangerous } from '../../services/security/common.js';

export default command({
  name: 'setautorole', description: 'Role every new member gets (leave empty to turn off)', permission: P.ManageRoles,
  build: (b) => b.addRoleOption((o) => o.setName('role').setDescription('Role')),
  async run(i) {
    const role = i.options.getRole('role');
    if (role && (role.managed || !role.editable || isDangerous(role.permissions))) fail('Pick a normal role below mine, without staff permissions.');
    await updateWelcomeConfig(i.client, i.guildId, { roleIds: role ? [role.id] : [] });
    return { title: 'Auto-role updated', description: role ? `New members get ${role}.` : 'Auto-role is off.' };
  },
});
