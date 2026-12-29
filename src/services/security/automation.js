// Activity tracking, custom triggers, scheduled jobs and staff records.
import { getFromDb, setInDb } from '../../utils/database.js';
import { Mutex } from '../../utils/mutex.js';
import { logger } from '../../utils/logger.js';
import { getTicketData } from '../../utils/database/tickets.js';
import { closeTicket } from '../ticket.js';
import { getSecurity } from './settings.js';
import { panel, lockableChannels } from './common.js';

export async function readStore(guildId, name, fallback) {
  return (await getFromDb(`guild:${guildId}:${name}`, fallback)) ?? fallback;
}

export function updateStore(guildId, name, fallback, mutate) {
  const key = `guild:${guildId}:${name}`;
  return Mutex.runExclusive(key, async () => {
    const value = (await getFromDb(key, fallback)) ?? structuredClone(fallback);
    const result = await mutate(value);
    await setInDb(key, value);
    return result;
  });
}

// Activity is buffered and written once a minute instead of on every message.
const pending = new Map();
export function recordActivity(message) {
  const guild = pending.get(message.guild.id) || new Map();
  const entry = guild.get(message.author.id) || { count: 0 };
  guild.set(message.author.id, { count: entry.count + 1, last: Date.now() });
  pending.set(message.guild.id, guild);
}

export async function flushActivity() {
  for (const [guildId, users] of pending) {
    pending.delete(guildId);
    await updateStore(guildId, 'activity', { since: Date.now(), users: {}, days: {} }, (store) => {
      const day = new Date().toISOString().slice(0, 10);
      for (const [userId, entry] of users) {
        store.users[userId] = { count: (store.users[userId]?.count || 0) + entry.count, last: entry.last };
        store.days[day] = (store.days[day] || 0) + entry.count;
      }
      for (const old of Object.keys(store.days).sort().slice(0, -30)) delete store.days[old];
    });
  }
}

export const getActivity = async (guildId) => {
  await flushActivity();
  return readStore(guildId, 'activity', { since: Date.now(), users: {}, days: {} });
};

const triggerCooldown = new Map();
export function matchTrigger(triggers, content) {
  const text = content.trim().toLowerCase();
  return triggers.find((t) => (t.exact ? text === t.phrase : text.includes(t.phrase)));
}

export async function runTriggers(message) {
  const match = matchTrigger(await readStore(message.guild.id, 'triggers', []), message.content);
  if (!match || Date.now() - (triggerCooldown.get(message.channel.id) || 0) < 3000) return;
  triggerCooldown.set(message.channel.id, Date.now());
  await message.channel.send({ content: match.response.replaceAll('{user}', `${message.author}`), allowedMentions: { users: [message.author.id] } });
}

async function runJob(guild, job) {
  const channel = guild.channels.cache.get(job.channelId);
  if (!channel) return;
  if (job.action === 'message') {
    await channel.send({ embeds: [await panel(guild.id, { title: '📢 Announcement', description: job.message })] });
    return;
  }
  if (!lockableChannels(guild).includes(channel)) return;
  await channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: job.action === 'lock' ? false : null }, { reason: 'Scheduled' });
  await channel.send({ embeds: [await panel(guild.id, { description: job.action === 'lock' ? '🔒 This channel is now locked.' : '🔓 This channel is open again.' })] });
}

export async function runSchedules(client, now = Date.now()) {
  for (const guild of client.guilds.cache.values()) {
    const due = (await readStore(guild.id, 'schedules', [])).filter((j) => j.nextAt <= now);
    for (const job of due) {
      await runJob(guild, job).catch((error) => logger.warn(`Scheduled job ${job.id} failed: ${error.message}`));
    }
    if (!due.length) continue;
    await updateStore(guild.id, 'schedules', [], (jobs) => {
      for (const { id } of due) {
        const index = jobs.findIndex((j) => j.id === id);
        if (index === -1) continue;
        const job = jobs[index];
        if (!job.repeatMinutes) { jobs.splice(index, 1); continue; }
        while (job.nextAt <= now) job.nextAt += job.repeatMinutes * 60000;
      }
    });
  }
}

export async function closeIdleTickets(client, now = Date.now()) {
  for (const guild of client.guilds.cache.values()) {
    const { ticketAutoCloseHours: hours } = await getSecurity(guild.id);
    if (!hours) continue;
    for (const channel of lockableChannels(guild)) {
      const ticket = await getTicketData(guild.id, channel.id);
      if (ticket?.status !== 'open') continue;
      const [last] = (await channel.messages.fetch({ limit: 1 }).catch(() => new Map())).values();
      const lastAt = last?.createdTimestamp ?? Date.parse(ticket.createdAt);
      if (now - lastAt < hours * 3600000) continue;
      await closeTicket(channel, guild.members.me, `No messages for ${hours} hours`).catch((error) => logger.warn(`Auto-close failed: ${error.message}`));
    }
  }
}
