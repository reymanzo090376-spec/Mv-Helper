import { Events } from 'discord.js';
import { handleAuditEntry } from '../services/security/raid.js';

export default {
  name: Events.GuildAuditLogEntryCreate,
  execute: (entry, guild) => handleAuditEntry(entry, guild),
};
