// Gemini call — same prompt, schema and error messages as main.py.
// The key is the GEMINI_API_KEY Workers Secret (env.GEMINI_API_KEY).
import { HttpError } from './http.js';

export const TRANSLATE_PROMPT = (text) => `You help a native French speaker who is learning English.
The user typed an expression, word or sentence that is either in English or in French.

1. Detect whether the input is English ("en") or French ("fr").
2. Give the natural English expression and its natural French equivalent.
   - If the input is English, "english" is the input (typos fixed) and "french" is the translation.
   - If the input is French, "french" is the input (typos fixed) and "english" is the most
     idiomatic English equivalent (an idiom for an idiom when one exists).
3. Write ONE natural example sentence IN ENGLISH ONLY that uses the English expression in
   a realistic everyday or professional context. Never write the example in French.
4. "synonyms": 2 to 4 ENGLISH synonyms or English expressions with the same meaning as the
   English expression (common, natural ones first). English only, never French. Do not
   repeat the English expression itself. Empty list only if there is truly none.

Input: ${text}`;

export const TRANSLATE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    detected_language: { type: 'STRING', enum: ['en', 'fr'] },
    english: { type: 'STRING' },
    french: { type: 'STRING' },
    example: { type: 'STRING' },
    synonyms: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['detected_language', 'english', 'french', 'example', 'synonyms'],
  propertyOrdering: ['detected_language', 'english', 'french', 'example', 'synonyms'],
};

export async function callGemini(env, prompt, schema) {
  if (!env.GEMINI_API_KEY) {
    throw new HttpError(503, 'Gemini is not set up. Add the GEMINI_API_KEY secret (npx wrangler secret put GEMINI_API_KEY).');
  }
  const model = env.GEMINI_MODEL || 'gemini-flash-latest';
  let r;
  try {
    r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.4, responseMimeType: 'application/json', responseSchema: schema },
      }),
      signal: AbortSignal.timeout(30000),
    });
  } catch (err) {
    throw new HttpError(502, `Could not reach Gemini: ${err.name || 'NetworkError'}`);
  }
  if (r.status !== 200) {
    const raw = await r.text();
    let msg = raw;
    try { msg = JSON.parse(raw)?.error?.message || raw; } catch { /* keep raw text */ }
    throw new HttpError(502, `Gemini error (${r.status}): ${String(msg).slice(0, 300)}`);
  }
  try {
    const data = await r.json();
    const parts = data.candidates[0].content.parts;
    const text = parts.filter((p) => !p.thought).map((p) => p.text || '').join('');
    return JSON.parse(text);
  } catch {
    throw new HttpError(502, 'Gemini returned an unexpected answer. Try again.');
  }
}
