import test from 'node:test';
import assert from 'node:assert/strict';
import { detectViolation, findBadLanguage, findBadLink, ladderStep } from '../src/services/security/rules.js';
import { FIELDS, DEFAULT_LADDER, parseValue } from '../src/services/security/settings.js';

const s = Object.fromEntries(Object.entries(FIELDS.automod).map(([k, f]) => [k, Array.isArray(f.def) ? [] : f.def]));
const msg = (content, extra = {}) => ({ content, mentionCount: 0, stickerCount: 0, ...extra });
const rule = (content, extra, history = []) => detectViolation(msg(content, extra), history, s)?.rule ?? null;

test('normal chat is left alone', () => {
  for (const text of ['gg wp, rematch at 8?', 'https://discord.com/channels/1/2/3', 'https://youtube.com/watch?v=x', 'WOW NICE', 'skill issue lol', '------------------------']) {
    assert.equal(rule(text), null, text);
  }
});
test('spam rules', () => {
  assert.equal(rule('a'.repeat(30)), 'charSpam');
  assert.equal(rule('THIS IS ALL SHOUTING IN CAPITALS RIGHT NOW PLEASE'), 'charSpam');
  assert.equal(rule('hi', { mentionCount: 5 }), 'mentions');
  assert.equal(rule('🔥'.repeat(13)), 'emoji');
  const now = Date.now();
  assert.equal(rule('x', {}, Array.from({ length: 6 }, (_, i) => ({ at: now, content: `m${i}` }))), 'flood');
  assert.equal(rule('same', {}, Array.from({ length: 5 }, () => ({ at: now - 20000, content: 'same' }))), 'duplicates');
});
test('links', () => {
  assert.match(findBadLink('join discord.gg/abc', s), /invite/);
  assert.match(findBadLink('https://dlscord-nitro.com/gift', s), /scam/);
  assert.match(findBadLink('free nitro https://example.ru/x', s), /scam/);
  assert.equal(findBadLink('https://discord.com/nitro', s), null);
  assert.equal(findBadLink('https://ok.gg/a', { ...s, allLinks: true, allowedDomains: ['ok.gg'] }), null);
  assert.ok(findBadLink('https://evilok.gg/a', { ...s, allLinks: true, allowedDomains: ['ok.gg'] }));
});
test('language follows sensitivity and custom words', () => {
  assert.ok(findBadLanguage('k y s', s) === null && findBadLanguage('kys', { ...s, sensitivity: 'low' }));
  assert.equal(findBadLanguage('you noob', s), null);
  assert.ok(findBadLanguage('you n00b', { ...s, sensitivity: 'high' }));
  assert.ok(findBadLanguage('buy b0ost now', { ...s, blockedWords: ['boost'] }));
  assert.equal(findBadLanguage('classic assassin', { ...s, blockedWords: ['ass'] }), null);
});
test('escalation ladder and validation', () => {
  assert.deepEqual([1, 2, 3, 6, 7, 99].map((n) => ladderStep(DEFAULT_LADDER, n).action), ['warn', 'warn', 'timeout', 'timeout', 'kick', 'ban']);
  assert.equal(parseValue('automod', 'floodMessages', '8'), 8);
  assert.throws(() => parseValue('automod', 'floodMessages', '999'));
  assert.throws(() => parseValue('automod', '__proto__', 'x'));
});
