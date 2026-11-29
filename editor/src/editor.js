// LearnHub article editor, built on Tiptap (ProseMirror).
// Bundled into public/static/editor.bundle.js by `npm run build` in this folder.
// The app (public/static/app.js) uses it through window.LearnHubEditor.create(...).

import { Editor, Extension, InputRule, Mark, Node, mergeAttributes } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import Highlight from '@tiptap/extension-highlight';
import { Placeholder } from '@tiptap/extensions';
import { Fragment, Slice } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { TableMap, columnResizingPluginKey } from '@tiptap/pm/tables';

// Callbacks from the app (code sheet, image sheet, syntax highlighting)
let hooks = {};

// ---------------------------------------------------------------- marks

// Highlights: yellow = plain <mark> (as in every existing article),
// green = <mark class="hl-green">, blue = <mark class="hl-blue">
const HIGHLIGHTS = ['yellow', 'green', 'blue'];
const ColorHighlight = Highlight.extend({
  addAttributes() {
    return {
      color: {
        default: 'yellow',
        parseHTML: (el) => HIGHLIGHTS.find((c) => c !== 'yellow' && el.classList.contains(`hl-${c}`)) || 'yellow',
        renderHTML: (attrs) => (attrs.color && attrs.color !== 'yellow' ? { class: `hl-${attrs.color}` } : {}),
      },
    };
  },
}).configure({ multicolor: true });

// Text colour (font colour only, no background): <span class="tx-red|tx-blue|tx-green">.
// Articles written with the earlier red button (<span class="tx-red">) load unchanged.
const TEXT_COLORS = ['red', 'blue', 'green'];
const TextColor = Mark.create({
  name: 'textColor',
  addAttributes() {
    return {
      color: {
        default: 'red',
        parseHTML: (el) => TEXT_COLORS.find((c) => el.classList.contains(`tx-${c}`)) || 'red',
        renderHTML: (attrs) => ({ class: `tx-${attrs.color}` }),
      },
    };
  },
  parseHTML() {
    return TEXT_COLORS.map((c) => ({ tag: `span.tx-${c}` }));
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0];
  },
  addCommands() {
    return {
      setTextColor: (color) => ({ commands }) => commands.setMark(this.name, { color }),
      unsetTextColor: () => ({ commands }) => commands.unsetMark(this.name, { extendEmptyMarkRange: true }),
    };
  },
});

// ---------------------------------------------------------------- formulas (LaTeX, drawn with KaTeX)
// Saved as plain LaTeX text inside <span class="math-inline"> (in a sentence) or
// <div class="math-block"> (on its own line). Tapping a formula opens the app's formula sheet.
function mathNode({ name, inline }) {
  const tag = inline ? 'span' : 'div';
  const cls = inline ? 'math-inline' : 'math-block';
  return Node.create({
    name,
    group: inline ? 'inline' : 'block',
    inline,
    atom: true,
    selectable: true,
    draggable: false,
    addAttributes() {
      return { latex: { default: '' } };
    },
    parseHTML() {
      return [{ tag: `${tag}.${cls}`, getAttrs: (el) => ({ latex: el.textContent || '' }) }];
    },
    renderHTML({ node }) {
      return [tag, { class: cls }, node.attrs.latex];
    },
    addNodeView() {
      return ({ node, getPos }) => {
        const dom = document.createElement(tag);
        dom.className = cls;
        dom.contentEditable = 'false';
        const draw = (n) => {
          dom.textContent = n.attrs.latex;
          hooks.renderMath?.(dom, n.attrs.latex, !inline);
        };
        draw(node);
        dom.addEventListener('click', (e) => {
          e.preventDefault();
          hooks.editMath?.({ latex: node.attrs.latex, display: !inline }, getPos());
        });
        return {
          dom,
          update: (n) => { if (n.type.name !== name) return false; node = n; draw(n); return true; },
          ignoreMutation: () => true,
        };
      };
    },
  });
}
const InlineMath = mathNode({ name: 'inlineMath', inline: true });
const BlockMath = mathNode({ name: 'blockMath', inline: false });

// Typing ``` at the start of an empty line opens the code sheet (inline `code` with single
// backticks is built into the editor: type `name` and it turns into code).
const TripleBacktick = Extension.create({
  name: 'tripleBacktick',
  addInputRules() {
    return [new InputRule({
      find: /^```$/,
      handler: ({ state, range }) => {
        state.tr.delete(range.from, range.to);
        setTimeout(() => hooks.newCode?.(), 0);
      },
    })];
  },
});

// ---------------------------------------------------------------- blocks kept from the old editor

// Code snippet: same HTML as before (<pre data-lang><code class="language-…">), edited in the
// app's code sheet (autocorrect off, straight quotes), shown with highlight.js.
const CodeSnippet = Node.create({
  name: 'codeSnippet',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,
  addAttributes() {
    return { lang: { default: 'plaintext' }, code: { default: '' } };
  },
  parseHTML() {
    return [{
      tag: 'pre',
      getAttrs: (pre) => {
        const code = pre.querySelector('code');
        const fromClass = ((code && code.className) || '').match(/language-([\w+#-]+)/);
        return { lang: pre.getAttribute('data-lang') || (fromClass && fromClass[1]) || 'plaintext', code: (code || pre).textContent };
      },
    }];
  },
  renderHTML({ node }) {
    return ['pre', { 'data-lang': node.attrs.lang }, ['code', { class: `language-${node.attrs.lang}` }, node.attrs.code]];
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      pre.appendChild(code);
      const draw = (n) => {
        pre.setAttribute('data-lang', n.attrs.lang);
        code.className = `language-${n.attrs.lang}`;
        code.textContent = n.attrs.code;
        delete code.dataset.highlighted;
        hooks.highlight?.(code, n.attrs.lang);
      };
      draw(node);
      pre.addEventListener('click', (e) => {
        e.preventDefault();
        hooks.editCode?.({ lang: node.attrs.lang, code: node.attrs.code }, getPos());
      });
      return {
        dom: pre,
        update: (n) => {
          if (n.type.name !== 'codeSnippet') return false;
          node = n;
          draw(n);
          return true;
        },
        stopEvent: () => false,
        ignoreMutation: () => true,
      };
    };
  },
});

// Photo: same HTML as before (<figure><img src alt></figure>)
const Figure = Node.create({
  name: 'figure',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,
  addAttributes() {
    return { src: { default: null }, alt: { default: '' } };
  },
  parseHTML() {
    const fromImg = (img) => (img && img.getAttribute('src') ? { src: img.getAttribute('src'), alt: img.getAttribute('alt') || '' } : false);
    return [
      { tag: 'figure', getAttrs: (f) => fromImg(f.querySelector('img')) },
      { tag: 'img[src]', getAttrs: (img) => fromImg(img) },
    ];
  },
  renderHTML({ node }) {
    return ['figure', ['img', { src: node.attrs.src, alt: node.attrs.alt || '' }]];
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const fig = document.createElement('figure');
      const img = document.createElement('img');
      fig.appendChild(img);
      const draw = (n) => { img.src = n.attrs.src; img.alt = n.attrs.alt || ''; };
      draw(node);
      fig.addEventListener('click', (e) => {
        e.preventDefault();
        hooks.editImage?.({ src: node.attrs.src, alt: node.attrs.alt }, getPos());
      });
      return {
        dom: fig,
        update: (n) => { if (n.type.name !== 'figure') return false; node = n; draw(n); return true; },
        ignoreMutation: () => true,
      };
    };
  },
});

// ---------------------------------------------------------------- touch support for column resizing
// The table library resizes columns with the mouse only. On a touch screen, a finger
// placed on a column's right edge is replayed as the same mouse events, so the
// library's own resizing does the work.
const EDGE = 16; // px around the right border that starts a resize

function touchColumnResize(view) {
  let active = false;
  const mouse = (type, t, target) =>
    (target || window).dispatchEvent(new MouseEvent(type, {
      bubbles: true, cancelable: true, clientX: t.clientX, clientY: t.clientY, button: 0, buttons: 1, view: window,
    }));

  const onStart = (e) => {
    if (e.touches.length !== 1 || !view.editable) return;
    const t = e.touches[0];
    const cell = e.target.closest && e.target.closest('td, th');
    if (!cell || !view.dom.contains(cell)) return;
    const r = cell.getBoundingClientRect();
    if (r.right - t.clientX > EDGE) return; // not on the right edge
    mouse('mousemove', t, cell); // lets the library find the column handle
    freezeColumnWidths(view); // may redraw the cells…
    const fresh = document.elementFromPoint(t.clientX, t.clientY)?.closest('td, th') || cell; // …so use the current one
    mouse('mousedown', t, fresh); // starts the library's drag
    active = true;
    view.dom.classList.add('is-resizing');
    e.preventDefault();
  };
  const onMove = (e) => {
    if (!active) return;
    mouse('mousemove', e.touches[0]);
    e.preventDefault();
  };
  const onEnd = (e) => {
    if (!active) return;
    active = false;
    view.dom.classList.remove('is-resizing');
    mouse('mouseup', e.changedTouches[0]);
    // a finger has no "hover": hide the resize line once the drag is done
    view.dom.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
  };
  view.dom.addEventListener('touchstart', onStart, { passive: false, capture: true });
  window.addEventListener('touchmove', onMove, { passive: false });
  window.addEventListener('touchend', onEnd);
  window.addEventListener('touchcancel', onEnd);
  return () => {
    view.dom.removeEventListener('touchstart', onStart, { capture: true });
    window.removeEventListener('touchmove', onMove);
    window.removeEventListener('touchend', onEnd);
    window.removeEventListener('touchcancel', onEnd);
  };
}

// When a column starts being resized, every column of that table keeps its current width.
// The table then has an exact width, so the browser honours the new size even when the
// table is wider than the screen (it scrolls sideways). Columns still never get narrower
// than their longest word, so words are never split.
function freezeColumnWidths(view) {
  const st = columnResizingPluginKey.getState(view.state);
  if (!st || st.activeHandle < 0) return;
  const $cell = view.state.doc.resolve(st.activeHandle);
  const table = $cell.node(-1);
  const tableStart = $cell.start(-1);
  const map = TableMap.get(table);
  const widths = new Array(map.width).fill(0);
  for (let col = 0; col < map.width; col++) {
    for (let row = 0; row < map.height; row++) {
      const pos = map.map[row * map.width + col];
      if (table.nodeAt(pos).attrs.colspan !== 1) continue;
      const dom = view.nodeDOM(tableStart + pos);
      if (dom && dom.offsetWidth) { widths[col] = dom.offsetWidth; break; }
    }
  }
  const tr = view.state.tr;
  const seen = new Set();
  for (const pos of map.map) {
    if (seen.has(pos)) continue;
    seen.add(pos);
    const node = table.nodeAt(pos);
    const rect = map.findCell(pos);
    const want = widths.slice(rect.left, rect.right);
    const cur = node.attrs.colwidth;
    if (want.some((w) => !w) || (cur && cur.length === want.length && cur.every(Boolean))) continue;
    tr.setNodeMarkup(tableStart + pos, null, { ...node.attrs, colwidth: want });
  }
  if (tr.docChanged) view.dispatch(tr);
}

function clipboardImages(cd) {
  const files = [...(cd.files || [])].filter((f) => f.type.startsWith('image/'));
  if (files.length) return files;
  return [...(cd.items || [])]
    .filter((it) => it.kind === 'file' && it.type.startsWith('image/'))
    .map((it) => it.getAsFile())
    .filter(Boolean);
}

// ---------------------------------------------------------------- editor factory

function create(element, { content = '', placeholder = '', hooks: appHooks = {}, onUpdate, onSelection } = {}) {
  hooks = appHooks;
  const editor = new Editor({
    element,
    content,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2] },
        codeBlock: false, // replaced by CodeSnippet
        strike: false,
        horizontalRule: false,
        // Links: web addresses (http/https) or internal app links (#/read/<article>/<section>).
        // Typing a full web address followed by a space turns it into a link.
        link: {
          openOnClick: false, autolink: true, linkOnPaste: false, defaultProtocol: 'https',
          protocols: ['http', 'https'],
          isAllowedUri: (url) => /^(https?:\/\/|#\/|\/)/i.test(url || ''),
          HTMLAttributes: { target: null, rel: null, class: null },
        },
      }),
      ColorHighlight,
      TextColor,
      InlineMath,
      BlockMath,
      TripleBacktick,
      CodeSnippet,
      Figure,
      TableKit.configure({
        table: { resizable: true, handleWidth: 10, cellMinWidth: 60, lastColumnResizable: true, allowTableNodeSelection: false },
      }),
      Placeholder.configure({ placeholder }),
    ],
    editorProps: {
      attributes: { class: 'editor prose', autocapitalize: 'sentences', spellcheck: 'true' },
      // Pasted images (a copied photo, a screenshot…) are uploaded like the photo button does.
      // Everything else is pasted as plain text (keeps articles clean), one paragraph per line.
      handlePaste(view, event) {
        const cd = event.clipboardData;
        const text = cd && cd.getData('text/plain');
        if (cd && !(text && text.trim())) {
          const images = clipboardImages(cd);
          if (images.length) { hooks.pasteImages?.(images); return true; }
          const html = cd.getData('text/html');
          const srcs = [...(html || '').matchAll(/<img[^>]+src="([^"]+)"/gi)].map((m) => m[1].replace(/&amp;/g, '&'));
          if (srcs.length) { hooks.pasteImageUrls?.(srcs); return true; }
        }
        if (text == null) return false;
        const { schema } = view.state;
        const lines = text.replace(/\r\n?/g, '\n').split('\n');
        if (lines.length === 1) { view.dispatch(view.state.tr.insertText(text)); return true; }
        const paras = lines.map((l) => schema.nodes.paragraph.create(null, l ? schema.text(l) : null));
        view.dispatch(view.state.tr.replaceSelection(new Slice(Fragment.from(paras), 1, 1)).scrollIntoView());
        return true;
      },
      // Image files dragged in (on a computer) are uploaded where they are dropped
      handleDrop(view, event, _slice, moved) {
        if (moved || !event.dataTransfer) return false;
        const images = [...event.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
        if (!images.length) return false;
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
        if (at) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at.pos))));
        hooks.pasteImages?.(images);
        return true;
      },
    },
    onUpdate: () => onUpdate && onUpdate(),
    onSelectionUpdate: () => onSelection && onSelection(),
    onTransaction: () => onSelection && onSelection(),
  });
  const stopTouch = touchColumnResize(editor.view);
  // with a mouse, the other columns keep their widths once a drag is finished
  const onUp = () => setTimeout(() => !editor.isDestroyed && freezeColumnWidths(editor.view), 0);
  window.addEventListener('mouseup', onUp);
  editor.on('destroy', () => { stopTouch(); window.removeEventListener('mouseup', onUp); });
  return editor;
}

/**
 * Inserts a block (photo, code snippet, formula on its own line) at the cursor and puts the
 * cursor on the line below it. Without this the new block stays selected, and the next thing
 * typed or pasted would replace it.
 */
function insertBlock(editor, content) {
  editor.chain().focus().insertContent(content).command(({ tr }) => {
    const sel = tr.selection;
    if (!sel.node) return true; // already a text cursor
    const after = sel.to;
    const next = tr.doc.resolve(after).nodeAfter;
    if (!next || !next.isTextblock) tr.insert(after, tr.doc.type.schema.nodes.paragraph.create());
    tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView();
    return true;
  }).run();
}

/** Saved HTML: drops the trailing empty paragraph the editor keeps for typing. */
function getContent(editor) {
  if (editor.isEmpty) return '';
  return editor.getHTML().replace(/(<p><\/p>)+$/, '');
}

window.LearnHubEditor = { create, getContent, insertBlock };
