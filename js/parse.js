/* DashForge — reading spreadsheets and working out what the columns are.
   Runs entirely in the browser. Nothing is uploaded until you press Publish. */

/* ---------- numbers and digits ---------- */

const AR_INDIC = /[\u0660-\u0669]/g;
const EXT_AR_INDIC = /[\u06F0-\u06F9]/g;

export function toAsciiDigits(s) {
  return String(s)
    .replace(AR_INDIC, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(EXT_AR_INDIC, (d) => String(d.charCodeAt(0) - 0x06f0));
}

const CURRENCY_WORDS = /(ج\.م|جنيه|ريال|درهم|دينار|دولار|EGP|USD|EUR|SAR|AED|GBP|LE)/gi;
const CURRENCY_SYMBOLS = /[\s\u00a0\u200f\u200e$€£¥₪₹]/g;

/** Parse a cell as a number. Returns {value, percent} or null. */
export function parseNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? { value: raw, percent: false } : null;
  if (raw == null || typeof raw === 'boolean') return null;
  let s = toAsciiDigits(String(raw)).trim();
  if (!s) return null;
  let percent = false;
  if (s.endsWith('%')) { percent = true; s = s.slice(0, -1); }
  s = s.replace(/\u066b/g, '.').replace(/\u066c/g, ',');   // Arabic decimal / thousands marks
  s = s.replace(CURRENCY_WORDS, '').replace(CURRENCY_SYMBOLS, '');
  if (!s) return null;
  // a fast path for plain numbers
  if (/^[-+]?\d+(\.\d+)?$/.test(s)) return { value: Number(s), percent };
  const hasDot = s.includes('.'), hasComma = s.includes(',');
  if (hasDot && hasComma) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.')
      ? s.replace(/\./g, '').replace(/,/g, '.')     // 1.234,56
      : s.replace(/,/g, '');                          // 1,234.56
  } else if (hasComma) {
    s = /^[-+]?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(/,/g, '.');
  }
  if (!/^[-+]?\d*\.?\d+([eE][-+]?\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? { value: n, percent } : null;
}

/* ---------- dates ---------- */

const AR_MONTH_NUM = {
  'يناير': 1, 'فبراير': 2, 'مارس': 3, 'أبريل': 4, 'ابريل': 4, 'مايو': 5, 'يونيو': 6, 'يونيه': 6,
  'يوليو': 7, 'يوليه': 7, 'أغسطس': 8, 'اغسطس': 8, 'سبتمبر': 9, 'أكتوبر': 10, 'اكتوبر': 10,
  'نوفمبر': 11, 'ديسمبر': 12,
};
const EN_MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  january: 1, february: 2, march: 3, april: 4, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

function mkDate(y, m, d, hh = 0, mm = 0, ss = 0) {
  if (!(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return null;
  const dt = new Date(y, m - 1, d, hh, mm, ss);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt.getTime();
}

/** Parse a date cell. `dayFirst` picks dd/mm over mm/dd when ambiguous.
    Returns epoch ms or null. */
export function parseDateValue(raw, dayFirst = true) {
  if (raw == null) return null;
  if (raw instanceof Date) return raw.getTime();
  let s = toAsciiDigits(String(raw)).trim();
  if (!s) return null;
  s = s.replace(/[\u200f\u200e]/g, '').replace(/T/, ' ');

  // ISO: 2024-05-03 [10:22[:00]]
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ ]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return mkDate(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));

  // d/m/y or m/d/y
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[ ]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    let a = +m[1], b = +m[2], y = +m[3];
    if (y < 100) y += y < 70 ? 2000 : 1900;
    const hh = +(m[4] || 0), mi = +(m[5] || 0), ss = +(m[6] || 0);
    const first = dayFirst ? mkDate(y, b, a, hh, mi, ss) : mkDate(y, a, b, hh, mi, ss);
    const second = dayFirst ? mkDate(y, a, b, hh, mi, ss) : mkDate(y, b, a, hh, mi, ss);
    if (first != null) return first;
    if (second != null) return second;
    return null;
  }

  // 3 May 2024 / 3 مايو 2024 / May 3, 2024 / مايو 2024
  let wm = s.match(/^(\d{1,2})[\s\-]+([\u0621-\u064aA-Za-z]{3,})\.?,?[\s\-]+(\d{4})/);
  if (wm) {
    const mon = AR_MONTH_NUM[wm[2]] || EN_MONTHS[wm[2].toLowerCase()];
    if (mon) return mkDate(+wm[3], mon, +wm[1]);
  }
  wm = s.match(/^([\u0621-\u064aA-Za-z]{3,})\.?[\s\-]+(\d{1,2}),?[\s\-]+(\d{4})/);
  if (wm) {
    const mon = AR_MONTH_NUM[wm[1]] || EN_MONTHS[wm[1].toLowerCase()];
    if (mon) return mkDate(+wm[3], mon, +wm[2]);
  }
  wm = s.match(/^([\u0621-\u064aA-Za-z]{3,})\.?[\s\-]+(\d{4})$/);
  if (wm) {
    const mon = AR_MONTH_NUM[wm[1]] || EN_MONTHS[wm[1].toLowerCase()];
    if (mon) return mkDate(+wm[2], mon, 1);
  }
  wm = s.match(/^(\d{4})[-/.](\d{1,2})$/);
  if (wm) return mkDate(+wm[1], +wm[2], 1);

  return null;
}

/* ---------- CSV ---------- */

function countOutsideQuotes(line, ch) {
  let n = 0, q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') q = !q;
    else if (c === ch && !q) n++;
  }
  return n;
}

export function detectDelimiter(text) {
  const head = text.slice(0, 8000).split(/\r?\n/).filter((l) => l.trim()).slice(0, 8);
  const cands = [',', ';', '\t', '|'];
  let best = ',', bestScore = -1;
  for (const d of cands) {
    const counts = head.map((l) => countOutsideQuotes(l, d));
    const min = Math.min(...counts);
    if (min <= 0) continue;
    const spread = Math.max(...counts) - min;
    const score = min * 10 - spread;
    if (score > bestScore) { bestScore = score; best = d; }
  }
  return best;
}

export function parseCSV(text, delimiter) {
  const d = delimiter || detectDelimiter(text);
  const rows = [];
  let row = [], field = '', q = false, i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        q = false; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === '"') { q = true; i++; continue; }
    if (c === d) { row.push(field); field = ''; i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
    field += c; i++;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  // drop trailing blank rows
  while (rows.length && rows[rows.length - 1].every((v) => String(v).trim() === '')) rows.pop();
  return rows;
}

function decodeText(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Excel on an Arabic Windows saves CSV as Windows-1256
    try { return new TextDecoder('windows-1256').decode(bytes); } catch { return new TextDecoder('utf-8').decode(bytes); }
  }
}

/* ---------- XLSX ---------- */

const BUILTIN_DATE_FMT = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

function textOf(el) {
  let s = '';
  for (const t of el.getElementsByTagName('t')) s += t.textContent || '';
  return s;
}

function colToIndex(ref) {
  const m = /^([A-Z]+)/.exec(ref || '');
  if (!m) return -1;
  let n = 0;
  for (const ch of m[1]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function readXLSX(buffer) {
  if (typeof fflate === 'undefined') throw new Error('xlsx support did not load (vendor/fflate.min.js missing)');
  const files = fflate.unzipSync(new Uint8Array(buffer));
  const dec = new TextDecoder('utf-8');
  const xml = (path) => {
    const f = files[path];
    if (!f) return null;
    return new DOMParser().parseFromString(dec.decode(f), 'application/xml');
  };

  const wb = xml('xl/workbook.xml');
  if (!wb) throw new Error('this file has no workbook inside it — is it really .xlsx?');
  const date1904 = /date1904="(1|true)"/.test(dec.decode(files['xl/workbook.xml']).slice(0, 4000));

  // shared strings
  const shared = [];
  const ss = xml('xl/sharedStrings.xml');
  if (ss) for (const si of ss.getElementsByTagName('si')) shared.push(textOf(si));

  // styles -> which cell formats are dates
  const dateStyles = new Set();
  const st = xml('xl/styles.xml');
  if (st) {
    const custom = new Map();
    for (const nf of st.getElementsByTagName('numFmt')) {
      const id = +nf.getAttribute('numFmtId');
      const code = (nf.getAttribute('formatCode') || '').toLowerCase();
      if (/[ymdhs]/.test(code.replace(/"[^"]*"/g, ''))) custom.set(id, true);
    }
    const xfs = st.getElementsByTagName('cellXfs')[0];
    if (xfs) {
      const list = xfs.getElementsByTagName('xf');
      for (let i = 0; i < list.length; i++) {
        const id = +list[i].getAttribute('numFmtId');
        if (BUILTIN_DATE_FMT.has(id) || custom.get(id)) dateStyles.add(i);
      }
    }
  }

  // rels: rId -> worksheet path
  const rels = new Map();
  const relXml = xml('xl/_rels/workbook.xml.rels');
  if (relXml) {
    for (const r of relXml.getElementsByTagName('Relationship')) {
      let target = r.getAttribute('Target') || '';
      target = target.replace(/^\/?xl\//, '').replace(/^\//, '');
      rels.set(r.getAttribute('Id'), 'xl/' + target);
    }
  }

  const sheets = [];
  const sheetEls = wb.getElementsByTagName('sheet');
  for (let si = 0; si < sheetEls.length; si++) {
    const el = sheetEls[si];
    const name = el.getAttribute('name') || 'Sheet' + (si + 1);
    const rid = el.getAttribute('r:id') || el.getAttribute('relationship:id');
    const path = rels.get(rid) || `xl/worksheets/sheet${si + 1}.xml`;
    const doc = xml(path);
    if (!doc) continue;

    const grid = [];
    let maxCol = 0;
    for (const rowEl of doc.getElementsByTagName('row')) {
      const rIdx = +rowEl.getAttribute('r') - 1;
      if (!(rIdx >= 0)) continue;
      const cells = [];
      for (const c of rowEl.getElementsByTagName('c')) {
        const ci = colToIndex(c.getAttribute('r'));
        const t = c.getAttribute('t');
        const sAttr = c.getAttribute('s');
        const isDate = sAttr != null && dateStyles.has(+sAttr);
        const vEl = c.getElementsByTagName('v')[0];
        let val = null;
        if (t === 'inlineStr') {
          const isEl = c.getElementsByTagName('is')[0];
          val = isEl ? textOf(isEl) : (vEl ? vEl.textContent : null);
        } else if (t === 's') {
          val = vEl ? (shared[+vEl.textContent] ?? null) : null;
        } else if (t === 'str') {
          val = vEl ? vEl.textContent : null;
        } else if (t === 'b') {
          val = vEl ? (vEl.textContent === '1') : null;
        } else if (t === 'e') {
          val = null;
        } else if (vEl) {
          const num = Number(vEl.textContent);
          if (isDate && Number.isFinite(num)) {
            const base = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
            val = new Date(base + Math.round(num * 86400000));
          } else {
            val = Number.isFinite(num) ? num : vEl.textContent;
          }
        }
        if (ci >= 0) {
          cells[ci] = val;
          if (ci + 1 > maxCol) maxCol = ci + 1;
        }
      }
      grid[rIdx] = cells;
    }

    // trim leading empty rows, build a rectangle
    const rows = [];
    for (const cells of grid) {
      if (!cells) { rows.push([]); continue; }
      const out = [];
      for (let i = 0; i < maxCol; i++) out.push(cells[i] === undefined ? null : cells[i]);
      rows.push(out);
    }
    while (rows.length && rows[0].every((v) => v == null || String(v).trim() === '')) rows.shift();
    while (rows.length && rows[rows.length - 1].every((v) => v == null || String(v).trim() === '')) rows.pop();
    if (!rows.length) continue;
    sheets.push({ name, rows });
  }
  return { sheets, date1904 };
}

/* ---------- building a typed dataset ---------- */

function isEmpty(v) {
  return v == null || (typeof v === 'string' && v.trim() === '');
}

function guessHeaderRow(rows) {
  // first row that looks like headings: at least 2 non-empty cells, mostly not numbers
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const r = rows[i] || [];
    const filled = r.filter((v) => !isEmpty(v));
    if (filled.length < 2) continue;
    const numeric = filled.filter((v) => typeof v === 'number' || parseNumber(v)).length;
    if (numeric / filled.length <= 0.5) return i;
  }
  return 0;
}

function uniqName(name, used) {
  let base = String(name == null ? '' : name).trim().replace(/\s+/g, ' ');
  if (!base) base = 'column';
  let out = base, k = 2;
  while (used.has(out.toLowerCase())) { out = base + ' ' + k; k++; }
  used.add(out.toLowerCase());
  return out;
}

/** What each column is good for, decided from the values, never from its name.
    Shared by the file reader and by the shared-link reader. */
export function columnRoles(columns) {
  for (const col of columns) {
    let role = 'other';
    if (col.type === 'date' && col.distinct > 1) role = 'date';
    else if (col.type === 'number' && !col.idLike && col.distinct >= (col.measureMin || 3)) role = 'measure';
    else if (col.type === 'number') role = col.idLike ? 'id' : 'number';
    else if (col.boolish && !col.mostlyEmpty) role = 'category';
    else if (col.distinct > 1 && col.distinct <= 40 && !col.mostlyEmpty) role = 'category';
    else if (col.allUnique && col.avgLen <= 40) role = 'id';
    else if (col.distinct > 1 && col.distinct <= 1000 && col.avgLen <= 40 && !col.mostlyEmpty) role = 'highcard';
    else if (col.distinct > 1 && !col.mostlyEmpty) role = 'text';
    col.role = role;
  }
  return columns;
}

/** Turn a header + rows into a dataset with typed columns. */
/** A number cannot carry a leading plus, a leading zero, or more than 15
    significant digits, so a column whose text has any of those is not numbers
    however number-like it looks. Phone numbers (+201234567890), postcodes
    (01123) and long ids were being converted and lost the plus, the zero and
    the last digits, and then summed into charts. */
function numberKeepsText(raw) {
  const s = toAsciiDigits(String(raw)).trim();
  if (!s) return true;
  if (/^\+/.test(s)) return false;
  const intPart = s.replace(/^[-+]/, '').split(/[.,\u066b\u066c]/)[0];
  if (intPart.length > 1 && intPart[0] === '0') return false;
  if (/^\d+$/.test(intPart) && intPart.replace(/^0+/, '').length > 15) return false;
  return true;
}

export function buildDataset(rawHeader, rawRows, meta = {}) {
  const width = rawHeader.length;
  const rows = [];
  for (const r of rawRows) {
    if (!r || !r.length) continue;
    if (r.every((v) => isEmpty(v))) continue;
    const out = new Array(width);
    for (let i = 0; i < width; i++) out[i] = i < r.length ? r[i] : null;
    rows.push(out);
  }

  const used = new Set();
  const names = [];
  for (let i = 0; i < width; i++) names.push(uniqName(rawHeader[i] === '' ? 'column ' + (i + 1) : rawHeader[i], used));

  const SAMPLE = 400;
  const columns = names.map((name, idx) => {
    let nonEmpty = 0, numeric = 0, dateLike = 0, percent = 0, seenSample = 0;
    let numberLoss = 0;
    const samples = [];
    const seen = new Set();
    for (const r of rows) {
      const v = r[idx];
      if (isEmpty(v)) continue;
      nonEmpty++;
      if (seenSample < SAMPLE) {
        seenSample++;
        if (v instanceof Date) dateLike++;
        else if (typeof v === 'number') numeric++;
        else if (typeof v === 'boolean') { /* counted as text */ }
        else {
          const num = parseNumber(v);
          if (num) { numeric++; if (num.percent) percent++; if (!numberKeepsText(v)) numberLoss++; }
          else if (parseDateValue(v)) dateLike++;
        }
      }
      if (samples.length < 5) {
        const key = v instanceof Date ? 'd' + v.getTime() : String(v).trim();
        if (!seen.has(key)) { seen.add(key); samples.push(v instanceof Date ? v.toISOString().slice(0, 10) : key); }
      }
    }
    let type = 'text';
    if (seenSample > 0) {
      if (numeric / seenSample >= 0.8) type = 'number';
      else if (dateLike / seenSample >= 0.8) type = 'date';
    }
    /* a number column that would lose a plus, a leading zero or digits is left
       as text, and the reason travels with it so the page can say which column
       and why */
    let keptText = '';
    if (type === 'number' && numberLoss > 0) {
      type = 'text';
      keptText = numberLoss >= numeric ? 'ids' : 'mixed';
    }
    const percentUnit = numeric > 0 && percent / Math.max(1, numeric) > 0.6;
    return {
      key: 'c' + idx,
      index: idx,
      name,
      type,
      missing: rows.length - nonEmpty,
      distinct: 0,
      samples,
      keptText,
      unit: percentUnit && type === 'number' ? '%' : '',
    };
  });

  // convert every value once, with the parser the column needs
  for (const col of columns) {
    if (col.type === 'number') {
      for (const r of rows) {
        const v = r[col.index];
        if (v == null || v === '') { r[col.index] = null; continue; }
        if (typeof v === 'number') continue;
        const num = parseNumber(v);
        r[col.index] = num ? num.value : null;
      }
    } else if (col.type === 'date') {
      for (const r of rows) {
        const v = r[col.index];
        if (v == null || v === '') { r[col.index] = null; continue; }
        if (v instanceof Date) { r[col.index] = v.getTime(); continue; }
        if (typeof v === 'number') continue;
        r[col.index] = parseDateValue(v);
      }
    } else {
      for (const r of rows) {
        const v = r[col.index];
        if (v == null) { r[col.index] = null; continue; }
        const str = v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim();
        r[col.index] = str === '' ? null : str;
      }
    }
  }

  // one pass for distinct counts, min / max / sum, and the facts the
  // dashboard uses to decide what a column is good for
  const BOOLISH = new Set(['true', 'false', 'yes', 'no', 'y', 'n', '0', '1', 'نعم', 'لا', 'صح', 'غلط', 'نعم ', 'لا ']);
  for (const col of columns) {
    const seen = new Set();
    let min = Infinity, max = -Infinity, sum = 0, n = 0;
    let ints = 0, nonEmpty = 0, negatives = 0, boolish = 0, chars = 0;
    for (const r of rows) {
      const v = r[col.index];
      if (v == null) continue;
      nonEmpty++;
      seen.add(v);
      if (col.type === 'number') {
        if (Number.isInteger(v)) ints++;
        if (v < 0) negatives++;
      }
      if (col.type === 'text') {
        chars += String(v).length;
        if (BOOLISH.has(String(v).trim().toLowerCase())) boolish++;
      }
      if (col.type === 'number' || col.type === 'date') {
        if (v < min) min = v;
        if (v > max) max = v;
        sum += v; n++;
      }
    }
    col.distinct = seen.size;
    col.nonEmpty = nonEmpty;
    col.missingRatio = rows.length ? (rows.length - nonEmpty) / rows.length : 1;
    col.mostlyEmpty = rows.length > 0 && nonEmpty > 0 && col.missingRatio > 0.6;
    col.allUnique = nonEmpty > 0 && seen.size === nonEmpty;
    // a label that never repeats and is a whole number is an id, not something to sum
    col.idLike = col.type === 'number' && col.allUnique && ints === nonEmpty && nonEmpty >= 10;
    /* a small file is not a broken file: two rows typed by hand are still two
       numbers, so the "needs three distinct values to be a measure" guard scales
       down to the number of rows and never above three. */
    col.measureMin = Math.min(3, Math.max(1, rows.length));
    col.boolish = col.type === 'text' && seen.size <= 3 && boolish === nonEmpty && nonEmpty > 0;
    col.negatives = negatives;
    col.avgLen = col.type === 'text' && nonEmpty ? chars / nonEmpty : 0;
    if (n) { col.min = min; col.max = max; col.sum = sum; col.count = n; }
  }

  columnRoles(columns);

  // a column with nothing in it only clutters the dashboard
  const keep = columns.filter((c) => c.distinct > 0);
  const dropped = columns.length - keep.length;
  if (dropped) {
    const keepIdx = new Set(keep.map((c) => c.index));
    for (const r of rows) {
      for (let i = 0; i < width; i++) if (!keepIdx.has(i)) r[i] = undefined;
    }
  }

  return {
    name: meta.name || 'data',
    sheet: meta.sheet || '',
    rows,
    columns: keep,
    rowCount: rows.length,
    colCount: keep.length,
    dropped,
    keptText: keep.filter((c) => c.keptText).map((c) => ({ name: c.name, why: c.keptText })),
    source: meta.source || '',
  };
}

/** One entry point for a File: sniffs xlsx vs csv. */
export async function readFile(file) {
  const name = file.name || '';
  const buffer = await file.arrayBuffer();
  const lower = name.toLowerCase();
  const isXlsx = /\.(xlsx|xlsm)$/.test(lower) || (buffer.byteLength > 4 && new Uint8Array(buffer)[0] === 0x50 && new Uint8Array(buffer)[1] === 0x4b);
  if (/\.xls$/.test(lower)) throw new Error('xls_old');
  if (isXlsx) {
    const { sheets } = readXLSX(buffer);
    if (!sheets.length) throw new Error('no_rows');
    return { kind: 'xlsx', sheets: sheets.map((s) => toDataset(s.name, s.rows, name)) };
  }
  const text = decodeText(buffer);
  const rows = parseCSV(text);
  if (!rows.length) throw new Error('no_rows');
  return { kind: 'csv', sheets: [toDataset('', rows, name)] };
}

export function toDataset(sheetName, rows, fileName) {
  const h = guessHeaderRow(rows);
  const header = rows[h] || [];
  const body = rows.slice(h + 1);
  const ds = buildDataset(header, body, { name: fileName, sheet: sheetName, source: fileName });
  return ds;
}
