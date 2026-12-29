import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { readStore, updateStore, getActivity } from '../../services/security/automation.js';

import { getGuildConfig } from '../../services/config/guildConfig.js';
import { getModerationCases } from '../../utils/moderation.js';
import { logEvent, EVENT_TYPES } from '../../services/loggingService.js';
import { isStaff } from '../../services/security/common.js';

const empty = { warnings: {}, reports: [], changes: [] };
const when = (at) => `<t:${Math.floor(at / 1000)}:d>`;

export default command({
  name: 'staff', description: 'Staff management', permission: P.ModerateMembers,
  build: (b) => {
    const member = (o) => o.setName('member').setDescription('Staff member').setRequired(true);
    const reason = (o) => o.setName('reason').setDescription('Details').setRequired(true).setMaxLength(500);
    return b
      .addSubcommand((s) => s.setName('warn').setDescription('Warn a staff member (admins)').addUserOption(member).addStringOption(reason))
      .addSubcommand((s) => s.setName('warnings').setDescription('Staff warnings for a member (admins)').addUserOption(member))
      .addSubcommand((s) => s.setName('report').setDescription('Report a staff member to admins').addUserOption(member).addStringOption(reason))
      .addSubcommand((s) => s.setName('reports').setDescription('Read staff reports (admins)'))
      .addSubcommand((s) => s.setName('stats').setDescription('Actions and activity').addUserOption(member))
      .addSubcommand((s) => s.setName('promote').setDescription('Give a staff role and record it (admins)').addUserOption(member)
        .addRoleOption((o) => o.setName('role').setDescription('New role').setRequired(true)).addStringOption(reason))
      .addSubcommand((s) => s.setName('demote').setDescription('Remove a staff role and record it (admins)').addUserOption(member)
        .addRoleOption((o) => o.setName('role').setDescription('Role to remove').setRequired(true)).addStringOption(reason))
      .addSubcommand((s) => s.setName('changes').setDescription('Promotion and demotion history'));
  },
  async run(i) {
    const sub = i.options.getSubcommand();
    const user = i.options.getUser('member');
    const member = i.options.getMember('member');
    const admin = i.memberPermissions.has(P.Administrator);
    if (!(await isStaff(i.member, await getGuildConfig(i.client, i.guildId)))) fail('This command is for staff.');
    if (['warn', 'warnings', 'reports', 'promote', 'demote'].includes(sub) && !admin) fail('Only administrators can use this.');
    const log = (title, rows) => logEvent({ client: i.client, guildId: i.guildId, eventType: EVENT_TYPES.STAFF_CHANGE, data: { title, lines: rows } });
    const reason = i.options.getString('reason');

    if (sub === 'warn') {
      if (user.id === i.user.id) fail('You cannot warn yourself.');
      await updateStore(i.guildId, 'staff', empty, (s) => { (s.warnings[user.id] ||= []).push({ at: Date.now(), by: i.user.id, reason }); });
      await log('Staff warning', [`**Staff:** ${user}`, `**By:** ${i.user}`, `**Reason:** ${reason}`]);
      await user.send(`You received a staff warning in **${i.guild.name}**: ${reason}`).catch(() => {});
      return { title: 'Staff warning recorded', description: `${user}: ${reason}` };
    }
    if (sub === 'report') {
      await updateStore(i.guildId, 'staff', empty, (s) => { s.reports = [...s.reports, { at: Date.now(), by: i.user.id, about: user.id, reason }].slice(-500); });
      await log('Staff report', [`**About:** ${user}`, `**From:** ${i.user}`, `**Details:** ${reason}`]);
      return { title: 'Report sent', description: 'Administrators can read it with `/staff reports`.' };
    }
    if (sub === 'promote' || sub === 'demote') {
      const role = i.options.getRole('role');
      if (!member) fail('That user is not in this server.');
      if (i.guild.ownerId !== i.user.id && role.position >= i.member.roles.highest.position) fail('You can only manage roles below your highest role.');
      if (!role.editable || role.managed) fail('I cannot manage that role. Move my role above it.');
      await member.roles[sub === 'promote' ? 'add' : 'remove'](role, `${sub} by ${i.user.tag}: ${reason}`);
      await updateStore(i.guildId, 'staff', empty, (s) => { s.changes = [...s.changes, { at: Date.now(), type: sub, user: user.id, role: role.name, by: i.user.id, reason }].slice(-500); });
      await log(`Staff ${sub}`, [`**Staff:** ${user}`, `**Role:** ${role.name}`, `**By:** ${i.user}`, `**Reason:** ${reason}`]);
      return { title: `Staff ${sub} recorded`, description: `${user}: ${role}` };
    }
    const store = await readStore(i.guildId, 'staff', empty);
    if (sub === 'warnings') return lines(`Staff warnings: ${user.tag}`, (store.warnings[user.id] || []).map((w) => `${when(w.at)} by <@${w.by}>: ${w.reason}`));
    if (sub === 'reports') return lines('Staff reports', [...store.reports].reverse().map((r) => `${when(r.at)} about <@${r.about}> from <@${r.by}>: ${r.reason}`));
    if (sub === 'changes') return lines('Promotions and demotions', [...store.changes].reverse().map((c) => `${when(c.at)} **${c.type}** <@${c.user}> (${c.role}) by <@${c.by}>: ${c.reason}`));
    const cases = await getModerationCases(i.guildId, { moderatorId: user.id, limit: 1000 });
    const byAction = cases.reduce((m, c) => ({ ...m, [c.action]: (m[c.action] || 0) + 1 }), {});
    const activity = (await getActivity(i.guildId)).users[user.id];
    return { title: `Staff stats: ${user.tag}`, color: 'info', description: [
      `**Moderation actions:** ${cases.length}`, ...Object.entries(byAction).map(([k, v]) => `• ${k}: ${v}`),
      `**Messages tracked:** ${activity?.count || 0}`,
      `**Last message:** ${activity ? `<t:${Math.floor(activity.last / 1000)}:R>` : 'none seen'}`,
      `**Staff warnings:** ${(store.warnings[user.id] || []).length}`,
    ].join('\n') };
  },
});
