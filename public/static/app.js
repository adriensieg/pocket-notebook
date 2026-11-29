/* LearnHub frontend — vanilla JS, no build step. */
(() => {
  "use strict";

  // ------------------------------------------------------------------ helpers
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const view = $("#view");
  const esc = (s = "") => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const fmtDate = iso => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  const ICON = {
    link: '<svg viewBox="0 0 24 24"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    pen: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    chev: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
    book: '<svg viewBox="0 0 24 24"><path d="M3 5.5C5.5 4 9 4 12 6c3-2 6.5-2 9-.5V19c-2.5-1.5-6-1.5-9 .5-3-2-6.5-2-9-.5z M12 6v13.5"/></svg>',
    code: '<svg viewBox="0 0 24 24"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/></svg>',
    image: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>',
    list: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r=".8"/><circle cx="4.5" cy="12" r=".8"/><circle cx="4.5" cy="18" r=".8"/></svg>',
    indent: '<svg viewBox="0 0 24 24"><path d="M11 6h9M11 12h9M11 18h9M4 8.5l3.5 3.5L4 15.5"/></svg>',
    outdent: '<svg viewBox="0 0 24 24"><path d="M11 6h9M11 12h9M11 18h9M7.5 8.5L4 12l3.5 3.5"/></svg>',
    table: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.5h18M3 15h18M9.5 4v16"/></svg>',
  };

  let toastTimer;
  function toast(msg, type = "") {
    const el = $("#toast");
    el.textContent = msg;
    el.className = `toast show ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.className = "toast"), type === "error" ? 4200 : 2200);
  }

  async function api(path, opts = {}) {
    const init = { ...opts, headers: { ...(opts.headers || {}) } };
    if (opts.body && !(opts.body instanceof FormData)) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(opts.body);
    }
    let res;
    try { res = await fetch(path, init); }
    catch { throw new Error(navigator.onLine ? "Can't reach the server. Try again." : "You're offline. This needs a connection."); }
    if (res.status === 401 && path !== "/api/login") { renderLogin(); throw new Error("Sign in required"); }
    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const d = data.detail;
      const msg = typeof d === "string" ? d : Array.isArray(d) ? d.map(x => x.msg).join(", ") : `Request failed (${res.status})`;
      throw new Error(msg);
    }
    return data;
  }

  // ------------------------------------------------------------------ sheet (bottom modal)
  const sheet = $("#sheet"), backdrop = $("#sheetBackdrop"), sheetBody = $("#sheetBody");
  let sheetOnClose = null;
  function openSheet(html, onClose) {
    sheetBody.innerHTML = html;
    sheet.hidden = backdrop.hidden = false;
    sheet.scrollTop = 0;
    sheetOnClose = onClose || null;
    return sheetBody;
  }
  function closeSheet() {
    if (sheet.hidden) return;
    sheet.hidden = backdrop.hidden = true;
    sheetBody.innerHTML = "";
    const cb = sheetOnClose; sheetOnClose = null;
    cb && cb();
  }
  backdrop.addEventListener("click", closeSheet);
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });

  function confirmSheet({ title, message, confirmLabel, danger = true }) {
    return new Promise(resolve => {
      let answered = false;
      const body = openSheet(`
        <div class="sheet-head"><h2>${esc(title)}</h2></div>
        <p class="muted" style="margin-top:0">${esc(message)}</p>
        <div class="btn-row">
          <button class="btn secondary" data-a="no">Cancel</button>
          <button class="btn ${danger ? "danger" : ""}" data-a="yes">${esc(confirmLabel)}</button>
        </div>`, () => { if (!answered) resolve(false); });
      body.addEventListener("click", e => {
        const a = e.target.closest("[data-a]")?.dataset.a;
        if (!a) return;
        answered = true; closeSheet(); resolve(a === "yes");
      });
    });
  }

  // ------------------------------------------------------------------ chrome: title, back, actions
  const titleEl = $("#pageTitle"), backBtn = $("#backBtn"), actionsEl = $("#topActions");
  function setChrome({ title, tab, back = null, actions = "" }) {
    titleEl.textContent = title;
    document.title = `${title} — LearnHub`;
    backBtn.hidden = !back;
    backBtn.onclick = back ? () => (location.hash = back) : null;
    actionsEl.innerHTML = actions;
    $$(".tabbar a").forEach(a => a.classList.toggle("active", a.dataset.tab === tab));
  }
  window.addEventListener("scroll", () => $(".topbar").classList.toggle("scrolled", scrollY > 4), { passive: true });

  // iOS keyboard: keep the editor toolbar glued to the top of the keyboard
  if (window.visualViewport) {
    const vv = window.visualViewport;
    const onVV = () => {
      const offset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      document.body.classList.toggle("keyboard", offset > 120);
      document.documentElement.style.setProperty("--kb-offset", `${offset}px`);
    };
    vv.addEventListener("resize", onVV);
    vv.addEventListener("scroll", onVV);
  }

  // ------------------------------------------------------------------ router
  let leaveGuard = null; // async fn run before leaving a view; returning false cancels (editor: unsaved changes)
  const routes = [
    [/^#\/vocab$/, renderVocab],
    [/^#\/add$/, renderAdd],
    [/^#\/quiz$/, renderQuiz],
    [/^#\/articles$/, renderCatalog],
    [/^#\/articles\/new$/, () => renderEditor(null)],
    [/^#\/articles\/([\w-]+)\/edit$/, m => renderEditor(m[1])],
    [/^#\/read$/, renderLibrary],
    [/^#\/read\/([\w-]+)(?:\/([\w-]+))?$/, m => renderReader(m[1], m[2])],
  ];

  async function router() {
    if (leaveGuard) {
      const g = leaveGuard; leaveGuard = null;
      let leave = true;
      try { leave = (await g()) !== false; } catch { leave = false; }
      if (!leave) { leaveGuard = g; if (g.hash) history.replaceState(null, "", g.hash); return; } // stay where we were
    }
    closeSheet();
    view.className = "";
    document.body.querySelector(".toolbar")?.remove();
    $(".fab")?.remove();
    const hash = location.hash || "#/vocab";
    for (const [re, fn] of routes) {
      const m = hash.match(re);
      if (m) { window.scrollTo(0, 0); return fn(m); }
    }
    location.replace("#/vocab");
  }
  window.addEventListener("hashchange", router);

  // ------------------------------------------------------------------ login (only if APP_PASSWORD is set)
  function renderLogin() {
    setChrome({ title: "LearnHub", tab: "" });
    $(".tabbar").hidden = true;
    view.innerHTML = `
      <form class="login" id="loginForm">
        <h2>Welcome back</h2>
        <label class="field"><span>Password</span>
          <input class="input" type="password" name="password" autocomplete="current-password" required></label>
        <button class="btn">Sign in</button>
      </form>`;
    $("#loginForm").addEventListener("submit", async e => {
      e.preventDefault();
      try {
        await api("/api/login", { method: "POST", body: { password: e.target.password.value } });
        $(".tabbar").hidden = false;
        router();
      } catch (err) { toast(err.message, "error"); }
    });
  }

  // ================================================================== VOCABULARY
  let vocabCache = [];
  let vocabQuery = "";

  async function renderVocab() {
    setChrome({ title: "Vocabulary", tab: "vocab" });
    view.innerHTML = `
      <div class="search">${ICON.search}<input class="input" type="search" id="vq" placeholder="Search expressions" value="${esc(vocabQuery)}" autocomplete="off"></div>
      <div id="vlist"></div>`;
    $("#vq").addEventListener("input", e => { vocabQuery = e.target.value; drawVocab(); });
    try { vocabCache = await api("/api/vocab"); drawVocab(); }
    catch (e) { toast(e.message, "error"); }
  }

  function drawVocab() {
    const box = $("#vlist");
    if (!box) return;
    if (!vocabCache.length) {
      box.innerHTML = `<div class="empty"><h2>No expressions yet</h2><p>Type an English or French expression and Gemini fills in the rest.</p><a class="btn" href="#/add">Add your first expression</a></div>`;
      return;
    }
    const q = vocabQuery.trim().toLowerCase();
    const items = q ? vocabCache.filter(v => (v.english + " " + v.french).toLowerCase().includes(q)) : vocabCache;
    box.innerHTML = `
      <p class="count">${items.length} ${items.length === 1 ? "expression" : "expressions"}</p>
      <ul class="vocab-list">${items.map(v => `
        <li class="vocab-row" data-id="${v.id}">
          <button class="expr" data-act="view">${esc(v.english)}</button>
          <span class="actions">
            <button class="icon-btn" data-act="view" aria-label="View ${esc(v.english)}">${ICON.eye}</button>
            <button class="icon-btn" data-act="edit" aria-label="Edit ${esc(v.english)}">${ICON.pen}</button>
            <button class="icon-btn del" data-act="delete" aria-label="Delete ${esc(v.english)}">${ICON.trash}</button>
          </span>
        </li>`).join("")}</ul>
      ${items.length ? "" : `<p class="muted" style="text-align:center;margin-top:24px">Nothing matches “${esc(vocabQuery)}”.</p>`}`;
    box.onclick = e => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const item = vocabCache.find(v => v.id === btn.closest("[data-id]").dataset.id);
      ({ view: viewVocab, edit: editVocab, delete: deleteVocab })[btn.dataset.act](item);
    };
  }

  function exprCardHTML(v) {
    return `
      <div class="expr-card">
        <div class="expr-block">
          <div class="expr-label">English</div>
          <p class="expr-en"><mark>${esc(v.english)}</mark></p>
        </div>
        <div class="expr-block"><div class="expr-label">Français</div><p class="expr-fr">${esc(v.french)}</p></div>
        ${v.example ? `<div class="expr-block"><div class="expr-label">In context</div>
          <p class="expr-example">${esc(v.example)}</p></div>` : ""}
        <div class="expr-block syn-block" ${(v.synonyms || []).length ? "" : "hidden"}><div class="expr-label">Synonyms in English</div>
          <ul class="syn-list">${synonymsHTML(v.synonyms)}</ul></div>
      </div>`;
  }
  const synonymsHTML = list => (list || []).map(s => `<li>${esc(s)}</li>`).join("");
  const parseSynonyms = str => str.split(/[,;\n]/).map(x => x.trim()).filter(Boolean);

  function viewVocab(v) {
    const body = openSheet(`${exprCardHTML(v)}
      <div class="btn-row"><button class="btn secondary" data-a="close">Close</button><button class="btn" data-a="edit">Edit</button></div>`);
    body.querySelector('[data-a="close"]').onclick = closeSheet;
    body.querySelector('[data-a="edit"]').onclick = () => editVocab(v);
  }

  function vocabFieldsHTML(v) {
    return `
      <label class="field"><span>English</span><input class="input" name="english" value="${esc(v.english)}" required autocapitalize="off"></label>
      <label class="field"><span>Français</span><input class="input" name="french" value="${esc(v.french)}" required autocapitalize="off"></label>
      <label class="field"><span>Example in English</span><textarea class="textarea" name="example" rows="3">${esc(v.example)}</textarea></label>
      <label class="field"><span>Synonyms in English, separated by commas</span><input class="input" name="synonyms" value="${esc((v.synonyms || []).join(", "))}" autocapitalize="off"></label>`;
  }

  function editVocab(v) {
    const body = openSheet(`
      <form id="vEdit">
        <div class="sheet-head"><h2>Edit expression</h2></div>
        ${vocabFieldsHTML(v)}
        <div class="btn-row"><button type="button" class="btn secondary" data-a="cancel">Cancel</button><button class="btn">Save changes</button></div>
      </form>`);
    body.querySelector('[data-a="cancel"]').onclick = closeSheet;
    body.querySelector("form").addEventListener("submit", async e => {
      e.preventDefault();
      const f = e.target;
      try {
        const updated = await api(`/api/vocab/${v.id}`, { method: "PUT", body: { english: f.english.value, french: f.french.value, example: f.example.value, synonyms: parseSynonyms(f.synonyms.value), source_lang: v.source_lang || "en" } });
        vocabCache = vocabCache.map(x => (x.id === v.id ? updated : x)).sort((a, b) => a.english.localeCompare(b.english));
        closeSheet(); drawVocab(); toast("Changes saved");
      } catch (err) { toast(err.message, "error"); }
    });
  }

  async function deleteVocab(v) {
    const ok = await confirmSheet({ title: "Delete expression?", message: `“${v.english}” will be removed from your vocabulary and quizzes.`, confirmLabel: "Delete" });
    if (!ok) return;
    try {
      await api(`/api/vocab/${v.id}`, { method: "DELETE" });
      vocabCache = vocabCache.filter(x => x.id !== v.id);
      drawVocab(); toast("Expression deleted");
    } catch (err) { toast(err.message, "error"); }
  }

  // ================================================================== CREATE EXPRESSION
  let draftInput = "";
  function renderAdd() {
    setChrome({ title: "New expression", tab: "add" });
    view.innerHTML = `
      <p class="create-intro">Type it in English or in French. You'll get both versions and an English example.</p>
      <form id="tForm">
        <textarea class="textarea" id="tInput" rows="2" placeholder="e.g. avoir le cafard, or to call it a day" autocapitalize="off" maxlength="300">${esc(draftInput)}</textarea>
        <div style="margin-top:12px"><button class="btn" id="tBtn">Translate</button></div>
      </form>
      <div id="tResult"></div>`;
    const input = $("#tInput");
    input.addEventListener("input", () => (draftInput = input.value));
    input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#tForm").requestSubmit(); } });
    $("#tForm").addEventListener("submit", async e => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return input.focus();
      const btn = $("#tBtn");
      btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> Translating`;
      input.blur();
      try {
        const r = await api("/api/translate", { method: "POST", body: { text } });
        drawPreview(r);
      } catch (err) {
        $("#tResult").innerHTML = `<div class="preview"><div class="warn">${esc(err.message)}</div>
          <button class="btn secondary" id="manual">Enter it manually</button></div>`;
        $("#manual").onclick = () => drawPreview({ detected_language: "en", english: text, french: "", example: "", synonyms: [] }, true);
      } finally { btn.disabled = false; btn.textContent = "Translate"; }
    });
  }

  function drawPreview(r, manual = false) {
    const from = r.detected_language === "fr" ? "French" : "English";
    const to = r.detected_language === "fr" ? "English" : "French";
    $("#tResult").innerHTML = `
      <form class="preview" id="pForm">
        ${manual ? "" : `<p style="margin:0 0 14px"><span class="lang-chip">${from} detected, translated to ${to}</span></p>`}
        ${r.duplicate_id ? `<div class="warn">“${esc(r.english)}” is already in your vocabulary.</div>` : ""}
        ${manual ? "" : exprCardHTML(r)}
        <details ${manual ? "open" : ""} style="margin-bottom:14px"><summary class="muted small" style="padding:6px 0">Adjust before saving</summary>
          <div style="margin-top:10px">${vocabFieldsHTML(r)}</div></details>
        <button class="btn" ${r.duplicate_id ? "disabled" : ""}>Save expression</button>
      </form>`;
    $("#pForm").addEventListener("submit", async e => {
      e.preventDefault();
      const f = e.target;
      try {
        await api("/api/vocab", { method: "POST", body: { english: f.english.value, french: f.french.value, example: f.example.value, synonyms: parseSynonyms(f.synonyms.value), source_lang: r.detected_language } });
        draftInput = "";
        $("#tInput").value = "";
        $("#tResult").innerHTML = "";
        toast("Expression saved");
        $("#tInput").focus();
      } catch (err) { toast(err.message, "error"); }
    });
    // keep the visible card in sync with edits
    $("#pForm").addEventListener("input", e => {
      const map = { english: ".expr-en mark", french: ".expr-fr", example: ".expr-example" };
      const target = map[e.target.name] && $(`#pForm ${map[e.target.name]}`);
      if (target) target.textContent = e.target.value;
      if (e.target.name === "synonyms") {
        const list = parseSynonyms(e.target.value), block = $("#pForm .syn-block");
        if (block) { block.hidden = !list.length; block.querySelector(".syn-list").innerHTML = synonymsHTML(list); }
      }
    });
    $("#pForm").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ================================================================== QUIZ
  async function renderQuiz(_, mode = "daily") {
    setChrome({ title: mode === "daily" ? "Daily challenge" : "Practice", tab: "quiz" });
    view.innerHTML = "";
    let data;
    try { data = await api(`/api/quiz?mode=${mode}`); } catch (e) { return toast(e.message, "error"); }
    if (data.vocab_count < 3) {
      view.innerHTML = `<div class="empty"><h2>Add a few more expressions</h2><p>The quiz needs at least 3 expressions to build answer choices. You have ${data.vocab_count}.</p><a class="btn" href="#/add">Add an expression</a></div>`;
      return;
    }
    if (mode === "daily" && data.today) return quizDone(data, data.today.score, data.today.total, [], true);
    runQuiz(data, mode);
  }

  function runQuiz(data, mode) {
    const qs = data.questions;
    const results = [];
    let i = 0;
    const draw = () => {
      const q = qs[i];
      view.innerHTML = `
        <div class="quiz-head">
          <span>Question ${i + 1} of ${qs.length}</span>
          <span class="progress">${qs.map((_, k) => `<i class="${k < i ? (results[k] ? "done-good" : "done-bad") : k === i ? "current" : ""}"></i>`).join("")}</span>
        </div>
        <p class="quiz-sub">What does this mean in French?</p>
        <h2 class="quiz-q">${esc(q.english)}</h2>
        <div class="options">${q.options.map((o, k) => `<button class="option" data-k="${k}">${esc(o)}</button>`).join("")}</div>
        <div class="feedback" id="fb"></div>
        <button class="btn" id="next" hidden>${i + 1 < qs.length ? "Next question" : "See my score"}</button>`;
      $(".options").onclick = e => {
        const b = e.target.closest(".option");
        if (!b) return;
        const k = +b.dataset.k, ok = k === q.answer;
        results[i] = ok;
        $$(".option").forEach((el, idx) => {
          el.disabled = true;
          if (idx === q.answer) el.classList.add("correct");
          else if (idx === k) el.classList.add("wrong");
        });
        if (navigator.vibrate) navigator.vibrate(ok ? 12 : [30, 40, 30]);
        $("#fb").innerHTML = `<strong style="color:var(${ok ? "--good" : "--bad"})">${ok ? "Correct." : "Not quite."}</strong>
          ${q.example ? ` <em>${esc(q.example)}</em>` : ""}`;
        $("#next").hidden = false;
        $("#next").focus({ preventScroll: true });
      };
      $("#next").onclick = () => {
        i++;
        if (i < qs.length) draw();
        else finish();
      };
    };
    const finish = async () => {
      const score = results.filter(Boolean).length;
      const missed = qs.filter((_, k) => !results[k]);
      let streak = data.streak;
      if (mode === "daily") {
        try { streak = (await api("/api/quiz/result", { method: "POST", body: { score, total: qs.length } })).streak; } catch { /* non-blocking */ }
      }
      quizDone({ ...data, streak }, score, qs.length, missed, false, mode);
    };
    draw();
  }

  function quizDone(data, score, total, missed, alreadyDone, mode = "daily") {
    const line = score === total ? "Perfect score." : score >= total / 2 ? "Good work. Keep it up." : "These ones need another look.";
    view.innerHTML = `
      <div style="text-align:center">
        <div class="score-big">${score}<small> / ${total}</small></div>
        <p class="muted" style="margin:0">${alreadyDone ? "You've done today's challenge." : line}</p>
        ${mode === "daily" && data.streak ? `<span class="streak">${data.streak}-day streak</span>` : '<div style="height:24px"></div>'}
      </div>
      ${missed.length ? `<h3 style="font-size:15px;color:var(--ink-soft);margin:6px 0 4px">To review</h3>
        <ul class="vocab-list" style="margin-bottom:24px">${missed.map(q => `<li class="vocab-row"><span class="expr">${esc(q.english)}<br><span class="muted small" style="font-family:var(--ui)">${esc(q.options[q.answer])}</span></span></li>`).join("")}</ul>` : ""}
      <button class="btn ${mode === "daily" ? "" : "secondary"}" id="practice">Practice with random questions</button>
      ${mode === "practice" ? `<a class="btn secondary" style="margin-top:10px" href="#/vocab">Back to vocabulary</a>` : ""}`;
    $("#practice").onclick = () => renderQuiz(null, "practice");
  }

  // ================================================================== ARTICLES: catalog (titles → editor)
  let catalogQuery = "";

  // ---- storage gauge. Asked once per app session (1 request), and again only after
  // something that changes storage (saving or deleting an article, adding a photo).
  let storageInfo = null;
  const storageChanged = () => { storageInfo = null; };
  const fmtMB = b => (b >= 1e9 ? `${+(b / 1e9).toFixed(2)} GB` : b >= 1e8 ? `${Math.round(b / 1e6)} MB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
  const plural = (n, one, many) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
  async function drawStorage(box) {
    try {
      if (!storageInfo) storageInfo = await api("/api/storage");
      const s = storageInfo, pct = s.percent;
      const level = pct >= 90 ? "bad" : pct >= 70 ? "warn" : "ok";
      box.innerHTML = `
        <div class="storage ${level}">
          <div class="storage-top"><span>Storage used</span><b>${pct < 0.1 ? "< 0.1" : pct.toFixed(pct < 10 ? 1 : 0)}%</b></div>
          <div class="storage-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct.toFixed(1)}"><i style="width:${Math.max(pct, 0.8)}%"></i></div>
          <div class="storage-meta">${fmtMB(s.used_bytes)} of ${fmtMB(s.limit_bytes)} · room for about <b>${s.articles_left_estimate.toLocaleString("en-GB")}</b> more articles like yours</div>
          <div class="storage-meta muted">${plural(s.articles, "article", "articles")} · ${plural(s.photos, "photo", "photos")} (${fmtMB(s.photo_bytes)}) · ${plural(s.words, "word", "words")}</div>
        </div>`;
    } catch { box.innerHTML = ""; }
  }

  async function renderCatalog() {
    setChrome({ title: "Articles", tab: "articles" });
    view.innerHTML = `
      <div id="storageBox"></div>
      <div class="search">${ICON.search}<input class="input" type="search" id="aq" placeholder="Search titles and content" value="${esc(catalogQuery)}" autocomplete="off"></div>
      <div id="alist"></div>`;
    const fab = document.createElement("a");
    fab.className = "fab"; fab.href = "#/articles/new"; fab.setAttribute("aria-label", "New article"); fab.innerHTML = ICON.plus;
    document.body.appendChild(fab);
    const load = async () => {
      try {
        const items = await api(`/api/articles?q=${encodeURIComponent(catalogQuery.trim())}`);
        const box = $("#alist");
        if (!box) return;
        if (!items.length && !catalogQuery) {
          box.innerHTML = `<div class="empty"><h2>No articles yet</h2><p>Write short notes on Node.js concepts, with code and diagrams from your phone.</p><a class="btn" href="#/articles/new">Write an article</a></div>`;
          return;
        }
        box.innerHTML = items.length
          ? `<p class="count">${items.length} ${items.length === 1 ? "article" : "articles"}</p>
             <ul class="title-list">${items.map(a => `<li><a href="#/articles/${a.id}/edit"><span>${esc(a.title)}</span>${ICON.chev}</a></li>`).join("")}</ul>`
          : `<p class="muted" style="text-align:center;margin-top:24px">No article matches “${esc(catalogQuery)}”.</p>`;
      } catch (e) { toast(e.message, "error"); }
    };
    $("#aq").addEventListener("input", debounce(e => { catalogQuery = e.target.value; load(); }, 200));
    load();
    drawStorage($("#storageBox"));
  }

  // ================================================================== ARTICLES: library (browse → reader)
  let articleOrder = [];
  async function renderLibrary() {
    setChrome({ title: "Read", tab: "read" });
    view.innerHTML = `<div class="search">${ICON.search}<input class="input" type="search" id="lq" placeholder="Search articles" autocomplete="off"></div><div id="llist"></div>`;
    let all = [];
    const draw = () => {
      const q = $("#lq").value.trim().toLowerCase();
      const items = q ? all.filter(a => (a.title + " " + a.excerpt).toLowerCase().includes(q)) : all;
      $("#llist").innerHTML = !all.length
        ? `<div class="empty"><h2>Nothing to read yet</h2><p>Articles you write show up here.</p><a class="btn" href="#/articles/new">Write an article</a></div>`
        : `<ul class="lib-list">${items.map(a => `
            <li><a href="#/read/${a.id}">
              <h3>${esc(a.title)}</h3>
              ${a.excerpt ? `<p>${esc(a.excerpt)}</p>` : ""}
              <div class="lib-meta"><span>${a.minutes} min read</span>${a.has_code ? "<span>Code</span>" : ""}${a.has_images ? "<span>Images</span>" : ""}<span>${fmtDate(a.updated_at)}</span></div>
            </a></li>`).join("")}</ul>`;
    };
    $("#lq").addEventListener("input", draw);
    try { all = await api("/api/articles"); articleOrder = all.map(a => ({ id: a.id, title: a.title })); draw(); }
    catch (e) { toast(e.message, "error"); }
  }

  // KaTeX (formula drawing) is loaded the first time a formula appears.
  let katexLib = null;
  function loadKatex() {
    if (window.katex) return Promise.resolve(window.katex);
    if (!katexLib) {
      katexLib = new Promise((resolve, reject) => {
        const css = document.createElement("link");
        css.rel = "stylesheet"; css.href = "/static/katex/katex.min.css";
        document.head.appendChild(css);
        const s = document.createElement("script");
        s.src = "/static/katex/katex.min.js";
        s.onload = () => resolve(window.katex);
        s.onerror = () => { katexLib = null; s.remove(); reject(new Error("Couldn't load the formula renderer")); };
        document.head.appendChild(s);
      });
    }
    return katexLib;
  }
  function renderMath(el, latex, display) {
    const draw = () => {
      try { katex.render(latex || "", el, { displayMode: !!display, throwOnError: false, strict: "ignore", trust: false, output: "html" }); }
      catch { el.textContent = latex; }
    };
    if (window.katex) draw();
    else loadKatex().then(draw).catch(() => { el.textContent = latex; });
  }

  function highlight(code, lang) {
    if (!window.hljs || code.dataset.highlighted) return;
    try {
      if (lang && lang !== "plaintext" && hljs.getLanguage(lang)) hljs.highlightElement(code);
      else code.classList.add("hljs");
    } catch { /* leave plain */ }
  }

  function enhanceCode(root, { copy = false } = {}) {
    $$("pre", root).forEach(pre => {
      const code = pre.querySelector("code") || pre;
      highlight(code, (code.className.match(/language-([\w+#-]+)/) || [])[1]);
      if (copy && !pre.querySelector(".copy-btn")) {
        const b = document.createElement("button");
        b.className = "copy-btn"; b.type = "button"; b.textContent = "Copy";
        b.onclick = async () => {
          try { await navigator.clipboard.writeText(code.textContent); b.textContent = "Copied"; setTimeout(() => (b.textContent = "Copy"), 1500); }
          catch { toast("Couldn't copy on this device", "error"); }
        };
        pre.appendChild(b);
      }
    });
  }

  // ---- sections: every heading gets an id (from its text) and a link #/read/<article>/<section>
  function slugify(text) {
    return (text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "section";
  }
  function buildSections(root, articleId) {
    const heads = $$(":scope > h1, :scope > h2", root);
    const slugs = sectionSlugs(heads.map(h => h.textContent));
    heads.forEach((h, i) => {
      const slug = slugs[i];
      h.id = `s-${slug}`;
      h.dataset.slug = slug;
      h.dataset.title = h.textContent.trim();
      const link = document.createElement("a");
      link.className = "h-link"; link.href = `#/read/${articleId}/${slug}`;
      link.setAttribute("aria-label", "Copy link to this section"); link.textContent = "#";
      h.appendChild(link);
    });
    return heads;
  }
  // Contents box: open/closed is remembered on this device
  const tocOpen = () => { try { return localStorage.getItem("lh-toc-open") !== "0"; } catch { return true; } };
  function fillToc(nav, items, hrefFor) {
    // items: [{ level: 1|2, title, slug }]
    if (!items.length) { nav.hidden = true; nav.innerHTML = ""; return; }
    const topLevel = items.some(i => i.level === 1) ? 1 : 2; // main sections are numbered
    nav.innerHTML = `<details ${tocOpen() ? "open" : ""}><summary>Contents <span class="muted">· ${items.length} ${items.length === 1 ? "section" : "sections"}</span></summary>
      <ol>${items.map((it, i) => `<li class="${it.level !== topLevel ? "sub" : ""}"><a href="${hrefFor(it)}" data-slug="${esc(it.slug)}" data-i="${i}">${esc(it.title || "Untitled section")}</a></li>`).join("")}</ol></details>`;
    nav.hidden = false;
    nav.querySelector("details").addEventListener("toggle", e => { try { localStorage.setItem("lh-toc-open", e.target.open ? "1" : "0"); } catch { /* */ } });
  }
  // Same numbering of duplicate titles as the reader uses (phases, phases-2…)
  function sectionSlugs(titles) {
    const used = new Set();
    return titles.map(t => { let slug = slugify(t), n = 2; while (used.has(slug)) slug = `${slugify(t)}-${n++}`; used.add(slug); return slug; });
  }

  function goToSection(articleId, slug, { smooth = true } = {}) {
    const h = document.getElementById(`s-${slug}`);
    if (!h) return;
    h.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    history.replaceState(null, "", `#/read/${articleId}/${slug}`); // shareable link, without reloading
    h.classList.remove("flash"); void h.offsetWidth; h.classList.add("flash");
  }

  async function renderReader(id, section = null) {
    // Same article already on screen (e.g. a section link): just scroll, no new request
    if ($("#rbody")?.dataset.article === id && section) return goToSection(id, section);
    setChrome({ title: "Read", tab: "read", back: "#/read", actions: `<a class="icon-btn" href="#/articles/${id}/edit" aria-label="Edit article">${ICON.pen}</a>` });
    try {
      const [a, list] = await Promise.all([api(`/api/articles/${id}`), articleOrder.length ? articleOrder : api("/api/articles")]);
      articleOrder = list.map(x => ({ id: x.id, title: x.title }));
      const idx = articleOrder.findIndex(x => x.id === id);
      const prev = articleOrder[idx - 1], next = articleOrder[idx + 1];
      const words = a.content.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
      view.innerHTML = `
        <article>
          <h1 class="reader-title">${esc(a.title)}</h1>
          <div class="reader-meta">Updated ${fmtDate(a.updated_at)}, ${Math.max(1, Math.round(words / 200))} min read</div>
          <nav class="toc" id="toc" hidden></nav>
          <div class="prose" id="rbody" data-article="${esc(a.id)}">${a.content || '<p class="muted">This article is empty. Tap the pencil to start writing.</p>'}</div>
        </article>
        ${prev || next ? `<nav class="reader-nav">
          ${prev ? `<a href="#/read/${prev.id}"><small>Previous</small>${esc(prev.title)}</a>` : ""}
          ${next ? `<a class="next" href="#/read/${next.id}"><small>Next</small>${esc(next.title)}</a>` : ""}
        </nav>` : ""}`;
      enhanceCode($("#rbody"), { copy: true });
      $$("#rbody img").forEach(img => (img.onclick = () => window.open(img.src, "_blank")));
      // wide tables scroll sideways instead of squeezing words
      $$("#rbody table").forEach(t => { const w = document.createElement("div"); w.className = "table-wrap"; t.replaceWith(w); w.appendChild(t); });
      // formulas: the LaTeX source is shown until KaTeX has drawn it
      $$("#rbody .math-inline, #rbody .math-block").forEach(el => renderMath(el, el.textContent, el.classList.contains("math-block")));

      // table of contents (2 headings or more) and section links
      const heads = buildSections($("#rbody"), a.id);
      fillToc($("#toc"), heads.map(h => ({ level: h.tagName === "H1" ? 1 : 2, title: h.dataset.title, slug: h.dataset.slug })), it => `#/read/${a.id}/${it.slug}`);
      // links: web addresses open in a new tab, app links (#/read/…) stay in the app
      $$("#rbody a[href]:not(.h-link)").forEach(l => { if (/^https?:/i.test(l.getAttribute("href"))) { l.target = "_blank"; l.rel = "noopener noreferrer"; } });
      view.querySelector("article").addEventListener("click", async e => {
        const t = e.target.closest(".toc a[data-slug]");
        if (t) { e.preventDefault(); return goToSection(a.id, t.dataset.slug); }
        const l = e.target.closest(".h-link");
        if (l) {
          e.preventDefault();
          const slug = l.parentElement.dataset.slug;
          goToSection(a.id, slug);
          try { await navigator.clipboard.writeText(`${location.origin}/#/read/${a.id}/${slug}`); toast("Link to this section copied"); }
          catch { toast("Link is in the address bar"); }
        }
      });
      if (section) requestAnimationFrame(() => goToSection(a.id, section, { smooth: false }));
    } catch (e) { toast(e.message, "error"); }
  }

  // ================================================================== ARTICLE EDITOR
  const LANGS = [["javascript", "JavaScript"], ["typescript", "TypeScript"], ["python", "Python"], ["bash", "Shell"], ["json", "JSON"], ["xml", "HTML"], ["css", "CSS"], ["sql", "SQL"], ["plaintext", "Plain"]];
  const langLabel = l => (LANGS.find(x => x[0] === l) || [l, l])[1];
  let lastLang = "javascript";

  // The editor engine (Tiptap) is a separate file, loaded the first time you open the editor.
  let editorLib = null;
  function loadEditorLib() {
    if (window.LearnHubEditor) return Promise.resolve(window.LearnHubEditor);
    if (!editorLib) {
      editorLib = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "/static/editor.bundle.js";
        s.onload = () => resolve(window.LearnHubEditor);
        s.onerror = () => { editorLib = null; s.remove(); reject(new Error("Couldn't load the editor. Check your connection and try again.")); };
        document.head.appendChild(s);
      });
    }
    return editorLib;
  }

  const TB = {
    undo: '<svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
    redo: '<svg viewBox="0 0 24 24"><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>',
    clear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M6 18L18 6"/></svg>',
  };

  async function renderEditor(id) {
    let article = { id: null, title: "", content: "" };
    let lib;
    try {
      [lib] = await Promise.all([
        loadEditorLib(),
        id ? api(`/api/articles/${id}`).then(a => (article = a)) : null,
      ]);
    } catch (e) { toast(e.message, "error"); return (location.hash = "#/articles"); }
    const chrome = () => setChrome({
      title: article.id ? "Edit" : "New article", tab: "articles", back: "#/articles",
      actions: `<span class="save-state" id="saveState"></span>
        ${article.id ? `<a class="icon-btn" href="#/read/${article.id}" aria-label="Read">${ICON.book}</a>
        <button class="icon-btn" id="delArticle" aria-label="Delete article" style="color:var(--bad)">${ICON.trash}</button>` : ""}
        <button class="text-btn" id="saveBtn">Save</button>`,
    });
    chrome();
    view.className = "editing";
    view.innerHTML = `
      <textarea class="ed-title" id="edTitle" rows="1" placeholder="Title" maxlength="200">${esc(article.title)}</textarea>
      <nav class="toc ed-toc" id="edToc" hidden></nav>
      <div id="ed"></div>
      <input type="file" id="imgInput" accept="image/*" multiple hidden>`;
    const titleIn = $("#edTitle");
    const fitTitle = () => { titleIn.style.height = "auto"; titleIn.style.height = titleIn.scrollHeight + "px"; };
    fitTitle();

    // ---- toolbar: two rows above the keyboard. The second row turns into the colour
    // choices (after tapping the colours button) or into table tools (inside a table).
    const tb = document.createElement("div");
    tb.className = "toolbar"; tb.setAttribute("role", "toolbar"); tb.setAttribute("aria-label", "Formatting");
    tb.innerHTML = `
      <div class="tb-row">
        <button class="tb size-l" data-cmd="h1" aria-label="Large text">Aa</button>
        <button class="tb size-m" data-cmd="h2" aria-label="Medium text">Aa</button>
        <button class="tb size-s" data-cmd="p" aria-label="Normal text">Aa</button>
        <span class="tb-sep"></span>
        <button class="tb" data-cmd="bold" aria-label="Bold"><b>B</b></button>
        <button class="tb" data-cmd="italic" aria-label="Italic"><i style="font-family:var(--serif)">I</i></button>
        <button class="tb" data-cmd="underline" aria-label="Underline"><u>U</u></button>
        <button class="tb" data-cmd="link" aria-label="Add or edit a link">${ICON.link}</button>
        <span class="tb-sep"></span>
        <button class="tb tb-mono" data-cmd="inlineCode" aria-label="Inline code">\`x\`</button>
        <button class="tb tb-math" data-cmd="math" aria-label="Insert formula (LaTeX)">∑</button>
        <button class="tb tb-palette" data-cmd="palette" aria-label="Text colour and highlight"><span>A</span></button>
      </div>
      <div class="tb-row" data-row="main">
        <button class="tb" data-cmd="list" aria-label="Bulleted list">${ICON.list}</button>
        <button class="tb" data-cmd="outdent" aria-label="Move list item left">${ICON.outdent}</button>
        <button class="tb" data-cmd="indent" aria-label="Make it a sub-bullet">${ICON.indent}</button>
        <span class="tb-sep"></span>
        <button class="tb" data-cmd="table" aria-label="Insert table">${ICON.table}</button>
        <button class="tb" data-cmd="code" aria-label="Insert code snippet">${ICON.code}</button>
        <button class="tb" data-cmd="image" aria-label="Insert photo">${ICON.image}</button>
        <span class="tb-sep"></span>
        <button class="tb" data-cmd="undo" aria-label="Undo">${TB.undo}</button>
        <button class="tb" data-cmd="redo" aria-label="Redo">${TB.redo}</button>
      </div>
      <div class="tb-row tb-colors" data-row="colors" hidden>
        <button class="tb tx" data-cmd="textColor" data-color="red" aria-label="Red text"><span class="tx-red">A</span></button>
        <button class="tb tx" data-cmd="textColor" data-color="blue" aria-label="Blue text"><span class="tx-blue">A</span></button>
        <button class="tb tx" data-cmd="textColor" data-color="green" aria-label="Green text"><span class="tx-green">A</span></button>
        <span class="tb-sep"></span>
        <button class="tb hl" data-cmd="highlight" data-color="yellow" aria-label="Highlight in yellow"><span>ab</span></button>
        <button class="tb hl hl-green" data-cmd="highlight" data-color="green" aria-label="Highlight in green"><span>ab</span></button>
        <button class="tb hl hl-blue" data-cmd="highlight" data-color="blue" aria-label="Highlight in blue"><span>ab</span></button>
        <span class="tb-sep"></span>
        <button class="tb" data-cmd="clearColor" aria-label="Remove colour and highlight">${TB.clear}</button>
        <button class="tb tb-text" data-cmd="palette" aria-label="Close colours">Done</button>
      </div>
      <div class="tb-row tb-table" data-row="table" hidden>
        <span class="tb-label">${ICON.table}</span>
        <button class="tb tb-text" data-cmd="addRow">+ Row</button>
        <button class="tb tb-text" data-cmd="addCol">+ Col</button>
        <button class="tb tb-text" data-cmd="delRow">− Row</button>
        <button class="tb tb-text" data-cmd="delCol">− Col</button>
        <button class="tb tb-text" data-cmd="header">Header</button>
        <button class="tb tb-text danger" data-cmd="delTable" aria-label="Delete table">${ICON.trash}</button>
      </div>`;
    document.body.appendChild(tb);

    // ---- the editor
    let editor;
    const hooks = {
      highlight,
      renderMath,
      editCode: (attrs, pos) => openCodeSheet(attrs, pos),
      newCode: () => openCodeSheet(null, null),
      editImage: (attrs, pos) => openImageSheet(attrs, pos),
      editMath: (attrs, pos) => openMathSheet(attrs, pos),
      pasteImages: files => uploadImages(files),
      pasteImageUrls: urls => uploadImageUrls(urls),
    };
    editor = lib.create($("#ed"), {
      content: article.content || "",
      placeholder: "Start writing. Use the bar below for headings, colours, formulas, lists, tables, code and photos.",
      hooks,
      onUpdate: () => { changed(); refreshToc(); },
      onSelection: () => refreshToolbar(),
    });
    const chain = () => editor.chain().focus();

    // ---- contents box in the editor: the article's headings, updated as you type; tap to scroll
    function editorSections() {
      const out = [];
      editor.state.doc.forEach((node, offset) => {
        if (node.type.name === "heading" && node.attrs.level <= 2) out.push({ level: node.attrs.level, title: node.textContent.trim(), pos: offset });
      });
      sectionSlugs(out.map(s => s.title)).forEach((slug, i) => (out[i].slug = slug));
      return out;
    }
    let tocItems = [];
    const refreshToc = debounce(() => {
      if (editor.isDestroyed) return;
      tocItems = editorSections();
      fillToc($("#edToc"), tocItems, it => (article.id ? `#/read/${article.id}/${it.slug}` : "#"));
    }, 300);
    $("#edToc").addEventListener("click", e => {
      const a = e.target.closest("a[data-i]");
      if (!a) return;
      e.preventDefault();
      const it = tocItems[+a.dataset.i];
      const dom = it && editor.view.nodeDOM(it.pos);
      if (dom) { dom.scrollIntoView({ behavior: "smooth", block: "start" }); dom.classList.remove("flash"); void dom.offsetWidth; dom.classList.add("flash"); }
    });
    refreshToc();

    let paletteOpen = false;
    function refreshToolbar() {
      if (!editor || editor.isDestroyed) return;
      const inTable = editor.isActive("table");
      const row = paletteOpen ? "colors" : inTable ? "table" : "main";
      $$("[data-row]", tb).forEach(r => (r.hidden = r.dataset.row !== row));
      const can = editor.can();
      $$(".tb[data-cmd]", tb).forEach(btn => {
        const c = btn.dataset.cmd;
        let on = false, disabled = false;
        if (c === "h1") on = editor.isActive("heading", { level: 1 });
        else if (c === "h2") on = editor.isActive("heading", { level: 2 });
        else if (c === "p") on = editor.isActive("paragraph") && !editor.isActive("bulletList");
        else if (c === "bold" || c === "italic" || c === "underline") on = editor.isActive(c);
        else if (c === "textColor") on = editor.isActive("textColor", { color: btn.dataset.color });
        else if (c === "highlight") on = editor.isActive("highlight", { color: btn.dataset.color });
        else if (c === "inlineCode") on = editor.isActive("code");
        else if (c === "link") on = editor.isActive("link");
        else if (c === "palette") on = paletteOpen || editor.isActive("textColor") || editor.isActive("highlight");
        else if (c === "list") on = editor.isActive("bulletList");
        else if (c === "indent") disabled = !can.sinkListItem("listItem");
        else if (c === "outdent") disabled = !can.liftListItem("listItem");
        else if (c === "undo") disabled = !can.undo();
        else if (c === "redo") disabled = !can.redo();
        btn.classList.toggle("on", on);
        btn.disabled = disabled;
      });
    }

    tb.addEventListener("mousedown", e => e.preventDefault()); // keep the cursor and the keyboard
    tb.addEventListener("click", e => {
      const btn = e.target.closest("[data-cmd]");
      if (!btn || btn.disabled) return;
      const c = btn.dataset.cmd;
      switch (c) {
        case "h1": chain().toggleHeading({ level: 1 }).run(); break;
        case "h2": chain().toggleHeading({ level: 2 }).run(); break;
        case "p": chain().setParagraph().run(); break;
        case "bold": chain().toggleBold().run(); break;
        case "italic": chain().toggleItalic().run(); break;
        case "underline": chain().toggleUnderline().run(); break;
        case "palette": paletteOpen = !paletteOpen; break;
        case "textColor": {
          const color = btn.dataset.color, empty = editor.state.selection.empty;
          if (editor.isActive("textColor", { color })) {
            (empty ? chain().extendMarkRange("textColor") : chain()).unsetTextColor().run();
          } else if (empty && editor.isActive("textColor")) {
            chain().extendMarkRange("textColor").setTextColor(color).run();
          } else {
            if (empty) toast(`Select some text first, or keep typing in ${color}`);
            chain().setTextColor(color).run();
          }
          break;
        }
        case "clearColor": {
          let c2 = chain();
          if (editor.state.selection.empty) {
            if (editor.isActive("highlight")) c2 = c2.extendMarkRange("highlight");
            else if (editor.isActive("textColor")) c2 = c2.extendMarkRange("textColor");
          }
          c2.unsetTextColor().unsetHighlight().run();
          break;
        }
        case "inlineCode":
          if (editor.state.selection.empty && !editor.isActive("code")) toast("Select a word, or type it between backticks: `name`");
          chain().toggleCode().run(); break;
        case "math": openMathSheet(null, null); break;
        case "link": openLinkSheet(); break;
        case "highlight": {
          const color = btn.dataset.color;
          if (editor.state.selection.empty && !editor.isActive("highlight")) { toast("Select some text first"); break; }
          if (editor.state.selection.empty) chain().extendMarkRange("highlight").toggleHighlight({ color }).run();
          else chain().toggleHighlight({ color }).run();
          break;
        }
        case "list": chain().toggleBulletList().run(); break;
        case "indent": chain().sinkListItem("listItem").run(); break;
        case "outdent": chain().liftListItem("listItem").run(); break;
        case "undo": chain().undo().run(); break;
        case "redo": chain().redo().run(); break;
        case "table": openInsertTable(); break;
        case "code": openCodeSheet(null, null); break;
        case "image": $("#imgInput").click(); break;
        case "addRow": chain().addRowAfter().run(); break;
        case "addCol": chain().addColumnAfter().run(); break;
        case "delRow": chain().deleteRow().run(); break;
        case "delCol": chain().deleteColumn().run(); break;
        case "header": chain().toggleHeaderRow().run(); break;
        case "delTable":
          confirmSheet({ title: "Delete table?", message: "The table and everything in it will be removed.", confirmLabel: "Delete table" })
            .then(ok => { if (ok) chain().deleteTable().run(); });
          break;
      }
      refreshToolbar();
    });
    refreshToolbar();

    // ---- tables
    function openInsertTable() {
      let rows = 3, cols = 3;
      const body = openSheet(`
        <div class="sheet-head"><h2>Insert table</h2></div>
        <div class="stepper-row"><span>Columns</span><div class="stepper" data-k="cols"><button type="button" data-d="-1" aria-label="Fewer columns">−</button><b>${cols}</b><button type="button" data-d="1" aria-label="More columns">+</button></div></div>
        <div class="stepper-row"><span>Rows</span><div class="stepper" data-k="rows"><button type="button" data-d="-1" aria-label="Fewer rows">−</button><b>${rows}</b><button type="button" data-d="1" aria-label="More rows">+</button></div></div>
        <label class="check-row"><input type="checkbox" id="tblHeader" checked> <span>First row is a header</span></label>
        <p class="muted small" style="margin:-6px 0 16px">To resize a column, drag its right edge.</p>
        <div class="btn-row"><button class="btn secondary" data-a="cancel">Cancel</button><button class="btn" data-a="ok">Insert table</button></div>`);
      body.onclick = e => {
        const step = e.target.closest("[data-d]");
        if (step) {
          const box = step.closest(".stepper"), k = box.dataset.k;
          const val = Math.min(k === "cols" ? 8 : 40, Math.max(1, (k === "cols" ? cols : rows) + Number(step.dataset.d)));
          if (k === "cols") cols = val; else rows = val;
          box.querySelector("b").textContent = val;
          return;
        }
        const a = e.target.closest("[data-a]")?.dataset.a;
        if (a === "cancel") return closeSheet();
        if (a === "ok") {
          const header = body.querySelector("#tblHeader").checked;
          closeSheet();
          chain().insertTable({ rows: rows + (header ? 1 : 0), cols, withHeaderRow: header }).run();
        }
      };
    }

    // ---- code snippets (edited in a sheet: autocorrect off, straight quotes)
    function openCodeSheet(attrs, pos) {
      const editing = pos != null;
      let lang = editing ? attrs.lang || "plaintext" : lastLang;
      const body = openSheet(`
        <div class="sheet-head"><h2>${editing ? "Edit code" : "Insert code"}</h2></div>
        <div class="lang-pills">${LANGS.map(([k, v]) => `<button type="button" data-l="${k}" class="${k === lang ? "on" : ""}">${v}</button>`).join("")}</div>
        <textarea class="textarea code-area" id="codeIn" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" wrap="off" placeholder="Paste or type your code">${esc(editing ? attrs.code : "")}</textarea>
        <div class="btn-row">
          ${editing ? `<button class="btn danger" data-a="remove">Remove</button>` : `<button class="btn secondary" data-a="cancel">Cancel</button>`}
          <button class="btn" data-a="ok">${editing ? "Update code" : "Insert code"}</button>
        </div>`);
      const ta = body.querySelector("#codeIn");
      ta.addEventListener("keydown", e => {
        if (e.key === "Tab") { e.preventDefault(); document.execCommand("insertText", false, "  "); }
      });
      body.querySelector(".lang-pills").onclick = e => {
        const b = e.target.closest("[data-l]"); if (!b) return;
        lang = b.dataset.l;
        $$(".lang-pills button", body).forEach(x => x.classList.toggle("on", x === b));
      };
      body.onclick = e => {
        const a = e.target.closest("[data-a]")?.dataset.a;
        if (!a) return;
        if (a === "cancel") return closeSheet();
        if (a === "remove") { closeSheet(); return removeNodeAt(pos); }
        const text = fixSmartPunctuation(ta.value).replace(/\s+$/, "");
        if (!text) return toast("Add some code first");
        lastLang = lang;
        closeSheet();
        if (editing) updateNodeAt(pos, { lang, code: text });
        else lib.insertBlock(editor, { type: "codeSnippet", attrs: { lang, code: text } });
      };
      if (!editing) setTimeout(() => ta.focus(), 250);
    }

    // ---- links: select text → 🔗 → web address, a section of this article, or another article
    function normalizeUrl(raw) {
      const u = raw.trim();
      if (!u) return "";
      if (/^(#\/|\/)/.test(u)) return u;                       // link inside the app
      if (/^https?:\/\//i.test(u)) return u;
      if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return null;         // other schemes (javascript:, mailto:…) not allowed
      if (/^[^\s/]+\.[^\s]{2,}/.test(u)) return `https://${u}`; // "example.com/page" → https://example.com/page
      return null;
    }
    async function openLinkSheet() {
      const onLink = editor.isActive("link");
      const current = onLink ? editor.getAttributes("link").href || "" : "";
      const empty = editor.state.selection.empty;
      const needText = empty && !onLink;
      const sections = editorSections().filter(s => s.title);
      const body = openSheet(`
        <div class="sheet-head"><h2>${onLink ? "Edit link" : "Add link"}</h2></div>
        ${needText ? `<label class="field"><span>Text to show</span><input class="input" id="linkText" placeholder="e.g. Node.js docs" autocomplete="off"></label>` : ""}
        <label class="field"><span>Web address</span><input class="input" id="linkUrl" type="url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://…" value="${esc(current)}"></label>
        ${sections.length ? `<div class="link-pick"><span class="muted small">Or a section of this article</span>
          <div class="link-chips">${sections.map((s, i) => `<button type="button" data-sec="${i}">${esc(s.title)}</button>`).join("")}</div>
          ${article.id ? "" : `<span class="muted small">Save the article once to link to its sections.</span>`}</div>` : ""}
        <label class="field"><span>Or another article</span><select class="input" id="linkArticle"><option value="">Loading…</option></select></label>
        <div class="btn-row">
          ${onLink ? `<button class="btn danger" data-a="remove">Remove link</button>` : `<button class="btn secondary" data-a="cancel">Cancel</button>`}
          <button class="btn" data-a="ok">${onLink ? "Update" : "Add link"}</button>
        </div>
        ${onLink && current ? `<a class="btn secondary" style="margin-top:10px" href="${esc(current)}" ${/^https?:/i.test(current) ? 'target="_blank" rel="noopener noreferrer"' : ""} data-a="open">Open link</a>` : ""}`);
      const urlIn = body.querySelector("#linkUrl");
      // other articles (uses the list already loaded when possible)
      (async () => {
        try {
          if (!articleOrder.length) articleOrder = (await api("/api/articles")).map(x => ({ id: x.id, title: x.title }));
          const sel = body.querySelector("#linkArticle");
          const others = articleOrder.filter(x => x.id !== article.id);
          sel.innerHTML = `<option value="">Choose an article…</option>` + others.map(x => `<option value="#/read/${x.id}">${esc(x.title)}</option>`).join("");
          sel.onchange = () => { if (sel.value) urlIn.value = sel.value; };
        } catch { body.querySelector("#linkArticle").closest(".field").remove(); }
      })();
      body.onclick = e => {
        const sec = e.target.closest("[data-sec]");
        if (sec) {
          if (!article.id) return toast("Save the article once, then you can link to its sections");
          urlIn.value = `#/read/${article.id}/${sections[+sec.dataset.sec].slug}`;
          $$(".link-chips button", body).forEach(b => b.classList.toggle("on", b === sec));
          return;
        }
        const a = e.target.closest("[data-a]")?.dataset.a;
        if (!a || a === "open") return;
        if (a === "cancel") return closeSheet();
        if (a === "remove") { closeSheet(); return chain().extendMarkRange("link").unsetLink().run(); }
        const href = normalizeUrl(urlIn.value);
        if (href === "") return toast("Type a web address, or pick a section or an article");
        if (href === null) return toast("Use a web address starting with https://", "error");
        const text = needText ? (body.querySelector("#linkText").value || "").trim() || href : ""; // read before the sheet closes
        closeSheet();
        if (onLink && empty) chain().extendMarkRange("link").setLink({ href }).run();
        else if (needText) {
          chain().insertContent([{ type: "text", text, marks: [{ type: "link", attrs: { href } }] }, { type: "text", text: " " }]).run();
        } else chain().setLink({ href }).run();
      };
      setTimeout(() => (needText ? body.querySelector("#linkText") : urlIn).focus(), 250);
    }

    // ---- formulas (LaTeX)
    const MATH_SNIPPETS = [
      ["a/b", "\\frac{}{}"], ["x²", "^{}"], ["xᵢ", "_{}"], ["√", "\\sqrt{}"], ["∑", "\\sum_{i=1}^{n}"], ["∫", "\\int_{a}^{b}"],
      ["≤", "\\leq "], ["≥", "\\geq "], ["≠", "\\neq "], ["×", "\\times "], ["→", "\\to "], ["∞", "\\infty"],
      ["α", "\\alpha"], ["β", "\\beta"], ["π", "\\pi"], ["θ", "\\theta"], ["λ", "\\lambda"], ["Δ", "\\Delta"],
    ];
    function openMathSheet(attrs, pos) {
      const editing = pos != null;
      let display = editing ? !!attrs.display : false;
      const body = openSheet(`
        <div class="sheet-head"><h2>${editing ? "Edit formula" : "Insert formula"}</h2></div>
        ${editing ? "" : `<div class="seg" role="tablist">
          <button type="button" data-d="0" class="on">In the sentence</button>
          <button type="button" data-d="1">On its own line</button>
        </div>`}
        <textarea class="textarea code-area math-area" id="mathIn" rows="3" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false"
          placeholder="LaTeX, e.g.  E = mc^2   or   \\frac{a}{b}">${esc(editing ? attrs.latex : "")}</textarea>
        <div class="math-snips">${MATH_SNIPPETS.map(([label, tex]) => `<button type="button" data-tex="${esc(tex)}">${esc(label)}</button>`).join("")}</div>
        <div class="math-preview" id="mathPreview" aria-live="polite"></div>
        <div class="btn-row">
          ${editing ? `<button class="btn danger" data-a="remove">Remove</button>` : `<button class="btn secondary" data-a="cancel">Cancel</button>`}
          <button class="btn" data-a="ok">${editing ? "Update" : "Insert"}</button>
        </div>`);
      const ta = body.querySelector("#mathIn"), preview = body.querySelector("#mathPreview");
      const draw = () => {
        const tex = ta.value.trim();
        if (!tex) { preview.innerHTML = `<span class="muted small">Preview appears here</span>`; return; }
        renderMath(preview, tex, display);
      };
      ta.addEventListener("input", draw);
      draw();
      body.onclick = e => {
        const seg = e.target.closest("[data-d]");
        if (seg) {
          display = seg.dataset.d === "1";
          $$(".seg button", body).forEach(x => x.classList.toggle("on", x === seg));
          return draw();
        }
        const snip = e.target.closest("[data-tex]");
        if (snip) {
          const tex = snip.dataset.tex, start = ta.selectionStart, end = ta.selectionEnd;
          ta.setRangeText(tex, start, end, "end");
          const brace = tex.indexOf("{}");
          if (brace >= 0) ta.selectionStart = ta.selectionEnd = start + brace + 1; // cursor inside the first {}
          ta.focus(); draw();
          return;
        }
        const a = e.target.closest("[data-a]")?.dataset.a;
        if (!a) return;
        if (a === "cancel") return closeSheet();
        if (a === "remove") { closeSheet(); return removeNodeAt(pos); }
        const latex = fixSmartPunctuation(ta.value).trim();
        if (!latex) return toast("Type a formula first");
        closeSheet();
        if (editing) updateNodeAt(pos, { latex });
        else if (display) lib.insertBlock(editor, { type: "blockMath", attrs: { latex } });
        else chain().insertContent({ type: "inlineMath", attrs: { latex } }).run();
      };
      setTimeout(() => ta.focus(), 250);
    }

    function updateNodeAt(pos, attrs) {
      editor.chain().command(({ tr }) => { tr.setNodeMarkup(pos, undefined, { ...tr.doc.nodeAt(pos).attrs, ...attrs }); return true; }).run();
    }
    function removeNodeAt(pos) {
      const node = editor.state.doc.nodeAt(pos);
      if (node) editor.chain().focus().deleteRange({ from: pos, to: pos + node.nodeSize }).run();
    }

    // ---- photos
    // Same path for the photo button, pasted images and images dragged in: resized on the
    // phone (1600 px, rotation fixed, location removed), uploaded, inserted at the cursor.
    async function uploadImages(files) {
      const stateEl = $("#saveState");
      for (let i = 0; i < files.length; i++) {
        if (stateEl) stateEl.textContent = files.length > 1 ? `Uploading photo ${i + 1} of ${files.length}…` : "Uploading photo…";
        try {
          const img = await prepareImage(files[i]);
          const fd = new FormData(); fd.append("file", img.blob, img.name);
          const res = await api("/api/uploads", { method: "POST", body: fd });
          storageChanged();
          lib.insertBlock(editor, { type: "figure", attrs: { src: res.url, alt: "" } });
        } catch (err) { toast(err.message, "error"); }
      }
      showState();
    }
    // Pasted from a web page as a link to the picture: fetch it if the site allows it.
    async function uploadImageUrls(urls) {
      const files = [];
      for (const url of urls.slice(0, 10)) {
        try {
          const r = await fetch(url, { mode: "cors", credentials: "omit" });
          const blob = await r.blob();
          if (r.ok && blob.type.startsWith("image/")) files.push(new File([blob], "pasted", { type: blob.type }));
        } catch { /* site doesn't allow it */ }
      }
      if (files.length) return uploadImages(files);
      toast("This website doesn't let its pictures be pasted. Copy the image itself (long-press › Copy), or save it and use the photo button.", "error");
    }
    $("#imgInput").addEventListener("change", e => {
      const files = [...e.target.files];
      e.target.value = "";
      uploadImages(files);
    });

    function openImageSheet(attrs, pos) {
      const body = openSheet(`
        <div class="sheet-head"><h2>Image</h2></div>
        <img src="${esc(attrs.src)}" alt="" style="width:100%;border-radius:10px;margin-bottom:14px">
        <label class="field"><span>Description (optional)</span><input class="input" id="altIn" value="${esc(attrs.alt || "")}"></label>
        <div class="btn-row"><button class="btn danger" data-a="remove">Remove image</button><button class="btn" data-a="ok">Done</button></div>`);
      body.onclick = e => {
        const a = e.target.closest("[data-a]")?.dataset.a;
        if (a === "remove") { closeSheet(); removeNodeAt(pos); }
        if (a === "ok") { const alt = $("#altIn").value.trim(); closeSheet(); updateNodeAt(pos, { alt }); }
      };
    }

    // ---- saving: MANUAL ONLY. Nothing is sent to Cloudflare until you tap Save.
    // While you type, a draft is kept on this device only (no requests), so nothing is
    // lost if the app is closed before saving.
    let dirty = false, saving = null, deleted = false;
    const draftKey = () => `lh-draft:${article.id || "new"}`;
    const store = {
      get: k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } },
      set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } },
      del: k => { try { localStorage.removeItem(k); } catch { /* */ } },
    };
    const writeDraft = debounce(() => {
      if (!dirty || deleted || editor.isDestroyed) return;
      store.set(draftKey(), { title: titleIn.value, content: lib.getContent(editor), at: Date.now(), base: article.updated_at || null });
    }, 800);
    function showState() {
      const el = $("#saveState");
      if (!el) return;
      el.textContent = dirty ? "Not saved" : "";
      el.classList.toggle("unsaved", dirty);
    }
    function changed() { dirty = true; showState(); writeDraft(); }
    titleIn.addEventListener("input", () => { fitTitle(); changed(); });
    titleIn.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); editor.commands.focus("start"); } });

    async function save() {
      if (deleted) return true;
      if (saving) await saving;
      if (!dirty && article.id) { toast("Already saved"); return true; }
      const title = titleIn.value.trim();
      if (!title) { toast("Give your article a title first", "error"); titleIn.focus(); return false; }
      const wasNew = !article.id;
      const payload = { title, content: lib.getContent(editor) };
      $("#saveState").textContent = "Saving…";
      saving = (async () => {
        try {
          if (article.id) article = await api(`/api/articles/${article.id}`, { method: "PUT", body: payload });
          else {
            article = await api("/api/articles", { method: "POST", body: payload });
            store.del("lh-draft:new");
            history.replaceState(null, "", `#/articles/${article.id}/edit`);
            leaveGuard && (leaveGuard.hash = location.hash);
            articleOrder = [];
          }
          dirty = false;
          storageChanged();
          store.del(draftKey());
          if (wasNew) { chrome(); bindActions(); }
          showState();
          toast("Article saved");
          return true;
        } catch (err) {
          showState();
          toast(err.message, "error");
          return false;
        } finally { saving = null; }
      })();
      return saving;
    }

    function bindActions() {
      $("#saveBtn").onclick = () => save();
      $("#delArticle")?.addEventListener("click", async () => {
        const ok = await confirmSheet({ title: "Delete article?", message: `“${article.title}” and its content will be permanently removed.`, confirmLabel: "Delete" });
        if (!ok) return;
        try {
          await api(`/api/articles/${article.id}`, { method: "DELETE" });
          deleted = true; dirty = false; articleOrder = []; storageChanged();
          store.del(draftKey());
          toast("Article deleted"); location.hash = "#/articles";
        } catch (err) { toast(err.message, "error"); }
      });
      showState();
    }
    bindActions();
    // ⌘S / Ctrl+S on a keyboard
    const onKey = e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); } };
    document.addEventListener("keydown", onKey);

    // A draft left on this device from an earlier session (app closed before saving)
    const draft = store.get(draftKey());
    if (draft && (draft.title !== article.title || draft.content !== (article.content || ""))) {
      const when = new Date(draft.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      const body = openSheet(`
        <div class="sheet-head"><h2>Unsaved changes found</h2></div>
        <p class="muted" style="margin-top:0">You edited this article on ${esc(when)} without saving. Restore those changes?</p>
        <div class="btn-row"><button class="btn secondary" data-a="discard">Discard them</button><button class="btn" data-a="restore">Restore</button></div>`);
      body.onclick = e => {
        const a = e.target.closest("[data-a]")?.dataset.a;
        if (!a) return;
        closeSheet();
        if (a === "discard") return store.del(draftKey());
        titleIn.value = draft.title; fitTitle();
        editor.commands.setContent(draft.content || "", { emitUpdate: false });
        dirty = true; showState();
        toast("Changes restored. Tap Save to keep them.");
      };
    }

    // Leaving with unsaved changes: ask (nothing is saved without you)
    function askBeforeLeaving() {
      return new Promise(resolve => {
        let answered = false;
        const body = openSheet(`
          <div class="sheet-head"><h2>Save your changes?</h2></div>
          <p class="muted" style="margin-top:0">This article has changes that aren't saved yet.</p>
          <div class="leave-actions">
            <button class="btn" data-a="save">Save</button>
            <button class="btn secondary" data-a="discard">Don't save</button>
            <button class="btn secondary" data-a="stay">Keep editing</button>
          </div>`, () => { if (!answered) resolve("stay"); });
        body.onclick = e => {
          const a = e.target.closest("[data-a]")?.dataset.a;
          if (!a) return;
          answered = true; closeSheet(); resolve(a);
        };
      });
    }

    const onUnload = e => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", onUnload);
    const cleanup = () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("keydown", onKey);
      editor.destroy();
    };
    leaveGuard = async () => {
      if (dirty && !deleted) {
        const choice = await askBeforeLeaving();
        if (choice === "stay") return false;
        if (choice === "save" && !(await save())) return false;
        if (choice === "discard") store.del(draftKey());
      }
      cleanup();
      return true;
    };
    leaveGuard.hash = location.hash;

    if (!id) setTimeout(() => { if (!editor.isFocused && document.activeElement !== titleIn) titleIn.focus(); }, 50);
  }

  // ---- image preparation (done on the phone before upload)
  // Resizes to 1600 px max, applies the photo's rotation and re-encodes it,
  // which drops EXIF metadata such as GPS location. Transparent images stay PNG.
  const MAX_IMAGE_SIDE = 1600;
  async function prepareImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      try { await img.decode(); }
      catch { throw new Error("This file isn't an image the app can read (JPEG, PNG, WebP, GIF, HEIC)."); }
      const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      // Downscale in halving steps for a sharper result on big iPhone photos
      let src = img, sw = img.naturalWidth, sh = img.naturalHeight;
      while (sw / 2 >= w * 1.5) {
        const step = document.createElement("canvas");
        step.width = Math.round(sw / 2); step.height = Math.round(sh / 2);
        const sctx = step.getContext("2d");
        sctx.imageSmoothingQuality = "high";
        sctx.drawImage(src, 0, 0, step.width, step.height);
        src = step; sw = step.width; sh = step.height;
      }
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(src, 0, 0, w, h);
      let alpha = false;
      if (/png|gif|webp/i.test(file.type)) {
        const px = ctx.getImageData(0, 0, w, h).data;
        for (let i = 3; i < px.length; i += 4) if (px[i] < 255) { alpha = true; break; }
      }
      const type = alpha ? "image/png" : "image/jpeg";
      const blob = await new Promise((resolve, reject) =>
        canvas.toBlob(b => (b ? resolve(b) : reject(new Error("Couldn't process this image"))), type, 0.82));
      return { blob, name: alpha ? "image.png" : "image.jpg", width: w, height: h };
    } finally { URL.revokeObjectURL(url); }
  }

  function fixSmartPunctuation(s) {
    return s.replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"').replace(/ /g, " ");
  }

  // ------------------------------------------------------------------ PWA: offline support
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => { /* not critical */ }));
  }
  window.addEventListener("offline", () => toast("You're offline. Saved pages are still readable.", "error"));
  window.addEventListener("online", () => toast("Back online"));

  // ------------------------------------------------------------------ boot
  (async () => {
    try {
      const s = await fetch("/api/session").then(r => r.json());
      if (!s.authenticated) return renderLogin();
    } catch { /* offline: router will surface errors */ }
    router();
  })();
})();