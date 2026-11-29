// Small HTTP helpers. Errors use FastAPI's shape {"detail": "..."} so the
// front-end works unchanged.

export class HttpError extends Error {
  constructor(status, detail) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });

export const noContent = () => new Response(null, { status: 204 });

export async function readJson(request, maxBytes = 4_500_000) {
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > maxBytes) throw new HttpError(413, 'Request is too large');
  try {
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw new HttpError(422, 'Invalid JSON body');
  }
}

/** Minimal validation in the spirit of the Pydantic models. */
export function str(body, name, { min = 0, max = Infinity, def } = {}) {
  let v = body[name];
  if (v === undefined || v === null) {
    if (def !== undefined) return def;
    throw new HttpError(422, `${name}: field required`);
  }
  if (typeof v !== 'string') throw new HttpError(422, `${name}: must be text`);
  if (v.length < min) throw new HttpError(422, `${name}: can't be empty`);
  if (v.length > max) throw new HttpError(422, `${name}: at most ${max} characters`);
  return v;
}
