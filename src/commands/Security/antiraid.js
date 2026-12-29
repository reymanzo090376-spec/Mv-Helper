import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { getSecurity, updateSecurity, FIELDS, parseValue } from '../../services/security/settings.js';
import { describeSection } from '../../services/security/view.js';

const settingOption = (section) => (o) => o.setName('setting').setDescription('Setting').setRequired(true)
  .addChoices(...Object.entries(FIELDS[section]).filter(([, f]) => f.type !== 'list').map(([name, f]) => ({ name: f.label, value: name })));

async function setValue(i, section) {
  const name = i.options.getString('setting');
  const value = parseValue(section, name, i.options.getString('value'));
  await updateSecurity(i.guildId, (s) => { s[section][name] = value; });
  return { title: 'Setting saved', description: `**${FIELDS[section][name].label}:** ${value}` };
}

export default command({
  name: 'antiraid', description: 'Configure anti-raid and anti-nuke protection', permission: P.Administrator,
  build: (b) => b
    .addSubcommand((s) => s.setName('view').setDescription('Show settings'))
    .addSubcommand((s) => s.setName('set').setDescription('Change a setting')
      .addStringOption(settingOption('antiraid')).addStringOption((o) => o.setName('value').setDescription('on, off, a number, or an action').setRequired(true)))
    .addSubcommand((s) => s.setName('trust').setDescription('Trust a member or bot to make bulk changes (run again to remove)')
      .addUserOption((o) => o.setName('user').setDescription('Member or bot').setRequired(true)))
    .addSubcommand((s) => s.setName('quarantine').setDescription('Role given to suspicious new accounts')
      .addRoleOption((o) => o.setName('role').setDescription('Role').setRequired(true))),
  async run(i) {
    const sub = i.options.getSubcommand();
    const owner = i.guild.ownerId === i.user.id;
    // Otherwise a compromised admin account could switch protection off before nuking.
    if (sub !== 'view' && !owner && !(await getSecurity(i.guildId)).trusted.includes(i.user.id)) fail('Only the server owner or a trusted member can change protection.');
    if (sub === 'set') return setValue(i, 'antiraid');
    if (sub === 'trust') {
      if (!owner) fail('Only the server owner can change who is trusted.');
      const user = i.options.getUser('user');
      const saved = await updateSecurity(i.guildId, (s) => { s.trusted = s.trusted.includes(user.id) ? s.trusted.filter((x) => x !== user.id) : [...s.trusted, user.id]; });
      return { title: 'Trusted list updated', description: saved.trusted.map((id) => `<@${id}>`).join(' ') || 'Nobody is trusted besides you.' };
    }
    if (sub === 'quarantine') {
      const role = i.options.getRole('role');
      if (!role.editable || role.id === i.guildId) fail('Pick a role below mine.');
      await updateSecurity(i.guildId, (s) => { s.quarantineRole = role.id; });
      return { title: 'Quarantine role set', description: `${role}. Deny it access to your channels, and set "Young account action" to quarantine.` };
    }
    return { title: 'Anti-raid and anti-nuke', color: 'info', description: describeSection(await getSecurity(i.guildId), 'antiraid') };
  },
});
