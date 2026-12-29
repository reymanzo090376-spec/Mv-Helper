import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { lockdown, liftLockdown } from '../../services/security/raid.js';

export default command({
  name: 'lockdown', description: 'Emergency lockdown of every text channel', permission: P.Administrator,
  build: (b) => b
    .addSubcommand((s) => s.setName('start').setDescription('Lock the server').addStringOption((o) => o.setName('reason').setDescription('Reason').setMaxLength(300)))
    .addSubcommand((s) => s.setName('end').setDescription('Restore the channels')),
  async run(i) {
    if (i.options.getSubcommand() === 'start') {
      const result = await lockdown(i.guild, `${i.options.getString('reason') || 'Emergency lockdown'} (by ${i.user.tag})`);
      if (result.already) fail('The server is already locked down.');
      return { title: 'Lockdown active', description: `Locked ${result.count} channel(s). Use \`/lockdown end\` to restore them.` };
    }
    const result = await liftLockdown(i.guild, `Lifted by ${i.user.tag}`);
    if (!result.active) fail('There is no active lockdown.');
    return { title: 'Lockdown lifted', description: `Restored ${result.count} channel(s).` };
  },
});
