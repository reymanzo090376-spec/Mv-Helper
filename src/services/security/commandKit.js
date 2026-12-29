import { SlashCommandBuilder, MessageFlags, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { createError, ErrorTypes } from '../../utils/errorHandler.js';
import { panel } from './common.js';

export const fail = (message, type = ErrorTypes.VALIDATION) => { throw createError(message, type, message); };

/** A per-server slash command that replies privately with embeds. `run` returns {title, description} or a list of lines. */
export function command({ name, description, permission, build = (b) => b, run }) {
  const data = build(new SlashCommandBuilder().setName(name).setDescription(description));
  if (permission) data.setDefaultMemberPermissions(permission);
  data.setDMPermission(false);
  return {
    data,
    guildScoped: true,
    async execute(interaction, config, client) {
      if (!interaction.guild) fail('Use this command in a server.');
      if (!(await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral }))) return;
      const result = await run(interaction, client);
      if (!result) return;
      if (result.pages) return paginate(interaction, result.title, result.pages);
      const embed = await panel(interaction.guildId, { color: 'success', ...result });
      await InteractionHelper.safeEditReply(interaction, { embeds: [embed], allowedMentions: { parse: [] } });
    },
  };
}

export const lines = (title, rows, empty = 'Nothing to show yet.') => ({
  title,
  pages: Array.from({ length: Math.max(1, Math.ceil(rows.length / 10)) }, (_, i) => rows.slice(i * 10, i * 10 + 10).join('\n') || empty),
});

async function paginate(interaction, title, pages) {
  let page = 0;
  const render = async () => ({
    embeds: [await panel(interaction.guildId, { title, description: pages[page].slice(0, 4000), footer: { text: `Page ${page + 1} of ${pages.length}` } })],
    components: pages.length > 1 ? [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('pgprev').setLabel('Previous').setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
      new ButtonBuilder().setCustomId('pgnext').setLabel('Next').setStyle(ButtonStyle.Secondary).setDisabled(page === pages.length - 1),
    )] : [],
    allowedMentions: { parse: [] },
  });
  await InteractionHelper.safeEditReply(interaction, await render());
  if (pages.length < 2) return;
  const reply = await interaction.fetchReply();
  const collector = reply.createMessageComponentCollector({ time: 180000 });
  collector.on('collect', async (button) => {
    page += button.customId === 'pgnext' ? 1 : -1;
    await button.update(await render()).catch(() => {});
  });
}
