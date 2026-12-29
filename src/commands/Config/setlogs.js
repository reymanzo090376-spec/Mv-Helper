import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { setLogChannel, LOG_CATEGORIES } from '../../services/security/setup.js';

export default command({
  name: 'setlogs', description: 'Choose where each kind of log goes', permission: P.ManageGuild,
  build: (b) => b
    .addChannelOption((o) => o.setName('channel').setDescription('Log channel').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addStringOption((o) => o.setName('category').setDescription('Default: audit (everything without its own channel)')
      .addChoices(...LOG_CATEGORIES.map((v) => ({ name: v, value: v })))),
  async run(i) {
    const channel = i.options.getChannel('channel');
    const category = i.options.getString('category') || 'audit';
    await setLogChannel(i.client, i.guildId, category, channel.id);
    return { title: 'Logs updated', description: `**${category}** logs go to ${channel}.` };
  },
});
