import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { moderateNickname } from '../services/security/automod.js';
import { logger } from '../utils/logger.js';

export default {
  name: Events.GuildMemberUpdate,
  once: false,

  async execute(oldMember, newMember) {
    try {
      if (!newMember.guild) return;

      if (!oldMember.partial) {
        const added = newMember.roles.cache.filter((r) => !oldMember.roles.cache.has(r.id));
        const removed = oldMember.roles.cache.filter((r) => !newMember.roles.cache.has(r.id));
        if (added.size || removed.size) {
          await logEvent({
            client: newMember.client,
            guildId: newMember.guild.id,
            eventType: EVENT_TYPES.MEMBER_ROLES,
            data: {
              title: 'Roles changed',
              userId: newMember.id,
              lines: [
                `**User:** ${newMember.user} (${newMember.user.tag})`,
                ...(added.size ? [`**Added:** ${added.map(String).join(' ')}`] : []),
                ...(removed.size ? [`**Removed:** ${removed.map(String).join(' ')}`] : []),
              ],
            },
          });
        }
      }

      if (oldMember.nickname !== newMember.nickname) {
        await moderateNickname(newMember).catch((error) => logger.warn(`Name check failed: ${error.message}`));
        await logEvent({
          client: newMember.client,
          guildId: newMember.guild.id,
          eventType: EVENT_TYPES.MEMBER_NAME_CHANGE,
          data: {
            title: 'Nickname changed',
            lines: [
              `**User:** ${newMember.user.toString()} (${newMember.user.tag})`,
              `**ID:** \`${newMember.user.id}\``,
              `**Before:** ${oldMember.nickname || '*(no nickname)*'}`,
              `**After:** ${newMember.nickname || '*(no nickname)*'}`,
            ],
            thumbnail: newMember.user.displayAvatarURL({ dynamic: true }),
            userId: newMember.user.id,
          }
        });

        return;
      }

    } catch (error) {
      logger.error('Error in guildMemberUpdate event:', error);
    }
  }
};