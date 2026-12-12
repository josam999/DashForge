/* DashForge — what the data actually says.
   Every sentence here is computed from the rows in front of the reader and carries its number.
   If a column it needs is missing, it says so instead of guessing. */

const AR = {
  strongest: (dim, best, bestVal, bestShare, worst, worstVal) =>
    `أقوى ${dim}: ${best} بـ ${bestVal} (${bestShare}% من الإجمالي)، وأضعفها ${worst} بـ ${worstVal}.`,
  product: (dim, best, bestVal, worst, worstVal) =>
    `أفضل ${dim}: ${best} بـ ${bestVal}، وأقل ${dim}: ${worst} بـ ${worstVal}.`,
  rep: (dim, best, bestVal, worst, worstVal) =>
    `أحسن ${dim}: ${best} بـ ${bestVal}، وأقل ${dim}: ${worst} بـ ${worstVal}.`,
  countBy: (dim, best, bestN, worst, worstN) =>
    `أكتر ${dim} فيه صفوف: ${best} (${bestN} صف)، وأقلها ${worst} (${worstN} صف).`,
  trendUp: (measure, rate, per, first, last) =>
    `الاتجاه طالع: ${measure} بيزيد بمعدل ${rate} كل ${per}، ومن ${first} لـ ${last} على مدى الفترة.`,
  trendDown: (measure, rate, per, first, last) =>
    `الاتجاه نازل: ${measure} بينزل بمعدل ${rate} كل ${per}، ومن ${first} لـ ${last} على مدى الفترة.`,
  trendFlat: (measure, rate, per) => `الاتجاه ثابت تقريبًا: ${measure} بيتغيّر بمعدل ${rate} كل ${per} بس.`,
  peak: (label, value) => `أعلى فترة كانت ${label} بـ ${value}.`,
  biggest: (value, where) => `أكبر عملية واحدة ${value}${where}.`,
  topShare: (name, share, value) => `${name} لوحده ${share}% من الإجمالي (${value}).`,
  spike: (label, value, avg) => `قفزة في ${label}: ${value} مقابل متوسط ${avg} للفترات التانية.`,
  dip: (label, value, avg) => `نزلة في ${label}: ${value} مقابل متوسط ${avg} للفترات التانية.`,
  outlier: (value, where, avg) => `قيمة شاذة: ${value}${where}، والمتوسط ${avg}.`,
  quality: (empty, cols) => `خانات فاضية: ${empty} في ${cols} عمود؛ الحسابات على الصفوف اللي فيها بيانات بس.`,
  noDim: (kind) => `مش قادر أحسب ${kind} لأن مفيش عمود مناسب في الملف.`,
  noDate: 'مفيش عمود تاريخ مفهوم، فمفيش تحليل للاتجاه الزمني.',
  noMeasure: 'مفيش عمود أرقام واضح، فالتحليل هنا على عدد الصفوف بس.',
  rows: (n) => `عدد الصفوف بعد الفلاتر: ${n}.`,
  partial: 'آخر فترة لسه مكمّلة، فمش محسوبة في اتجاه الخط.',
};

const EN = {
  strongest: (dim, best, bestVal, bestShare, worst, worstVal) =>
    `Strongest ${dim}: ${best} at ${bestVal} (${bestShare}% of the total). Weakest: ${worst} at ${worstVal}.`,
  product: (dim, best, bestVal, worst, worstVal) =>
    `Best ${dim}: ${best} at ${bestVal}. Weakest: ${worst} at ${worstVal}.`,
  rep: (dim, best, bestVal, worst, worstVal) =>
    `Top ${dim}: ${best} at ${bestVal}. Lowest: ${worst} at ${worstVal}.`,
  countBy: (dim, best, bestN, worst, worstN) =>
    `Most rows by ${dim}: ${best} (${bestN} rows). Fewest: ${worst} (${worstN}).`,
  trendUp: (measure, rate, per, first, last) =>
    `Trend is up: ${measure} gains about ${rate} per ${per}, from ${first} to ${last} across the period.`,
  trendDown: (measure, rate, per, first, last) =>
    `Trend is down: ${measure} loses about ${rate} per ${per}, from ${first} to ${last} across the period.`,
  trendFlat: (measure, rate, per) => `Trend is flat: ${measure} moves about ${rate} per ${per}.`,
  peak: (label, value) => `The peak period was ${label} at ${value}.`,
  biggest: (value, where) => `Biggest single transaction: ${value}${where}.`,
  topShare: (name, share, value) => `${name} alone is ${share}% of the total (${value}).`,
  spike: (label, value, avg) => `Spike in ${label}: ${value} against an average of ${avg} elsewhere.`,
  dip: (label, value, avg) => `Dip in ${label}: ${value} against an average of ${avg} elsewhere.`,
  outlier: (value, where, avg) => `Outlier: ${value}${where}, against an average of ${avg}.`,
  quality: (empty, cols) => `${empty} empty cells across ${cols} columns; the numbers use the rows that have data.`,
  noDim: (kind) => `Cannot work out ${kind}: the file has no suitable column for it.`,
  noDate: 'No readable date column, so there is no trend over time.',
  noMeasure: 'No clear number column, so this is counting rows only.',
  rows: (n) => `${n} rows after the filters.`,
  partial: 'The last period is still filling up, so the trend line leaves it out.',
};

const RATE = /سعر|سعري|نسبة|معدل|متوسط|price|rate|avg|average|unit|percent|discount|خصم/i;
const QTY = /كمية|عدد|quantity|qty|units?|count/i;
const REGION = /منطقة|مدينة|محافظة|فرع|دولة|region|city|area|governorate|branch|country|state/i;
const PRODUCT = /منتج|صنف|سلعة|خدمة|product|item|sku|service|category/i;
const REP = /مندوب|بائع|موظف|عميل|اسم|rep|agent|seller|sales|owner|employee|customer|name/i;

const DTF = new Map();
function dtf(loc, opts) {
  const key = loc + '|' + JSON.stringify(opts);
  let f = DTF.get(key);
  if (!f) { f = new Intl.DateTimeFormat(loc, opts); DTF.set(key, f); }
  return f;
}
const NF = new Map();
function nf(loc, opts) {
  const key = loc + '|' + JSON.stringify(opts);
  let f = NF.get(key);
  if (!f) { f = new Intl.NumberFormat(loc, opts); NF.set(key, f); }
  return f;
}

function fmt(n, lang, unit) {
  if (n == null || !Number.isFinite(n)) return '—';
  if (Object.is(n, -0)) n = 0;
  let s;
  try {
    s = nf(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', {
      ...(Math.abs(n) > 0 && Math.abs(n) < 1
        ? { maximumSignificantDigits: 4 }
        : { maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 2 }),
      notation: Math.abs(n) >= 1e6 ? 'compact' : 'standard',
    }).format(n);
  } catch { s = String(Math.round(n)); }
  return unit === '%' ? s + '%' : s;
}

function fmtDay(ms, lang) {
  try {
    return dtf(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(ms));
  } catch { return new Date(ms).toISOString().slice(0, 10); }
}

function fmtBucket(ms, mode, lang) {
  try {
    const loc = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
    if (mode === 'year') return dtf(loc, { year: 'numeric' }).format(new Date(ms));
    if (mode === 'month') return dtf(loc, { year: 'numeric', month: 'long' }).format(new Date(ms));
    return dtf(loc, { day: 'numeric', month: 'short' }).format(new Date(ms));
  } catch { return new Date(ms).toISOString().slice(0, 10); }
}

function bucketEnd(ms, mode) {
  const d = new Date(ms);
  if (mode === 'year') return new Date(d.getFullYear() + 1, 0, 1).getTime();
  if (mode === 'month') return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
  if (mode === 'hour') return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

function groupSum(rows, dimIndex, measureIndex) {
  const map = new Map();
  for (const r of rows) {
    const k = r[dimIndex];
    if (k == null || k === '') continue;
    const v = measureIndex == null ? 1 : r[measureIndex];
    if (v == null || !Number.isFinite(v)) continue;
    map.set(k, (map.get(k) || 0) + v);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

function stats(values) {
  const n = values.length;
  if (!n) return { mean: 0, sd: 0, n: 0 };
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  return { mean, sd, n };
}

/** The columns that carry a measure, a date and some categories — read from the values. */
function pickRoles(ds) {
  const cols = ds.columns;
  const allNums = cols.filter((c) => c.type === 'number' && c.distinct >= (c.measureMin || 3));
  const usable = allNums.filter((c) => !c.idLike);
  const nums = usable.length ? usable : allNums;
  const full = nums.filter((c) => !c.mostlyEmpty);
  const measure = (full.length ? full : nums).slice().sort((a, b) => {
    const ra = RATE.test(a.name) ? 1 : 0, rb = RATE.test(b.name) ? 1 : 0;
    if (ra !== rb) return ra - rb;
    return (b.sum || 0) - (a.sum || 0);
  })[0] || null;
  const qty = nums.find((c) => QTY.test(c.name)) || null;
  const dates = cols.filter((c) => c.role === 'date' && c.distinct > 1).sort((a, b) => b.distinct - a.distinct);
  const cats = cols.filter((c) => c.role === 'category').sort((a, b) => a.distinct - b.distinct);
  const used = new Set();
  const take = (re) => {
    const hit = cats.find((c) => !used.has(c.key) && re.test(c.name));
    if (hit) used.add(hit.key);
    return hit || null;
  };
  let region = take(REGION);
  let product = take(PRODUCT);
  let rep = take(REP);
  for (const c of cats) {
    if (region && product && rep) break;
    if (used.has(c.key)) continue;
    if (!region) { region = c; used.add(c.key); }
    else if (!product) { product = c; used.add(c.key); }
    else if (!rep) { rep = c; used.add(c.key); }
  }
  return { measure, qty, dates, region, product, rep };
}

/** Column name as the reader should see it (Arabic drops the article). */
function dimLabel(col, lang) {
  if (!col || !col.name) return '';
  return lang === 'ar' ? col.name.replace(/^ال/, '') : col.name;
}

/** The sentences, in the reader's language. `rows` are the filtered rows. */
export function buildInsights(ds, rows, lang = 'ar') {
  const L = lang === 'ar' ? AR : EN;
  const out = [];
  const { measure, dates, region, product, rep } = pickRoles(ds);
  const mIdx = measure ? measure.index : null;
  const unit = measure ? measure.unit || '' : '';
  const total = mIdx == null ? rows.length : rows.reduce((s, r) => s + (Number.isFinite(r[mIdx]) ? r[mIdx] : 0), 0);

  out.push({ key: 'rows', text: L.rows(fmt(rows.length, lang)) });

  if (mIdx == null) {
    out.push({ key: 'nomeasure', text: L.noMeasure, dim: true });
    const dim = region || product;
    if (dim) {
      const g = groupSum(rows, dim.index, null);
      if (g.length >= 2 && g[0][1] !== g[g.length - 1][1]) {
        out.push({ key: 'countby', text: L.countBy(dimLabel(dim, lang), String(g[0][0]), fmt(g[0][1], lang), String(g[g.length - 1][0]), fmt(g[g.length - 1][1], lang)) });
      }
    }
  }

  // strongest / weakest category
  if (region && mIdx != null) {
    const g = groupSum(rows, region.index, mIdx);
    if (g.length >= 2 && g[0][1] !== g[g.length - 1][1]) {
      const [best, bestVal] = g[0];
      const [worst, worstVal] = g[g.length - 1];
      const share = total ? Math.round((bestVal / total) * 100) : 0;
      out.push({ key: 'region', text: L.strongest(dimLabel(region, lang), String(best), fmt(bestVal, lang, unit), share, String(worst), fmt(worstVal, lang, unit)) });
    }
  } else if (mIdx != null) {
    out.push({ key: 'noregion', text: L.noDim(lang === 'ar' ? 'أقوى وأضعف فئة' : 'the strongest category'), dim: true });
  }

  // best / worst product
  if (product && mIdx != null && product.key !== (region && region.key)) {
    const g = groupSum(rows, product.index, mIdx);
    if (g.length >= 2) {
      out.push({ key: 'product', text: L.product(dimLabel(product, lang), String(g[0][0]), fmt(g[0][1], lang, unit), String(g[g.length - 1][0]), fmt(g[g.length - 1][1], lang, unit)) });
    }
  }

  // best / worst rep
  if (rep && mIdx != null && rep.key !== (region && region.key) && rep.key !== (product && product.key)) {
    const g = groupSum(rows, rep.index, mIdx);
    if (g.length >= 2) {
      out.push({ key: 'rep', text: L.rep(dimLabel(rep, lang), String(g[0][0]), fmt(g[0][1], lang, unit), String(g[g.length - 1][0]), fmt(g[g.length - 1][1], lang, unit)) });
    }
  }

  // trend over time
  if (dates.length) {
    const dcol = dates[0];
    let min = Infinity, max = -Infinity;
    for (const r of rows) { const v = r[dcol.index]; if (v == null) continue; if (v < min) min = v; if (v > max) max = v; }
    if (Number.isFinite(min) && max > min) {
      const span = max - min;
      const mode = span > 730 * 86400000 ? 'year' : span > 62 * 86400000 ? 'month' : 'day';
      const buckets = new Map();
      for (const r of rows) {
        const v = r[dcol.index];
        if (v == null) continue;
        const d = new Date(v);
        const key = mode === 'year' ? new Date(d.getFullYear(), 0, 1).getTime()
          : mode === 'month' ? new Date(d.getFullYear(), d.getMonth(), 1).getTime()
          : new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        const amt = mIdx == null ? 1 : (Number.isFinite(r[mIdx]) ? r[mIdx] : 0);
        buckets.set(key, (buckets.get(key) || 0) + amt);
      }
      const series = [...buckets.entries()].sort((a, b) => a[0] - b[0]);
      if (series.length >= 2) {
        // a still-filling last period is not comparable, so the line is fitted without it
        let fit = series;
        let partial = false;
        if (series.length >= 3 && bucketEnd(series[series.length - 1][0], mode) > max + 1) {
          fit = series.slice(0, -1);
          partial = true;
        }
        const n = fit.length;
        const xs = fit.map((_, i) => i);
        const ys = fit.map((s) => s[1]);
        const mx = xs.reduce((a, b) => a + b, 0) / n;
        const my = ys.reduce((a, b) => a + b, 0) / n;
        let num = 0, den = 0;
        for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
        const slope = den ? num / den : 0;
        const fittedFirst = my + slope * (0 - mx);
        const fittedLast = my + slope * (n - 1 - mx);
        const change = fittedFirst !== 0 ? ((fittedLast - fittedFirst) / Math.abs(fittedFirst)) * 100 : null;
        const label = (ms) => fmtBucket(ms, mode, lang);
        const perName = mode === 'year' ? (lang === 'ar' ? 'سنة' : 'year') : mode === 'month' ? (lang === 'ar' ? 'شهر' : 'month') : (lang === 'ar' ? 'يوم' : 'day');
        const rate = fmt(Math.abs(slope), lang, unit);
        const measureName = measure ? measure.name : (lang === 'ar' ? 'عدد الصفوف' : 'row count');
        if (change != null && change > 5) {
          out.push({ key: 'trend', text: L.trendUp(measureName, rate, perName, fmt(fittedFirst, lang, unit), fmt(fittedLast, lang, unit)) });
        } else if (change != null && change < -5) {
          out.push({ key: 'trend', text: L.trendDown(measureName, rate, perName, fmt(fittedFirst, lang, unit), fmt(fittedLast, lang, unit)) });
        } else {
          out.push({ key: 'trend', text: L.trendFlat(measureName, rate, perName) });
        }
        if (partial) out.push({ key: 'partial', text: L.partial, dim: true });
        const peak = series.reduce((a, b) => (b[1] > a[1] ? b : a), series[0]);
        out.push({ key: 'peak', text: L.peak(label(peak[0]), fmt(peak[1], lang, unit)) });

        // spike or dip against the other periods
        if (fit.length >= 4) {
          const vals = fit.map((s) => s[1]);
          const { mean, sd } = stats(vals);
          if (sd > 0) {
            const high = fit.find((s) => s[1] > mean + 2.5 * sd);
            const low = fit.find((s) => s[1] < mean - 2.5 * sd && mean > 0);
            if (high) out.push({ key: 'spike', text: L.spike(label(high[0]), fmt(high[1], lang, unit), fmt(mean, lang, unit)) });
            else if (low) out.push({ key: 'dip', text: L.dip(label(low[0]), fmt(low[1], lang, unit), fmt(mean, lang, unit)) });
          }
        }
      }
    }
  } else {
    out.push({ key: 'nodate', text: L.noDate, dim: true });
  }

  // biggest single transaction, with where it happened
  if (mIdx != null && rows.length) {
    let best = null;
    for (const r of rows) {
      const v = r[mIdx];
      if (!Number.isFinite(v)) continue;
      if (!best || v > best.v) best = { v, row: r };
    }
    if (best) {
      const bits = [];
      if (dates.length && best.row[dates[0].index] != null) bits.push(fmtDay(best.row[dates[0].index], lang));
      for (const c of [product, region, rep]) {
        if (c && best.row[c.index] != null) bits.push(String(best.row[c.index]));
      }
      const where = bits.length ? ` — ${bits.join(' · ')}` : '';
      out.push({ key: 'biggest', text: L.biggest(fmt(best.v, lang, unit), where) });
    }
  }

  // share of the total from the top contributor
  if (region && mIdx != null && total > 0) {
    const g = groupSum(rows, region.index, mIdx);
    if (g.length >= 2) {
      const share = Math.round((g[0][1] / total) * 100);
      out.push({ key: 'share', text: L.topShare(String(g[0][0]), share, fmt(g[0][1], lang, unit)) });
    }
  }

  // a value far from the rest
  if (mIdx != null) {
    const vals = rows.map((r) => r[mIdx]).filter((v) => Number.isFinite(v));
    const { mean, sd, n } = stats(vals);
    if (n >= 8 && sd > 0) {
      const far = vals.filter((v) => Math.abs(v - mean) > 3 * sd);
      if (far.length) {
        const biggestFar = far.reduce((a, b) => (Math.abs(b - mean) > Math.abs(a - mean) ? b : a), far[0]);
        const row = rows.find((r) => r[mIdx] === biggestFar);
        const bits = [];
        if (dates.length && row && row[dates[0].index] != null) bits.push(fmtDay(row[dates[0].index], lang));
        for (const c of [product, region, rep]) if (c && row && row[c.index] != null) bits.push(String(row[c.index]));
        const where = bits.length ? ` (${bits.join(' · ')})` : '';
        out.push({ key: 'outlier', text: L.outlier(fmt(biggestFar, lang, unit), where, fmt(mean, lang, unit)) });
      }
    }
  }

  // data quality
  const empty = ds.columns.reduce((s, c) => s + (c.missing || 0), 0);
  if (empty > 0) {
    const cols = ds.columns.filter((c) => c.missing > 0).length;
    out.push({ key: 'quality', text: L.quality(fmt(empty, lang), fmt(cols, lang)) });
  }

  return out;
}
