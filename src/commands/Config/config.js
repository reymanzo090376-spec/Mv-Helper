import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { getGuildConfig, updateGuildConfig, patchGuildConfig } from '../../services/config/guildConfig.js';
import { getSecurity, updateSecurity, FIELDS, parseValue } from '../../services/security/settings.js';

import { ActivityType } from 'discord.js';
import { isBotOwner } from '../../config/bot.js';

export default command({
  name: 'config', description: 'View and change bot settings', permission: P.ManageGuild,
  build: (b) => b
    .addSubcommand((s) => s.setName('view').setDescription('Show the current settings'))
    .addSubcommand((s) => s.setName('color').setDescription('Embed color for bot panels and alerts')
      .addStringOption((o) => o.setName('hex').setDescription('For example #5865F2, or "reset"').setRequired(true)))
    .addSubcommand((s) => s.setName('status').setDescription('Bot status (bot owner only)')
      .addStringOption((o) => o.setName('text').setDescription('Status text').setRequired(true).setMaxLength(128))
      .addStringOption((o) => o.setName('type').setDescription('Activity type').addChoices(...['Playing', 'Watching', 'Listening', 'Competing'].map((v) => ({ name: v, value: v }))))),
  async run(i) {
    const sub = i.options.getSubcommand();
    if (sub === 'color') {
      const hex = i.options.getString('hex').trim();
      if (hex !== 'reset' && !/^#[0-9a-f]{6}$/i.test(hex)) fail('Give a color like #5865F2.');
      await updateSecurity(i.guildId, (s) => { s.color = hex === 'reset' ? null : hex; });
      return { title: 'Color updated', description: hex };
    }
    if (sub === 'status') {
      if (!isBotOwner(i.user.id)) fail('The status is shared by every server, so only the bot owner can change it.');
      const type = i.options.getString('type') || 'Playing';
      i.client.user.setActivity(i.options.getString('text'), { type: ActivityType[type] });
      return { title: 'Status updated', description: 'It lasts until the bot restarts.' };
    }
    const [config, security] = [await getGuildConfig(i.client, i.guildId), await getSecurity(i.guildId)];
    const logs = Object.entries(config.logging?.channels || {}).filter(([, id]) => id).map(([k, id]) => `${k}: <#${id}>`);
    return { title: 'Server settings', color: 'info', description: [
      `**Prefix:** \`${config.prefix}\``,
      `**Moderator role:** ${config.modRole ? `<@&${config.modRole}>` : 'not set'}`,
      `**Logs:** ${logs.join(', ') || 'not set'}`,
      `**AutoMod:** ${security.automod.enabled ? 'on' : 'off'}`,
      `**Anti-raid:** ${security.antiraid.enabled ? 'on' : 'off'}`,
      `**Lockdown:** ${security.lockdown ? 'active' : 'no'}`,
    ].join('\n') };
  },
});
