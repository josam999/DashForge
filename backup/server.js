/* DashForge backup store.
   Same endpoints as the Cloudflare Worker, so the app can fall back to it:
   POST /api/publish?enc=gzip|raw -> {id,key,url}
   GET  /api/d/<id>               -> {enc,payload,meta}
   DELETE /api/d/<id> (x-edit-key)-> {deleted}
   Dashboards live in Postgres when DATABASE_URL is set, otherwise in a local file. */

const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const PORT = process.env.PORT || 8080;
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_DOCS = 400;
const PUBLISH_PER_HOUR = 12;
const PUBLISH_PER_DAY = 40;
const FILE = path.join(__dirname, 'data', 'dashboards.json');
const ALLOWED = new Set([
  'https://josam999.github.io',
  'http://localhost:8080',
  'http://localhost:8099',
  'http://127.0.0.1:8080',
  'http://127.0.0.1:8099',
]);

/* Per-address publish budget, kept in memory: this service is one process, and
   the counter is only ever a safety net, never a record of who published. */
const budget = new Map();
function takeBudget(ip) {
  const now = Date.now();
  const hour = Math.floor(now / 3600000);
  const day = Math.floor(now / 86400000);
  const entry = budget.get(ip) || { hour, day, h: 0, d: 0 };
  if (entry.hour !== hour) { entry.hour = hour; entry.h = 0; }
  if (entry.day !== day) { entry.day = day; entry.d = 0; }
  entry.h++;
  entry.d++;
  budget.set(ip, entry);
  if (budget.size > 5000) {
    for (const [k, v] of budget) { if (v.day !== day) budget.delete(k); }
  }
  if (entry.h > PUBLISH_PER_HOUR) return { ok: false, retryAfter: 3600 };
  if (entry.d > PUBLISH_PER_DAY) return { ok: false, retryAfter: 86400 };
  return { ok: true };
}

let pool = null;
if (process.env.DATABASE_URL) {
  const { Pool } = require('pg');
  // the URL may carry sslmode=verify-full; the driver's own ssl option is what we set here
  const url = String(process.env.DATABASE_URL).replace(/([?&])sslmode=[^&]*/g, '$1').replace(/[?&]$/, '');
  pool = new Pool({
    connectionString: url,
    ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false },
  });
  pool.query(`CREATE TABLE IF NOT EXISTS dashboards (
    id text PRIMARY KEY,
    payload text NOT NULL,
    edit_key text NOT NULL,
    enc text NOT NULL,
    meta jsonb NOT NULL,
    created timestamptz NOT NULL DEFAULT now()
  )`).then(() => console.log('dashboards table ready')).catch((e) => console.error('db init failed', e.message));
}

function readFileStore() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; }
}
function writeFileStore(data) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(data));
}

async function put(id, payload, editKey, enc, meta) {
  if (pool) {
    await pool.query('INSERT INTO dashboards (id, payload, edit_key, enc, meta) VALUES ($1,$2,$3,$4,$5)', [id, payload, editKey, enc, meta]);
    return;
  }
  const all = readFileStore();
  all[id] = { payload, editKey, enc, meta };
  writeFileStore(all);
}
async function get(id) {
  if (pool) {
    const r = await pool.query('SELECT payload, enc, meta FROM dashboards WHERE id=$1', [id]);
    return r.rows[0] || null;
  }
  const all = readFileStore();
  return all[id] || null;
}
async function keyOf(id) {
  if (pool) {
    const r = await pool.query('SELECT edit_key FROM dashboards WHERE id=$1', [id]);
    return r.rows[0] ? r.rows[0].edit_key : null;
  }
  const all = readFileStore();
  return all[id] ? all[id].editKey : null;
}
async function del(id) {
  if (pool) { await pool.query('DELETE FROM dashboards WHERE id=$1', [id]); return; }
  const all = readFileStore();
  delete all[id];
  writeFileStore(all);
}
async function count() {
  if (pool) {
    const r = await pool.query('SELECT count(*)::int AS n FROM dashboards');
    return r.rows[0].n;
  }
  return Object.keys(readFileStore()).length;
}

function cors(origin) {
  const ok = !origin || ALLOWED.has(origin);
  return {
    'access-control-allow-origin': ok ? (origin || '*') : 'https://josam999.github.io',
    'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type,x-edit-key',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
}
function send(res, status, body, origin, extra = {}) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra, ...cors(origin) });
  res.end(payload);
}
// 12 hex characters: about 48 bits, not enumerable
const newId = () => crypto.randomBytes(6).toString('hex');
const newKey = () => crypto.randomBytes(24).toString('hex');

/** Constant-time compare, so a wrong edit key cannot be guessed by timing. */
function sameKey(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return crypto.timingSafeEqual(x, y);
}

function bodyOf(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BYTES) { reject(new Error('too_big')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = url.pathname;

  if (req.method === 'OPTIONS') { res.writeHead(204, cors(origin)); res.end(); return; }

  if (p === '/' || p === '/health') {
    return send(res, 200, { ok: true, service: 'dashforge-backup', docs: await count() }, origin);
  }

  if (p === '/api/publish' && req.method === 'POST') {
    const ip = (req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
    const left = takeBudget(ip);
    if (!left.ok) return send(res, 429, { error: 'rate_limited', retry_after: left.retryAfter, per_hour: PUBLISH_PER_HOUR }, origin, { 'retry-after': String(left.retryAfter) });
    try {
      const buf = await bodyOf(req);
      if (!buf.length) return send(res, 400, { error: 'empty_body' }, origin);
      if (buf.length > MAX_BYTES) return send(res, 413, { error: 'too_big', limit: MAX_BYTES }, origin);
      if ((await count()) >= MAX_DOCS) return send(res, 507, { error: 'storage_full', limit: MAX_DOCS }, origin, { 'retry-after': '3600' });
      const enc = url.searchParams.get('enc') === 'raw' ? 'raw' : 'gzip';
      const id = newId();
      const key = newKey();
      const meta = {
        enc,
        bytes: buf.length,
        created: Date.now(),
        title: (url.searchParams.get('title') || '').replace(/[\u0000-\u001f]/g, '').slice(0, 120),
      };
      await put(id, buf.toString('base64'), key, enc, meta);
      return send(res, 200, { id, key, url: `https://josam999.github.io/DashForge/#v=${id}`, bytes: buf.length, host: 'reverhost' }, origin);
    } catch (e) {
      return send(res, e.message === 'too_big' ? 413 : 500, { error: e.message }, origin);
    }
  }

  const m = p.match(/^\/api\/d\/([A-Za-z0-9]{4,32})$/);
  if (m && req.method === 'GET') {
    const row = await get(m[1]);
    if (!row) return send(res, 404, { error: 'not_found' }, origin);
    let meta = row.meta;
    if (typeof meta === 'string') { try { meta = JSON.parse(meta); } catch { meta = {}; } }
    return send(res, 200, { enc: row.enc || (meta && meta.enc) || 'gzip', payload: row.payload, meta }, origin);
  }
  if (m && req.method === 'DELETE') {
    const given = req.headers['x-edit-key'] || '';
    const stored = await keyOf(m[1]);
    if (!stored) return send(res, 404, { error: 'not_found' }, origin);
    if (!sameKey(String(given), String(stored))) return send(res, 403, { error: 'wrong_key' }, origin);
    await del(m[1]);
    return send(res, 200, { deleted: true, id: m[1] }, origin);
  }

  return send(res, 404, { error: 'not_found' }, origin);
});

server.listen(PORT, () => console.log('dashforge-backup listening on ' + PORT));
