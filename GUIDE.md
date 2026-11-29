# LearnHub — on Cloudflare (free)

A mobile-first notebook for learning English vocabulary and writing short coding articles. Same app and same features as the Python version, now:

- **100% JavaScript / Node.js:** the FastAPI server became a Cloudflare Worker.
- **Hosted free on Cloudflare:** no server to keep running, no sleeping, no credit card.
- **An installable app (PWA):** add it to your iPhone home screen. It opens full screen, and your words and articles stay readable offline.

---

## Part 1 — What runs where (2-minute read)

```
 iPhone (Safari / home-screen app)
   │
   ▼
 Cloudflare, free plan
   ├── Static files: the app's look and code (public/)   → served for free, unlimited
   ├── Worker: the API (src/worker.js)                   → 100,000 requests / day
   │      ├── reads your secrets: GEMINI_API_KEY, APP_PASSWORD
   │      └── calls Google Gemini to translate
   └── D1 database "learnhub"                            → words, articles, quiz scores, photos
```

| Free plan limit | What it means for you |
|---|---|
| Workers: 100,000 requests/day | Each screen you open is 1–3 requests. You'd need thousands of taps a day to hit it. |
| D1: 5 million rows read + 100,000 rows written per day | Far beyond personal use. |
| D1: 500 MB per database | About 1,000+ article photos (each is resized to ≈ 200–400 KB). |
| Static files | Free and unlimited. |

If a daily limit were ever reached, the app pauses until midnight UTC. Nothing is lost and nothing is charged. Cloudflare never bills you on the free plan.

> **Why photos are in D1 and not R2 (Cloudflare's file storage):** enabling R2 requires adding a credit card, even to use its free allowance. D1 needs no card, so everything lives in one free database.

---

## Part 2 — Deploy it (first time, about 15 minutes)

You'll type a few commands in **Terminal** (Mac: press ⌘ Space, type *Terminal*, press Enter). Copy each command, paste it, press Enter, and wait for it to finish before the next one.

### Step 1 — Create a free Cloudflare account

1. Go to **https://dash.cloudflare.com/sign-up**, enter your email and a password, and confirm the email Cloudflare sends you.
2. No credit card is needed, and you don't need a domain name.
3. Once logged in, click **Workers & Pages** in the left menu once. This sets up your free `workers.dev` address. You can close the page afterwards.

### Step 2 — Install Node.js (once per computer)

Check whether it's already installed:
```bash
node -v
```
If you see `v20…` or higher, skip to step 3. Otherwise, download the **LTS** version from **https://nodejs.org**, install it, then close and reopen Terminal.

### Step 3 — Open the project folder

Unzip `learnhub-cloudflare.zip`. In Terminal, type `cd ` (with a space after it), drag the `learnhub-cf` folder into the Terminal window, and press Enter. Then install the tools:
```bash
npm install
```
This takes about a minute and downloads **Wrangler**, Cloudflare's command-line tool, into the project.

### Step 4 — Connect Wrangler to your Cloudflare account
```bash
npx wrangler login
```
Your browser opens a Cloudflare page. Click **Allow**, then come back to Terminal. It should say *Successfully logged in*.

### Step 5 — Deploy
```bash
npm run deploy
```
The first time, this:
- creates your free **D1 database** called `learnhub`, and writes its ID into `wrangler.jsonc` for you;
- uploads the app;
- prints your app's address, like **`https://learnhub.your-name.workers.dev`**. Write it down.

If Wrangler asks you a question:
- *Register a workers.dev subdomain?* → **yes**. Pick a short name; it becomes part of your address.
- *Create a database?* or a similar confirmation → **yes**.

### Step 6 — Add your secrets (Gemini key and password)

Secrets are stored encrypted by Cloudflare. They never appear in your code, on GitHub, or in the dashboard after you save them.

```bash
npx wrangler secret put GEMINI_API_KEY
```
Paste your Gemini key when asked and press Enter. Your typing stays invisible; that's normal. Your current key is in the `.env` file of your Python version. You can also create a new one at https://aistudio.google.com/apikey.

```bash
npx wrangler secret put APP_PASSWORD
```
Type the password you'll use to open the app. **Don't skip this:** your app is on the internet, and without a password anyone who finds the address could read your notes and use your Gemini quota.

Each `secret put` takes effect within seconds; no redeploy is needed.

### Step 7 — (first install only) Bring over data from the Python version
Already done for your app. **Never run it again**: it would put old data back over your current articles.
The command is deliberately named `npm run import:remote:ONLY-FOR-FIRST-MIGRATION`.

### Step 8 — Install it on your iPhone

1. On the iPhone, open **Safari** (it must be Safari) and go to your `https://learnhub.….workers.dev` address.
2. Tap the **Share** button (square with an arrow) → **Add to Home Screen** → **Add**.
3. Open LearnHub from its new icon and sign in with your `APP_PASSWORD`. The home-screen app keeps its own sign-in, separate from Safari.

LearnHub now opens full screen like an app and stays signed in for 180 days. Words and articles you've already opened stay readable without a connection. Translating, saving and the quiz need the internet.

🎉 Done.

---

## Part 3 — Everyday use

**Change the code and publish again:**
```bash
npm run deploy
```
The iPhone app picks up the new version the next time you open it.

**Settings** live in `wrangler.jsonc` under `"vars"`; change them, then run `npm run deploy`:

| Setting | Default | What it does |
|---|---|---|
| `GEMINI_MODEL` | `gemini-flash-latest` | Which Gemini model translates |
| `QUIZ_SIZE` | `5` | Questions in the daily challenge |
| `TIMEZONE` | `Europe/Paris` | When "today" starts for the daily challenge and streak. Use your city's zone, e.g. `America/Montreal` or `Europe/London`. |

**Secrets:**
```bash
npx wrangler secret list                 # shows the names (never the values)
npx wrangler secret put APP_PASSWORD     # change the password (you'll sign in again)
```

**See errors from the live app:** Cloudflare dashboard → **Workers & Pages** → **learnhub** → **Logs**. Or run `npm run logs` while you use the app.

**Protect your data:**
```bash
npm run count           # how many words, articles and photos are in the live database
npm run backup          # full copy → backups/learnhub-YYYY-MM-DD-HHMM.sql (git-ignored)
npm run restore-point   # prints a Time Travel bookmark for "now" (free plan keeps 7 days)
```
Do `npm run backup` before every deploy. Cloudflare also keeps an automatic 7-day history
(Time Travel), so a mistake can be rolled back with
`npx wrangler d1 time-travel restore learnhub --bookmark=<bookmark>` (this replaces the
whole database with that moment's copy).

### Optional: publish automatically from GitHub

If you keep the project on GitHub: dashboard → **Workers & Pages** → **learnhub** → **Settings** → **Build** → **Connect** your repository. Every push to `main` then redeploys. Your secrets stay in place. Push the project *after* step 5, so `wrangler.jsonc` contains your `database_id`. The `data/` folder is git-ignored on purpose because it's your personal data.

---

## Run it on your computer (for testing)

```bash
cp .dev.vars.example .dev.vars    # then open .dev.vars and paste your Gemini key + a password
npm run import:local              # optional: load your data into the local test database
npm run dev                       # → http://localhost:8787
```
Stop with **Ctrl + C**. Local data lives in the hidden `.wrangler/` folder and is completely separate from your Cloudflare data. Delete that folder to start over.

To try it on your iPhone over Wi-Fi: run `npm run dev -- --ip 0.0.0.0`, then open `http://<your-computer-ip>:8787` (Mac: `ipconfig getifaddr en0`). Offline mode only works on the real `https://` address, because iPhones only allow it on secure sites.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `command not found: npm` | Install Node.js (step 2) and reopen Terminal. |
| `You are not authenticated` | Run `npx wrangler login` again. |
| Deploy error mentioning the **database** | Create it by hand: `npx wrangler d1 create learnhub`. Copy the `database_id` it prints into `wrangler.jsonc` (inside the `d1_databases` block, after `"database_name": "learnhub",` add `"database_id": "…"`), then `npm run deploy` again. |
| Deploy asks about a **workers.dev subdomain** | Answer yes and choose a name, or open Workers & Pages in the dashboard once, then deploy again. |
| "Gemini is not set up" in the app | Run step 6 (`npx wrangler secret put GEMINI_API_KEY`). |
| "Gemini error (400): API key not valid" | Re-enter the key with `npx wrangler secret put GEMINI_API_KEY`. |
| "Wrong password" | It's the value you set with `npx wrangler secret put APP_PASSWORD`. |
| The iPhone app shows an old version | Close it completely (swipe it away) and open it again. |

---

## The article editor

Built on [Tiptap](https://tiptap.dev) (MIT licence), the editor framework behind many writing apps, itself built on ProseMirror. Formulas are drawn with [KaTeX](https://katex.org) (MIT licence).
Its source is in `editor/` and is pre-built into `public/static/editor.bundle.js`, so deploying needs no build step.
To change the editor: `cd editor && npm install && npm run build`, then `npm run deploy` from the project folder.

| Toolbar | |
|---|---|
| Row 1 | Large / medium / normal text · **B** · *I* · U̲ · 🔗 link · `x` inline code · ∑ formula · colours |
| Row 2 | Bullets · ← → sub-bullets · table · code · photo · undo · redo |
| Colours row | Red / blue / green text · yellow / green / blue highlight · ⊘ remove · Done |
| In a table | Row 2 becomes: + Row · + Col · − Row · − Col · Header · delete table |

Tables: drag a column's right edge (the small grey grip in the first row) to resize it, with a finger or a mouse.
A column never gets narrower than its longest word, so words are never split; wide tables scroll sideways.

## What changed from the Python version

The features are the same: Words, Add (Gemini), Quiz with daily challenge and streak, Articles with the full editor, Read with code highlighting and copy, photos, and the password. Under the hood:

| Python version | Cloudflare version |
|---|---|
| FastAPI server (`main.py`) | Cloudflare Worker (`src/*.js`), same API paths and responses |
| JSON files in `data/` | D1 database (tables created automatically) |
| Photos resized with Pillow on the server | Photos resized on the phone before upload: same 1600 px limit, rotation fixed, location data removed |
| HTML cleaned with `nh3` | Cleaned with Cloudflare's built-in HTMLRewriter, using the same allowed tags and attributes |
| `.env` file | Workers Secrets + `vars` in `wrangler.jsonc` |
| "Today" = your computer's clock | "Today" = the `TIMEZONE` setting |
| Interactive API docs at `/api/docs` | Not included. The API is listed below. |
| — | Service worker: offline reading, faster start-up |

One new limit: a single article can hold about 900 KB of text (photos don't count, they're stored separately). That's roughly 150,000 words.

### API (unchanged)
```
GET  /api/session            POST /api/login {"password"}
GET/POST /api/vocab          PUT/DELETE /api/vocab/{id}
POST /api/translate {"text"}
GET  /api/quiz?mode=daily|practice      POST /api/quiz/result {"score","total"}
GET/POST /api/articles?q=    GET/PUT/DELETE /api/articles/{id}
POST /api/uploads (multipart "file")    GET /uploads/{name}
```

### Project layout
```
wrangler.jsonc              Cloudflare settings: static files, database, settings
src/worker.js               All API routes (port of main.py)
src/schema.js               Database tables
src/gemini.js               Gemini prompt + call
src/quiz.js                 Daily challenge and streak
src/sanitize.js             Article HTML cleaning
src/text.js, images.js      Helpers
public/                     The app: index.html, sw.js (offline), manifest, static/
scripts/import-data.mjs     Copies the Python version's data/ into D1
data/                       Your data from the Python version (for the import)
```
