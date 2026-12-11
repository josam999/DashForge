/* DashForge — charts drawn as SVG. No chart library, so Arabic labels and RTL come out right. */

// Power BI default palette, in order.
export const PALETTE = ['#118DFF', '#12239E', '#E66C37', '#6B007B', '#E044A7', '#744EC2', '#D9B300', '#D64550'];
export const ACCENT = '#118DFF';
export const NEUTRAL = '#A19F9D';
export const GRID = '#E1DFDD';
export const AXIS = '#605E5C';
export const INK = '#252423';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function fmtNum(n, locale = 'en', compact = false, unit = '') {
  if (n == null || !Number.isFinite(n)) return '—';
  const opts = compact
    ? { notation: 'compact', maximumFractionDigits: 1 }
    : { maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2 };
  let s;
  try { s = new Intl.NumberFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', opts).format(n); }
  catch { s = String(Math.round(n)); }
  return unit === '%' ? s + '%' : s;
}

export function fmtDate(ms, locale = 'en', mode = 'day') {
  const d = new Date(ms);
  const loc = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  try {
    if (mode === 'year') return new Intl.DateTimeFormat(loc, { year: 'numeric' }).format(d);
    if (mode === 'month') {
      const sameYear = new Date().getFullYear() === d.getFullYear();
      return new Intl.DateTimeFormat(loc, sameYear ? { month: 'short' } : { month: 'short', year: 'numeric' }).format(d);
    }
    if (mode === 'hour') return new Intl.DateTimeFormat(loc, { month: 'short', day: 'numeric', hour: '2-digit' }).format(d);
    return new Intl.DateTimeFormat(loc, { year: '2-digit', month: 'short', day: 'numeric' }).format(d);
  } catch { return d.toISOString().slice(0, 10); }
}

/* ---------- aggregation ---------- */

export function dateBucket(rows, colIndex) {
  let min = Infinity, max = -Infinity;
  for (const r of rows) { const v = r[colIndex]; if (v == null) continue; if (v < min) min = v; if (v > max) max = v; }
  if (!Number.isFinite(min)) return { mode: 'day', min, max };
  const span = max - min;
  const day = 86400000;
  if (span <= 2 * day) return { mode: 'hour', min, max };
  if (span <= 62 * day) return { mode: 'day', min, max };
  if (span <= 730 * day) return { mode: 'month', min, max };
  return { mode: 'year', min, max };
}

function bucketKey(ms, mode) {
  const d = new Date(ms);
  if (mode === 'hour') return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()).getTime();
  if (mode === 'day') return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  if (mode === 'month') return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  return new Date(d.getFullYear(), 0, 1).getTime();
}

function aggregate(values, agg) {
  const nums = values.filter((v) => v != null && Number.isFinite(v));
  if (agg === 'count') return values.length;
  if (!nums.length) return null;
  if (agg === 'sum') return nums.reduce((a, b) => a + b, 0);
  if (agg === 'avg') return nums.reduce((a, b) => a + b, 0) / nums.length;
  if (agg === 'min') return Math.min(...nums);
  if (agg === 'max') return Math.max(...nums);
  return null;
}

/** Groups the rows the way a chart spec asks for. */
export function aggregateRows(rows, ds, spec) {
  const dimCol = spec.dim ? ds.columns.find((c) => c.key === spec.dim) : null;
  const mCol = spec.measure ? ds.columns.find((c) => c.key === spec.measure) : null;
  const agg = spec.agg || (mCol ? 'sum' : 'count');

  if (!dimCol) return null;

  const groups = new Map();
  let mode = null;
  if (dimCol.type === 'date') mode = dateBucket(rows, dimCol.index).mode;

  for (const r of rows) {
    let raw = r[dimCol.index];
    if (raw == null || raw === '') continue;
    let key, label;
    if (dimCol.type === 'date') {
      key = bucketKey(raw, mode);
      label = fmtDate(key, spec.locale || 'en', mode);
    } else {
      key = String(raw);
      label = key;
    }
    let g = groups.get(key);
    if (!g) { g = { key, label, values: [], count: 0 }; groups.set(key, g); }
    g.count++;
    if (mCol) g.values.push(r[mCol.index]);
  }

  let list = [...groups.values()].map((g) => ({
    key: g.key,
    label: g.label,
    value: mCol ? aggregate(g.values, agg) : g.count,
    count: g.count,
  })).filter((g) => g.value != null);

  if (dimCol.type === 'date') {
    list.sort((a, b) => a.key - b.key);
  } else {
    const sort = spec.sort || 'desc';
    if (sort === 'asc') list.sort((a, b) => a.value - b.value);
    else if (sort === 'label') list.sort((a, b) => String(a.label).localeCompare(String(b.label)));
    else list.sort((a, b) => b.value - a.value);
    const limit = spec.limit || 10;
    if (list.length > limit) {
      const head = list.slice(0, limit);
      if (spec.others) {
        const rest = list.slice(limit);
        head.push({
          key: '__others',
          label: spec.otherLabel || 'Other',
          value: rest.reduce((sum, d) => sum + (d.value || 0), 0),
          count: rest.reduce((sum, d) => sum + (d.count || 0), 0),
          isOthers: true,
        });
      }
      list = head;
    }
  }
  return { list, mode, dimCol, mCol, agg };
}

function histogram(rows, colIndex, bins = 10) {
  const nums = rows.map((r) => r[colIndex]).filter((v) => v != null && Number.isFinite(v));
  if (!nums.length) return [];
  const min = Math.min(...nums), max = Math.max(...nums);
  if (min === max) return [{ label: fmtNum(min), value: nums.length, from: min, to: max }];
  const width = (max - min) / bins;
  const out = [];
  for (let i = 0; i < bins; i++) {
    const from = min + i * width, to = i === bins - 1 ? max : from + width;
    out.push({ from, to, value: 0, label: '' });
  }
  for (const n of nums) {
    let i = Math.floor((n - min) / width);
    if (i >= bins) i = bins - 1;
    out[i].value++;
  }
  return out;
}

/* ---------- svg helpers ---------- */

function niceTicks(max, count = 4) {
  if (!(max > 0)) return [0];
  const raw = max / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  const ticks = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(v);
  // the axis has to reach the biggest value, or marks draw above the plot
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

function truncate(s, n) {
  s = String(s);
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function axes(W, H, pad, max, locale, unit) {
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const plotH = H - pad.t - pad.b;
  let g = '';
  for (const t of ticks) {
    const y = pad.t + plotH - (t / top) * plotH;
    g += `<line x1="${pad.l}" y1="${y.toFixed(1)}" x2="${W - pad.r}" y2="${y.toFixed(1)}" stroke="#E1DFDD" stroke-width="1"/>`;
    g += `<text x="${pad.l - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="#605E5C">${esc(fmtNum(t, locale, true, unit))}</text>`;
  }
  return { g, top };
}

/* ---------- chart renderers ---------- */

function renderBar(rows, ds, spec, W, H) {
  const a = aggregateRows(rows, ds, spec);
  if (!a || !a.list.length) return null;
  const list = a.list;
  const pad = { t: 14, r: 10, b: 44, l: 46 };
  const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
  const max = Math.max(...list.map((d) => d.value), 0);
  const { g, top } = axes(W, H, pad, max, spec.locale, a.mCol && a.mCol.unit);
  const bw = plotW / list.length;
  const barW = Math.max(4, Math.min(56, bw * 0.66));
  let bars = '';
  list.forEach((d, i) => {
    const h = top ? Math.max(1, (d.value / top) * plotH) : 1;
    const x = pad.l + i * bw + (bw - barW) / 2;
    const y = pad.t + plotH - h;
    bars += `<rect class="hit" data-tip="${esc(d.label)} · ${esc(fmtNum(d.value, spec.locale, false, a.mCol && a.mCol.unit))}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${d.isOthers ? NEUTRAL : ACCENT}"><title>${esc(d.label)}: ${esc(fmtNum(d.value, spec.locale, false, a.mCol && a.mCol.unit))}</title></rect>`;
    if (list.length <= 8) {
      bars += `<text x="${(x + barW / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#605E5C">${esc(fmtNum(d.value, spec.locale, true, a.mCol && a.mCol.unit))}</text>`;
    }
    const rot = list.length > 6;
    const lx = pad.l + i * bw + bw / 2;
    if (rot) {
      bars += `<text x="${lx.toFixed(1)}" y="${(pad.t + plotH + 12).toFixed(1)}" font-size="9.5" fill="#605E5C" text-anchor="end" transform="rotate(-35 ${lx.toFixed(1)} ${(pad.t + plotH + 12).toFixed(1)})">${esc(truncate(d.label, 14))}</text>`;
    } else {
      bars += `<text x="${lx.toFixed(1)}" y="${(pad.t + plotH + 14).toFixed(1)}" font-size="9.5" fill="#605E5C" text-anchor="middle">${esc(truncate(d.label, 12))}</text>`;
    }
  });
  return g + bars;
}

function renderHBar(rows, ds, spec, W, H) {
  const a = aggregateRows(rows, ds, spec);
  if (!a || !a.list.length) return null;
  const list = a.list.slice(0, (spec.limit || 8) + 1);
  const labelW = Math.min(132, Math.max(64, Math.round(W * 0.3)));
  const valueW = 54;
  const padL = labelW + 10;
  const plotW = Math.max(40, W - padL - valueW);
  const rowH = Math.min(32, (H - 12) / list.length);
  const max = Math.max(...list.map((d) => d.value), 0);
  const chars = Math.max(6, Math.floor(labelW / 6.6));
  let out = '';
  list.forEach((d, i) => {
    const y = 6 + i * rowH;
    const w = max ? Math.max(2, (d.value / max) * plotW) : 2;
    out += `<text x="${labelW}" y="${(y + rowH / 2 + 3.5).toFixed(1)}" text-anchor="end" font-size="11" fill="#605E5C">${esc(truncate(d.label, chars))}</text>`;
    out += `<rect x="${padL}" y="${(y + 4).toFixed(1)}" width="${plotW}" height="${(rowH - 9).toFixed(1)}" rx="3" fill="#F3F2F1"/>`;
    out += `<rect class="hit" data-tip="${esc(d.label)} · ${esc(fmtNum(d.value, spec.locale, false, a.mCol && a.mCol.unit))}" x="${padL}" y="${(y + 4).toFixed(1)}" width="${w.toFixed(1)}" height="${(rowH - 9).toFixed(1)}" rx="3" fill="${d.isOthers ? NEUTRAL : ACCENT}"><title>${esc(d.label)}: ${esc(fmtNum(d.value, spec.locale, false, a.mCol && a.mCol.unit))}</title></rect>`;
    out += `<text x="${(W - 6).toFixed(1)}" y="${(y + rowH / 2 + 3.5).toFixed(1)}" text-anchor="end" font-size="11" fill="#252423">${esc(fmtNum(d.value, spec.locale, true, a.mCol && a.mCol.unit))}</text>`;
  });
  return out;
}

function renderLine(rows, ds, spec, W, H, area = false) {
  const a = aggregateRows(rows, ds, spec);
  if (!a || a.list.length < 2) return null;
  const list = a.list;
  const pad = { t: 16, r: 14, b: spec.axisTitles ? 62 : 40, l: spec.axisTitles ? 78 : 48 };
  const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
  const max = Math.max(...list.map((d) => d.value), 0);
  const { g, top } = axes(W, H, pad, max, spec.locale, a.mCol && a.mCol.unit);
  const xAt = (i) => pad.l + (list.length === 1 ? plotW / 2 : (i / (list.length - 1)) * plotW);
  const yAt = (v) => pad.t + plotH - (top ? (v / top) * plotH : 0);
  let path = '';
  list.forEach((d, i) => { path += (i ? ' L' : 'M') + xAt(i).toFixed(1) + ' ' + yAt(d.value).toFixed(1); });
  let out = g;
  if (area) {
    out += `<path d="${path} L${xAt(list.length - 1).toFixed(1)} ${(pad.t + plotH).toFixed(1)} L${xAt(0).toFixed(1)} ${(pad.t + plotH).toFixed(1)} Z" fill="${ACCENT}" opacity="0.16"/>`;
  }
  out += `<path d="${path}" fill="none" stroke="${ACCENT}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
  const step = Math.ceil(list.length / (W < 430 ? 5 : 8));
  list.forEach((d, i) => {
    if (list.length <= 60 || i % step === 0) {
      out += `<circle class="hit" data-tip="${esc(d.label)} · ${esc(fmtNum(d.value, spec.locale, false, a.mCol && a.mCol.unit))}" cx="${xAt(i).toFixed(1)}" cy="${yAt(d.value).toFixed(1)}" r="${list.length > 40 ? 2.4 : 4}" fill="#FFFFFF" stroke="${ACCENT}" stroke-width="2"><title>${esc(d.label)}: ${esc(fmtNum(d.value, spec.locale, false, a.mCol && a.mCol.unit))}</title></circle>`;
    }
    if (i % step === 0) {
      const lx = xAt(i).toFixed(1), ly = (pad.t + plotH + 16).toFixed(1);
      if ((W < 430 && list.length > 5) || list.length > 9) {
        out += `<text x="${lx}" y="${ly}" font-size="10" fill="#605E5C" text-anchor="end" transform="rotate(-32 ${lx} ${ly})">${esc(truncate(d.label, 12))}</text>`;
      } else {
        out += `<text x="${lx}" y="${ly}" font-size="10.5" fill="#605E5C" text-anchor="middle">${esc(truncate(d.label, 11))}</text>`;
      }
    }
  });
  if (spec.axisTitles) {
    const yName = a.mCol ? a.mCol.name : '';
    const xName = a.dimCol ? a.dimCol.name : '';
    const cy = (pad.t + plotH / 2).toFixed(1);
    out += `<text x="14" y="${cy}" font-size="10.5" fill="#605E5C" text-anchor="middle" transform="rotate(-90 14 ${cy})">${esc(truncate(yName, 24))}</text>`;
    out += `<text x="${(pad.l + plotW / 2).toFixed(1)}" y="${(H - 6).toFixed(1)}" font-size="10" fill="#605E5C" text-anchor="middle">${esc(truncate(xName, 30))}</text>`;
  }
  return out;
}

function renderPie(rows, ds, spec, W, H) {
  const a = aggregateRows(rows, ds, { ...spec, limit: 999 });
  if (!a || !a.list.length) return null;
  let list = [...a.list].sort((x, y) => y.value - x.value);
  if (list.length > 6) {
    const head = list.slice(0, 5);
    const rest = list.slice(5).reduce((s, d) => s + d.value, 0);
    list = head.concat([{ label: spec.otherLabel || 'Other', value: rest }]);
  }
  const total = list.reduce((s, d) => s + d.value, 0) || 1;
  const cx = W / 2, cy = 96, r = Math.min(78, W * 0.24);
  let ang = -Math.PI / 2, out = '';
  list.forEach((d, i) => {
    const frac = d.value / total;
    const end = ang + frac * Math.PI * 2;
    const large = frac > 0.5 ? 1 : 0;
    const x1 = cx + r * Math.cos(ang), y1 = cy + r * Math.sin(ang);
    const x2 = cx + r * Math.cos(end), y2 = cy + r * Math.sin(end);
    const tip = `data-tip="${esc(d.label)} · ${esc(fmtNum(d.value, spec.locale, false, a.mCol && a.mCol.unit))}"`;
    const sliceFill = d.isOthers ? NEUTRAL : PALETTE[i % PALETTE.length];
    const title = `<title>${esc(d.label)}: ${esc(fmtNum(d.value, spec.locale, false, a.mCol && a.mCol.unit))}</title>`;
    if (frac > 0.999) {
      out += `<circle class="hit" ${tip} cx="${cx}" cy="${cy}" r="${r}" fill="${sliceFill}">${title}</circle>`;
    } else {
      out += `<path class="hit" ${tip} d="M${cx} ${cy} L${x1.toFixed(1)} ${y1.toFixed(1)} A${r} ${r} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z" fill="${sliceFill}">${title}</path>`;
    }
    ang = end;
  });
  out += `<circle cx="${cx}" cy="${cy}" r="${(r * 0.58).toFixed(1)}" fill="#FFFFFF"/>`;
  const cols = 2;
  const colW = (W - 24) / cols;
  list.forEach((d, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const lx = 12 + col * colW;
    const ly = 190 + row * 22;
    out += `<rect x="${lx}" y="${(ly - 8).toFixed(1)}" width="9" height="9" rx="2" fill="${d.isOthers ? NEUTRAL : PALETTE[i % PALETTE.length]}"/>`;
    out += `<text x="${lx + 14}" y="${ly.toFixed(1)}" font-size="10.5" fill="#605E5C">${esc(truncate(d.label, Math.max(10, Math.floor(colW / 8) - 4)))}</text>`;
    out += `<text x="${lx + colW - 8}" y="${ly.toFixed(1)}" text-anchor="end" font-size="10.5" fill="#605E5C">${esc(fmtNum(Math.round((d.value / total) * 100), spec.locale))}%</text>`;
  });
  return out;
}

function renderScatter(rows, ds, spec, W, H) {
  const xCol = ds.columns.find((c) => c.key === spec.dim);
  const yCol = ds.columns.find((c) => c.key === spec.measure);
  if (!xCol || !yCol) return null;
  const pts = [];
  for (const r of rows) {
    const x = r[xCol.index], y = r[yCol.index];
    if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    pts.push([x, y]);
  }
  if (pts.length < 2) return null;
  const sample = pts.length > 1500 ? pts.filter((_, i) => i % Math.ceil(pts.length / 1500) === 0) : pts;
  const pad = { t: 12, r: 12, b: 34, l: 50 };
  const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
  const xs = sample.map((p) => p[0]), ys = sample.map((p) => p[1]);
  const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
  const xAt = (v) => pad.l + (xmax === xmin ? plotW / 2 : ((v - xmin) / (xmax - xmin)) * plotW);
  const yAt = (v) => pad.t + plotH - (ymax === ymin ? plotH / 2 : ((v - ymin) / (ymax - ymin)) * plotH);
  let out = `<line x1="${pad.l}" y1="${pad.t + plotH}" x2="${W - pad.r}" y2="${pad.t + plotH}" stroke="#E1DFDD"/>`;
  out += `<line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${pad.t + plotH}" stroke="#E1DFDD"/>`;
  for (const p of sample) {
    out += `<circle cx="${xAt(p[0]).toFixed(1)}" cy="${yAt(p[1]).toFixed(1)}" r="2.8" fill="${ACCENT}" opacity="0.62"><title>${esc(fmtNum(p[0], spec.locale))}, ${esc(fmtNum(p[1], spec.locale))}</title></circle>`;
  }
  out += `<text x="${(pad.l + plotW / 2).toFixed(1)}" y="${(H - 6).toFixed(1)}" font-size="9.5" fill="#605E5C" text-anchor="middle">${esc(truncate(xCol.name, 26))}</text>`;
  out += `<text x="10" y="${(pad.t + plotH / 2).toFixed(1)}" font-size="9.5" fill="#605E5C" text-anchor="middle" transform="rotate(-90 10 ${(pad.t + plotH / 2).toFixed(1)})">${esc(truncate(yCol.name, 22))}</text>`;
  out += `<text x="${pad.l - 6}" y="${(pad.t + plotH + 12).toFixed(1)}" font-size="9" fill="#605E5C" text-anchor="end">${esc(fmtNum(xmin, spec.locale, true))}</text>`;
  out += `<text x="${W - pad.r}" y="${(pad.t + plotH + 12).toFixed(1)}" font-size="9" fill="#605E5C" text-anchor="end">${esc(fmtNum(xmax, spec.locale, true))}</text>`;
  return out;
}

function renderHist(rows, ds, spec, W, H) {
  const col = ds.columns.find((c) => c.key === spec.measure);
  if (!col) return null;
  const bins = histogram(rows, col.index, 10);
  if (!bins.length) return null;
  const pad = { t: 14, r: 10, b: 40, l: 46 };
  const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
  const max = Math.max(...bins.map((b) => b.value), 0);
  const { g, top } = axes(W, H, pad, max, spec.locale);
  const bw = plotW / bins.length;
  let out = g;
  bins.forEach((b, i) => {
    const h = top ? Math.max(1, (b.value / top) * plotH) : 1;
    const x = pad.l + i * bw + 1;
    out += `<rect class="hit" data-tip="${esc(fmtNum(b.from, spec.locale))} – ${esc(fmtNum(b.to, spec.locale))}: ${b.value}" x="${x.toFixed(1)}" y="${(pad.t + plotH - h).toFixed(1)}" width="${Math.max(2, bw - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${ACCENT}" opacity="0.85"><title>${esc(fmtNum(b.from, spec.locale))} – ${esc(fmtNum(b.to, spec.locale))}: ${b.value}</title></rect>`;
    if (i % Math.ceil(bins.length / 5) === 0) {
      out += `<text x="${(x + bw / 2).toFixed(1)}" y="${(pad.t + plotH + 14).toFixed(1)}" font-size="9" fill="#605E5C" text-anchor="middle">${esc(fmtNum(b.from, spec.locale, true))}</text>`;
    }
  });
  out += `<text x="${W - pad.r}" y="${(H - 4).toFixed(1)}" font-size="9" fill="#605E5C" text-anchor="end">${esc(fmtNum(bins[bins.length - 1].to, spec.locale, true))}</text>`;
  return out;
}

/** Draws one chart. Returns {svg, empty}. */
export function renderChart(spec, ds, rows, opts = {}) {
  const W = opts.width || 620;
  let H = opts.height || 220;
  const s = { locale: opts.locale || 'en', otherLabel: opts.otherLabel, ...spec };
  // a horizontal bar chart is as tall as its rows, so the visual hugs its bars
  if (s.type === 'hbar') {
    const a = aggregateRows(rows, ds, s);
    const n = a && a.list.length ? Math.min(a.list.length, (s.limit || 8) + 1) : 6;
    H = 12 + n * 30;
  }
  let inner = null;
  if (s.type === 'bar') inner = renderBar(rows, ds, s, W, H);
  else if (s.type === 'hbar') inner = renderHBar(rows, ds, s, W, H);
  else if (s.type === 'line') inner = renderLine(rows, ds, s, W, H, false);
  else if (s.type === 'area') inner = renderLine(rows, ds, s, W, H, true);
  else if (s.type === 'pie') inner = renderPie(rows, ds, s, W, H);
  else if (s.type === 'scatter') inner = renderScatter(rows, ds, s, W, H);
  else if (s.type === 'hist') inner = renderHist(rows, ds, s, W, H);
  if (!inner) return { svg: '', empty: true };
  return {
    svg: `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" role="img" direction="ltr" style="direction:ltr" aria-label="${esc(s.title || '')}">${inner}</svg>`,
    empty: false,
  };
}

export function kpiValue(ds, rows, spec) {
  const col = ds.columns.find((c) => c.key === spec.measure);
  if (!col) return { value: null, label: '' };
  const agg = spec.agg || 'sum';
  const vals = rows.map((r) => r[col.index]).filter((v) => v != null && Number.isFinite(v));
  let v = null;
  if (agg === 'count') v = rows.length;
  else if (agg === 'sum') v = vals.reduce((a, b) => a + b, 0);
  else if (agg === 'avg') v = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  else if (agg === 'min') v = vals.length ? Math.min(...vals) : null;
  else if (agg === 'max') v = vals.length ? Math.max(...vals) : null;
  return { value: v, unit: col.unit, label: col.name, agg };
}
