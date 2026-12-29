// Per-server security/automation settings. The field list drives /automod, /antiraid and the dashboard,
// so a setting is validated the same way wherever it is changed.
import { getFromDb, setInDb } from '../../utils/database.js';
import { Mutex } from '../../utils/mutex.js';
import { createError, ErrorTypes } from '../../utils/errorHandler.js';

const bool = (def, label) => ({ type: 'bool', def, label });
const int = (def, min, max, label) => ({ type: 'int', def, min, max, label });
const choice = (def, options, label) => ({ type: 'choice', def, options, label });
const list = (label) => ({ type: 'list', def: [], label });

export const FIELDS = {
  automod: {
    enabled: bool(false, 'Auto-moderation on'),
    flood: bool(true, 'Block message flooding'),
    floodMessages: int(6, 3, 30, 'Flood: messages'),
    floodSeconds: int(5, 2, 60, 'Flood: within seconds'),
    duplicates: bool(true, 'Block repeated messages'),
    duplicateLimit: int(4, 2, 15, 'Repeats allowed per minute before acting'),
    charSpam: bool(true, 'Block character and caps spam'),
    mentions: bool(true, 'Block mass mentions'),
    mentionLimit: int(5, 2, 50, 'Mentions that count as mass'),
    emoji: bool(true, 'Block emoji and sticker spam'),
    emojiLimit: int(12, 3, 100, 'Emoji per message'),
    invites: bool(true, 'Block server invites (ads)'),
    scamLinks: bool(true, 'Block scam and phishing links'),
    allLinks: bool(false, 'Block every link not allowed below'),
    toxicity: bool(true, 'Block toxic language'),
    sensitivity: choice('medium', ['low', 'medium', 'high'], 'Toxicity sensitivity'),
    nicknames: bool(true, 'Reset inappropriate nicknames'),
    strikeDays: int(30, 1, 365, 'Days a strike counts'),
    blockedWords: list('Blocked words and phrases'),
    allowedDomains: list('Allowed link domains'),
    blockedDomains: list('Blocked link domains'),
  },
  antiraid: {
    enabled: bool(false, 'Anti-raid and anti-nuke on'),
    joinLimit: int(10, 3, 100, 'Raid: joins'),
    joinSeconds: int(30, 5, 600, 'Raid: within seconds'),
    autoLockdown: bool(true, 'Lock the server during a raid'),
    raidAction: choice('timeout', ['none', 'timeout', 'kick'], 'What happens to raid joiners'),
    minAccountAgeDays: int(3, 0, 365, 'Suspect accounts younger than (days)'),
    altAction: choice('alert', ['none', 'alert', 'quarantine', 'kick'], 'Young account action'),
    antiBot: bool(true, 'Kick bots added by untrusted members'),
    antiNuke: bool(true, 'Stop mass deletes, bans and role changes'),
    nukeLimit: int(3, 2, 30, 'Destructive actions allowed'),
    nukeSeconds: int(30, 5, 600, 'Within seconds'),
    antiWebhook: bool(true, 'Delete webhooks made by untrusted members'),
    antiPermission: bool(true, 'Revert dangerous permission grants to roles'),
  },
};

export const DEFAULT_LADDER = [
  { strikes: 1, action: 'warn' },
  { strikes: 3, action: 'timeout', minutes: 10 },
  { strikes: 5, action: 'timeout', minutes: 1440 },
  { strikes: 7, action: 'kick' },
  { strikes: 10, action: 'ban' },
];

const key = (guildId) => `guild:${guildId}:security`;
const defaults = (fields) => Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, Array.isArray(f.def) ? [] : f.def]));

export async function getSecurity(guildId) {
  const saved = (await getFromDb(key(guildId), {})) || {};
  return {
    automod: { ...defaults(FIELDS.automod), ...saved.automod },
    antiraid: { ...defaults(FIELDS.antiraid), ...saved.antiraid },
    ladder: saved.ladder?.length ? saved.ladder : DEFAULT_LADDER,
    whitelist: { users: [], roles: [], channels: [], ...saved.whitelist },
    trusted: saved.trusted || [],
    quarantineRole: saved.quarantineRole || null,
    mutedRole: saved.mutedRole || null,
    color: saved.color || null,
    ticketAutoCloseHours: saved.ticketAutoCloseHours || 0,
    lockdown: saved.lockdown || null,
  };
}

export function updateSecurity(guildId, mutate) {
  return Mutex.runExclusive(key(guildId), async () => {
    const settings = await getSecurity(guildId);
    await mutate(settings);
    await setInDb(key(guildId), settings);
    return settings;
  });
}

export function parseValue(section, name, raw) {
  const field = Object.hasOwn(FIELDS[section] ?? {}, name) ? FIELDS[section][name] : null;
  const fail = (message) => { throw createError(message, ErrorTypes.VALIDATION, message); };
  if (!field) fail(`Unknown setting \`${name}\`.`);
  const text = String(raw ?? '').trim();
  if (field.type === 'bool') {
    if (/^(true|on|yes|1|enable|enabled)$/i.test(text)) return true;
    if (/^(false|off|no|0|disable|disabled)$/i.test(text)) return false;
    fail(`**${field.label}** takes on or off.`);
  }
  if (field.type === 'int') {
    const n = Number(text);
    if (!Number.isInteger(n) || n < field.min || n > field.max) fail(`**${field.label}** takes a whole number from ${field.min} to ${field.max}.`);
    return n;
  }
  if (field.type === 'choice') {
    if (!field.options.includes(text.toLowerCase())) fail(`**${field.label}** takes one of: ${field.options.join(', ')}.`);
    return text.toLowerCase();
  }
  return [...new Set(text.split(/[,\n]/).map((s) => s.trim().toLowerCase()).filter(Boolean))].slice(0, 500);
}
