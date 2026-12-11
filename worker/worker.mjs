/* DashForge share API — one Cloudflare Worker, one KV namespace.
   Stores a published dashboard as bytes (gzip or raw) and hands it back by id.
   Nothing is kept about who published it: no IP, no account, no user agent. */

const SITE = 'https://josam999.github.io/DashForge/';
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_DOCS = 400;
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

function json(body, status = 200, origin = '') {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors(origin) },
  });
}

function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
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
      let buf;
      try { buf = await request.arrayBuffer(); } catch { return json({ error: 'unreadable_body' }, 400, origin); }
      if (!buf || buf.byteLength === 0) return json({ error: 'empty_body' }, 400, origin);
      if (buf.byteLength > MAX_BYTES) return json({ error: 'too_big', limit: MAX_BYTES }, 413, origin);

      const enc = url.searchParams.get('enc') === 'raw' ? 'raw' : 'gzip';
      const total = Number(await env.DASH.get('count') || 0);
      if (total >= MAX_DOCS) return json({ error: 'storage_full', limit: MAX_DOCS }, 507, origin);

      const id = newId();
      const key = newKey();
      const meta = {
        enc,
        bytes: buf.byteLength,
        created: Date.now(),
        title: (url.searchParams.get('title') || '').slice(0, 120),
      };
      await env.DASH.put(`d:${id}`, bytesToBase64(new Uint8Array(buf)));
      await env.DASH.put(`m:${id}`, JSON.stringify(meta));
      await env.DASH.put(`k:${id}`, key);
      await env.DASH.put('count', String(total + 1));
      return json({ id, key, url: `${url.origin}/s/${id}`, bytes: buf.byteLength }, 200, origin);
    }

    // read
    const mRead = path.match(/^\/api\/d\/([A-Za-z0-9]{4,32})$/);
    if (mRead && request.method === 'GET') {
      const id = mRead[1];
      const [payload, metaRaw] = await Promise.all([env.DASH.get(`d:${id}`), env.DASH.get(`m:${id}`)]);
      if (!payload || !metaRaw) return json({ error: 'not_found' }, 404, origin);
      let meta = {};
      try { meta = JSON.parse(metaRaw); } catch {}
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
      if (given !== stored) return json({ error: 'wrong_key' }, 403, origin);
      await Promise.all([env.DASH.delete(`d:${id}`), env.DASH.delete(`m:${id}`), env.DASH.delete(`k:${id}`)]);
      const total = Number(await env.DASH.get('count') || 0);
      if (total > 0) await env.DASH.put('count', String(total - 1));
      return json({ deleted: true, id }, 200, origin);
    }

    return json({ error: 'not_found' }, 404, origin);
  },
};
