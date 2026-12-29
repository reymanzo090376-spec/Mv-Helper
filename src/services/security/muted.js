import { updateSecurity, getSecurity } from './settings.js';
import { lockableChannels } from './common.js';

/** Finds the Muted role, creating it (and its channel denies) the first time. */
export async function mutedRole(guild) {
  const saved = (await getSecurity(guild.id)).mutedRole;
  if (saved && guild.roles.cache.has(saved)) return guild.roles.cache.get(saved);
  const role = await guild.roles.create({ name: 'Muted', permissions: [], reason: 'Mute role' });
  for (const channel of [...lockableChannels(guild), ...guild.channels.cache.filter((c) => c.isVoiceBased()).values()]) {
    await channel.permissionOverwrites.edit(role, { SendMessages: false, SendMessagesInThreads: false, AddReactions: false, Speak: false }).catch(() => {});
  }
  await updateSecurity(guild.id, (s) => { s.mutedRole = role.id; });
  return role;
}
