import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { getGuildConfig, updateGuildConfig, patchGuildConfig } from '../../services/config/guildConfig.js';
import { getSecurity, updateSecurity, FIELDS, parseValue } from '../../services/security/settings.js';

export default command({
  name: 'setmodrole', description: 'Role allowed to use moderation commands', permission: P.Administrator,
  build: (b) => b.addRoleOption((o) => o.setName('role').setDescription('Moderator role').setRequired(true)),
  async run(i) {
    const role = i.options.getRole('role');
    if (role.id === i.guildId) fail('@everyone cannot be the moderator role.');
    await updateGuildConfig(i.client, i.guildId, { modRole: role.id });
    return { title: 'Moderator role set', description: `${role} is now the moderator role. To show commands to it in Discord, also allow it under Server Settings → Integrations.` };
  },
});
