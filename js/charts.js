/* DashForge — charts drawn as SVG. No chart library, so Arabic labels and RTL come out right. */

// Power BI default palette, in order.
export const PALETTE = ['#118DFF', '#12239E', '#E66C37', '#6B007B', '#E044A7', '#744EC2', '#D9B300', '#D64550'];
export const ACCENT = '#118DFF';
export const NEUTRAL = '#A19F9D';
export const GRID = '#E1DFDD';
export const AXIS = '#605E5C';
export const INK = '#252423';
const NEG = '#D64550';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function fmtNum(n, locale = 'en', compact = false, unit = '') {
  if (n == null || !Number.isFinite(n)) return '—';
  if (Object.is(n, -0)) n = 0;
  const opts = compact
    ? { notation: 'compact', maximumFractionDigits: 1 }
    : Math.abs(n) > 0 && Math.abs(n) < 1
      ? { maximumSignificantDigits: 4 }
      : { maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2 };
  let s;
  try { s = new Intl.NumberFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', opts).format(n); }
  catch { s = String(Math.round(n)); }
  return unit === '%' ? s + '%' : s;
}

/* One formatter per shape: building an Intl.DateTimeFormat per label is what
   made a 50,000-row file take seconds to draw. */
const DTF = new Map();
function dtf(loc, opts) {
  const key = loc + '|' + JSON.stringify(opts);
  let f = DTF.get(key);
  if (!f) { f = new Intl.DateTimeFormat(loc, opts); DTF.set(key, f); }
  return f;
}

export function fmtDate(ms, locale = 'en', mode = 'day') {
  const d = new Date(ms);
  const loc = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  try {
    if (mode === 'year') return dtf(loc, { year: 'numeric' }).format(d);
    if (mode === 'month') {
      const sameYear = new Date().getFullYear() === d.getFullYear();
      return dtf(loc, sameYear ? { month: 'short' } : { month: 'short', year: 'numeric' }).format(d);
    }
    if (mode === 'hour') return dtf(loc, { month: 'short', day: 'numeric', hour: '2-digit' }).format(d);
    return dtf(loc, { year: '2-digit', month: 'short', day: 'numeric' }).format(d);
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

/** The instant a bucket closes, so the last one can be marked when it is still filling up. */
function bucketEnd(key, mode) {
  const d = new Date(key);
  if (mode === 'hour') return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime();
  if (mode === 'day') return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  if (mode === 'month') return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
  return new Date(d.getFullYear() + 1, 0, 1).getTime();
}

function aggregate(values, agg) {
  const nums = values.filter((v) => v != null && Number.isFinite(v));
  if (agg === 'count') return values.length;
  if (!nums.length) return null;
  if (agg === 'sum') return nums.reduce((a, b) => a + b, 0);
  if (agg === 'avg') return nums.reduce((a, b) => a + b, 0) / nums.length;
  if (agg === 'min') return nums.reduce((a, b) => (b < a ? b : a), nums[0]);
  if (agg === 'max') return nums.reduce((a, b) => (b > a ? b : a), nums[0]);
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
  let dataMax = -Infinity;
  if (dimCol.type === 'date') {
    const b = dateBucket(rows, dimCol.index);
    mode = b.mode;
    dataMax = b.max;
  }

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
    // the last period is usually still filling up: say so instead of drawing a cliff
    if (list.length && Number.isFinite(dataMax)) {
      const last = list[list.length - 1];
      last.partial = bucketEnd(last.key, mode) > dataMax + 1;
    }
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

/** Ticks that cover the data, including zero so negative values have somewhere to go. */
function niceDomain(min, max, count = 4) {
  let lo = Math.min(0, Number.isFinite(min) ? min : 0);
  let hi = Math.max(0, Number.isFinite(max) ? max : 0);
  if (hi === lo) hi = lo + 1;
  const raw = (hi - lo) / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  if (hi === lo) hi = lo + step;
  const ticks = [];
  for (let v = lo; v <= hi + step * 1e-6; v += step) ticks.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toFixed(10)));
  return { ticks, lo, hi };
}

/* An Arabic dashboard reads right to left, so the value axis belongs on the
   right and horizontal bars grow towards the left. Geometry only: the numbers
   inside the chart stay LTR. */
function isRTL() {
  return typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
}
function mirrorPad(pad) {
  return isRTL() ? { ...pad, l: pad.r, r: pad.l } : pad;
}

function axes(W, H, pad, min, max, locale, unit) {
  const { ticks, lo, hi } = niceDomain(min, max);
  const plotH = H - pad.t - pad.b;
  const yAt = (v) => pad.t + plotH - ((v - lo) / (hi - lo)) * plotH;
  let g = '';
  for (const t of ticks) {
    const y = yAt(t);
    const zero = t === 0;
    g += `<line x1="${pad.l}" y1="${y.toFixed(1)}" x2="${W - pad.r}" y2="${y.toFixed(1)}" stroke="${zero && lo < 0 ? '#C8C6C4' : GRID}" stroke-width="1"/>`;
    const rtl = isRTL();
    g += `<text x="${rtl ? (W - pad.r + 6).toFixed(1) : (pad.l - 6).toFixed(1)}" y="${(y + 3.5).toFixed(1)}" text-anchor="${rtl ? 'start' : 'end'}" font-size="10" fill="${AXIS}">${esc(fmtNum(t, locale, true, unit))}</text>`;
  }
  return { g, yAt, lo, hi, zeroY: yAt(0) };
}

function truncate(s, n) {
  s = String(s);
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

/* ---------- chart renderers ---------- */

function renderBar(rows, ds, spec, W, H) {
  const a = aggregateRows(rows, ds, spec);
  if (!a || !a.list.length) return null;
  const list = a.list;
  const pad = mirrorPad({ t: 14, r: 10, b: 44, l: 46 });
  const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
  const vals = list.map((d) => d.value);
  const { g, yAt, zeroY } = axes(W, H, pad, Math.min(...vals), Math.max(...vals), spec.locale, a.mCol && a.mCol.unit);
  const bw = plotW / list.length;
  const barW = Math.max(4, Math.min(56, bw * 0.66));
  let bars = '';
  list.forEach((d, i) => {
    const yv = yAt(d.value);
    const h = Math.max(1, Math.abs(yv - zeroY));
    const y = Math.min(yv, zeroY);
    const x = pad.l + i * bw + (bw - barW) / 2;
    const fill = d.isOthers ? NEUTRAL : d.value < 0 ? NEG : ACCENT;
    bars += `<rect class="hit" data-tip="${esc(d.label)} · ${esc(fmtNum(d.value, spec.locale, false, a.mCol && a.mCol.unit))}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${fill}"><title>${esc(d.label)}: ${esc(fmtNum(d.value, spec.locale, false, a.mCol && a.mCol.unit))}</title></rect>`;
    if (list.length <= 8) {
      const ly = d.value < 0 ? y + h + 11 : y - 4;
      bars += `<text x="${(x + barW / 2).toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="9.5" fill="${AXIS}">${esc(fmtNum(d.value, spec.locale, true, a.mCol && a.mCol.unit))}</text>`;
    }
    const rot = list.length > 6;
    const lx = pad.l + i * bw + bw / 2;
    if (rot) {
      bars += `<text x="${lx.toFixed(1)}" y="${(pad.t + plotH + 12).toFixed(1)}" font-size="9.5" fill="${AXIS}" text-anchor="end" transform="rotate(-35 ${lx.toFixed(1)} ${(pad.t + plotH + 12).toFixed(1)})">${esc(truncate(d.label, 14))}</text>`;
    } else {
      bars += `<text x="${lx.toFixed(1)}" y="${(pad.t + plotH + 14).toFixed(1)}" font-size="9.5" fill="${AXIS}" text-anchor="middle">${esc(truncate(d.label, 12))}</text>`;
    }
  });
  return g + bars;
}

function renderHBar(rows, ds, spec, W, H) {
  const a = aggregateRows(rows, ds, spec);
  if (!a || !a.list.length) return null;
  const list = a.list.slice(0, (spec.limit || 8) + 1);
  const rtl = isRTL();
  const labelW = Math.min(132, Math.max(64, Math.round(W * 0.3)));
  const valueW = 54;
  const padL = labelW + 10;
  const plotW = Math.max(40, W - padL - valueW);
  const rowH = Math.min(32, (H - 12) / list.length);
  const vals = list.map((d) => d.value);
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  const span = hi - lo || 1;
  /* in RTL the label column moves to the right, the value column to the left,
     and the bars grow leftwards from the zero line */
  const plotL = rtl ? valueW : padL;
  const x0 = rtl ? plotL + plotW - ((0 - lo) / span) * plotW : padL + ((0 - lo) / span) * plotW;
  let out = '';
  if (lo < 0) out += `<line x1="${x0.toFixed(1)}" y1="4" x2="${x0.toFixed(1)}" y2="${(6 + list.length * rowH).toFixed(1)}" stroke="#C8C6C4" stroke-width="1"/>`;
  list.forEach((d, i) => {
    const y = 6 + i * rowH;
    const w = Math.max(2, (Math.abs(d.value) / span) * plotW);
    const x = rtl ? (d.value < 0 ? x0 : x0 - w) : (d.value < 0 ? x0 - w : x0);
    const fill = d.isOthers ? NEUTRAL : d.value < 0 ? NEG : ACCENT;
    out += `<text x="${rtl ? W - 4 : labelW}" y="${(y + rowH / 2 + 3.5).toFixed(1)}" text-anchor="end" font-size="11" fill="${AXIS}">${esc(truncate(d.label, Math.max(6, Math.floor(labelW / 6.6))))}</text>`;
    out += `<rect x="${plotL}" y="${(y + 4).toFixed(1)}" width="${plotW}" height="${(rowH - 9).toFixed(1)}" rx="3" fill="#F3F2F1"/>`;
    out += `<rect class="hit" data-tip="${esc(d.label)} · ${esc(fmtNum(d.value, spec.locale, false, a.mCol && a.mCol.unit))}" x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" width="${w.toFixed(1)}" height="${(rowH - 9).toFixed(1)}" rx="3" fill="${fill}"><title>${esc(d.label)}: ${esc(fmtNum(d.value, spec.locale, false, a.mCol && a.mCol.unit))}</title></rect>`;
    out += `<text x="${rtl ? 6 : (W - 6).toFixed(1)}" y="${(y + rowH / 2 + 3.5).toFixed(1)}" text-anchor="${rtl ? 'start' : 'end'}" font-size="11" fill="${INK}">${esc(fmtNum(d.value, spec.locale, true, a.mCol && a.mCol.unit))}</text>`;
  });
  return out;
}

function renderLine(rows, ds, spec, W, H, area = false) {
  const a = aggregateRows(rows, ds, spec);
  if (!a || a.list.length < 2) return null;
  const list = a.list;
  const pad = mirrorPad({ t: 18, r: 14, b: spec.axisTitles ? 62 : 40, l: spec.axisTitles ? 78 : 48 });
  const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
  const vals = list.map((d) => d.value);
  const { g, yAt, zeroY } = axes(W, H, pad, Math.min(...vals), Math.max(...vals), spec.locale, a.mCol && a.mCol.unit);
  const xAt = (i) => pad.l + (list.length === 1 ? plotW / 2 : (i / (list.length - 1)) * plotW);
  const lastPartial = !!(list[list.length - 1] && list[list.length - 1].partial);
  const solidEnd = lastPartial ? list.length - 2 : list.length - 1;
  let path = '';
  for (let i = 0; i <= solidEnd; i++) path += (i ? ' L' : 'M') + xAt(i).toFixed(1) + ' ' + yAt(list[i].value).toFixed(1);
  let out = g;
  if (area && path) {
    out += `<path d="${path} L${xAt(solidEnd).toFixed(1)} ${zeroY.toFixed(1)} L${xAt(0).toFixed(1)} ${zeroY.toFixed(1)} Z" fill="${ACCENT}" opacity="0.16"/>`;
  }
  if (path) out += `<path d="${path}" fill="none" stroke="${ACCENT}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
  // the still-filling period is drawn dashed, so nobody reads the drop as a real fall
  if (lastPartial && list.length >= 2) {
    const i = list.length - 1;
    const dashed = `M${xAt(i - 1).toFixed(1)} ${yAt(list[i - 1].value).toFixed(1)} L${xAt(i).toFixed(1)} ${yAt(list[i].value).toFixed(1)}`;
    if (area) out += `<path d="${dashed} L${xAt(i).toFixed(1)} ${zeroY.toFixed(1)} L${xAt(i - 1).toFixed(1)} ${zeroY.toFixed(1)} Z" fill="${ACCENT}" opacity="0.07"/>`;
    out += `<path d="${dashed}" fill="none" stroke="${ACCENT}" stroke-width="2.4" stroke-dasharray="5 4" stroke-linecap="round"/>`;
  }
  const step = Math.ceil(list.length / (W < 430 ? 5 : 8));
  list.forEach((d, i) => {
    if (list.length <= 60 || i % step === 0) {
      const hollow = d.partial;
      out += `<circle class="hit" data-tip="${esc(d.label)} · ${esc(fmtNum(d.value, spec.locale, false, a.mCol && a.mCol.unit))}${d.partial ? ' · ' + esc(spec.partialLabel || 'partial') : ''}" cx="${xAt(i).toFixed(1)}" cy="${yAt(d.value).toFixed(1)}" r="${list.length > 40 ? 2.4 : 4}" fill="${hollow ? '#FFFFFF' : '#FFFFFF'}" stroke="${ACCENT}" stroke-width="2" ${hollow ? 'stroke-dasharray="2 2"' : ''}><title>${esc(d.label)}: ${esc(fmtNum(d.value, spec.locale, false, a.mCol && a.mCol.unit))}</title></circle>`;
    }
    if (i % step === 0) {
      const lx = xAt(i).toFixed(1), ly = (pad.t + plotH + 16).toFixed(1);
      if ((W < 430 && list.length > 5) || list.length > 9) {
        out += `<text x="${lx}" y="${ly}" font-size="10" fill="${AXIS}" text-anchor="end" transform="rotate(-32 ${lx} ${ly})">${esc(truncate(d.label, 12))}</text>`;
      } else {
        out += `<text x="${lx}" y="${ly}" font-size="10.5" fill="${AXIS}" text-anchor="middle">${esc(truncate(d.label, 11))}</text>`;
      }
    }
  });
  if (lastPartial) {
    const rtl = isRTL();
    out += `<text x="${rtl ? pad.l.toFixed(1) : (W - pad.r).toFixed(1)}" y="11" text-anchor="${rtl ? 'start' : 'end'}" font-size="9.5" fill="${AXIS}">${esc(spec.partialLabel || 'partial period')}</text>`;
  }
  if (spec.axisTitles) {
    const yName = a.mCol ? a.mCol.name : '';
    const xName = a.dimCol ? a.dimCol.name : '';
    const cy = (pad.t + plotH / 2).toFixed(1);
    const yx = isRTL() ? W - 12 : 14;
    out += `<text x="${yx}" y="${cy}" font-size="10.5" fill="${AXIS}" text-anchor="middle" transform="rotate(-90 ${yx} ${cy})">${esc(truncate(yName, 24))}</text>`;
    out += `<text x="${(pad.l + plotW / 2).toFixed(1)}" y="${(H - 6).toFixed(1)}" font-size="10" fill="${AXIS}" text-anchor="middle">${esc(truncate(xName, 30))}</text>`;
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
    out += `<text x="${lx + 14}" y="${ly.toFixed(1)}" font-size="10.5" fill="${AXIS}">${esc(truncate(d.label, Math.max(10, Math.floor(colW / 8) - 4)))}</text>`;
    out += `<text x="${lx + colW - 8}" y="${ly.toFixed(1)}" text-anchor="end" font-size="10.5" fill="${AXIS}">${esc(fmtNum(Math.round((d.value / total) * 100), spec.locale))}%</text>`;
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
  const pad = mirrorPad({ t: 12, r: 12, b: 34, l: 50 });
  const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
  const xs = sample.map((p) => p[0]), ys = sample.map((p) => p[1]);
  const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
  const xAt = (v) => pad.l + (xmax === xmin ? plotW / 2 : ((v - xmin) / (xmax - xmin)) * plotW);
  const yAt = (v) => pad.t + plotH - (ymax === ymin ? plotH / 2 : ((v - ymin) / (ymax - ymin)) * plotH);
  let out = `<line x1="${pad.l}" y1="${pad.t + plotH}" x2="${W - pad.r}" y2="${pad.t + plotH}" stroke="${GRID}"/>`;
  out += `<line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${pad.t + plotH}" stroke="${GRID}"/>`;
  for (const p of sample) {
    out += `<circle cx="${xAt(p[0]).toFixed(1)}" cy="${yAt(p[1]).toFixed(1)}" r="2.8" fill="${ACCENT}" opacity="0.62"><title>${esc(fmtNum(p[0], spec.locale))}, ${esc(fmtNum(p[1], spec.locale))}</title></circle>`;
  }
  out += `<text x="${(pad.l + plotW / 2).toFixed(1)}" y="${(H - 6).toFixed(1)}" font-size="9.5" fill="${AXIS}" text-anchor="middle">${esc(truncate(xCol.name, 26))}</text>`;
  out += `<text x="10" y="${(pad.t + plotH / 2).toFixed(1)}" font-size="9.5" fill="${AXIS}" text-anchor="middle" transform="rotate(-90 10 ${(pad.t + plotH / 2).toFixed(1)})">${esc(truncate(yCol.name, 22))}</text>`;
  out += `<text x="${pad.l - 6}" y="${(pad.t + plotH + 12).toFixed(1)}" font-size="9" fill="${AXIS}" text-anchor="end">${esc(fmtNum(xmin, spec.locale, true))}</text>`;
  out += `<text x="${W - pad.r}" y="${(pad.t + plotH + 12).toFixed(1)}" font-size="9" fill="${AXIS}" text-anchor="end">${esc(fmtNum(xmax, spec.locale, true))}</text>`;
  return out;
}

function renderHist(rows, ds, spec, W, H) {
  const col = ds.columns.find((c) => c.key === spec.measure);
  if (!col) return null;
  const bins = histogram(rows, col.index, 10);
  if (!bins.length) return null;
  const pad = mirrorPad({ t: 14, r: 10, b: 40, l: 46 });
  const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
  const max = Math.max(...bins.map((b) => b.value), 0);
  const { g, yAt, zeroY } = axes(W, H, pad, 0, max, spec.locale);
  const bw = plotW / bins.length;
  let out = g;
  bins.forEach((b, i) => {
    const h = Math.max(1, Math.abs(yAt(b.value) - zeroY));
    const x = pad.l + i * bw + 1;
    out += `<rect class="hit" data-tip="${esc(fmtNum(b.from, spec.locale))} – ${esc(fmtNum(b.to, spec.locale))}: ${b.value}" x="${x.toFixed(1)}" y="${(zeroY - h).toFixed(1)}" width="${Math.max(2, bw - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${ACCENT}" opacity="0.85"><title>${esc(fmtNum(b.from, spec.locale))} – ${esc(fmtNum(b.to, spec.locale))}: ${b.value}</title></rect>`;
    if (i % Math.ceil(bins.length / 5) === 0) {
      out += `<text x="${(x + bw / 2).toFixed(1)}" y="${(pad.t + plotH + 14).toFixed(1)}" font-size="9" fill="${AXIS}" text-anchor="middle">${esc(fmtNum(b.from, spec.locale, true))}</text>`;
    }
  });
  out += `<text x="${W - pad.r}" y="${(H - 4).toFixed(1)}" font-size="9" fill="${AXIS}" text-anchor="end">${esc(fmtNum(bins[bins.length - 1].to, spec.locale, true))}</text>`;
  return out;
}

/** Draws one chart. Returns {svg, empty}. */
export function renderChart(spec, ds, rows, opts = {}) {
  const W = opts.width || 620;
  let H = opts.height || 220;
  const s = { locale: opts.locale || 'en', otherLabel: opts.otherLabel, partialLabel: opts.partialLabel, ...spec };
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
