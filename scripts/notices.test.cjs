const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { parseNotices } = require('./sync-notices.cjs');
const compiled = ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname, '../src/lib/notices.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
}).outputText;
const lib = { exports: {} };
new Function('exports', compiled)(lib.exports);
const { noticeTime, koreanDate, activeNotice, safeNoticeLink, noticeImageUrl } = lib.exports;
const header = 'id,enabled,start_at,end_at,title,content,allow_hide_today,priority,link_url,link_text';
const entry = 'real,TRUE,2026-12-20 09:00,2026-12-31 23:59,Title,"Line one, quoted\nLine two",TRUE,10,,';

test('reads row four onward and preserves empty rows and quoted multiline content', () => {
  const rows = parseNotices(`${header}\n\nsample,TRUE,,,,,,,\n${entry}`);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'real');
  assert.equal(rows[0].content, 'Line one, quoted\nLine two');
  assert.equal(rows[0].enabled, true);
});
test('rejects duplicate IDs and non-sheet responses before overwriting data', () => {
  assert.throws(() => parseNotices('<html>Sign in</html>'));
  assert.throws(() => parseNotices(`${header}\n\n\n${entry}\n${entry}`));
});
const notice = { id:'one', enabled:true, start_at:'2026-12-20 09:00', end_at:'2026-12-31 23:59', title:'Title', content:'Body', priority:10 };
test('uses Korean time, rejects invalid dates and includes final minute', () => {
  assert.equal(noticeTime(notice.start_at), Date.parse('2026-12-20T00:00:00Z'));
  assert.ok(Number.isNaN(noticeTime('2026-02-30 09:00')));
  assert.ok(Number.isNaN(noticeTime('2026-12-20 24:01')));
  assert.equal(activeNotice([notice], Date.parse('2026-12-31T14:59:59Z'), () => false)?.id, 'one');
  assert.equal(activeNotice([notice], Date.parse('2026-12-31T15:00:00Z'), () => false), undefined);
  assert.equal(activeNotice([notice], Date.parse('2026-12-19T23:59:59Z'), () => false), undefined);
});
test('prioritizes active notices and respects hidden IDs and disabled entries', () => {
  const now = Date.parse('2026-12-21T00:00:00Z');
  const high = { ...notice, id:'two', priority:20 };
  assert.equal(activeNotice([notice, high], now, () => false).id, 'two');
  assert.equal(activeNotice([notice, high], now, id => id === 'two').id, 'one');
  assert.equal(activeNotice([{ ...notice, enabled:false }], now, () => false), undefined);
});
test('today suppression expires at Korean midnight and links exclude script schemes', () => {
  assert.equal(koreanDate(Date.parse('2026-12-20T14:59:59Z')), '2026-12-20');
  assert.equal(koreanDate(Date.parse('2026-12-20T15:00:00Z')), '2026-12-21');
  assert.equal(safeNoticeLink('javascript:alert(1)'), null);
  assert.equal(safeNoticeLink('https://example.com/notice'), 'https://example.com/notice');
});

test('image notices work without a text body and resolve images under the deployment base', () => {
  const image = { ...notice, content:'', content_type:'IMAGE', image_url:'공지.webp' };
  assert.equal(activeNotice([image], Date.parse('2026-12-21T00:00:00Z'), () => false)?.id, 'one');
  assert.equal(noticeImageUrl('공지.webp', '/yyg-road/'), '/yyg-road/assets/notices/%EA%B3%B5%EC%A7%80.webp');
  assert.equal(noticeImageUrl('assets/notices/notice.webp', '/yyg-road/'), '/yyg-road/assets/notices/notice.webp');
  for (const bad of ['../notice.webp', 'javascript:alert(1)', '//other.test/image.png', 'data:image/png;base64,abc']) assert.equal(noticeImageUrl(bad, '/'), null);
  assert.equal(activeNotice([{ ...image, image_url:'' }], Date.parse('2026-12-21T00:00:00Z'), () => false), undefined);
});

test('sync keeps old text sheets compatible and validates image configuration', () => {
  assert.equal(parseNotices(`${header}\n\n\n${entry}`)[0].content_type, 'TEXT');
  const imageHeader = `${header},content_type,image_url,image_alt`;
  const imageEntry = `${entry},IMAGE,notice.webp,Image description`;
  assert.equal(parseNotices(`${imageHeader}\n\n\n${imageEntry}`)[0].image_url, 'notice.webp');
  assert.throws(() => parseNotices(`${imageHeader}\n\n\n${entry},IMAGE,,`));
  assert.throws(() => parseNotices(`${imageHeader}\n\n\n${entry},INVALID,,`));
});
