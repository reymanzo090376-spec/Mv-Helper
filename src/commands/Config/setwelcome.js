import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { saveWelcomeConfig } from '../../utils/database.js';

export default command({
  name: 'setwelcome', description: 'Set the welcome channel and message', permission: P.ManageGuild,
  build: (b) => b
    .addChannelOption((o) => o.setName('channel').setDescription('Welcome channel').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addStringOption((o) => o.setName('message').setDescription('Use {user} and {server}').setMaxLength(1500)),
  async run(i) {
    const channel = i.options.getChannel('channel');
    const message = i.options.getString('message');
    const saved = await saveWelcomeConfig(i.client, i.guildId, { enabled: true, channelId: channel.id, ...(message ? { welcomeMessage: message } : {}) });
    if (!saved) fail('Could not save the welcome settings.');
    return { title: 'Welcome updated', description: `New members are greeted in ${channel}. Set goodbyes with \`/goodbye setup\`.` };
  },
});
