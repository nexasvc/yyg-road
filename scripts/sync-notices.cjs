const fs = require('node:fs');
const path = require('node:path');
const axios = require('axios');
require('dotenv').config({ quiet: true });

// Preserve empty records: the first three physical sheet rows are never notices.
function parseCsv(csv) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (ch === '"') {
      if (quoted && csv[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      row.push(field); field = '';
    } else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && csv[i + 1] === '\n') i++;
      rows.push([...row, field]); row = []; field = '';
    } else field += ch;
  }
  if (quoted) throw new Error('Invalid CSV: unclosed quote');
  if (field || row.length) rows.push([...row, field]);
  return rows;
}

const headers = ['id', 'enabled', 'start_at', 'end_at', 'title', 'content', 'allow_hide_today', 'priority', 'link_url', 'link_text'];

function parseNotices(csv) {
  const rows = parseCsv(csv.replace(/^\uFEFF/, ''));
  const columns = rows[0]?.map(value => value.trim()) || [];
  if (headers.some(key => !columns.includes(key))) throw new Error('notices header is missing required columns');
  const ids = new Set();
  return rows.slice(3).flatMap((values, index) => {
    const entry = Object.fromEntries(columns.map((key, col) => [key, (values[col] || '').trim()]));
    if (!entry.id && !entry.title && !entry.content && !entry.image_url) return [];
    if (!entry.id || ids.has(entry.id)) throw new Error(`notices row ${index + 4}: missing or duplicate ID`);
    ids.add(entry.id);
    for (const key of ['enabled', 'allow_hide_today']) {
      if (!['TRUE', 'FALSE', ''].includes(entry[key].toUpperCase())) throw new Error(`notices row ${index + 4}: invalid ${key}`);
    }
    const contentType = (entry.content_type || 'TEXT').toUpperCase();
    if (!['TEXT', 'IMAGE'].includes(contentType)) throw new Error(`notices row ${index + 4}: content_type must be TEXT or IMAGE`);
    if (contentType === 'IMAGE' && !entry.image_url) throw new Error(`notices row ${index + 4}: IMAGE requires image_url`);
    return [{ ...entry, content_type: contentType, image_url: entry.image_url || '', image_alt: entry.image_alt || '', enabled: entry.enabled.toUpperCase() === 'TRUE', allow_hide_today: entry.allow_hide_today.toUpperCase() === 'TRUE', priority: Number(entry.priority) || 0 }];
  });
}

async function syncNotices() {
  if (!process.env.SHEET_ID) throw new Error('SHEET_ID is required');
  const url = new URL(`https://docs.google.com/spreadsheets/d/${process.env.SHEET_ID}/export`);
  url.searchParams.set('format', 'csv');
  url.searchParams.set('gid', process.env.NOTICES_SHEET_GID || '162029001');
  const { data } = await axios.get(url.toString(), { timeout: 30000, responseType: 'text' });
  const notices = parseNotices(data);
  const target = path.join(__dirname, '../public/data/notices.json');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify({ lastUpdated: new Date().toISOString(), notices }, null, 2) + '\n');
  console.log(`Synced ${notices.length} notice(s), starting at sheet row 4.`);
}

if (require.main === module) syncNotices().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { parseCsv, parseNotices };
