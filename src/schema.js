// D1 (SQLite) schema. The Worker creates the tables automatically on first use,
// so there's no migration step to run. The import script reuses the same SQL.

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS vocab (
    id            TEXT PRIMARY KEY,
    english       TEXT NOT NULL,
    english_lower TEXT NOT NULL,
    french        TEXT NOT NULL,
    example       TEXT NOT NULL DEFAULT '',
    synonyms      TEXT NOT NULL DEFAULT '[]',
    source_lang   TEXT NOT NULL DEFAULT 'en',
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS vocab_english_lower ON vocab (english_lower)`,

  `CREATE TABLE IF NOT EXISTS articles (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    title_lower TEXT NOT NULL,
    content     TEXT NOT NULL DEFAULT '',
    search_text TEXT NOT NULL DEFAULT '',
    excerpt     TEXT NOT NULL DEFAULT '',
    minutes     INTEGER NOT NULL DEFAULT 1,
    has_code    INTEGER NOT NULL DEFAULT 0,
    has_images  INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS quiz_history (
    day   TEXT PRIMARY KEY,
    score INTEGER NOT NULL,
    total INTEGER NOT NULL,
    at    TEXT NOT NULL
  )`,

  // Photos live in D1 too (R2 would need a credit card). A D1 value is limited
  // to 2 MB, so each image is split into chunks.
  `CREATE TABLE IF NOT EXISTS uploads (
    name         TEXT PRIMARY KEY,
    content_type TEXT NOT NULL,
    size         INTEGER NOT NULL,
    width        INTEGER NOT NULL,
    height       INTEGER NOT NULL,
    created_at   TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS upload_chunks (
    name TEXT NOT NULL,
    idx  INTEGER NOT NULL,
    data BLOB NOT NULL,
    PRIMARY KEY (name, idx)
  )`,
];

let ready = null;

/** Create tables once per Worker instance (cheap: IF NOT EXISTS). */
export function ensureSchema(db) {
  if (!ready) {
    ready = db.batch(SCHEMA.map((sql) => db.prepare(sql))).catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}
