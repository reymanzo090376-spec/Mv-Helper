// Pure detection rules: no Discord calls, so they can be tested directly.
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };

export function normalizeText(text) {
  return String(text || '')
    .normalize('NFKD').replace(/[\u0300-\u036f\u200b-\u200f\ufeff]/g, '')
    .toLowerCase()
    .replace(/(?<=[a-z][013457@$!]*)[013457@$!](?=[013457@$!]*[a-z])/g, (c) => LEET[c]);
}

// weight 3 = acted on at any sensitivity, 2 = medium and high, 1 = high only.
const TOXIC = [
  [3, /\b(kys|kill (yo)?urself|go die|hang yourself)\b/],
  [3, /\b(nigg(er|a)s?|fagg?ots?|retards?|tranny)\b/],
  [2, /\b(fuck (you|u|off)|stfu|motherfucker|cunt|whore|slut)\b/],
  [2, /\b(you(['’]?re| are)? (so )?(trash|garbage|worthless|pathetic))\b/],
  [1, /\b(noob|idiot|stupid|moron|loser|dumbass|trash player)\b/],
];
const THRESHOLD = { low: 3, medium: 2, high: 1 };

const wordPattern = (word) => new RegExp(`(^|[^\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'u');

export function findBadLanguage(text, settings) {
  const value = normalizeText(text);
  if (settings.blockedWords.some((w) => wordPattern(normalizeText(w)).test(value))) return 'Blocked word';
  if (settings.toxicity && TOXIC.some(([weight, re]) => weight >= THRESHOLD[settings.sensitivity] && re.test(value))) return 'Toxic language';
  return null;
}

const INVITE = /(discord(app)?\.com\/invite|discord\.gg|discord\.me|dsc\.gg)\/[\w-]+/i;
const URL_RE = /https?:\/\/[^\s<>()|]+/gi;
const OFFICIAL = ['discord.com', 'discord.gg', 'discordapp.com', 'discordapp.net', 'discord.media', 'discordstatus.com', 'steamcommunity.com', 'steampowered.com'];
const matchesDomain = (host, domain) => host === domain || host.endsWith(`.${domain}`);

export function findBadLink(text, settings) {
  const content = String(text || '');
  if (settings.invites && INVITE.test(content)) return 'Server invite (advertising)';
  const urls = content.match(URL_RE) || [];
  for (const raw of urls) {
    let host;
    try { host = new URL(raw).hostname.toLowerCase().replace(/\.$/, ''); } catch { continue; }
    if (settings.blockedDomains.some((d) => matchesDomain(host, d))) return 'Blocked link';
    if (settings.allowedDomains.some((d) => matchesDomain(host, d))) continue;
    if (settings.scamLinks && !OFFICIAL.some((d) => matchesDomain(host, d))) {
      const lookalike = /d[il1]sc[o0]r?[dcl]|disc[o0]rcl|dicsord|st[e3]a?mc[o0]mm?un|steanco|nitro|free-?(skins|robux|vbucks)/.test(host);
      const bait = /free\s+(discord\s+)?(nitro|steam|skins|robux|v-?bucks)|claim your (gift|prize|reward)/i.test(content);
      if (lookalike || bait || host.startsWith('xn--') || host.includes('.xn--') || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return 'Suspected scam or phishing link';
    }
    if (settings.allLinks) return 'Links are not allowed';
  }
  return null;
}

export function countEmoji(text) {
  return (String(text).match(/<a?:\w+:\d+>|\p{Extended_Pictographic}/gu) || []).length;
}

/**
 * @param {{content:string, mentionCount:number, stickerCount:number}} message
 * @param {{content:string, at:number}[]} history this author's recent messages, the current one last
 */
export function detectViolation(message, history, settings, now = Date.now()) {
  const content = message.content || '';
  if (settings.mentions && message.mentionCount >= settings.mentionLimit) return { rule: 'mentions', reason: 'Mass mentions' };
  const link = findBadLink(content, settings);
  if (link) return { rule: 'links', reason: link };
  const language = findBadLanguage(content, settings);
  if (language) return { rule: 'language', reason: language };
  if (settings.flood && history.filter((h) => now - h.at <= settings.floodSeconds * 1000).length >= settings.floodMessages) {
    return { rule: 'flood', reason: 'Message flooding' };
  }
  const same = content.trim().toLowerCase();
  if (settings.duplicates && same && history.filter((h) => now - h.at <= 60000 && h.content === same).length > settings.duplicateLimit) {
    return { rule: 'duplicates', reason: 'Repeated messages' };
  }
  if (settings.charSpam) {
    const visible = content.replace(/https?:\/\/\S+|<[^>]+>|```[\s\S]*?```/g, '');
    const letters = visible.replace(/[^a-z]/gi, '');
    if (/([^\s\-=_*~.`#])\1{14,}/u.test(visible)) return { rule: 'charSpam', reason: 'Character spam' };
    if (letters.length >= 30 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.8) return { rule: 'charSpam', reason: 'Excessive caps' };
  }
  if (settings.emoji && (countEmoji(content) > settings.emojiLimit || (message.stickerCount > 0 && history.filter((h) => h.sticker && now - h.at <= 15000).length >= 3))) {
    return { rule: 'emoji', reason: 'Emoji or sticker spam' };
  }
  return null;
}

export function ladderStep(ladder, strikes) {
  return [...ladder].sort((a, b) => b.strikes - a.strikes).find((s) => strikes >= s.strikes) || { action: 'warn' };
}
