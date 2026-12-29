import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { isDangerous, panel } from '../../services/security/common.js';

export default command({
  name: 'buttonrole', description: 'Post buttons that give members roles', permission: P.ManageRoles,
  build: (b) => {
    b.addStringOption((o) => o.setName('title').setDescription('Panel title').setRequired(true).setMaxLength(200))
      .addRoleOption((o) => o.setName('role1').setDescription('Role').setRequired(true));
    for (let n = 2; n <= 5; n += 1) b.addRoleOption((o) => o.setName(`role${n}`).setDescription('Role'));
    return b.addStringOption((o) => o.setName('description').setDescription('Panel text').setMaxLength(1500));
  },
  async run(i) {
    const roles = [...new Map([1, 2, 3, 4, 5].map((n) => i.options.getRole(`role${n}`)).filter(Boolean).map((r) => [r.id, r])).values()];
    const top = i.guild.ownerId === i.user.id ? Infinity : i.member.roles.highest.position;
    const bad = roles.find((r) => r.managed || !r.editable || r.id === i.guildId || r.position >= top || isDangerous(r.permissions));
    if (bad) fail(`**${bad.name}** cannot be self-assigned. Use a normal role below yours and mine.`);
    await i.channel.send({
      embeds: [await panel(i.guildId, { title: i.options.getString('title'), description: i.options.getString('description') || 'Press a button to add or remove a role.', timestamp: false })],
      components: [new ActionRowBuilder().addComponents(roles.map((r) => new ButtonBuilder().setCustomId(`brole:${r.id}`).setLabel(r.name.slice(0, 80)).setStyle(ButtonStyle.Secondary)))],
    });
    return { title: 'Panel posted', description: `${roles.length} role button(s).` };
  },
});
