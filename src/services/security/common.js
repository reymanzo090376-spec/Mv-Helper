import { PermissionFlagsBits, ChannelType } from 'discord.js';
import { createEmbed } from '../../utils/embeds.js';
import { getGuildConfig } from '../config/guildConfig.js';
import { logger } from '../../utils/logger.js';
import { logEvent, EVENT_TYPES } from '../loggingService.js';
import { getSecurity } from './settings.js';

export const DANGEROUS = [
  PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageGuild, PermissionFlagsBits.ManageRoles,
  PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageWebhooks, PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.KickMembers, PermissionFlagsBits.ModerateMembers, PermissionFlagsBits.ManageMessages,
  PermissionFlagsBits.MentionEveryone,
];
export const isDangerous = (permissions) => DANGEROUS.some((p) => permissions.has(p, false));

export async function isStaff(member, settings) {
  if (!member) return false;
  if (member.id === member.guild.ownerId) return true;
  if (member.permissions.has(PermissionFlagsBits.ManageMessages) || member.permissions.has(PermissionFlagsBits.ModerateMembers)) return true;
  const { modRole } = await getGuildConfig(member.client, member.guild.id);
  return Boolean(modRole && member.roles.cache.has(modRole));
}

export async function panel(guildId, options) {
  const { color } = await getSecurity(guildId);
  return createEmbed({ timestamp: true, ...options, color: color || options.color || 'primary' });
}

/** Security alert: posted to the security log channel, or DMed to the owner when none is set. */
export async function alert(guild, title, lines) {
  try {
    const sent = await logEvent({
      client: guild.client, guildId: guild.id, eventType: EVENT_TYPES.SECURITY_ALERT,
      data: { title: `🚨 ${title}`, lines },
    });
    if (!sent) {
      const owner = await guild.fetchOwner();
      await owner.send({ embeds: [createEmbed({ title: `🚨 ${title} (${guild.name})`, description: lines.join('\n'), color: 'error' })] });
    }
  } catch (error) {
    logger.warn(`Security alert not delivered in ${guild.id}: ${error.message}`);
  }
}

export const lockableChannels = (guild) => [...guild.channels.cache.values()]
  .filter((c) => c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement);
