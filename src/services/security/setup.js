import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { patchGuildConfig, getGuildConfig } from '../config/guildConfig.js';

export const LOG_CATEGORIES = ['audit', 'moderation', 'messages', 'members', 'server', 'security'];

export async function setLogChannel(client, guildId, category, channelId) {
  const { logging = {} } = await getGuildConfig(client, guildId);
  await patchGuildConfig(client, guildId, { logging: { enabled: true, channels: { ...logging.channels, [category]: channelId } } });
}

/** Private staff-only log channels, one per category. */
export async function createLogChannels(guild, modRoleId) {
  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: guild.members.me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks] },
    ...(modRoleId ? [{ id: modRoleId, allow: [PermissionFlagsBits.ViewChannel] }] : []),
  ];
  const parent = await guild.channels.create({ name: 'Bot Logs', type: ChannelType.GuildCategory, permissionOverwrites: overwrites });
  for (const category of LOG_CATEGORIES) {
    const channel = await guild.channels.create({ name: `${category}-logs`, type: ChannelType.GuildText, parent: parent.id, permissionOverwrites: overwrites });
    await setLogChannel(guild.client, guild.id, category, channel.id);
  }
}
