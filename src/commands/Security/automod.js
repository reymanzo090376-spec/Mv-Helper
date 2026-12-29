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

import { getStrikes } from '../../services/security/automod.js';

const WORD_LISTS = ['blockedWords', 'allowedDomains', 'blockedDomains'];

export default command({
  name: 'automod', description: 'Configure auto-moderation', permission: P.ManageGuild,
  build: (b) => b
    .addSubcommand((s) => s.setName('view').setDescription('Show settings and punishment levels'))
    .addSubcommand((s) => s.setName('set').setDescription('Change a setting')
      .addStringOption(settingOption('automod')).addStringOption((o) => o.setName('value').setDescription('on, off, a number, or a level').setRequired(true)))
    .addSubcommand((s) => s.setName('list').setDescription('Edit blocked words and link domains')
      .addStringOption((o) => o.setName('name').setDescription('Which list').setRequired(true).addChoices(...WORD_LISTS.map((v) => ({ name: v, value: v }))))
      .addStringOption((o) => o.setName('add').setDescription('Comma separated'))
      .addStringOption((o) => o.setName('remove').setDescription('Comma separated')))
    .addSubcommand((s) => s.setName('ladder').setDescription('Set the punishment at a number of strikes')
      .addIntegerOption((o) => o.setName('strikes').setDescription('Strike count').setMinValue(1).setMaxValue(50).setRequired(true))
      .addStringOption((o) => o.setName('action').setDescription('Punishment').setRequired(true)
        .addChoices(...['warn', 'timeout', 'kick', 'ban', 'remove'].map((v) => ({ name: v, value: v }))))
      .addIntegerOption((o) => o.setName('minutes').setDescription('Timeout length').setMinValue(1).setMaxValue(40320)))
    .addSubcommand((s) => s.setName('whitelist').setDescription('Exempt a member, role or channel (run again to remove)')
      .addUserOption((o) => o.setName('user').setDescription('Member'))
      .addRoleOption((o) => o.setName('role').setDescription('Role'))
      .addChannelOption((o) => o.setName('channel').setDescription('Channel or category')))
    .addSubcommand((s) => s.setName('recommend').setDescription('Suggestions based on your settings and recent strikes')),
  async run(i) {
    const sub = i.options.getSubcommand();
    if (sub === 'set') return setValue(i, 'automod');
    if (sub === 'list') {
      const name = i.options.getString('name');
      const add = parseValue('automod', name, i.options.getString('add'));
      const remove = parseValue('automod', name, i.options.getString('remove'));
      const saved = await updateSecurity(i.guildId, (s) => { s.automod[name] = [...new Set([...s.automod[name], ...add])].filter((v) => !remove.includes(v)).slice(0, 500); });
      return { title: name, description: saved.automod[name].map((v) => `||${v}||`).join(', ').slice(0, 4000) || 'The list is empty.' };
    }
    if (sub === 'ladder') {
      const strikes = i.options.getInteger('strikes');
      const action = i.options.getString('action');
      const minutes = action === 'timeout' ? i.options.getInteger('minutes') || 10 : undefined;
      await updateSecurity(i.guildId, (s) => {
        s.ladder = [...s.ladder.filter((x) => x.strikes !== strikes), ...(action === 'remove' ? [] : [{ strikes, action, minutes }])].sort((a, b) => a.strikes - b.strikes);
      });
      return { title: 'Punishment levels updated', description: action === 'remove' ? `Removed the level at ${strikes}.` : `At ${strikes} strike(s): ${action}${minutes ? ` for ${minutes} min` : ''}.` };
    }
    if (sub === 'whitelist') {
      const picks = [['users', i.options.getUser('user')], ['roles', i.options.getRole('role')], ['channels', i.options.getChannel('channel')]].filter(([, v]) => v);
      const changes = [];
      const saved = await updateSecurity(i.guildId, (s) => {
        for (const [kind, { id }] of picks) {
          const has = s.whitelist[kind].includes(id);
          s.whitelist[kind] = has ? s.whitelist[kind].filter((x) => x !== id) : [...s.whitelist[kind], id];
          changes.push(has ? 'removed' : 'added');
        }
      });
      const { users, roles, channels } = saved.whitelist;
      return { title: picks.length ? `Whitelist: ${changes.join(', ')}` : 'Whitelist', description: [...users.map((v) => `<@${v}>`), ...roles.map((v) => `<@&${v}>`), ...channels.map((v) => `<#${v}>`)].join(' ') || 'Empty. Staff are always exempt.' };
    }
    const settings = await getSecurity(i.guildId);
    if (sub === 'recommend') {
      const a = settings.automod;
      const tips = [];
      if (!a.enabled) tips.push('Turn auto-moderation on: `/automod set` → Auto-moderation on.');
      if (!settings.antiraid.enabled) tips.push('Turn anti-raid on with `/antiraid set`.');
      for (const [name, f] of Object.entries(FIELDS.automod)) if (f.type === 'bool' && f.def && name !== 'enabled' && !a[name]) tips.push(`"${f.label}" is off.`);
      const { readStore } = await import('../../services/security/automation.js');
      const strikes = Object.values(await readStore(i.guildId, 'strikes', {})).flat();
      const counts = strikes.reduce((m, s) => ({ ...m, [s.reason]: (m[s.reason] || 0) + 1 }), {});
      const [top] = Object.entries(counts).sort((x, y) => y[1] - x[1]);
      if (top) tips.push(`Most common violation: ${top[0]} (${top[1]} recent strikes). Consider slowmode where it happens, or a stricter level with \`/automod ladder\`.`);
      return { title: 'Recommendations', color: 'info', description: tips.join('\n') || 'Your protection settings look complete.' };
    }
    return { title: 'Auto-moderation', color: 'info', description: `${describeSection(settings, 'automod')}\n\n**Punishment levels:** ${settings.ladder.map((l) => `${l.strikes} → ${l.action}${l.minutes ? ` ${l.minutes}m` : ''}`).join(', ')}` };
  },
});
