// Safety check run before every deploy: refuses to publish unless this folder is the real
// project, linked to your live database. (Without it, Wrangler can replace the app with a
// plain static site that has no access to your data.)
import fs from 'node:fs';
const EXPECTED_DB = 'ffc64753-a01f-45fc-ac08-0687aee768eb';
const stop = (msg) => { console.error(`\n✋ Deploy stopped: ${msg}\n   Nothing was published. Your app and data are unchanged.\n`); process.exit(1); };
if (!fs.existsSync('wrangler.jsonc')) stop('there is no wrangler.jsonc in this folder. Run the deploy from the learnhub-complete folder.');
const cfg = fs.readFileSync('wrangler.jsonc', 'utf8');
if (!cfg.includes(EXPECTED_DB)) stop(`wrangler.jsonc is not linked to your database (${EXPECTED_DB}).`);
if (!/"main"\s*:\s*"src\/worker\.js"/.test(cfg)) stop('wrangler.jsonc does not point to the app code (src/worker.js).');
for (const f of ['src/worker.js', 'public/index.html', 'public/static/app.js', 'public/static/editor.bundle.js']) {
  if (!fs.existsSync(f)) stop(`${f} is missing: this folder is incomplete.`);
}
console.log('✓ Config checked: full app, linked to your database.');
