#!/usr/bin/env node
// Copies your existing LearnHub data (the Python version's data/ folder) into D1.
//
//   npm run import:local                 -> into the local database (npm run dev)
//   npm run import:remote                -> into your Cloudflare database
//   node scripts/import-data.mjs --remote ../old-learnhub/data   (another folder)
//
// Safe to run twice: existing rows with the same id are replaced, nothing is duplicated.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { SCHEMA } from '../src/schema.js';
import { clean, cleanSynonyms, articleDerived, nowIso } from '../src/text.js';
import { imageInfo } from '../src/images.js';

const args = process.argv.slice(2);
const target = args.includes('--remote') ? '--remote' : '--local';
const dataDir = path.resolve(args.find((a) => !a.startsWith('--')) || 'data');
const DB_NAME = 'learnhub';
const SQL_CHUNK = 40_000; // keeps every SQL statement under D1's 100 KB limit

const readJson = (file, fallback) => {
  const p = path.join(dataDir, file);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : fallback;
};
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);

const sql = [...SCHEMA.map((s) => `${s.replace(/\s+/g, ' ')};`)];

// Long text is written in pieces so no single statement is too large
function insertWithLongText(table, row, longCol) {
  const value = row[longCol] || '';
  const cols = Object.keys(row);
  const first = { ...row, [longCol]: value.slice(0, SQL_CHUNK) };
  sql.push(`INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((c) => q(first[c])).join(', ')});`);
  for (let i = SQL_CHUNK; i < value.length; i += SQL_CHUNK) {
    sql.push(`UPDATE ${table} SET ${longCol} = ${longCol} || ${q(value.slice(i, i + SQL_CHUNK))} WHERE id = ${q(row.id)};`);
  }
}

// ---- vocabulary
const vocab = readJson('vocabulary.json', []);
for (const v of vocab) {
  const english = clean(v.english);
  sql.push(`INSERT OR REPLACE INTO vocab (id, english, english_lower, french, example, synonyms, source_lang, created_at, updated_at) VALUES (${[
    v.id, english, english.toLowerCase(), clean(v.french), clean(v.example || ''),
    JSON.stringify(cleanSynonyms(v.synonyms || [], english)), v.source_lang === 'fr' ? 'fr' : 'en',
    v.created_at || nowIso(), v.updated_at || v.created_at || nowIso(),
  ].map(q).join(', ')});`);
}

// ---- articles (content was already sanitised by the Python app)
const articles = readJson('articles.json', []);
for (const a of articles) {
  const title = clean(a.title);
  const content = a.content || '';
  const d = articleDerived(title, content);
  const row = { id: a.id, title, content, created_at: a.created_at || nowIso(), updated_at: a.updated_at || nowIso(), ...d };
  const search = row.search_text;
  row.search_text = '';
  insertWithLongText('articles', row, 'content');
  for (let i = 0; i < search.length; i += SQL_CHUNK) {
    sql.push(`UPDATE articles SET search_text = search_text || ${q(search.slice(i, i + SQL_CHUNK))} WHERE id = ${q(a.id)};`);
  }
}

// ---- quiz history
const history = readJson('quiz_history.json', {});
for (const [day, h] of Object.entries(history)) {
  sql.push(`INSERT OR REPLACE INTO quiz_history (day, score, total, at) VALUES (${[day, h.score, h.total, h.at || nowIso()].map(q).join(', ')});`);
}

// ---- photos
const uploadDir = path.join(dataDir, 'uploads');
let photos = 0;
if (fs.existsSync(uploadDir)) {
  for (const name of fs.readdirSync(uploadDir)) {
    if (!/^[0-9a-f]{32}\.(jpg|png)$/.test(name)) continue;
    const bytes = new Uint8Array(fs.readFileSync(path.join(uploadDir, name)));
    const info = imageInfo(bytes);
    if (!info) { console.warn(`Skipping ${name}: not a readable JPEG/PNG`); continue; }
    sql.push(`DELETE FROM upload_chunks WHERE name = ${q(name)};`);
    sql.push(`INSERT OR REPLACE INTO uploads (name, content_type, size, width, height, created_at) VALUES (${[
      name, info.type, bytes.length, info.width, info.height, nowIso()].map(q).join(', ')});`);
    const piece = SQL_CHUNK; // bytes -> 80 KB of hex per statement
    for (let i = 0, idx = 0; i < bytes.length; i += piece, idx++) {
      sql.push(`INSERT INTO upload_chunks (name, idx, data) VALUES (${q(name)}, ${idx}, X'${Buffer.from(bytes.subarray(i, i + piece)).toString('hex')}');`);
    }
    photos++;
  }
}

const out = path.resolve('.wrangler', 'import.sql');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, sql.join('\n') + '\n');

console.log(`From ${dataDir}:`);
console.log(`  ${vocab.length} expressions, ${articles.length} articles, ${Object.keys(history).length} quiz days, ${photos} photos`);
console.log(`Loading into the ${target === '--remote' ? 'Cloudflare (remote)' : 'local'} database "${DB_NAME}"…\n`);

const res = spawnSync('npx', ['wrangler', 'd1', 'execute', DB_NAME, target, '--file', out, '--yes'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
if (res.status !== 0) {
  console.error('\nImport failed. If it says the database does not exist, run `npm run deploy` first.');
  process.exit(res.status || 1);
}
console.log('\nDone. Open the app and your data is there.');
