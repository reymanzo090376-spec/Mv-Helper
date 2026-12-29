// Web dashboard: password sign-in, per-server settings, statistics and punishment history.
import express from 'express';
import crypto from 'node:crypto';
import { ChannelType } from 'discord.js';
import { getSecurity, updateSecurity, FIELDS, parseValue } from '../services/security/settings.js';
import { setLogChannel, LOG_CATEGORIES } from '../services/security/setup.js';
import { isDangerous } from '../services/security/common.js';
import { getGuildConfig, updateGuildConfig } from '../services/config/guildConfig.js';
import { getWelcomeConfig, saveWelcomeConfig } from '../utils/database.js';
import { getModerationCases } from '../utils/moderation.js';
import { getGuildTicketStats } from '../utils/database/tickets.js';
import { logger } from '../utils/logger.js';

const SESSION_MS = 12 * 3600000;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const digest = (v) => crypto.createHash('sha256').update(v).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(digest(a), digest(b));

const CSS = `:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,sans-serif;background:#0f1117;color:#e6e8ee}
a{color:#8ea2ff;text-decoration:none}header{display:flex;justify-content:space-between;align-items:center;padding:14px 24px;border-bottom:1px solid #262a36}
main{max-width:1040px;margin:0 auto;padding:24px}h1{font-size:22px}h2{font-size:16px;margin:0 0 14px}nav{display:flex;flex-wrap:wrap;gap:14px;margin-bottom:20px}
section{background:#171a23;border:1px solid #262a36;border-radius:12px;padding:20px;margin-bottom:18px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px 20px}.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:18px}
.stat{background:#171a23;border:1px solid #262a36;border-radius:12px;padding:14px}.stat b{display:block;font-size:24px}
label{display:block;font-size:13px;color:#a8aec0}input:not([type=checkbox]):not([type=color]),select,textarea{width:100%;margin-top:4px;padding:8px 10px;background:#0f1117;color:#e6e8ee;border:1px solid #333848;border-radius:8px;font:inherit}
label.check{display:flex;gap:8px;align-items:center;color:#e6e8ee;font-size:14px}button{margin-top:16px;padding:9px 18px;border:0;border-radius:8px;background:#5865f2;color:#fff;font:inherit;cursor:pointer}
header button{margin:0;background:#2a2f3d}table{width:100%;border-collapse:collapse;font-size:13px}td,th{text-align:left;padding:8px;border-bottom:1px solid #262a36;vertical-align:top}
.scroll{overflow-x:auto}.note{padding:10px 14px;border-radius:8px;background:#1d3325;margin-bottom:16px}.error{background:#3a1d22}`;

const page = (title, body, session) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style>
<header><a href="/dashboard"><strong>🛡️ Bot Dashboard</strong></a>${session ? `<form method="post" action="/dashboard/logout"><input type="hidden" name="csrf" value="${session.csrf}"><button>Sign out</button></form>` : ''}</header><main>${body}</main></html>`;

const option = (value, label, selected) => `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(label)}</option>`;
const select = (name, label, items, current, empty) => `<label>${esc(label)}<select name="${name}">${empty ? option('', empty, !current) : ''}${items.map(([v, l]) => option(v, l, v === current)).join('')}</select></label>`;

function fieldInput(name, field, value) {
  if (field.type === 'bool') return `<label class="check"><input type="checkbox" name="${name}"${value ? ' checked' : ''}>${esc(field.label)}</label>`;
  if (field.type === 'int') return `<label>${esc(field.label)}<input type="number" name="${name}" min="${field.min}" max="${field.max}" value="${value}" required></label>`;
  if (field.type === 'choice') return select(name, field.label, field.options.map((o) => [o, o]), value);
  return `<label>${esc(field.label)} (one per line)<textarea name="${name}" rows="4">${esc(value.join('\n'))}</textarea></label>`;
}

export function createDashboard(client, { password = process.env.DASHBOARD_PASSWORD } = {}) {
  const router = express.Router();
  const secret = crypto.randomBytes(32);
  const attempts = new Map();
  const sign = (v) => crypto.createHmac('sha256', secret).update(v).digest('hex');

  router.use(express.urlencoded({ extended: false, limit: '64kb' }));
  router.use((req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" });
    if (!password || password.length < 8) {
      return res.status(503).send(page('Dashboard off', '<section><h2>The dashboard is off</h2><p>Set the <code>DASHBOARD_PASSWORD</code> variable (at least 8 characters) and restart the bot.</p></section>'));
    }
    const cookie = /(?:^|;\s*)dash=(\d+)\.([a-f0-9]{64})/.exec(req.headers.cookie || '');
    if (cookie && Number(cookie[1]) > Date.now() && safeEqual(cookie[2], sign(cookie[1]))) req.session = { csrf: sign(`csrf:${cookie[1]}`) };
    next();
  });

  const cookie = (req, value, maxAge) => `dash=${value}; Path=/dashboard; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${req.secure ? '; Secure' : ''}`;
  const login = (res, error) => res.status(error ? 401 : 200).send(page('Sign in', `${error ? `<div class="note error">${error}</div>` : ''}<section style="max-width:360px;margin:60px auto"><h2>Sign in</h2><form method="post" action="/dashboard/login"><label>Dashboard password<input type="password" name="password" required autofocus></label><button>Sign in</button></form></section>`));

  router.post('/login', (req, res) => {
    const recent = (attempts.get(req.ip) || []).filter((t) => Date.now() - t < 15 * 60000);
    if (recent.length >= 8) return res.status(429).send(page('Slow down', '<section>Too many attempts. Try again in 15 minutes.</section>'));
    if (!safeEqual(String(req.body?.password || ''), password)) {
      attempts.set(req.ip, [...recent, Date.now()]);
      return login(res, 'Wrong password.');
    }
    const expires = String(Date.now() + SESSION_MS);
    res.set('Set-Cookie', cookie(req, `${expires}.${sign(expires)}`, SESSION_MS / 1000));
    res.redirect(303, '/dashboard');
  });

  router.use((req, res, next) => {
    if (!req.session) return login(res);
    if (req.method === 'POST' && !safeEqual(String(req.body?.csrf || ''), req.session.csrf)) return res.status(403).send('Form expired. Reload the page.');
    next();
  });

  router.post('/logout', (req, res) => {
    res.set('Set-Cookie', cookie(req, '', 0));
    res.redirect(303, '/dashboard');
  });

  router.get('/', (req, res) => {
    const guilds = [...client.guilds.cache.values()];
    res.send(page('Servers', `<h1>Your servers</h1>${guilds.map((g) => `<section><a href="/dashboard/${g.id}"><h2>${esc(g.name)}</h2></a>${g.memberCount} members</section>`).join('') || '<section>The bot is not in any server yet.</section>'}`, req.session));
  });

  const withGuild = (handler) => async (req, res) => {
    const guild = client.guilds.cache.get(req.params.guild);
    if (!guild) return res.status(404).send(page('Not found', '<section>Unknown server.</section>', req.session));
    try {
      await handler(req, res, guild);
    } catch (error) {
      logger.warn(`Dashboard: ${error.message}`);
      res.status(400).send(page('Not saved', `<div class="note error">${esc(error.userMessage || 'Something went wrong.')}</div><a href="/dashboard/${guild.id}">Back</a>`, req.session));
    }
  };

  router.get('/:guild', withGuild(async (req, res, guild) => {
    const [settings, config, welcome, cases, tickets] = await Promise.all([
      getSecurity(guild.id), getGuildConfig(client, guild.id), getWelcomeConfig(client, guild.id),
      getModerationCases(guild.id, { limit: 1000 }), getGuildTicketStats(guild.id),
    ]);
    const user = /^\d{5,25}$/.test(String(req.query.user || '').trim()) ? req.query.user.trim() : '';
    const history = (user ? cases.filter((c) => c.targetUserId === user) : cases).slice(0, 50);
    const channels = [...guild.channels.cache.values()].filter((c) => c.type === ChannelType.GuildText).map((c) => [c.id, `#${c.name}`]);
    const roles = [...guild.roles.cache.values()].filter((r) => r.id !== guild.id && !r.managed).sort((a, b) => b.position - a.position);
    const safeRoles = roles.filter((r) => !isDangerous(r.permissions));
    const week = cases.filter((c) => Date.parse(c.createdAt) > Date.now() - 7 * 86400000).length;
    const form = (id, title, inner) => `<section id="${id}"><h2>${title}</h2><form method="post" action="/dashboard/${guild.id}/${id}"><input type="hidden" name="csrf" value="${req.session.csrf}">${inner}<button>Save</button></form></section>`;
    const fields = (section) => `<div class="grid">${Object.entries(FIELDS[section]).map(([n, f]) => fieldInput(n, f, settings[section][n])).join('')}</div>`;

    res.send(page(guild.name, `<h1>${esc(guild.name)}</h1>
${req.query.saved ? '<div class="note">Saved.</div>' : ''}
<nav><a href="#history">History</a><a href="#automod">Auto-moderation</a><a href="#ladder">Punishments</a><a href="#antiraid">Anti-raid</a><a href="#logs">Logs and permissions</a><a href="#welcome">Welcome and embeds</a></nav>
<div class="stats">${[['Members', guild.memberCount], ['Actions, 7 days', week], ['Actions recorded', cases.length], ['Open tickets', tickets.openCount], ['Lockdown', settings.lockdown ? 'Active' : 'No']].map(([k, v]) => `<div class="stat">${k}<b>${esc(v)}</b></div>`).join('')}</div>
<section id="history"><h2>Punishment history</h2><form method="get"><label>Filter by user ID<input name="user" value="${esc(user)}" inputmode="numeric"></label><button>Search</button></form>
<div class="scroll"><table><tr><th>Case</th><th>When</th><th>Action</th><th>Target</th><th>Moderator</th><th>Reason</th></tr>${history.map((c) => `<tr><td>${esc(c.caseId)}</td><td>${esc(c.createdAt?.slice(0, 16).replace('T', ' '))}</td><td>${esc(c.action)}</td><td>${esc(c.target)}</td><td>${esc(c.executor)}</td><td>${esc(c.reason)}</td></tr>`).join('') || '<tr><td colspan="6">No actions recorded.</td></tr>'}</table></div></section>
${form('automod', 'Auto-moderation', fields('automod'))}
${form('ladder', 'Punishment levels', `<label>One per line: strikes action minutes (action is warn, timeout, kick or ban)<textarea name="ladder" rows="6">${esc(settings.ladder.map((l) => `${l.strikes} ${l.action}${l.minutes ? ` ${l.minutes}` : ''}`).join('\n'))}</textarea></label>`)}
${form('antiraid', 'Anti-raid and anti-nuke', fields('antiraid'))}
${form('logs', 'Logs and permissions', `<div class="grid">${LOG_CATEGORIES.map((c) => select(`log_${c}`, `${c} log`, channels, config.logging?.channels?.[c], c === 'audit' ? 'Off' : 'Same as audit')).join('')}${select('modRole', 'Moderator role', roles.map((r) => [r.id, r.name]), config.modRole, 'None')}</div>`)}
${form('welcome', 'Welcome and embeds', `<div class="grid"><label class="check"><input type="checkbox" name="enabled"${welcome.enabled ? ' checked' : ''}>Welcome new members</label>${select('channelId', 'Welcome channel', channels, welcome.channelId, 'None')}${select('autoRole', 'Role for new members', safeRoles.map((r) => [r.id, r.name]), welcome.roleIds?.[0], 'None')}<label>Welcome message ({user}, {server})<textarea name="welcomeMessage" rows="3">${esc(welcome.welcomeMessage)}</textarea></label><label>Welcome title<input name="title" value="${esc(welcome.welcomeEmbed?.title)}" maxlength="200"></label><label>Welcome color (#RRGGBB)<input name="welcomeColor" value="${esc(typeof welcome.welcomeEmbed?.color === 'string' ? welcome.welcomeEmbed.color : '')}"></label><label>Bot panel color (#RRGGBB)<input name="color" value="${esc(settings.color)}"></label></div>`)}`, req.session));
  }));

  const hex = (value) => {
    const text = String(value || '').trim();
    if (text && !/^#[0-9a-f]{6}$/i.test(text)) throw Object.assign(new Error('bad color'), { userMessage: 'Colors look like #5865F2.' });
    return text || null;
  };
  const pick = (value, allowed) => (allowed.has(value) ? value : null);

  const savers = {
    async automod(body, guild, section = 'automod') {
      const values = Object.fromEntries(Object.entries(FIELDS[section]).map(([name, f]) => [name, parseValue(section, name, f.type === 'bool' ? (body[name] ? 'on' : 'off') : body[name])]));
      await updateSecurity(guild.id, (s) => { Object.assign(s[section], values); });
    },
    antiraid: (body, guild) => savers.automod(body, guild, 'antiraid'),
    async ladder(body, guild) {
      const ladder = String(body.ladder || '').split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
        const [, strikes, action, minutes] = /^(\d{1,2})\s+(warn|timeout|kick|ban)(?:\s+(\d{1,5}))?$/i.exec(line) || [];
        if (!strikes || Number(strikes) < 1) throw Object.assign(new Error('bad ladder'), { userMessage: `Cannot read "${line}". Write it like: 3 timeout 10` });
        return { strikes: Number(strikes), action: action.toLowerCase(), ...(action.toLowerCase() === 'timeout' ? { minutes: Math.min(Number(minutes) || 10, 40320) } : {}) };
      });
      await updateSecurity(guild.id, (s) => { s.ladder = ladder.sort((a, b) => a.strikes - b.strikes); });
    },
    async logs(body, guild) {
      const channels = new Set(guild.channels.cache.filter((c) => c.type === ChannelType.GuildText).map((c) => c.id));
      for (const category of LOG_CATEGORIES) await setLogChannel(client, guild.id, category, pick(body[`log_${category}`], channels));
      await updateGuildConfig(client, guild.id, { modRole: pick(body.modRole, new Set(guild.roles.cache.filter((r) => r.id !== guild.id && !r.managed).map((r) => r.id))) });
    },
    async welcome(body, guild) {
      const channelId = pick(body.channelId, new Set(guild.channels.cache.map((c) => c.id)));
      const role = pick(body.autoRole, new Set(guild.roles.cache.filter((r) => r.id !== guild.id && !r.managed && !isDangerous(r.permissions)).map((r) => r.id)));
      const color = hex(body.welcomeColor);
      const panelColor = hex(body.color);
      const { welcomeEmbed = {} } = await getWelcomeConfig(client, guild.id);
      await saveWelcomeConfig(client, guild.id, {
        enabled: Boolean(body.enabled && channelId), channelId, roleIds: role ? [role] : [],
        welcomeMessage: String(body.welcomeMessage || '').slice(0, 1500),
        welcomeEmbed: { ...welcomeEmbed, title: String(body.title || '').slice(0, 200) || undefined, color: color || undefined },
      });
      await updateSecurity(guild.id, (s) => { s.color = panelColor; });
    },
  };

  router.post('/:guild/:section', withGuild(async (req, res, guild) => {
    if (!Object.hasOwn(savers, req.params.section)) return res.status(404).send('Unknown section');
    await savers[req.params.section](req.body, guild);
    logger.info(`Dashboard saved ${req.params.section} for guild ${guild.id}`);
    res.redirect(303, `/dashboard/${guild.id}?saved=1#${req.params.section}`);
  }));

  return router;
}
