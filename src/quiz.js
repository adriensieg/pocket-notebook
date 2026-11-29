// Daily challenge — ported from _build_quiz() and _streak() in main.py.

/** Seeded random generator so the daily set is the same all day. */
function seededRandom(seed) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rnd) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
const sample = (arr, k, rnd) => shuffle([...arr], rnd).slice(0, k);

export function buildQuiz(items, size, seed = null) {
  if (items.length < 3) return [];
  const rnd = seed ? seededRandom(seed) : Math.random;
  const picks = sample(items, Math.min(size, items.length), rnd);
  const questions = [];
  for (const item of picks) {
    const pool = [...new Set(items.map((v) => v.french))]
      .filter((f) => f.toLowerCase() !== item.french.toLowerCase())
      .sort();
    if (pool.length < 2) continue;
    const options = shuffle([...sample(pool, 2, rnd), item.french], rnd);
    questions.push({ id: item.id, english: item.english, example: item.example, options, answer: options.indexOf(item.french) });
  }
  return questions;
}

/** Today's date (YYYY-MM-DD) in the app's time zone. */
export function today(timeZone) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

const prevDay = (iso) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

export function streak(days, todayIso) {
  const set = new Set(days);
  let day = todayIso;
  let count = 0;
  if (!set.has(day)) day = prevDay(day);
  while (set.has(day)) {
    count++;
    day = prevDay(day);
  }
  return count;
}
