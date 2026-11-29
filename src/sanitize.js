// Article HTML sanitiser — same rules as sanitize_html() in main.py (nh3),
// built on Cloudflare's HTMLRewriter (fast, native, no dependencies).

const ALLOWED_TAGS = new Set(['h1', 'h2', 'p', 'br', 'b', 'strong', 'i', 'em', 'u', 'mark', 'ul', 'ol', 'li',
  'pre', 'code', 'figure', 'img', 'a', 'blockquote',
  'table', 'thead', 'tbody', 'tr', 'th', 'td', 'colgroup', 'col', 'span', 'div']);
const CELL_ATTRS = ['colspan', 'rowspan', 'colwidth'];
const ALLOWED_ATTRS = {
  img: ['src', 'alt'], a: ['href'], code: ['class'], pre: ['data-lang'], mark: ['class'], span: ['class'], div: ['class'],
  table: ['style'], col: ['style'], td: CELL_ATTRS, th: CELL_ATTRS,
};
const MARK_CLASSES = new Set(['hl-green', 'hl-blue']); // yellow = <mark> without a class
const SPAN_CLASSES = new Set(['tx-red', 'tx-blue', 'tx-green', 'math-inline']); // text colours, inline formula
const DIV_CLASSES = new Set(['math-block']); // formula on its own line

/** Table/column widths only: "width: 120px; min-width: 60px". Everything else is dropped. */
function widthStyle(value) {
  return String(value || '')
    .split(';')
    .map((d) => d.trim().toLowerCase().replace(/\s+/g, ' '))
    .filter((d) => /^(min-)?width: ?\d{1,4}(\.\d+)?px$/.test(d))
    .join('; ');
}
// Removed together with everything inside them
const DROP_WITH_CONTENT = new Set(['script', 'style', 'iframe', 'object', 'embed', 'template', 'noscript',
  'svg', 'math', 'textarea', 'select', 'title', 'head', 'xmp', 'plaintext', 'noembed', 'noframes', 'frameset', 'frame']);

function decodeForCheck(v) {
  return v
    .replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&colon;/gi, ':').replace(/&tab;/gi, '\t').replace(/&newline;/gi, '\n')
    .replace(/[\u0000- \u007f]+/g, '');
}

/** Only http(s) or relative URLs are allowed (like nh3 url_schemes={"http","https"}). */
function safeUrl(value) {
  const v = decodeForCheck(value);
  const scheme = v.match(/^([a-z][a-z0-9+.-]*):/i);
  return !scheme || /^https?$/i.test(scheme[1]);
}

class ElementFilter {
  element(el) {
    const tag = el.tagName.toLowerCase();
    if (DROP_WITH_CONTENT.has(tag)) return el.remove();
    if (!ALLOWED_TAGS.has(tag)) return el.removeAndKeepContent();

    const allowed = ALLOWED_ATTRS[tag] || [];
    for (const [name] of [...el.attributes]) {
      if (!allowed.includes(name)) el.removeAttribute(name);
    }
    if (tag === 'a') {
      const href = el.getAttribute('href');
      if (href !== null && !safeUrl(href)) el.removeAttribute('href');
      el.setAttribute('rel', 'noopener noreferrer');
    } else if (tag === 'img') {
      const src = el.getAttribute('src') || '';
      const ok = safeUrl(src) && (src.startsWith('/uploads/') || src.startsWith('https://')) && !/["<>]/.test(src);
      if (!ok) el.remove(); // images whose src was rejected
    } else if (tag === 'mark') {
      const cls = el.getAttribute('class');
      if (cls !== null) {
        const keep = cls.split(/\s+/).find((c) => MARK_CLASSES.has(c));
        if (keep) el.setAttribute('class', keep);
        else el.removeAttribute('class');
      }
    } else if (tag === 'span') {
      // only colour / formula spans are kept; any other span is unwrapped (its text stays)
      const keep = (el.getAttribute('class') || '').split(/\s+/).find((c) => SPAN_CLASSES.has(c));
      if (keep) el.setAttribute('class', keep);
      else el.removeAndKeepContent();
    } else if (tag === 'div') {
      // only <div class="math-block"> is kept; any other div is unwrapped
      const keep = (el.getAttribute('class') || '').split(/\s+/).find((c) => DIV_CLASSES.has(c));
      if (keep) el.setAttribute('class', keep);
      else el.removeAndKeepContent();
    } else if (tag === 'table' || tag === 'col') {
      const style = widthStyle(el.getAttribute('style'));
      if (style) el.setAttribute('style', style);
      else el.removeAttribute('style');
    } else if (tag === 'td' || tag === 'th') {
      for (const name of ['colspan', 'rowspan']) {
        const v = el.getAttribute(name);
        if (v !== null && !/^\d{1,3}$/.test(v)) el.removeAttribute(name);
      }
      const w = el.getAttribute('colwidth');
      if (w !== null && !/^\d{1,4}(,\d{1,4})*$/.test(w)) el.removeAttribute('colwidth');
    } else if (tag === 'code') {
      const cls = el.getAttribute('class');
      if (cls !== null) {
        const m = cls.match(/\blanguage-[a-z0-9+#-]{1,20}\b/);
        if (m) el.setAttribute('class', m[0]);
        else el.removeAttribute('class');
      }
    }
  }
  comments(c) {
    c.remove();
  }
}

export async function sanitizeHtml(html) {
  const out = await new HTMLRewriter()
    .on('*', new ElementFilter())
    .onDocument({ comments: (c) => c.remove(), doctype: () => {} })
    .transform(new Response(String(html || ''), { headers: { 'Content-Type': 'text/html; charset=utf-8' } }))
    .text();
  return out.replace(/<figure>\s*<\/figure>/g, '').trim();
}
