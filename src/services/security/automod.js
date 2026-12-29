import { logger } from '../../utils/logger.js';
import { logModerationAction } from '../../utils/moderation.js';
import { getFromDb, setInDb } from '../../utils/database.js';
import { Mutex } from '../../utils/mutex.js';
import { logEvent, EVENT_TYPES } from '../loggingService.js';
import { WarningService } from '../moderation/warningService.js';
import { getSecurity } from './settings.js';
import { detectViolation, findBadLanguage, findBadLink, ladderStep } from './rules.js';
import { isStaff, panel } from './common.js';

const histories = new Map();
const lastStrike = new Map();

export async function isExempt(member, channel, settings) {
  const { users, roles, channels } = settings.whitelist;
  if (users.includes(member.id) || member.roles.cache.some((r) => roles.includes(r.id))) return true;
  if (channel && (channels.includes(channel.id) || channels.includes(channel.parentId))) return true;
  return isStaff(member, settings);
}

const strikeKey = (guildId) => `guild:${guildId}:strikes`;

export async function getStrikes(guildId, userId, days) {
  const all = (await getFromDb(strikeKey(guildId), {})) || {};
  const since = Date.now() - days * 86400000;
  return (all[userId] || []).filter((s) => s.at > since);
}

export const clearStrikes = (guildId, userId) => Mutex.runExclusive(strikeKey(guildId), async () => {
  const all = (await getFromDb(strikeKey(guildId), {})) || {};
  delete all[userId];
  await setInDb(strikeKey(guildId), all);
});

const addStrike = (guildId, userId, reason, days) => Mutex.runExclusive(strikeKey(guildId), async () => {
  const all = (await getFromDb(strikeKey(guildId), {})) || {};
  const since = Date.now() - days * 86400000;
  all[userId] = [...(all[userId] || []).filter((s) => s.at > since), { at: Date.now(), reason }].slice(-50);
  await setInDb(strikeKey(guildId), all);
  return all[userId].length;
});

export async function punish(member, reason, settings, channel) {
  const { guild, client, user } = member;
  const strikes = await addStrike(guild.id, member.id, reason, settings.automod.strikeDays);
  const step = ladderStep(settings.ladder, strikes);
  const why = `AutoMod: ${reason} (strike ${strikes})`;
  let done = 'warned';
  const notice = await panel(guild.id, { title: `AutoMod: ${reason}`, description: `Strike ${strikes} in **${guild.name}**. Action: ${step.action}${step.minutes ? ` (${step.minutes} min)` : ''}.`, color: 'warning' });
  await user.send({ embeds: [notice] }).catch(() => {});
  try {
    if (step.action === 'timeout' && member.moderatable) { await member.timeout(step.minutes * 60000, why); done = `timed out for ${step.minutes} min`; }
    else if (step.action === 'kick' && member.kickable) { await member.kick(why); done = 'kicked'; }
    else if (step.action === 'ban' && member.bannable) { await member.ban({ reason: why, deleteMessageSeconds: 3600 }); done = 'banned'; }
    else if (step.action !== 'warn') done = `warned (I lack the permission or role position to ${step.action})`;
  } catch (error) {
    logger.warn(`AutoMod ${step.action} failed for ${member.id}: ${error.message}`);
    done = `warned (${step.action} failed)`;
  }
  await WarningService.addWarning({ guildId: guild.id, userId: member.id, moderatorId: client.user.id, reason: why });
  await logModerationAction({
    client, guild,
    event: {
      action: 'User Warned', target: `${user.tag} (${user.id})`, executor: `${client.user.tag} (${client.user.id})`,
      reason: `${why}: ${done}`, metadata: { userId: user.id, moderatorId: client.user.id },
    },
  });
  if (channel?.send) {
    const msg = await channel.send({ content: `${user}`, embeds: [await panel(guild.id, { description: `**${reason}** is not allowed. You were ${done}.`, color: 'warning' })] }).catch(() => null);
    if (msg) setTimeout(() => msg.delete().catch(() => {}), 8000).unref?.();
  }
  return { strikes, done };
}

/** @returns {Promise<boolean>} true when the message was removed */
export async function moderateMessage(message, { edited = false } = {}) {
  if (!message.guild || message.author?.bot || !message.member) return false;
  const settings = await getSecurity(message.guild.id);
  if (!settings.automod.enabled || await isExempt(message.member, message.channel, settings)) return false;

  const key = `${message.guild.id}:${message.author.id}`;
  const now = Date.now();
  const history = (histories.get(key) || []).filter((h) => now - h.at <= 60000).slice(-40);
  if (!edited) history.push({ at: now, content: message.content.trim().toLowerCase(), sticker: message.stickers.size > 0, message });
  histories.set(key, history);
  if (histories.size > 5000) histories.delete(histories.keys().next().value);

  const mentionCount = message.mentions.users.size + message.mentions.roles.size + (/@(everyone|here)/.test(message.content) ? settings.automod.mentionLimit : 0);
  const current = { content: message.content, mentionCount, stickerCount: message.stickers.size };
  const violation = edited
    ? detectViolation(current, [], { ...settings.automod, flood: false, duplicates: false, emoji: false }, now)
    : detectViolation(current, history, settings.automod, now);
  if (!violation) return false;

  const spam = violation.rule === 'flood' || violation.rule === 'duplicates';
  if (spam) await Promise.all(history.map((h) => h.message.delete().catch(() => {})));
  else await message.delete().catch(() => {});
  if (spam) histories.delete(key);

  await logEvent({
    client: message.client, guildId: message.guild.id, eventType: EVENT_TYPES.AUTOMOD_ACTION,
    data: {
      title: `AutoMod: ${violation.reason}`, userId: message.author.id,
      lines: [`**User:** ${message.author} (${message.author.tag})`, `**Channel:** ${message.channel}`, `**Message:** ${message.content.slice(0, 800) || '*(no text)*'}`],
    },
  });
  // One strike per burst: the rest of a flood is deleted without climbing the ladder again.
  if (now - (lastStrike.get(key) || 0) > 5000) {
    lastStrike.set(key, now);
    await punish(message.member, violation.reason, settings, message.channel);
  }
  return true;
}

export async function moderateNickname(member) {
  if (member.user.bot) return;
  const settings = await getSecurity(member.guild.id);
  if (!settings.automod.enabled || !settings.automod.nicknames || await isExempt(member, null, settings)) return;
  const name = member.displayName;
  const reason = findBadLanguage(name, settings.automod) || findBadLink(name.includes('://') ? name : `https://${name}`, { ...settings.automod, allLinks: false }) || (/discord\.gg/i.test(name) ? 'Invite in name' : null);
  if (!reason || !member.manageable) return;
  await member.setNickname(`Member ${member.id.slice(-4)}`, `AutoMod: inappropriate name (${reason})`);
  await logEvent({
    client: member.client, guildId: member.guild.id, eventType: EVENT_TYPES.AUTOMOD_ACTION,
    data: { title: 'AutoMod: name reset', userId: member.id, lines: [`**User:** ${member.user} (${member.user.tag})`, `**Name:** ${name}`, `**Why:** ${reason}`] },
  });
}
