// Text helpers ported from main.py (_clean, _clean_synonyms, _plain, _summary).
// Pure JavaScript: used by the Worker and by the import script.

export const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00');

export const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);

export const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Trim, drop empties/duplicates and the expression itself, keep at most 6. */
export function cleanSynonyms(items, english = '') {
  const seen = new Set([english.toLowerCase()]);
  const out = [];
  for (const raw of Array.isArray(items) ? items : []) {
    const s = clean(String(raw)).slice(0, 120);
    if (s && !seen.has(s.toLowerCase())) {
      seen.add(s.toLowerCase());
      out.push(s);
    }
  }
  return out.slice(0, 6);
}

/** Article HTML -> plain text (code blocks excluded), like _plain() in Python. */
export function plainText(html) {
  let text = String(html || '').replace(/<pre[\s\S]*?<\/pre>/g, ' ');
  text = text.replace(/<\/?(h1|h2|p|li|ul|ol|figure|blockquote|br|table|thead|tbody|tr|th|td|colgroup|col|div)\b[^>]*>/g, ' ');
  text = text.replace(/<[^>]+>/g, '');
  text = text.replace(/&nbsp;|&#160;/g, ' ');
  text = text.replace(/&[a-z]+;/g, '');
  return text.replace(/\s+/g, ' ').trim();
}

/** Columns derived from an article's content, stored so lists and search stay cheap. */
export function articleDerived(title, content) {
  const plain = plainText(content);
  const words = plain ? plain.split(' ').length : 0;
  return {
    title_lower: title.toLowerCase(),
    search_text: `${title.toLowerCase()}\n${plain.toLowerCase()}`,
    excerpt: plain.slice(0, 160),
    minutes: Math.max(1, Math.round(words / 200)),
    has_code: content.includes('<pre') ? 1 : 0,
    has_images: content.includes('<img') ? 1 : 0,
  };
}
