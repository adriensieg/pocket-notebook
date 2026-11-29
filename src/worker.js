// LearnHub — Cloudflare Worker. Port of main.py (FastAPI) to JavaScript.
// Static files in public/ are served by Cloudflare directly; this Worker only
// handles /api/* and /uploads/* (see "run_worker_first" in wrangler.jsonc).

import { ensureSchema } from './schema.js';
import { HttpError, json, noContent, readJson, str } from './http.js';
import { clean, cleanSynonyms, nowIso, newId, articleDerived } from './text.js';
import { sanitizeHtml } from './sanitize.js';
import { imageInfo } from './images.js';
import { callGemini, TRANSLATE_PROMPT, TRANSLATE_SCHEMA } from './gemini.js';
import { buildQuiz, today, streak } from './quiz.js';

const COOKIE = 'lh_session';
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const CHUNK_BYTES = 1_000_000; // D1 values are limited to 2 MB
const MAX_ARTICLE_BYTES = 900_000; // keeps an article row under D1's 2 MB row limit

// --------------------------------------------------------------------------- auth
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function sessionToken(env) {
  // Same scheme as main.py: SECRET = APP_SECRET or sha256("learnhub:" + APP_PASSWORD); token = HMAC(SECRET, "ok")
  const secret = env.APP_SECRET || hex(await crypto.subtle.digest('SHA-256', enc.encode(`learnhub:${env.APP_PASSWORD}`)));
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode('ok')));
}

async function safeEqual(a, b) {
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s))));
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ v[i];
  return diff === 0;
}

function getCookie(request, name) {
  for (const part of (request.headers.get('Cookie') || '').split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return rest.join('=');
  }
  return '';
}

async function validSession(request, env) {
  if (!env.APP_PASSWORD) return true;
  const token = getCookie(request, COOKIE);
  return Boolean(token) && safeEqual(token, await sessionToken(env));
}

// --------------------------------------------------------------------------- vocabulary
const vocabFromRow = (r) => ({
  id: r.id, english: r.english, french: r.french, example: r.example,
  synonyms: JSON.parse(r.synonyms || '[]'), source_lang: r.source_lang,
  created_at: r.created_at, updated_at: r.updated_at,
});

function vocabInput(body) {
  const english = clean(str(body, 'english', { min: 1, max: 300 }));
  const french = clean(str(body, 'french', { min: 1, max: 300 }));
  if (!english || !french) throw new HttpError(422, 'English and French are required');
  const example = clean(str(body, 'example', { max: 1000, def: '' }));
  const synonyms = body.synonyms ?? [];
  if (!Array.isArray(synonyms) || synonyms.length > 10) throw new HttpError(422, 'synonyms: at most 10 items');
  const source_lang = body.source_lang ?? 'en';
  if (!['en', 'fr'].includes(source_lang)) throw new HttpError(422, "source_lang: must be 'en' or 'fr'");
  return { english, french, example, synonyms: cleanSynonyms(synonyms, english), source_lang };
}

async function getVocab(db, id) {
  const row = await db.prepare('SELECT * FROM vocab WHERE id = ?').bind(id).first();
  if (!row) throw new HttpError(404, 'Not found');
  return row;
}

// --------------------------------------------------------------------------- articles
const articleSummary = (r) => ({
  id: r.id, title: r.title, excerpt: r.excerpt, minutes: r.minutes,
  has_code: Boolean(r.has_code), has_images: Boolean(r.has_images),
  created_at: r.created_at, updated_at: r.updated_at,
});
const articleFull = (r) => ({ id: r.id, title: r.title, content: r.content, created_at: r.created_at, updated_at: r.updated_at });

async function articleInput(body) {
  const title = clean(str(body, 'title', { min: 1, max: 200 }));
  if (!title) throw new HttpError(422, 'title: can\'t be empty');
  const content = await sanitizeHtml(str(body, 'content', { max: 2_000_000, def: '' }));
  if (enc.encode(content).length > MAX_ARTICLE_BYTES) {
    throw new HttpError(413, 'This article is too long to save (about 900 KB of text). Split it into two articles.');
  }
  return { title, content, ...articleDerived(title, content) };
}

const ARTICLE_COLS = ['title', 'title_lower', 'content', 'search_text', 'excerpt', 'minutes', 'has_code', 'has_images'];

// --------------------------------------------------------------------------- uploads
async function saveUpload(db, request) {
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > MAX_UPLOAD_BYTES + 100_000) throw new HttpError(413, 'Image is larger than 15 MB');
  let file;
  try {
    file = (await request.formData()).get('file');
  } catch {
    throw new HttpError(422, 'file: field required');
  }
  if (!file || typeof file === 'string') throw new HttpError(422, 'file: field required');
  if (file.size > MAX_UPLOAD_BYTES) throw new HttpError(413, 'Image is larger than 15 MB');

  const bytes = new Uint8Array(await file.arrayBuffer());
  const info = imageInfo(bytes);
  if (!info || !info.width || !info.height) {
    throw new HttpError(400, "This file isn't an image the server can read (JPEG, PNG, WebP, GIF).");
  }
  const name = `${crypto.randomUUID().replace(/-/g, '')}.${info.ext}`;
  const stmts = [
    db.prepare('INSERT INTO uploads (name, content_type, size, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(name, info.type, bytes.length, info.width, info.height, nowIso()),
  ];
  for (let i = 0, idx = 0; i < bytes.length; i += CHUNK_BYTES, idx++) {
    stmts.push(db.prepare('INSERT INTO upload_chunks (name, idx, data) VALUES (?, ?, ?)').bind(name, idx, bytes.slice(i, i + CHUNK_BYTES)));
  }
  await db.batch(stmts); // one transaction: all chunks or nothing
  return json({ url: `/uploads/${name}`, width: info.width, height: info.height }, 201);
}

async function serveUpload(db, name) {
  if (!/^[0-9a-f]{32}\.(jpg|png)$/.test(name)) throw new HttpError(404, 'Not Found');
  const meta = await db.prepare('SELECT content_type, size FROM uploads WHERE name = ?').bind(name).first();
  if (!meta) throw new HttpError(404, 'Not Found');
  const { results } = await db.prepare('SELECT data FROM upload_chunks WHERE name = ? ORDER BY idx').bind(name).all();
  const out = new Uint8Array(meta.size);
  let offset = 0;
  for (const r of results) {
    const chunk = new Uint8Array(r.data);
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return new Response(out, {
    headers: { 'Content-Type': meta.content_type, 'Cache-Control': 'private, max-age=31536000, immutable' },
  });
}

// --------------------------------------------------------------------------- router
async function route(request, env, url) {
  const { pathname } = url;
  const method = request.method;
  const db = env.DB;

  // Public endpoints
  if (pathname === '/api/session' && method === 'GET') {
    return json({
      authenticated: await validSession(request, env),
      password_required: Boolean(env.APP_PASSWORD),
      gemini_configured: Boolean(env.GEMINI_API_KEY),
    });
  }
  if (pathname === '/api/login' && method === 'POST') {
    const body = await readJson(request);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!env.APP_PASSWORD || !(await safeEqual(password, env.APP_PASSWORD))) {
      await new Promise((r) => setTimeout(r, 500)); // slows down password guessing
      throw new HttpError(401, 'Wrong password');
    }
    const secure = url.protocol === 'https:' ? '; Secure' : '';
    return json({ ok: true }, 200, {
      'Set-Cookie': `${COOKIE}=${await sessionToken(env)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 180}${secure}`,
    });
  }

  // Everything else under /api and /uploads needs a session (like auth_guard)
  if (!(await validSession(request, env))) throw new HttpError(401, 'Sign in required');
  if (!db) throw new HttpError(500, 'The D1 database binding "DB" is missing in wrangler.jsonc');
  await ensureSchema(db);

  let m;

  // ---- vocabulary
  if (pathname === '/api/vocab' && method === 'GET') {
    const { results } = await db.prepare('SELECT * FROM vocab ORDER BY english_lower').all();
    return json(results.map(vocabFromRow));
  }
  if (pathname === '/api/vocab' && method === 'POST') {
    const v = vocabInput(await readJson(request));
    const dup = await db.prepare('SELECT id FROM vocab WHERE english_lower = ?').bind(v.english.toLowerCase()).first();
    if (dup) throw new HttpError(409, `“${v.english}” is already in your vocabulary`);
    const item = { id: newId(), ...v, created_at: nowIso(), updated_at: nowIso() };
    await db.prepare(`INSERT INTO vocab (id, english, english_lower, french, example, synonyms, source_lang, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(item.id, item.english, item.english.toLowerCase(), item.french, item.example, JSON.stringify(item.synonyms),
        item.source_lang, item.created_at, item.updated_at)
      .run();
    return json(item, 201);
  }
  if ((m = pathname.match(/^\/api\/vocab\/([\w-]+)$/))) {
    if (method === 'PUT') {
      const body = await readJson(request);
      await getVocab(db, m[1]);
      const v = vocabInput(body);
      const row = await db.prepare(`UPDATE vocab SET english = ?, english_lower = ?, french = ?, example = ?, synonyms = ?, updated_at = ?
        WHERE id = ? RETURNING *`)
        .bind(v.english, v.english.toLowerCase(), v.french, v.example, JSON.stringify(v.synonyms), nowIso(), m[1])
        .first();
      return json(vocabFromRow(row));
    }
    if (method === 'DELETE') {
      await getVocab(db, m[1]);
      await db.prepare('DELETE FROM vocab WHERE id = ?').bind(m[1]).run();
      return noContent();
    }
  }

  // ---- Gemini
  if (pathname === '/api/translate' && method === 'POST') {
    const text = clean(str(await readJson(request), 'text', { min: 1, max: 300 }));
    if (!text) throw new HttpError(422, "text: can't be empty");
    const data = await callGemini(env, TRANSLATE_PROMPT(text), TRANSLATE_SCHEMA);
    const lang = ['en', 'fr'].includes(data.detected_language) ? data.detected_language : 'en';
    const english = clean(data.english);
    const result = {
      detected_language: lang,
      english,
      french: clean(data.french),
      example: clean(data.example),
      synonyms: cleanSynonyms(Array.isArray(data.synonyms) ? data.synonyms : [], english),
    };
    const existing = await db.prepare('SELECT id FROM vocab WHERE english_lower = ?').bind(english.toLowerCase()).first();
    result.duplicate_id = existing ? existing.id : null;
    return json(result);
  }

  // ---- quiz
  if (pathname === '/api/quiz' && method === 'GET') {
    const mode = url.searchParams.get('mode') || 'daily';
    if (!['daily', 'practice'].includes(mode)) throw new HttpError(422, "mode: must be 'daily' or 'practice'");
    const day = today(env.TIMEZONE);
    const [{ results: items }, { results: history }] = await db.batch([
      db.prepare('SELECT id, english, french, example FROM vocab ORDER BY created_at, id'),
      db.prepare('SELECT * FROM quiz_history'),
    ]);
    const size = Math.max(1, parseInt(env.QUIZ_SIZE || '5', 10) || 5);
    const todayRow = history.find((h) => h.day === day);
    return json({
      date: day,
      mode,
      questions: buildQuiz(items, size, mode === 'daily' ? `daily:${day}` : null),
      vocab_count: items.length,
      today: todayRow ? { score: todayRow.score, total: todayRow.total, at: todayRow.at } : null,
      streak: streak(history.map((h) => h.day), day),
    });
  }
  if (pathname === '/api/quiz/result' && method === 'POST') {
    const body = await readJson(request);
    const score = body.score, total = body.total;
    if (!Number.isInteger(score) || score < 0) throw new HttpError(422, 'score: must be a whole number ≥ 0');
    if (!Number.isInteger(total) || total < 1) throw new HttpError(422, 'total: must be a whole number ≥ 1');
    const day = today(env.TIMEZONE);
    // Keep the best score of the day
    await db.prepare(`INSERT INTO quiz_history (day, score, total, at) VALUES (?, ?, ?, ?)
      ON CONFLICT(day) DO UPDATE SET score = excluded.score, total = excluded.total, at = excluded.at
      WHERE excluded.score >= quiz_history.score`).bind(day, score, total, nowIso()).run();
    const { results: history } = await db.prepare('SELECT * FROM quiz_history').all();
    const t = history.find((h) => h.day === day);
    return json({ today: { score: t.score, total: t.total, at: t.at }, streak: streak(history.map((h) => h.day), day) });
  }

  // ---- articles
  if (pathname === '/api/articles' && method === 'GET') {
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const cols = 'id, title, excerpt, minutes, has_code, has_images, created_at, updated_at';
    const stmt = q
      ? db.prepare(`SELECT ${cols} FROM articles WHERE instr(search_text, ?) > 0 ORDER BY title_lower`).bind(q)
      : db.prepare(`SELECT ${cols} FROM articles ORDER BY title_lower`);
    const { results } = await stmt.all();
    return json(results.map(articleSummary));
  }
  if (pathname === '/api/articles' && method === 'POST') {
    const a = await articleInput(await readJson(request));
    const id = newId(), now = nowIso();
    await db.prepare(`INSERT INTO articles (id, ${ARTICLE_COLS.join(', ')}, created_at, updated_at)
      VALUES (?, ${ARTICLE_COLS.map(() => '?').join(', ')}, ?, ?)`)
      .bind(id, ...ARTICLE_COLS.map((c) => a[c]), now, now)
      .run();
    return json({ id, title: a.title, content: a.content, created_at: now, updated_at: now }, 201);
  }
  if ((m = pathname.match(/^\/api\/articles\/([\w-]+)$/))) {
    if (method === 'GET') {
      const row = await db.prepare('SELECT * FROM articles WHERE id = ?').bind(m[1]).first();
      if (!row) throw new HttpError(404, 'Not found');
      return json(articleFull(row));
    }
    if (method === 'PUT') {
      const a = await articleInput(await readJson(request));
      const row = await db.prepare(`UPDATE articles SET ${ARTICLE_COLS.map((c) => `${c} = ?`).join(', ')}, updated_at = ?
        WHERE id = ? RETURNING *`)
        .bind(...ARTICLE_COLS.map((c) => a[c]), nowIso(), m[1])
        .first();
      if (!row) throw new HttpError(404, 'Not found');
      return json(articleFull(row));
    }
    if (method === 'DELETE') {
      const res = await db.prepare('DELETE FROM articles WHERE id = ?').bind(m[1]).run();
      if (!res.meta.changes) throw new HttpError(404, 'Not found');
      return noContent();
    }
  }

  // ---- storage used (read-only: one small query, nothing is written)
  if (pathname === '/api/storage' && method === 'GET') {
    const res = await db.prepare(`SELECT
        (SELECT COUNT(*) FROM vocab) AS words,
        (SELECT COUNT(*) FROM articles) AS articles,
        (SELECT COUNT(*) FROM uploads) AS photos,
        (SELECT COALESCE(SUM(size), 0) FROM uploads) AS photo_bytes,
        (SELECT COALESCE(SUM(length(CAST(content AS BLOB)) + length(CAST(search_text AS BLOB))), 0) FROM articles) AS article_bytes`).all();
    const r = res.results[0];
    const limit = Math.round(parseFloat(env.STORAGE_LIMIT_MB || '500') * 1_000_000); // Free plan: 500 MB per database
    const used = Number(res.meta?.size_after) || r.photo_bytes + r.article_bytes; // size of the whole database file
    // What one more article typically costs: your own average (text + photos), at least 20 KB.
    const perArticle = Math.max(20_000, r.articles ? (r.article_bytes + r.photo_bytes) / r.articles : 0);
    return json({
      used_bytes: used,
      limit_bytes: limit,
      percent: Math.min(100, (used / limit) * 100),
      words: r.words,
      articles: r.articles,
      photos: r.photos,
      photo_bytes: r.photo_bytes,
      article_bytes: r.article_bytes,
      articles_left_estimate: Math.max(0, Math.floor((limit - used) / perArticle)),
    });
  }

  // ---- images
  if (pathname === '/api/uploads' && method === 'POST') return saveUpload(db, request);
  if ((m = pathname.match(/^\/uploads\/([^/]+)$/)) && method === 'GET') return serveUpload(db, m[1]);

  if (pathname.startsWith('/api/')) throw new HttpError(404, 'Not Found');
  throw new HttpError(404, 'Not Found');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      return await route(request, env, url);
    } catch (err) {
      if (err instanceof HttpError) return json({ detail: err.detail }, err.status);
      console.error(err);
      return json({ detail: 'Something went wrong on the server. Try again.' }, 500);
    }
  },
};
