import { MessageFlags } from 'discord.js';
import { isDangerous } from '../../../services/security/common.js';

export default {
  name: 'brole',
  async execute(interaction, client, [roleId]) {
    const role = interaction.guild?.roles.cache.get(roleId);
    const reply = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    if (!role || role.managed || !role.editable || isDangerous(role.permissions)) return reply('That role is no longer available.');
    const has = interaction.member.roles.cache.has(roleId);
    await interaction.member.roles[has ? 'remove' : 'add'](role, 'Button role');
    return reply(`${has ? 'Removed' : 'Added'} **${role.name}**.`);
  },
};
