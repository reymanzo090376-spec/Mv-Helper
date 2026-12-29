import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { readStore, updateStore, getActivity } from '../../services/security/automation.js';

export default command({
  name: 'schedule', description: 'Scheduled announcements and channel locking', permission: P.ManageGuild,
  build: (b) => b
    .addSubcommand((s) => s.setName('add').setDescription('Schedule a job')
      .addStringOption((o) => o.setName('action').setDescription('What to do').setRequired(true).addChoices(...[['Announcement', 'message'], ['Lock channel', 'lock'], ['Unlock channel', 'unlock']].map(([name, value]) => ({ name, value }))))
      .addChannelOption((o) => o.setName('channel').setDescription('Channel').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
      .addIntegerOption((o) => o.setName('in_minutes').setDescription('Minutes from now').setMinValue(1).setRequired(true))
      .addIntegerOption((o) => o.setName('repeat_minutes').setDescription('Repeat interval, 1440 is daily').setMinValue(5))
      .addStringOption((o) => o.setName('message').setDescription('Announcement text').setMaxLength(2000)))
    .addSubcommand((s) => s.setName('list').setDescription('Show scheduled jobs'))
    .addSubcommand((s) => s.setName('cancel').setDescription('Cancel a job').addStringOption((o) => o.setName('id').setDescription('Id from /schedule list').setRequired(true))),
  async run(i) {
    const sub = i.options.getSubcommand();
    if (sub === 'add') {
      const action = i.options.getString('action');
      const message = i.options.getString('message');
      if (action === 'message' && !message) fail('An announcement needs a message.');
      const job = { id: Date.now().toString(36), action, message, channelId: i.options.getChannel('channel').id, nextAt: Date.now() + i.options.getInteger('in_minutes') * 60000, repeatMinutes: i.options.getInteger('repeat_minutes') };
      await updateStore(i.guildId, 'schedules', [], (jobs) => { if (jobs.length >= 50) fail('A server can have 50 scheduled jobs.'); jobs.push(job); });
      return { title: 'Scheduled', description: `\`${job.id}\` runs <t:${Math.floor(job.nextAt / 1000)}:R>${job.repeatMinutes ? `, then every ${job.repeatMinutes} min` : ''}.` };
    }
    if (sub === 'cancel') {
      const id = i.options.getString('id').trim();
      const found = await updateStore(i.guildId, 'schedules', [], (jobs) => { const n = jobs.findIndex((j) => j.id === id); if (n > -1) jobs.splice(n, 1); return n > -1; });
      if (!found) fail('No job with that id.');
      return { title: 'Cancelled', description: id };
    }
    const jobs = await readStore(i.guildId, 'schedules', []);
    return lines('Scheduled jobs', jobs.map((j) => `\`${j.id}\` ${j.action} in <#${j.channelId}> <t:${Math.floor(j.nextAt / 1000)}:R>${j.repeatMinutes ? ` every ${j.repeatMinutes} min` : ''}`));
  },
});
