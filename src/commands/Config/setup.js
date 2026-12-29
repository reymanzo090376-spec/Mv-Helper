import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { getGuildConfig, updateGuildConfig, patchGuildConfig } from '../../services/config/guildConfig.js';
import { getSecurity, updateSecurity, FIELDS, parseValue } from '../../services/security/settings.js';

import { createLogChannels, setLogChannel } from '../../services/security/setup.js';

export default command({
  name: 'setup', description: 'Turn on protection and create log channels', permission: P.Administrator,
  build: (b) => b
    .addRoleOption((o) => o.setName('mod_role').setDescription('Your moderator role'))
    .addChannelOption((o) => o.setName('log_channel').setDescription('Use one channel for logs instead of creating several').addChannelTypes(ChannelType.GuildText)),
  async run(i) {
    const modRole = i.options.getRole('mod_role');
    const channel = i.options.getChannel('log_channel');
    if (modRole) await updateGuildConfig(i.client, i.guildId, { modRole: modRole.id });
    const { logging } = await getGuildConfig(i.client, i.guildId);
    if (channel) await setLogChannel(i.client, i.guildId, 'audit', channel.id);
    else if (!logging?.channels?.audit) await createLogChannels(i.guild, modRole?.id);
    await updateSecurity(i.guildId, (s) => { s.automod.enabled = true; s.antiraid.enabled = true; });
    const missing = ['ViewAuditLog', 'ManageRoles', 'ManageChannels', 'ManageMessages', 'ModerateMembers', 'KickMembers', 'BanMembers', 'ManageWebhooks', 'ManageNicknames']
      .filter((p) => !i.guild.members.me.permissions.has(p));
    return { title: 'Setup complete', description: [
      'Auto-moderation and anti-raid are **on** with the recommended settings.',
      'Tune them with `/automod` and `/antiraid`, and review everything with `/config view`.',
      'Keep my role near the top of the role list so I can act on members.',
      missing.length ? `⚠️ I am missing these permissions: ${missing.join(', ')}` : 'I have every permission I need.',
    ].join('\n') };
  },
});
