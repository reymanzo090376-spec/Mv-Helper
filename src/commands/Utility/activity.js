import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { readStore, updateStore, getActivity } from '../../services/security/automation.js';

import { getStrikes } from '../../services/security/automod.js';
import { getSecurity } from '../../services/security/settings.js';

const rel = (ms) => `<t:${Math.floor(ms / 1000)}:R>`;

export default command({
  name: 'activity', description: 'Member activity and server reports', permission: P.ModerateMembers,
  build: (b) => b
    .addSubcommand((s) => s.setName('member').setDescription('Account age, activity and strikes').addUserOption((o) => o.setName('user').setDescription('User').setRequired(true)))
    .addSubcommand((s) => s.setName('inactive').setDescription('Members with no messages lately').addIntegerOption((o) => o.setName('days').setDescription('Default 30').setMinValue(1).setMaxValue(365)))
    .addSubcommand((s) => s.setName('report').setDescription('Server activity summary')),
  async run(i) {
    const sub = i.options.getSubcommand();
    const activity = await getActivity(i.guildId);
    if (sub === 'member') {
      const user = i.options.getUser('user');
      const member = i.options.getMember('user');
      const seen = activity.users[user.id];
      const { automod } = await getSecurity(i.guildId);
      return { title: user.tag, color: 'info', description: [
        `**Account created:** ${rel(user.createdTimestamp)} (${Math.floor((Date.now() - user.createdTimestamp) / 86400000)} days)`,
        `**Joined:** ${member?.joinedTimestamp ? rel(member.joinedTimestamp) : 'not in server'}`,
        `**Messages tracked:** ${seen?.count || 0}`, `**Last message:** ${seen ? rel(seen.last) : 'none seen'}`,
        `**AutoMod strikes:** ${(await getStrikes(i.guildId, user.id, automod.strikeDays)).length}`,
      ].join('\n') };
    }
    const members = await i.guild.members.fetch();
    if (sub === 'inactive') {
      const days = i.options.getInteger('days') || 30;
      const cutoff = Date.now() - days * 86400000;
      if (activity.since > cutoff) fail(`I have only been tracking activity since ${rel(activity.since)}, so I cannot tell who has been quiet for ${days} days. Try fewer days.`);
      const idle = members.filter((m) => !m.user.bot && m.joinedTimestamp < cutoff && !(activity.users[m.id]?.last > cutoff));
      return lines(`Inactive for ${days} days (${idle.size})`, idle.map((m) => `${m} (${m.user.tag})`));
    }
    const top = Object.entries(activity.users).sort((a, b) => b[1].count - a[1].count).slice(0, 10);
    const week = Object.entries(activity.days).sort().slice(-7);
    return { title: 'Server activity', color: 'info', description: [
      `**Members:** ${i.guild.memberCount}`, `**Joined in 7 days:** ${members.filter((m) => m.joinedTimestamp > Date.now() - 7 * 86400000).size}`,
      `**Tracking since:** ${rel(activity.since)}`,
      '**Messages per day:**', ...week.map(([day, n]) => `${day}: ${n}`),
      '**Most active:**', ...top.map(([id, e], n) => `${n + 1}. <@${id}>: ${e.count}`),
    ].join('\n') };
  },
});
