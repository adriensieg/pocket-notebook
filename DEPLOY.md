# Deploying LearnHub safely

Your words, articles and photos live in the Cloudflare D1 database `learnhub`
(ID `ffc64753-a01f-45fc-ac08-0687aee768eb`). Deploying replaces the app's code only;
it never touches the database.

## Every deploy, in this order
```bash
node scripts/check-config.mjs   # must print ✓ Config checked
npm run count                   # note the numbers
npm run backup                  # copy of everything in backups/
npm run deploy                  # prints ✓ Config checked, uploads ~30 KiB
npm run count                   # same numbers as before
npx wrangler secret list        # APP_PASSWORD and GEMINI_API_KEY
```
Then close and reopen LearnHub on the iPhone (once or twice) to load the new version.

## Never
- `npm run import:remote:ONLY-FOR-FIRST-MIGRATION`: puts old data back over your current data.
- Replace or edit the `database_id` in `wrangler.jsonc`.
- Deploy from a folder where `check-config` doesn't print ✓.

## If something goes wrong
- App broken: `npx wrangler rollback` (previous code; data untouched).
- Data wrong: `npm run restore-point` gives a bookmark for "now". To go back to an older
  bookmark: `npx wrangler d1 time-travel restore learnhub --bookmark=<bookmark>`
  (replaces the whole database with that moment; free plan keeps 7 days).

## Change the Gemini API key
1. Create a new key at https://aistudio.google.com/apikey (**Create API key**) and copy it.
2. In this folder:
   ```bash
   npx wrangler secret put GEMINI_API_KEY
   ```
   Paste the new key when asked (it stays invisible) and press Enter. It replaces the old one
   within seconds; no deploy needed, and the database is not touched.
3. Test: in the app, **Add** → translate a word.
4. Back on aistudio.google.com/apikey, delete the old key.

Type the command exactly as shown: the key only goes in at the prompt, never on the command line.

## Changes in this version (25 Nov 2026, update 3)
- **Links**: select text → 🔗 → a web address (`example.com` becomes `https://example.com`), a
  section of this article, or another article. Without a selection you type the text to show.
  Put the cursor in a link and tap 🔗 to change, open or remove it. Typing a full web address
  followed by a space also makes a link. Links show in blue, underlined; web links open in a new tab.
- **Contents box now also in the editor** (Articles tab), under the title, updated as you type;
  tap an entry to scroll there. Shown as soon as there is one heading (reader and editor).
  Open/closed is remembered on the device.
- No database change.

## Earlier (25 Nov 2026, update 2)
- **Contents + section links**: every heading (large / medium text) gets its own link
  `#/read/<article>/<section>`. Articles with 2+ headings show a **Contents** box at the top of the
  reader; tap an entry to jump there. Tap the **#** next to a heading to copy a link to that section.
- **Paste images**: copy a photo or screenshot, then paste it into the editor; on a computer you can
  also drag image files in. Same resizing / location removal as the photo button.
- **Fix**: after inserting a photo, code block or formula, the cursor now moves below it (before, the
  next thing typed could replace the inserted block).
- No database change.

## Earlier (25 Nov 2026, update 1)
- **Storage gauge** on the Articles tab: % of the 500 MB free database used, and roughly how many
  more articles like yours fit. Read-only; asked once per session.
- **Formulas (LaTeX)**: ∑ button → type LaTeX (with quick-insert buttons and a live preview), in the
  sentence or on its own line. Tap a formula to edit it. Drawn with KaTeX in the editor and reader.
- **Text colours** red, blue, green and **highlights** yellow, green, blue: colours button (A with a
  coloured line) → second row; ⊘ removes colour, Done closes it.
- **Inline code**: type a word between backticks (`` `myVar` ``) or use the `x` button. Typing ``` on
  an empty line opens the code-snippet sheet.
- No database change: existing articles keep their formatting (the old red text is now one of the colours).

## Previous version (15 Oct 2026)
- Code snippets keep their line breaks and indentation in the editor.
