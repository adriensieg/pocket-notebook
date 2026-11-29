# LearnHub

A personal vocabulary and coding notebook. It's an iPhone web app (PWA), hosted free on Cloudflare.
Full explanations: [GUIDE.md](GUIDE.md). Deploy checklist: [DEPLOY.md](DEPLOY.md).

## How it works

```
iPhone (home-screen app) ──HTTPS──► Cloudflare  https://learnhub.siegadrien.workers.dev
                                       ├─ Static assets  public/      HTML, CSS, JS, editor, KaTeX (free, unlimited)
                                       ├─ Worker         src/         the API: /api/*, /uploads/*
                                       │    ├─ Secrets   GEMINI_API_KEY, APP_PASSWORD
                                       │    └─ Gemini    translations (Google API)
                                       └─ D1 database    "learnhub"   words, articles, quiz, photos
```

## Main technical concepts

- **Worker:** serverless JavaScript (V8, not Node.js) that runs on each request. Free plan: 100k requests per day.
- **Static assets:** files in `public/`, served by Cloudflare without running the Worker.
- **D1:** Cloudflare's SQLite database. Free plan: 500 MB per database. Deploying never touches it.
- **Bindings:** `env.DB` (database) and `env.ASSETS` (static files), declared in `wrangler.jsonc`.
- **Secrets:** encrypted values the Worker reads as `env.NAME`. On your computer they come from `.dev.vars` instead.
- **Vars:** plain settings in `wrangler.jsonc` (`GEMINI_MODEL`, `QUIZ_SIZE`, `TIMEZONE`, `STORAGE_LIMIT_MB`).
- **Wrangler:** Cloudflare's command-line tool (`npx wrangler …`), installed in `node_modules` by `npm install`.
- **PWA / service worker:** `public/sw.js` makes the app installable and readable offline.
- **Editor:** Tiptap/ProseMirror, pre-built into `public/static/editor.bundle.js`. Formulas are drawn by KaTeX.
- **Manual save:** nothing is sent until you tap Save. Drafts stay on the phone.
- **Sections:** each heading gets an id from its text, so `#/read/<article>/<section>` links straight to it.
  A Contents box appears in the reader and the editor as soon as there's a heading. It's built at display time; nothing extra is stored.
- **Links:** standard `<a href>` (http/https or `#/read/…` app links), checked by the editor and by the server sanitizer.
- **Images:** the photo button, paste and drag-and-drop all resize the image on the phone (1600 px, location
  removed), upload it to `/api/uploads`, and store it in D1.
- **Sanitizer:** `src/sanitize.js` keeps only allowed HTML in articles (blocks scripts).
- **Safety check:** `scripts/check-config.mjs` refuses to deploy unless the project is linked to your database
  (`database_id ffc64753-…` in `wrangler.jsonc`).

## Deploy (every time)

```bash
cd ~/path/to/learnhub-complete && code .
npm install
node scripts/check-config.mjs    # must print ✓ Config checked
npm run count                    # write down your numbers
npm run backup                   # full copy into the backups folder
npm run deploy                   # ✓ Config checked, then ~31 KiB upload
npm run count                    # same numbers as before
npx wrangler secret list         # APP_PASSWORD and GEMINI_API_KEY
```
Then close and reopen the app on the iPhone (once or twice) to load the new version.

## Authentication (Cloudflare account)

```bash
npx wrangler login               # opens the browser → Allow
npx wrangler whoami              # which account you're logged in with
npx wrangler logout
```

## Secrets

```bash
npx wrangler secret list                     # names only, never values
npx wrangler secret put GEMINI_API_KEY       # set or replace: paste the value at the prompt
npx wrangler secret put APP_PASSWORD         # change the app password (you'll sign in again)
npx wrangler secret delete SOME_NAME         # remove a secret
```
- Type only the name in the command. The value goes in at the prompt, invisibly. Never put it on the command line.
- A change takes effect within seconds, with no deploy needed.
- **To change the Gemini key:** create a new key at https://aistudio.google.com/apikey, run `secret put GEMINI_API_KEY`,
  test a translation, then delete the old key on that page.

## Data (database `learnhub`)

```bash
npm run count                                # words, articles, photos in the live database
npm run backup                               # export everything → backups/learnhub-<date>.sql
npm run restore-point                        # a bookmark for "now" (7 days of history on the free plan)
npx wrangler d1 time-travel restore learnhub --bookmark=<bookmark>    # ⚠ replaces the WHOLE database with that moment
npx wrangler d1 execute learnhub --remote --command "SELECT title FROM articles"   # read-only query
npx wrangler d1 list                         # databases, ID and size
```
The storage used (% of 500 MB) is shown in the app on the **Articles** tab.

## Code, logs, rollback

```bash
npm run logs                     # live logs from the deployed app (Ctrl+C to stop)
npx wrangler deployments list    # previous versions
npx wrangler rollback            # go back to the previous code (data untouched)
```

## Run on your computer (test only, separate local database)

```bash
cp .dev.vars.example .dev.vars   # put a Gemini key + a password inside
npm run dev                      # http://localhost:8787  (local data lives in .wrangler/)
```

## Change the editor (rarely)

```bash
cd editor && npm install && npm run build    # rebuilds public/static/editor.bundle.js
cd .. && npm run deploy
```

## Never

- `npm run import:remote:ONLY-FOR-FIRST-MIGRATION`: it puts old data back over your current data.
- Change or remove `database_id` in `wrangler.jsonc`.
- Deploy from a folder where `check-config` doesn't print ✓. Wrangler could publish a plain static site
  instead, which breaks the app and erases the secrets.

## Quick fixes

| Symptom | Fix |
|---|---|
| `wrangler: command not found` | `npm install` (OneDrive can remove `node_modules`) |
| "Ok to proceed?" when running npx | You're not in the project folder, or you need to run `npm install` |
| `Not logged in` / authentication error | `npx wrangler login` |
| App shows 404 / no data | Deploy from this folder (`check-config` ✓), then check `secret list` |
| "Gemini is not set up" | `npx wrangler secret put GEMINI_API_KEY` |
| iPhone shows the old version | Swipe the app away and reopen it, twice |

## Project layout

```
wrangler.jsonc     Worker config: name, database link, vars          ← keep the database_id
src/               Worker: worker.js (API), sanitize.js, gemini.js, quiz.js, schema.js
public/            App: index.html, sw.js, static/ (app.js, styles.css, editor.bundle.js, katex/)
editor/src/        Editor source (Tiptap)
scripts/           check-config.mjs (deploy safety), import-data.mjs (first migration only)
backups/           Your exports (not uploaded, not in Git)
```
