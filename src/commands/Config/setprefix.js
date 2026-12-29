import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { getGuildConfig, updateGuildConfig, patchGuildConfig } from '../../services/config/guildConfig.js';
import { getSecurity, updateSecurity, FIELDS, parseValue } from '../../services/security/settings.js';

export default command({
  name: 'setprefix', description: 'Prefix for text commands', permission: P.ManageGuild,
  build: (b) => b.addStringOption((o) => o.setName('prefix').setDescription('1 to 5 characters').setMinLength(1).setMaxLength(5).setRequired(true)),
  async run(i) {
    const prefix = i.options.getString('prefix').trim();
    if (!prefix || /[\s/@#<]/.test(prefix)) fail('Use characters other than spaces, /, @, # and <.');
    await updateGuildConfig(i.client, i.guildId, { prefix });
    return { title: 'Prefix updated', description: `Text commands now start with \`${prefix}\`.` };
  },
});
