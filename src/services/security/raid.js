import { AuditLogEvent, PermissionsBitField } from 'discord.js';
import { logger } from '../../utils/logger.js';
import { Mutex } from '../../utils/mutex.js';
import { getSecurity, updateSecurity } from './settings.js';
import { alert, lockableChannels, isDangerous, DANGEROUS } from './common.js';

const joins = new Map();
const actions = new Map();
const raidUntil = new Map();

export function hit(map, key, windowMs, now = Date.now()) {
  const recent = [...(map.get(key) || []).filter((t) => now - t <= windowMs), now];
  map.set(key, recent);
  return recent.length;
}

/** Stops @everyone from talking in every text channel and remembers what each channel allowed before. */
export const lockdown = (guild, reason) => Mutex.runExclusive(`lockdown:${guild.id}`, async () => {
  if ((await getSecurity(guild.id)).lockdown) return { already: true, count: 0 };
  const everyone = guild.roles.everyone;
  const previous = {};
  for (const channel of lockableChannels(guild)) {
    const overwrite = channel.permissionOverwrites.cache.get(everyone.id);
    if (overwrite?.deny.has('SendMessages')) continue;
    try {
      await channel.permissionOverwrites.edit(everyone, { SendMessages: false }, { reason });
      previous[channel.id] = overwrite?.allow.has('SendMessages') ? true : null;
    } catch (error) {
      logger.warn(`Lockdown skipped #${channel.name}: ${error.message}`);
    }
  }
  await updateSecurity(guild.id, (s) => { s.lockdown = { at: Date.now(), previous }; });
  await alert(guild, 'Server locked down', [`**Reason:** ${reason}`, `**Channels locked:** ${Object.keys(previous).length}`, 'Lift it with `/lockdown end`.']);
  return { count: Object.keys(previous).length };
});

export const liftLockdown = (guild, reason) => Mutex.runExclusive(`lockdown:${guild.id}`, async () => {
  const state = (await getSecurity(guild.id)).lockdown;
  if (!state) return { active: false, count: 0 };
  let count = 0;
  for (const [id, value] of Object.entries(state.previous)) {
    const channel = guild.channels.cache.get(id);
    if (!channel) continue;
    try {
      await channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: value }, { reason });
      count += 1;
    } catch (error) {
      logger.warn(`Unlock failed for #${channel.name}: ${error.message}`);
    }
  }
  await updateSecurity(guild.id, (s) => { s.lockdown = null; });
  raidUntil.delete(guild.id);
  joins.delete(guild.id);
  return { active: true, count };
});

/** @returns {Promise<boolean>} true when the member was removed or held back */
export async function handleJoin(member) {
  const { guild, user } = member;
  const settings = await getSecurity(guild.id);
  const raid = settings.antiraid;
  if (!raid.enabled) return false;
  if (settings.trusted.includes(member.id) || settings.whitelist.users.includes(member.id)) return false;
  if (user.bot) return false; // bot adds are judged from the audit log, where the inviter is known

  const count = hit(joins, guild.id, raid.joinSeconds * 1000);
  if (count >= raid.joinLimit && !(raidUntil.get(guild.id) > Date.now())) {
    raidUntil.set(guild.id, Date.now() + 10 * 60000);
    await alert(guild, 'Raid detected', [`**Joins:** ${count} in ${raid.joinSeconds}s`, `**Joiner action:** ${raid.raidAction}`]);
    if (raid.autoLockdown) await lockdown(guild, 'Automatic raid protection');
  }
  if (raidUntil.get(guild.id) > Date.now()) {
    if (raid.raidAction === 'kick' && member.kickable) { await member.kick('Anti-raid'); return true; }
    if (raid.raidAction === 'timeout' && member.moderatable) { await member.timeout(60 * 60000, 'Anti-raid'); return true; }
  }

  const ageDays = (Date.now() - user.createdTimestamp) / 86400000;
  if (ageDays >= raid.minAccountAgeDays || raid.altAction === 'none') return false;
  await alert(guild, 'Possible alt account', [`**User:** ${user} (${user.tag})`, `**Account age:** ${ageDays.toFixed(1)} days`, `**Action:** ${raid.altAction}`]);
  if (raid.altAction === 'kick' && member.kickable) {
    await user.send(`Your account is too new to join **${guild.name}**. Try again later.`).catch(() => {});
    await member.kick('Anti-alt: account too new');
    return true;
  }
  if (raid.altAction === 'quarantine') {
    const role = guild.roles.cache.get(settings.quarantineRole);
    if (role?.editable) { await member.roles.add(role, 'Anti-alt quarantine'); return true; }
    await alert(guild, 'Quarantine failed', ['Set a quarantine role below my role with `/antiraid quarantine`.']);
  }
  return false;
}

const DESTRUCTIVE = new Set([
  AuditLogEvent.ChannelDelete, AuditLogEvent.RoleDelete, AuditLogEvent.MemberBanAdd, AuditLogEvent.MemberKick,
  AuditLogEvent.ChannelCreate, AuditLogEvent.RoleCreate, AuditLogEvent.WebhookCreate, AuditLogEvent.MemberRoleUpdate,
]);

async function neutralize(guild, userId, why) {
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) return 'no longer in the server';
  try {
    if (member.user.bot && member.kickable) { await member.kick(why); return 'bot kicked'; }
    const removable = member.roles.cache.filter((r) => r.id !== guild.id && r.editable && !r.managed);
    if (removable.size) await member.roles.remove(removable, why);
    if (member.moderatable) await member.timeout(24 * 3600000, why);
    return `removed ${removable.size} role(s)${member.moderatable ? ' and timed out' : ''}`;
  } catch (error) {
    return `could not act: ${error.message}. Move my role higher.`;
  }
}

export async function handleAuditEntry(entry, guild) {
  const settings = await getSecurity(guild.id);
  const raid = settings.antiraid;
  const actor = entry.executorId;
  if (!raid.enabled || !actor) return;
  if (actor === guild.client.user.id || actor === guild.ownerId || settings.trusted.includes(actor)) return;
  const who = [`**By:** <@${actor}> (\`${actor}\`)`];

  if (entry.action === AuditLogEvent.BotAdd && raid.antiBot) {
    const bot = await guild.members.fetch(entry.targetId).catch(() => null);
    if (bot?.kickable) await bot.kick('Anti-bot: added by an untrusted member');
    await alert(guild, 'Untrusted bot added', [...who, `**Bot:** <@${entry.targetId}>`, bot?.kickable ? 'The bot was kicked.' : 'I could not kick it.']);
    return;
  }

  if (entry.action === AuditLogEvent.WebhookCreate && raid.antiWebhook) {
    const hooks = await guild.fetchWebhooks().catch(() => null);
    const hook = hooks?.get(entry.targetId);
    if (hook) await hook.delete('Anti-webhook').catch(() => {});
    await alert(guild, 'Webhook created by untrusted member', [...who, hook ? 'The webhook was deleted.' : 'I could not delete it (need Manage Webhooks).']);
  }

  if (entry.action === AuditLogEvent.RoleUpdate && raid.antiPermission) {
    const change = entry.changes.find((c) => c.key === 'permissions');
    if (change) {
      const before = new PermissionsBitField(BigInt(change.old ?? 0));
      const after = new PermissionsBitField(BigInt(change.new ?? 0));
      const added = DANGEROUS.filter((p) => !before.has(p, false) && after.has(p, false));
      const role = guild.roles.cache.get(entry.targetId);
      if (added.length && role) {
        const reverted = role.editable && await role.setPermissions(before, 'Anti permission abuse').then(() => true, () => false);
        await alert(guild, 'Dangerous permissions granted to a role', [...who, `**Role:** ${role.name}`, `**Added:** ${new PermissionsBitField(added).toArray().join(', ')}`, reverted ? 'Change reverted.' : 'I could not revert it.']);
      }
    }
  }

  if (!raid.antiNuke || !DESTRUCTIVE.has(entry.action)) return;
  // Only role grants that hand out power count; ordinary role assignment is normal staff work.
  if (entry.action === AuditLogEvent.MemberRoleUpdate) {
    const added = entry.changes.find((c) => c.key === '$add')?.new || [];
    if (!added.some((r) => { const role = guild.roles.cache.get(r.id); return role && isDangerous(role.permissions); })) return;
  }
  const count = hit(actions, `${guild.id}:${actor}`, raid.nukeSeconds * 1000);
  if (count === raid.nukeLimit + 1) {
    const result = await neutralize(guild, actor, 'Anti-nuke: too many destructive actions');
    await alert(guild, 'Possible nuke attempt stopped', [...who, `**Actions:** ${count} in ${raid.nukeSeconds}s`, `**Response:** ${result}`]);
  }
}
