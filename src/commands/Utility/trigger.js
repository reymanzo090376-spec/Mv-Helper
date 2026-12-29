import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, lines, fail } from '../../services/security/commandKit.js';

import { readStore, updateStore, getActivity } from '../../services/security/automation.js';

export default command({
  name: 'trigger', description: 'Automatic replies to words or phrases', permission: P.ManageGuild,
  build: (b) => b
    .addSubcommand((s) => s.setName('add').setDescription('Add or replace a trigger')
      .addStringOption((o) => o.setName('phrase').setDescription('What members type').setRequired(true).setMinLength(2).setMaxLength(100))
      .addStringOption((o) => o.setName('response').setDescription('What I answer; {user} mentions them').setRequired(true).setMaxLength(1500))
      .addBooleanOption((o) => o.setName('exact').setDescription('Only when the whole message matches')))
    .addSubcommand((s) => s.setName('remove').setDescription('Remove a trigger').addStringOption((o) => o.setName('phrase').setDescription('Phrase').setRequired(true)))
    .addSubcommand((s) => s.setName('list').setDescription('Show triggers')),
  async run(i) {
    const sub = i.options.getSubcommand();
    const phrase = i.options.getString('phrase')?.trim().toLowerCase();
    if (sub === 'add') {
      const trigger = { phrase, response: i.options.getString('response'), exact: i.options.getBoolean('exact') ?? false };
      await updateStore(i.guildId, 'triggers', [], (all) => {
        const n = all.findIndex((t) => t.phrase === phrase);
        if (n > -1) all[n] = trigger; else if (all.length < 100) all.push(trigger); else fail('A server can have 100 triggers.');
      });
      return { title: 'Trigger saved', description: phrase };
    }
    if (sub === 'remove') {
      const found = await updateStore(i.guildId, 'triggers', [], (all) => { const n = all.findIndex((t) => t.phrase === phrase); if (n > -1) all.splice(n, 1); return n > -1; });
      if (!found) fail('No trigger with that phrase.');
      return { title: 'Trigger removed', description: phrase };
    }
    return lines('Triggers', (await readStore(i.guildId, 'triggers', [])).map((t) => `**${t.phrase}**${t.exact ? ' (exact)' : ''} → ${t.response.slice(0, 150)}`));
  },
});
