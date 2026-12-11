/* DashForge share API — one Cloudflare Worker, one KV namespace.
   Stores a published dashboard as bytes (gzip or raw) and hands it back by id.
   Nothing is kept about who published it: no IP, no account, no user agent.

   Abuse limits, because a share service anyone can post to is otherwise a free
   filing cabinet: a per-IP publish budget, a global dashboard cap, and a size cap.
   The per-IP key is hashed and expires within the hour, so it never becomes a
   record of who published what. */

const SITE = 'https://josam999.github.io/DashForge/';
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_DOCS = 400;
const PUBLISH_PER_HOUR = 12;      // per address, enough for real use, useless for filling the store
const PUBLISH_PER_DAY = 40;
const ALLOWED_ORIGINS = [
  'https://josam999.github.io',
  'http://localhost:8080',
  'http://localhost:8099',
  'http://127.0.0.1:8080',
  'http://127.0.0.1:8099',
];

function cors(origin) {
  const ok = ALLOWED_ORIGINS.includes(origin) || !origin;
  return {
    'access-control-allow-origin': ok ? (origin || '*') : ALLOWED_ORIGINS[0],
    'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type,x-edit-key',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
}

function json(body, status = 200, origin = '', extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra, ...cors(origin) },
  });
}

function newId() {
  // 10 characters of a 31-letter alphabet: about 50 bits, not enumerable
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

function newKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function bytesToBase64(bytes) {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(s);
}

/** Constant-time compare, so a wrong edit key cannot be guessed by timing. */
function sameKey(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function digest(value) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** How many dashboards are stored: counted from the keys, not from a counter that can drift. */
async function storedCount(env) {
  let total = 0;
  let cursor;
  for (let page = 0; page < 5; page++) {
    const list = await env.DASH.list({ prefix: 'm:', cursor });
    total += list.keys.length;
    if (list.list_complete) break;
    cursor = list.cursor;
  }
  return total;
}

/** Publishes left for this address in the current window. */
async function takeBudget(env, request) {
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'unknown';
  const now = Date.now();
  const hour = Math.floor(now / 3600000);
  const day = Math.floor(now / 86400000);
  const who = await digest(ip);
  const hourKey = `r:${who}:h:${hour}`;
  const dayKey = `r:${who}:d:${day}`;
  const [hourRaw, dayRaw] = await Promise.all([env.DASH.get(hourKey), env.DASH.get(dayKey)]);
  const hourCount = Number(hourRaw || 0);
  const dayCount = Number(dayRaw || 0);
  if (hourCount >= PUBLISH_PER_HOUR || dayCount >= PUBLISH_PER_DAY) {
    return { ok: false, retryAfter: hourCount >= PUBLISH_PER_HOUR ? 3600 : 86400 };
  }
  // KV allows about one write per second per key; a single key per address per
  // window means a burst lands as a small undercount instead of a failed publish.
  try {
    await env.DASH.put(hourKey, String(hourCount + 1), { expirationTtl: 3600 });
    await env.DASH.put(dayKey, String(dayCount + 1), { expirationTtl: 86400 });
  } catch { /* the budget is a safety net, never a reason to refuse a publish */ }
  return { ok: true };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('origin') || '';
    const path = url.pathname;

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });

    // read-only share page: send people to the site with the id in the hash
    if (request.method === 'GET' && /^\/s\/[A-Za-z0-9]{4,32}$/.test(path)) {
      const id = path.slice(3);
      const meta = await env.DASH.get(`m:${id}`);
      if (!meta) return new Response('This dashboard link does not exist or was deleted.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      return Response.redirect(`${SITE}#v=${id}`, 302);
    }

    if (path === '/' && request.method === 'GET') {
      return new Response(
        'DashForge share API.\n\nPOST /api/publish?enc=gzip|raw  (body: dashboard bytes) -> {id,key,url}\nGET  /api/d/<id>                    -> {enc,payload,meta}\nDELETE /api/d/<id>  (x-edit-key)    -> {deleted}\nGET  /s/<id>                        -> redirect to the read-only view\n',
        { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8', ...cors(origin) } },
      );
    }

    // publish
    if (path === '/api/publish' && request.method === 'POST') {
      const len = Number(request.headers.get('content-length') || 0);
      if (len > MAX_BYTES) return json({ error: 'too_big', limit: MAX_BYTES }, 413, origin);

      const budget = await takeBudget(env, request);
      if (!budget.ok) {
        return json({ error: 'rate_limited', retry_after: budget.retryAfter, per_hour: PUBLISH_PER_HOUR }, 429, origin, { 'retry-after': String(budget.retryAfter) });
      }

      let buf;
      try { buf = await request.arrayBuffer(); } catch { return json({ error: 'unreadable_body' }, 400, origin); }
      if (!buf || buf.byteLength === 0) return json({ error: 'empty_body' }, 400, origin);
      if (buf.byteLength > MAX_BYTES) return json({ error: 'too_big', limit: MAX_BYTES }, 413, origin);

      let total = 0;
      try { total = await storedCount(env); } catch { total = 0; }
      if (total >= MAX_DOCS) return json({ error: 'storage_full', limit: MAX_DOCS }, 507, origin, { 'retry-after': '3600' });

      const enc = url.searchParams.get('enc') === 'raw' ? 'raw' : 'gzip';
      const id = newId();
      const key = newKey();
      const meta = {
        enc,
        bytes: buf.byteLength,
        created: Date.now(),
        title: (url.searchParams.get('title') || '').replace(/[\u0000-\u001f]/g, '').slice(0, 120),
      };
      try {
        await env.DASH.put(`d:${id}`, bytesToBase64(new Uint8Array(buf)));
        await env.DASH.put(`m:${id}`, JSON.stringify(meta));
        await env.DASH.put(`k:${id}`, key);
      } catch (err) {
        return json({ error: 'store_failed' }, 503, origin, { 'retry-after': '30' });
      }
      return json({ id, key, url: `${url.origin}/s/${id}`, bytes: buf.byteLength }, 200, origin);
    }

    // read
    const mRead = path.match(/^\/api\/d\/([A-Za-z0-9]{4,32})$/);
    if (mRead && request.method === 'GET') {
      const id = mRead[1];
      const [payload, metaRaw] = await Promise.all([env.DASH.get(`d:${id}`), env.DASH.get(`m:${id}`)]);
      if (!payload || !metaRaw) return json({ error: 'not_found' }, 404, origin);
      let meta = {};
      try { meta = JSON.parse(metaRaw); } catch { /* keep the payload readable anyway */ }
      return new Response(JSON.stringify({ enc: meta.enc || 'gzip', payload, meta }), {
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'public, max-age=60',
          ...cors(origin),
        },
      });
    }

    // delete
    if (mRead && request.method === 'DELETE') {
      const id = mRead[1];
      const given = request.headers.get('x-edit-key') || '';
      const stored = await env.DASH.get(`k:${id}`);
      if (!stored) return json({ error: 'not_found' }, 404, origin);
      if (!sameKey(given, stored)) return json({ error: 'wrong_key' }, 403, origin);
      await Promise.all([env.DASH.delete(`d:${id}`), env.DASH.delete(`m:${id}`), env.DASH.delete(`k:${id}`)]);
      return json({ deleted: true, id }, 200, origin);
    }

    return json({ error: 'not_found' }, 404, origin);
  },
};
