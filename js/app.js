/* DashForge — app shell: upload, build the dashboard, publish, and the read-only view. */

import { readFile } from './parse.js';
import { renderChart, kpiValue, fmtNum, PALETTE } from './charts.js';
import { buildInsights } from './insights.js';

/* Where a published dashboard can live, in the order the app tries them.
   The first is the Cloudflare Worker, the second is the Reverhost backup service. */
export const HOSTS = [
  { name: 'worker', label: { ar: 'الخدمة الأساسية', en: 'main service' }, base: 'https://dashforge-api.josami0001.workers.dev' },
  { name: 'backup', label: { ar: 'الخدمة الاحتياطية', en: 'backup service' }, base: 'https://dashforge-backup.easyhost.fun' },
].filter((h) => h.base);
export const API_BASE = HOSTS[0].base;

const LS = {
  lang: 'df.lang',
  published: 'df.published',
  last: 'df.last',
};

const MAX_FILE_MB = 15;
const MAX_ROWS = 50000;
const MAX_PUBLISH_MB = 8;

/* ---------- text ---------- */

const T = {
  tagline: {
    ar: 'ملف إكسل أو CSV يدخل، داشبورد تفاعلي يخرج — ولينك يفتح عند أي حد من غير حساب',
    en: 'An Excel or CSV file goes in, an interactive dashboard comes out — and a link anyone can open, no account',
  },
  readOnly: { ar: 'عرض للقراءة فقط', en: 'Read-only view' },
  readOnlyNote: {
    ar: 'ده اللينك اللي بتبعته لحد. بيشوف الداشبورد والفلاتر، ومش بيقدر يعدّل أو ينشر.',
    en: 'This is the link you send. They can see the dashboard and use the filters; they cannot edit or publish.',
  },
  editorBadge: { ar: 'وضع التعديل', en: 'Editing' },
  dropTitle: { ar: 'ارمي الملف هنا أو اختار من الجهاز', en: 'Drop your file here or choose one' },
  dropHint: {
    ar: 'xlsx أو csv — حتى 15 ميجا و50 ألف صف. الملف بيتقرا على جهازك، ومفيش رفع غير لما تدوس نشر.',
    en: 'xlsx or csv — up to 15 MB and 50,000 rows. The file is read on your device; nothing is uploaded until you press Publish.',
  },
  chooseFile: { ar: 'اختار ملف', en: 'Choose a file' },
  sample: { ar: 'افتح داشبورد جاهز (ملف تجريبي)', en: 'Open a ready dashboard (sample file)' },
  sheetPick: { ar: 'الملف فيه أكتر من شيت — اختار واحد', en: 'This file has more than one sheet — pick one' },
  understood: { ar: 'اللي فهمته من الملف', en: 'What I understood from the file' },
  rows: { ar: 'صف', en: 'rows' },
  columns: { ar: 'عمود', en: 'columns' },
  colName: { ar: 'العمود', en: 'Column' },
  colType: { ar: 'النوع', en: 'Type' },
  colMissing: { ar: 'فاضي', en: 'Empty' },
  colDistinct: { ar: 'قيم مختلفة', en: 'Distinct' },
  colSample: { ar: 'أمثلة', en: 'Examples' },
  typeNumber: { ar: 'رقم', en: 'Number' },
  typeDate: { ar: 'تاريخ', en: 'Date' },
  typeText: { ar: 'نص', en: 'Text' },
  changeFile: { ar: 'غيّر الملف', en: 'Change file' },
  filters: { ar: 'الفلاتر', en: 'Filters' },
  clearFilters: { ar: 'مسح الفلاتر', en: 'Clear filters' },
  search: { ar: 'دوّر في كل الأعمدة النصية…', en: 'Search every text column…' },
  all: { ar: 'الكل', en: 'All' },
  from: { ar: 'من', en: 'From' },
  to: { ar: 'إلى', en: 'To' },
  showing: { ar: 'ظاهر', en: 'showing' },
  ofRows: { ar: 'من', en: 'of' },
  addChart: { ar: 'ضيف رسم', en: 'Add chart' },
  editChart: { ar: 'تعديل', en: 'Edit' },
  remove: { ar: 'حذف', en: 'Remove' },
  publish: { ar: 'انشر واعمل لينك', en: 'Publish and get a link' },
  publishTitle: { ar: 'اسم الداشبورد', en: 'Dashboard name' },
  publishing: { ar: 'بيتنشر…', en: 'Publishing…' },
  publishDone: { ar: 'اللينك جاهز', en: 'Your link is ready' },
  copy: { ar: 'انسخ', en: 'Copy' },
  copied: { ar: 'اتنسخ', en: 'Copied' },
  open: { ar: 'افتح', en: 'Open' },
  deleteLink: { ar: 'امسح اللينك', en: 'Delete the link' },
  deleteConfirm: { ar: 'تمسح اللينك ده؟ اللي معاه اللينك مش هيفتح تاني.', en: 'Delete this link? Anyone holding it will not open it again.' },
  deleted: { ar: 'اللينك اتمسح', en: 'Link deleted' },
  myLinks: { ar: 'اللينكات اللي عملتها', en: 'Links you published' },
  noLinks: { ar: 'لسه مفيش لينك منشور', en: 'No published links yet' },
  close: { ar: 'إغلاق', en: 'Close' },
  save: { ar: 'تم', en: 'Done' },
  cancel: { ar: 'إلغاء', en: 'Cancel' },
  chartType: { ar: 'نوع الرسم', en: 'Chart type' },
  dimension: { ar: 'التقسيم', en: 'Group by' },
  measure: { ar: 'القيمة', en: 'Value' },
  agg: { ar: 'الحساب', en: 'Summarise' },
  aggSum: { ar: 'مجموع', en: 'Sum' },
  aggAvg: { ar: 'متوسط', en: 'Average' },
  aggCount: { ar: 'عدد', en: 'Count' },
  aggMin: { ar: 'أقل', en: 'Min' },
  aggMax: { ar: 'أكبر', en: 'Max' },
  limit: { ar: 'أقصى عدد فئات', en: 'Max categories' },
  sort: { ar: 'الترتيب', en: 'Order' },
  sortDesc: { ar: 'الأكبر أول', en: 'Biggest first' },
  sortAsc: { ar: 'الأصغر أول', en: 'Smallest first' },
  sortLabel: { ar: 'أبجدي', en: 'A to Z' },
  chartTitle: { ar: 'عنوان الرسم', en: 'Chart title' },
  bar: { ar: 'أعمدة', en: 'Bar' },
  hbar: { ar: 'أعمدة أفقية', en: 'Horizontal bars' },
  line: { ar: 'خط', en: 'Line' },
  area: { ar: 'مساحة', en: 'Area' },
  pie: { ar: 'دائري', en: 'Donut' },
  scatter: { ar: 'نقاط', en: 'Scatter' },
  hist: { ar: 'توزيع', en: 'Distribution' },
  kpi: { ar: 'رقم كبير', en: 'Big number' },
  emptyChart: { ar: 'مفيش بيانات كفاية للرسم ده بالفلاتر الحالية', en: 'Not enough data for this chart with the current filters' },
  noNumeric: { ar: 'محتاج عمود أرقام عشان تعمل رسم', en: 'You need a number column to draw a chart' },
  errFile: { ar: 'مش عارف أقرا الملف ده', en: 'I could not read this file' },
  errBig: { ar: 'الملف أكبر من 15 ميجا. افتحه في إكسل واحفظ نسخة أصغر، أو ارفعه CSV.', en: 'The file is bigger than 15 MB. Save a smaller copy from Excel, or upload it as CSV.' },
  errRows: { ar: 'الملف فيه أكتر من 50 ألف صف. الفلاتر هتبطأ، فالأحسن تقسّمه.', en: 'This file has more than 50,000 rows. Filters would get slow; split it first.' },
  errXls: { ar: 'ملف .xls القديم مش مدعوم. افتحه في إكسل واحفظه بصيغة .xlsx.', en: 'Old .xls files are not supported. Open it in Excel and save as .xlsx.' },
  errEmpty: { ar: 'الملف فاضي أو مفيهوش صفوف.', en: 'The file is empty or has no rows.' },
  errNetwork: { ar: 'الشبكة مش راضية. جرّب تاني بعد شوية.', en: 'The network did not answer. Try again in a moment.' },
  errPublish: { ar: 'النشر مافيش', en: 'Publishing failed' },
  errTooBig: { ar: 'الداشبورد أكبر من 8 ميجا بعد الضغط. قلّل عدد الصفوف أو الأعمدة.', en: 'This dashboard is over 8 MB compressed. Fewer rows or columns will publish.' },
  needWorker: { ar: 'خدمة اللينكات مش متظبطة', en: 'The link service is not set up' },
  offlineReady: { ar: 'شغال أوفلاين', en: 'Works offline' },
  notFound: { ar: 'اللينك مش موجود أو اتمسح', en: 'This link does not exist or was deleted' },
  loading: { ar: 'بيحمّل…', en: 'Loading…' },
  sampleNote: { ar: 'ده ملف تجريبي فيه بيانات مبيعات متألفة، مفيش أي بيانات شخصية. تقدر تنزّله كمان من samples/sample-sales.xlsx', en: 'Sample sales data, made up; no personal data in it. You can also download it at samples/sample-sales.xlsx' },
  localOnly: { ar: 'الملف بيقرا على جهازك', en: 'Read on your device' },
  startOver: { ar: 'ابدأ من جديد', en: 'Start over' },
  chartAdded: { ar: 'الرسم اتضاف', en: 'Chart added' },
  rowsCount: { ar: 'صفوف', en: 'rows' },
  unpublished: { ar: 'مش منشور', en: 'Not published' },
  viewOnlyBannerTitle: { ar: 'ده لينك مشاركة', en: 'This is a shared link' },
  deleteFailed: { ar: 'المسح مافيش', en: 'Delete failed' },
  selfLink: { ar: 'لينك احتياطي من غير سيرفر', en: 'Backup link, no server' },
  selfLinkShort: { ar: 'لينك مستقل', en: 'Self-contained link' },
  selfLinkNote: {
    ar: 'ده لينك مستقل: البيانات كلها جوه اللينك نفسه بعد الـ #، فبيفتح حتى لو خدمة اللينكات واقعة. عيبه إنه طويل ومش بيتقصّر، والحد الأقصى حوالي 20 كيلوبايت مضغوط.',
    en: 'This link carries the whole dashboard inside itself after the #, so it opens even if the link service is down. The catch: it is long, cannot be shortened, and the limit is about 20 KB compressed.',
  },
  selfLinkTooBig: {
    ar: 'البيانات كبيرة على لينك مستقل (الحد ~20 كيلوبايت مضغوط). اللينك القصير من الخدمة هو الحل هنا.',
    en: 'This data is too big for a self-contained link (limit ~20 KB compressed). The short link from the service is the way here.',
  },
  selfLinkMade: { ar: 'اللينك الاحتياطي جاهز', en: 'Your backup link is ready' },
  workerDown: {
    ar: 'خدمة اللينك القصير مش راضية، فعملتلك لينك احتياطي مستقل بدالها.',
    en: 'The short-link service did not answer, so here is a self-contained backup link instead.',
  },
  sharedFromLink: { ar: 'البيانات جوه اللينك نفسه', en: 'Data is inside the link itself' },
  insightsTitle: { ar: 'اللي البيانات بتقوله', en: 'What the data says' },
  insightsNote: { ar: 'كل جملة محسوبة من صفوف الملف، والرقم اللي بتبنيه معاها.', en: 'Every line is computed from the rows, with the number it rests on.' },
  moveUp: { ar: 'قدّم الرسم', en: 'Move chart earlier' },
  moveDown: { ar: 'أخّر الرسم', en: 'Move chart later' },
};

function t(key) {
  const e = T[key];
  if (!e) return key;
  return state.lang === 'ar' ? e.ar : e.en;
}

/* ---------- state ---------- */

const state = {
  lang: localStorage.getItem(LS.lang) || 'ar',
  mode: 'editor',
  ds: null,
  sheets: null,
  fileName: '',
  title: '',
  charts: [],
  kpis: [],
  filters: { cat: {}, date: {}, num: {}, q: '' },
  share: null,
  published: readPublished(),
  notice: null,
  busy: false,
  viewerError: '',
  reading: false,
  selfLink: null,
  inline: false,
  hostUsed: null,
};

function readPublished() {
  try { return JSON.parse(localStorage.getItem(LS.published) || '[]'); } catch { return []; }
}
function savePublished() {
  try { localStorage.setItem(LS.published, JSON.stringify(state.published.slice(0, 40))); } catch {}
}

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const locale = () => (state.lang === 'ar' ? 'ar' : 'en');
const nfLocale = () => (state.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US');
const num = (n) => (n == null ? '—' : Number(n).toLocaleString(nfLocale()));

/* ---------- filtering ---------- */

function activeFilterCount() {
  let n = 0;
  for (const k in state.filters.cat) if (state.filters.cat[k]?.length) n++;
  for (const k in state.filters.date) { const f = state.filters.date[k]; if (f && (f.from || f.to)) n++; }
  for (const k in state.filters.num) { const f = state.filters.num[k]; if (f && (f.min != null || f.max != null)) n++; }
  if (state.filters.q.trim()) n++;
  return n;
}

export function filteredRows() {
  const ds = state.ds;
  if (!ds) return [];
  const { cat, date, num, q } = state.filters;
  const ql = q.trim().toLowerCase();
  const textIdx = ds.columns.filter((c) => c.type === 'text').map((c) => c.index);
  return ds.rows.filter((r) => {
    for (const key in cat) {
      const sel = cat[key];
      if (!sel || !sel.length) continue;
      const col = ds.columns.find((c) => c.key === key);
      if (!col) continue;
      const v = r[col.index];
      if (!sel.includes(v == null ? '__empty' : String(v))) return false;
    }
    for (const key in date) {
      const f = date[key];
      if (!f || (!f.from && !f.to)) continue;
      const col = ds.columns.find((c) => c.key === key);
      if (!col) continue;
      const v = r[col.index];
      if (v == null) return false;
      if (f.from && v < f.from) return false;
      if (f.to && v > f.to) return false;
    }
    for (const key in num) {
      const f = num[key];
      if (!f || (f.min == null && f.max == null)) continue;
      const col = ds.columns.find((c) => c.key === key);
      if (!col) continue;
      const v = r[col.index];
      if (v == null) return false;
      if (f.min != null && v < f.min) return false;
      if (f.max != null && v > f.max) return false;
    }
    if (ql) {
      let hit = false;
      for (const i of textIdx) {
        const v = r[i];
        if (v != null && String(v).toLowerCase().includes(ql)) { hit = true; break; }
      }
      if (!hit) return false;
    }
    return true;
  });
}

/* ---------- chart suggestions ---------- */

function colName(key) {
  const c = state.ds?.columns.find((x) => x.key === key);
  return c ? c.name : '';
}

const looksLikeRate = (name) => /سعر|سعري|نسبة|معدل|متوسط|price|rate|avg|average|unit|percent|خصم|discount/i.test(name || '');

function suggest(ds) {
  const charts = [];
  const kpis = [];
  const nums = ds.columns.filter((c) => c.type === 'number' && c.distinct > 2);
  const dates = ds.columns.filter((c) => c.type === 'date' && c.distinct > 1).sort((a, b) => b.distinct - a.distinct);
  const cats = ds.columns.filter((c) => c.type === 'text' && c.distinct > 1 && c.distinct <= 40).sort((a, b) => a.distinct - b.distinct);

  const totals = nums.filter((c) => !looksLikeRate(c.name));
  const rates = nums.filter((c) => looksLikeRate(c.name));
  const measures = totals.concat(rates);

  for (const c of measures.slice(0, 3)) {
    kpis.push({ id: uid(), type: 'kpi', measure: c.key, agg: looksLikeRate(c.name) ? 'avg' : 'sum', title: c.name });
  }
  if (!kpis.length) kpis.push({ id: uid(), type: 'kpi', measure: null, agg: 'count', title: t('rowsCount') });

  const m = measures[0];
  const usedDims = new Set();

  if (dates.length && m) {
    charts.push({ id: uid(), type: 'line', dim: dates[0].key, measure: m.key, agg: 'sum', title: `${m.name} · ${dates[0].name}` });
    usedDims.add(dates[0].key);
  }
  const catBar = cats[0];
  if (catBar && m) {
    charts.push({ id: uid(), type: 'hbar', dim: catBar.key, measure: m.key, agg: 'sum', limit: 10, sort: 'desc', title: `${m.name} · ${catBar.name}` });
    usedDims.add(catBar.key);
  }
  const catPie = cats.find((c) => c.distinct <= 7 && !usedDims.has(c.key));
  if (catPie && m) {
    charts.push({ id: uid(), type: 'pie', dim: catPie.key, measure: m.key, agg: 'sum', title: `${m.name} · ${catPie.name}` });
    usedDims.add(catPie.key);
  }
  if (m && !dates.length) charts.push({ id: uid(), type: 'hist', measure: m.key, title: m.name });
  if (catBar && !m) {
    charts.push({ id: uid(), type: 'bar', dim: catBar.key, measure: null, agg: 'count', limit: 10, sort: 'desc', title: catBar.name });
    usedDims.add(catBar.key);
  }
  if (nums.length >= 2 && m) {
    const y = nums.find((c) => c.key !== m.key);
    if (y) charts.push({ id: uid(), type: 'scatter', dim: m.key, measure: y.key, title: `${m.name} / ${y.name}` });
  }
  return { charts: charts.slice(0, 5), kpis: kpis.slice(0, 3) };
}

let uidCounter = 0;
function uid() { uidCounter++; return 'x' + Date.now().toString(36) + uidCounter.toString(36); }

/* ---------- loading a file ---------- */

async function handleFile(file) {
  if (!file) return;
  state.notice = null;
  if (file.size > MAX_FILE_MB * 1024 * 1024) { state.notice = { type: 'bad', text: t('errBig') }; render(); return; }
  state.reading = true;
  render();
  await new Promise((r) => setTimeout(r, 40));
  try {
    const res = await readFile(file);
    state.reading = false;
    if (!res.sheets.length) { state.notice = { type: 'bad', text: t('errEmpty') }; render(); return; }
    const tooMany = res.sheets.find((s) => s.rowCount > MAX_ROWS);
    if (tooMany) { state.notice = { type: 'bad', text: t('errRows') }; render(); return; }
    if (res.sheets.length > 1) {
      state.sheets = res.sheets;
      state.fileName = file.name;
      render();
      return;
    }
    useDataset(res.sheets[0], file.name);
  } catch (err) {
    state.reading = false;
    const msg = String(err && err.message || err);
    state.notice = {
      type: 'bad',
      text: msg === 'xls_old' ? t('errXls') : msg === 'no_rows' ? t('errEmpty') : `${t('errFile')}: ${msg}`,
    };
    render();
  }
}

function useDataset(ds, fileName) {
  state.ds = ds;
  state.sheets = null;
  state.fileName = fileName || ds.name;
  state.title = (fileName || 'Dashboard').replace(/\.(xlsx|xlsm|csv)$/i, '');
  state.filters = { cat: {}, date: {}, num: {}, q: '' };
  const s = suggest(ds);
  state.charts = s.charts;
  state.kpis = s.kpis;
  state.share = null;
  state.selfLink = null;
  state.notice = null;
  rememberSession();
  render();
}

function rememberSession() {
  try {
    if (!state.ds) return;
    const payload = { v: 1, fileName: state.fileName, title: state.title, ds: state.ds, charts: state.charts, kpis: state.kpis };
    const json = JSON.stringify(payload);
    if (json.length < 3_000_000) localStorage.setItem(LS.last, json);
    else localStorage.removeItem(LS.last);
  } catch {}
}

function restoreSession() {
  try {
    const raw = localStorage.getItem(LS.last);
    if (!raw) return false;
    const p = JSON.parse(raw);
    if (!p || !p.ds || !p.ds.rows) return false;
    state.ds = p.ds;
    state.fileName = p.fileName || '';
    state.title = p.title || '';
    state.charts = p.charts || [];
    state.kpis = p.kpis || [];
    return true;
  } catch { return false; }
}

/* ---------- the sample file that ships with the site ---------- */

async function loadSample() {
  state.notice = null;
  state.reading = true;
  render();
  try {
    const res = await fetch('samples/sample-sales.xlsx', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const blob = await res.blob();
    const file = new File([blob], 'sample-sales.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    state.reading = false;
    await handleFile(file);
    state.notice = { type: 'ok', text: t('sampleNote') };
    render();
  } catch (err) {
    state.reading = false;
    state.notice = { type: 'bad', text: `${t('errFile')}: ${String((err && err.message) || err)}` };
    render();
  }
}

/* ---------- publishing ---------- */

async function gzipBytes(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  const cs = new CompressionStream('gzip');
  const stream = new Blob([bytes]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzipBase64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (typeof DecompressionStream === 'undefined') throw new Error('no DecompressionStream');
  const ds = new DecompressionStream('gzip');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return await new Response(stream).text();
}

const MAX_FRAG = 30000;

function bytesToB64url(bytes) {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlToBytes(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function gunzipBytes(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('no DecompressionStream');
  const ds = new DecompressionStream('gzip');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return await new Response(stream).text();
}

/** The whole dashboard inside the URL fragment: no server involved at all. */
async function selfContainedUrl() {
  const json = JSON.stringify(publishPayload());
  const raw = new TextEncoder().encode(json);
  const gz = await gzipBytes(raw);
  const bytes = gz || raw;
  const frag = `#d=${gz ? 'g' : 'r'}${bytesToB64url(bytes)}`;
  if (frag.length > MAX_FRAG) {
    const err = new Error('too_big');
    err.size = bytes.length;
    throw err;
  }
  return { url: location.origin + location.pathname + frag, bytes: bytes.length };
}

function publishPayload() {
  const ds = state.ds;
  return {
    v: 1,
    title: state.title || state.fileName || 'Dashboard',
    created: Date.now(),
    lang: state.lang,
    ds: {
      name: ds.name,
      sheet: ds.sheet,
      columns: ds.columns.map((c) => ({
        key: c.key, name: c.name, type: c.type, unit: c.unit || '',
        distinct: c.distinct, missing: c.missing,
        min: c.min ?? null, max: c.max ?? null, sum: c.sum ?? null,
      })),
      rows: ds.rows,
      rowCount: ds.rowCount,
    },
    charts: state.charts,
    kpis: state.kpis,
  };
}

async function publish() {
  if (!state.ds || state.busy) return;
  state.busy = true;
  state.notice = null;
  render();
  try {
    const payload = publishPayload();
    const json = JSON.stringify(payload);
    const raw = new TextEncoder().encode(json);
    const gz = await gzipBytes(raw);
    const body = gz || raw;
    const enc = gz ? 'gzip' : 'raw';
    if (body.byteLength > MAX_PUBLISH_MB * 1024 * 1024) {
      state.busy = false;
      state.notice = { type: 'bad', text: t('errTooBig') };
      render();
      return;
    }
    let out = null, usedHost = null, lastErr = null;
    for (const host of HOSTS) {
      try {
        const res = await fetch(`${host.base}/api/publish?enc=${enc}`, {
          method: 'POST',
          headers: { 'content-type': 'application/octet-stream' },
          body,
        });
        if (!res.ok) {
          const info = await res.json().catch(() => ({}));
          throw new Error(info.error || `HTTP ${res.status}`);
        }
        out = await res.json();
        usedHost = host;
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!out) throw lastErr || new Error('no host answered');
    const shareUrl = `${location.origin}${location.pathname}#v=${out.id}`;
    state.share = {
      id: out.id, key: out.key, url: shareUrl, bytes: body.byteLength,
      rows: state.ds.rowCount, created: Date.now(), title: payload.title, host: usedHost.name,
    };
    state.published.unshift({ ...state.share });
    savePublished();
    state.busy = false;
    render();
  } catch (err) {
    state.busy = false;
    const reason = String(err.message || err);
    try {
      const made = await selfContainedUrl();
      state.selfLink = { url: made.url, bytes: made.bytes, auto: true };
      state.notice = { type: 'warn', text: `${t('workerDown')} (${reason})` };
    } catch (err2) {
      state.notice = {
        type: 'bad',
        text: err2.message === 'too_big' ? t('selfLinkTooBig') : `${t('errPublish')}: ${reason}`,
      };
    }
    render();
  }
}

async function makeSelfLink() {
  if (!state.ds) return;
  try {
    const made = await selfContainedUrl();
    state.selfLink = { url: made.url, bytes: made.bytes, auto: false };
    state.notice = { type: 'ok', text: t('selfLinkMade') };
  } catch (err) {
    state.notice = { type: 'bad', text: err.message === 'too_big' ? t('selfLinkTooBig') : `${t('errPublish')}: ${err.message}` };
  }
  render();
}

async function deleteShare(entry) {
  try {
    const order = HOSTS.slice().sort((a, b) => (a.name === entry.host ? -1 : b.name === entry.host ? 1 : 0));
    let ok = false, lastErr = null;
    for (const host of order) {
      try {
        const res = await fetch(`${host.base}/api/d/${entry.id}`, {
          method: 'DELETE',
          headers: { 'x-edit-key': entry.key || '' },
        });
        if (res.ok || res.status === 404) { ok = true; break; }
        lastErr = new Error(`HTTP ${res.status}`);
      } catch (err) { lastErr = err; }
    }
    if (!ok) throw lastErr || new Error('no host answered');
    state.published = state.published.filter((p) => p.id !== entry.id);
    savePublished();
    if (state.share && state.share.id === entry.id) state.share = null;
    state.notice = { type: 'ok', text: t('deleted') };
  } catch (err) {
    state.notice = { type: 'bad', text: `${t('deleteFailed')}: ${String(err.message || err)}` };
  }
  render();
}

/* ---------- viewer mode ---------- */

async function loadShared(id) {
  state.mode = 'viewer';
  state.viewerError = '';
  render();
  try {
    let wrap = null, answered = null, notFound = 0;
    for (const host of HOSTS) {
      try {
        const res = await fetch(`${host.base}/api/d/${id}`);
        if (res.ok) { wrap = await res.json(); answered = host; break; }
        if (res.status === 404) notFound++;
      } catch { /* try the next host */ }
    }
    if (!wrap) throw new Error(notFound ? t('notFound') : t('errNetwork'));
    state.hostUsed = answered;
    let text;
    if (wrap.enc === 'gzip') text = await gunzipBase64(wrap.payload);
    else text = atob(wrap.payload);
    const p = JSON.parse(text);
    state.ds = hydrateDataset(p.ds);
    state.charts = p.charts || [];
    state.kpis = p.kpis || [];
    state.title = p.title || '';
    state.fileName = p.ds.name || '';
    if (p.lang && p.lang !== state.lang) setLang(p.lang, false);
    state.filters = { cat: {}, date: {}, num: {}, q: '' };
    render();
  } catch (err) {
    state.viewerError = String(err.message || err);
    render();
  }
}

async function loadInline(kind, data) {
  state.mode = 'viewer';
  state.inline = true;
  state.viewerError = '';
  render();
  try {
    const bytes = b64urlToBytes(data);
    const text = kind === 'g' ? await gunzipBytes(bytes) : new TextDecoder().decode(bytes);
    const p = JSON.parse(text);
    state.ds = hydrateDataset(p.ds);
    state.charts = p.charts || [];
    state.kpis = p.kpis || [];
    state.title = p.title || '';
    state.fileName = p.ds.name || '';
    if (p.lang && p.lang !== state.lang) setLang(p.lang, false);
    state.filters = { cat: {}, date: {}, num: {}, q: '' };
    render();
  } catch (err) {
    state.viewerError = String(err.message || err);
    render();
  }
}

/** Fill in the column facts a shared payload may be missing. */
function hydrateDataset(ds) {
  const rows = ds.rows || [];
  const columns = (ds.columns || []).map((c, i) => ({ ...c, index: i }));
  for (const c of columns) {
    const seen = new Set();
    let min = Infinity, max = -Infinity, sum = 0, n = 0, missing = 0;
    for (const r of rows) {
      const v = r[c.index];
      if (v == null) { missing++; continue; }
      seen.add(v);
      if (c.type === 'number' || c.type === 'date') {
        if (v < min) min = v;
        if (v > max) max = v;
        sum += v; n++;
      }
    }
    c.distinct = seen.size;
    c.missing = missing;
    if (n) { c.min = min; c.max = max; c.sum = sum; c.count = n; }
  }
  return {
    name: ds.name, sheet: ds.sheet, columns, rows,
    rowCount: ds.rowCount || rows.length, colCount: columns.length, dropped: 0,
  };
}

/* ---------- rendering ---------- */

function setLang(lang, rerender = true) {
  state.lang = lang;
  localStorage.setItem(LS.lang, lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  if (rerender) render();
}

function render() {
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  const badge = $('#modeBadge');
  if (badge) {
    badge.textContent = state.mode === 'viewer' ? t('readOnly') : t('editorBadge');
    badge.className = 'badge ' + (state.mode === 'viewer' ? 'ro' : 'on');
  }
  const tag = $('[data-i18n="tagline"]');
  if (tag) tag.textContent = t('tagline');
  const langBtn = $('#langBtn');
  if (langBtn) langBtn.textContent = state.lang === 'ar' ? 'EN' : 'ع';

  const app = $('#app');
  if (state.mode === 'viewer') { app.innerHTML = viewerHtml(); bind(); drawCharts(); return; }
  app.innerHTML = editorHtml();
  bind();
  drawCharts();
}

function noticeHtml() {
  if (!state.notice) return '';
  return `<div class="msg ${state.notice.type}" role="status">${esc(state.notice.text)}</div>`;
}

function editorHtml() {
  if (state.reading) {
    return `<section class="panel"><h2>${esc(t('loading'))}</h2><p class="hint">${esc(state.lang === 'ar' ? 'بيقرا الملف على جهازك…' : 'Reading the file on your device…')}</p></section>`;
  }
  if (state.sheets) return sheetPickerHtml();
  if (!state.ds) return uploadHtml();
  return dashboardHtml();
}

function uploadHtml() {
  const hasLast = !!localStorage.getItem(LS.last);
  return `
  <section class="panel drop" id="dropZone">
    <div class="dropInner">
      <svg viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="#a78bfa" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 16V4m0 0L7 9m5-5 5 5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>
      </svg>
      <h2>${esc(t('dropTitle'))}</h2>
      <p class="hint">${esc(t('dropHint'))}</p>
      <div class="row center">
        <button class="btn primary big" data-act="pick-file">${esc(t('chooseFile'))}</button>
        <button class="btn big" data-act="sample">${esc(t('sample'))}</button>
      </div>
      ${hasLast ? `<button class="btn ghost small" data-act="restore">${esc(state.lang === 'ar' ? 'كمّل آخر ملف' : 'Continue last file')}</button>` : ''}
      <p class="meta">${esc(t('localOnly'))} · ${esc(t('offlineReady'))}</p>
    </div>
  </section>
  ${noticeHtml()}
  ${publishedHtml()}`;
}

function sheetPickerHtml() {
  return `
  <section class="panel">
    <h2>${esc(t('sheetPick'))}</h2>
    <div class="row">
      ${state.sheets.map((s, i) => `<button class="btn big" data-act="sheet" data-i="${i}">${esc(s.sheet || s.name)} · ${s.rowCount} ${esc(t('rows'))}</button>`).join('')}
    </div>
  </section>
  ${noticeHtml()}`;
}

function previewHtml() {
  const ds = state.ds;
  const typeName = { number: t('typeNumber'), date: t('typeDate'), text: t('typeText') };
  return `
  <section class="panel">
    <div class="hrow">
      <h2>${esc(t('understood'))}</h2>
      <span class="meta">${num(ds.rowCount)} ${esc(t('rows'))} · ${ds.colCount} ${esc(t('columns'))}${ds.dropped ? ` · ${esc(state.lang === 'ar' ? 'اتشال ' + ds.dropped + ' عمود فاضي' : ds.dropped + ' empty column dropped')}` : ''}</span>
    </div>
    <div class="tableWrap">
      <table class="cols">
        <thead><tr>
          <th>${esc(t('colName'))}</th><th>${esc(t('colType'))}</th><th>${esc(t('colMissing'))}</th><th>${esc(t('colDistinct'))}</th><th>${esc(t('colSample'))}</th>
        </tr></thead>
        <tbody>
        ${ds.columns.map((c) => `
          <tr>
            <td class="cname">${esc(c.name)}</td>
            <td><span class="pill ${c.type}">${esc(typeName[c.type] || c.type)}</span></td>
            <td class="num">${c.missing ? c.missing.toLocaleString(nfLocale()) : '—'}</td>
            <td class="num">${c.distinct}</td>
            <td class="samp">${esc(c.samples.slice(0, 3).join(' · ') || '—')}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
    <div class="row">
      <button class="btn" data-act="change-file">${esc(t('changeFile'))}</button>
    </div>
  </section>`;
}

function filtersHtml() {
  const ds = state.ds;
  const f = state.filters;
  const catCols = ds.columns.filter((c) => c.type === 'text' && c.distinct > 1 && c.distinct <= 40);
  const dateCols = ds.columns.filter((c) => c.type === 'date' && c.min != null);
  const numCols = ds.columns.filter((c) => c.type === 'number' && c.distinct > 6 && c.min != null);
  if (!catCols.length && !dateCols.length && !numCols.length) return '';

  const catBlock = catCols.map((c) => {
    const counts = new Map();
    for (const r of ds.rows) {
      const v = r[c.index];
      const k = v == null ? '__empty' : String(v);
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    const vals = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14);
    const sel = f.cat[c.key] || [];
    return `<div class="fblock">
      <div class="flabel">${esc(c.name)}</div>
      <div class="chips">
        ${vals.map(([v, n]) => {
          const on = sel.includes(v);
          return `<button class="chip ${on ? 'on' : ''}" data-act="cat" data-key="${c.key}" data-val="${esc(v)}" aria-pressed="${on}">${esc(v === '__empty' ? (state.lang === 'ar' ? '(فاضي)' : '(empty)') : v)} <span class="cnt">${n}</span></button>`;
        }).join('')}
      </div>
    </div>`;
  }).join('');

  const dateBlock = dateCols.map((c) => {
    const fv = f.date[c.key] || {};
    const iso = (ms) => (ms == null ? '' : new Date(ms).toISOString().slice(0, 10));
    return `<div class="fblock">
      <div class="flabel">${esc(c.name)}</div>
      <div class="daterow">
        <label class="dinput"><span>${esc(t('from'))}</span><input type="date" data-act="date-from" data-key="${c.key}" value="${iso(fv.from)}"></label>
        <label class="dinput"><span>${esc(t('to'))}</span><input type="date" data-act="date-to" data-key="${c.key}" value="${iso(fv.to)}"></label>
      </div>
    </div>`;
  }).join('');

  const numBlock = numCols.slice(0, 4).map((c) => {
    const fv = f.num[c.key] || {};
    return `<div class="fblock">
      <div class="flabel">${esc(c.name)}</div>
      <div class="daterow">
        <label class="dinput"><span>${esc(t('from'))}</span><input type="number" inputmode="decimal" data-act="num-min" data-key="${c.key}" value="${fv.min ?? ''}" placeholder="${fmtNum(c.min, locale(), true)}"></label>
        <label class="dinput"><span>${esc(t('to'))}</span><input type="number" inputmode="decimal" data-act="num-max" data-key="${c.key}" value="${fv.max ?? ''}" placeholder="${fmtNum(c.max, locale(), true)}"></label>
      </div>
    </div>`;
  }).join('');

  return `<section class="panel filters">
    <div class="hrow">
      <h2>${esc(t('filters'))} ${activeFilterCount() ? `<span class="countPill">${activeFilterCount()}</span>` : ''}</h2>
      <button class="btn ghost small" data-act="clear-filters">${esc(t('clearFilters'))}</button>
    </div>
    <input class="search" type="search" data-act="q" value="${esc(f.q)}" placeholder="${esc(t('search'))}" aria-label="${esc(t('search'))}">
    ${catBlock}${dateBlock}${numBlock}
  </section>`;
}

function kpisHtml(rows) {
  if (!state.kpis.length) return '';
  return `<section class="kpis">${state.kpis.map((k) => {
    const v = k.measure ? kpiValue(state.ds, rows, k) : { value: rows.length, unit: '', label: t('rowsCount') };
    const aggName = { sum: t('aggSum'), avg: t('aggAvg'), count: t('aggCount'), min: t('aggMin'), max: t('aggMax') }[v.agg || k.agg] || '';
    return `<div class="kpi">
      <div class="kpiLabel">${esc(k.title || v.label)}${aggName ? ` · ${esc(aggName)}` : ''}</div>
      <div class="kpiVal">${esc(fmtNum(v.value, locale(), false, v.unit))}</div>
    </div>`;
  }).join('')}</section>`;
}

function insightsHtml(rows) {
  if (!state.ds) return '';
  const items = buildInsights(state.ds, rows, state.lang);
  return `<section class="panel insights">
    <div class="hrow"><h2>${esc(t('insightsTitle'))}</h2></div>
    <ul class="insightList">
      ${items.map((i) => `<li class="${i.dim ? 'muted' : ''}">${esc(i.text)}</li>`).join('')}
    </ul>
    <p class="meta">${esc(t('insightsNote'))}</p>
  </section>`;
}

function chartsHtml() {
  if (!state.charts.length) {
    return `<section class="panel empty"><p class="hint">${esc(state.ds.columns.some((c) => c.type === 'number') ? t('noNumeric') : t('emptyChart'))}</p></section>`;
  }
  return `<section class="chartGrid">${state.charts.map((c) => `
    <article class="chartCard" data-chart="${c.id}">
      <div class="chartHead">
        <h3>${esc(c.title || colName(c.dim) || c.type)}</h3>
        ${state.mode === 'editor' ? `<div class="chartBtns">
          <button class="iconBtn" data-act="move-chart" data-id="${c.id}" data-dir="-1" title="${esc(t('moveUp'))}" aria-label="${esc(t('moveUp'))}">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5m0 0-6 6m6-6 6 6"/></svg>
          </button>
          <button class="iconBtn" data-act="move-chart" data-id="${c.id}" data-dir="1" title="${esc(t('moveDown'))}" aria-label="${esc(t('moveDown'))}">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14m0 0 6-6m-6 6-6-6"/></svg>
          </button>
          <button class="iconBtn" data-act="edit-chart" data-id="${c.id}" title="${esc(t('editChart'))}" aria-label="${esc(t('editChart'))}">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>
          <button class="iconBtn danger" data-act="del-chart" data-id="${c.id}" title="${esc(t('remove'))}" aria-label="${esc(t('remove'))}">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>
          </button>
        </div>` : ''}
      </div>
      <div class="chartBody" data-chart-body="${c.id}"></div>
    </article>`).join('')}</section>`;
}

function publishedHtml() {
  const list = state.published;
  return `<section class="panel">
    <div class="hrow"><h2>${esc(t('myLinks'))}</h2></div>
    ${list.length ? `<div class="pubList">${list.map((p) => `
      <div class="pubRow">
        <div class="pubInfo">
          <div class="pubTitle">${esc(p.title || p.id)}</div>
          <div class="pubUrl" dir="ltr">${esc(p.url)}</div>
          <div class="meta">${(p.rows || 0).toLocaleString(nfLocale())} ${esc(t('rows'))}</div>
        </div>
        <div class="pubBtns">
          <a class="btn small" href="${esc(p.url)}" target="_blank" rel="noopener">${esc(t('open'))}</a>
          <button class="btn small" data-act="copy" data-url="${esc(p.url)}">${esc(t('copy'))}</button>
          <button class="btn small danger" data-act="del-share" data-id="${p.id}">${esc(t('deleteLink'))}</button>
        </div>
      </div>`).join('')}</div>` : `<p class="hint">${esc(t('noLinks'))}</p>`}
  </section>`;
}

function shareResultHtml() {
  if (!state.share) return '';
  return `<section class="panel shareBox">
    <h2>${esc(t('publishDone'))}</h2>
    <div class="linkRow">
      <input class="link" dir="ltr" readonly value="${esc(state.share.url)}" id="shareUrl">
      <button class="btn primary" data-act="copy" data-url="${esc(state.share.url)}">${esc(t('copy'))}</button>
    </div>
    <p class="meta">${esc(t('readOnlyNote'))}${state.share.host ? ` · ${esc(hostLabel(state.share.host))}` : ''}</p>
    <div class="row">
      <a class="btn" href="${esc(state.share.url)}" target="_blank" rel="noopener">${esc(t('open'))}</a>
      <button class="btn danger" data-act="del-share" data-id="${state.share.id}">${esc(t('deleteLink'))}</button>
    </div>
  </section>`;
}

function selfLinkHtml() {
  if (!state.selfLink) return '';
  return `<section class="panel shareBox alt">
    <div class="hrow"><h2>${esc(t('selfLinkShort'))}</h2><span class="badge on">${esc(state.lang === 'ar' ? 'مفيش سيرفر' : 'no server')}</span></div>
    <div class="linkRow">
      <input class="link" dir="ltr" readonly value="${esc(state.selfLink.url)}" id="selfUrl">
      <button class="btn primary" data-act="copy" data-url="${esc(state.selfLink.url)}">${esc(t('copy'))}</button>
    </div>
    <p class="meta">${esc(t('selfLinkNote'))} · ${esc(num(Math.round(state.selfLink.bytes / 1024 * 10) / 10))} KB</p>
    <div class="row"><a class="btn" href="${esc(state.selfLink.url)}" target="_blank" rel="noopener">${esc(t('open'))}</a></div>
  </section>`;
}

function dashboardHtml() {
  const rows = filteredRows();
  const total = state.ds.rowCount;
  return `
  <section class="panel topbar">
    <div class="titleRow">
      <input class="titleInput" data-act="title" value="${esc(state.title)}" aria-label="${esc(t('publishTitle'))}">
      <span class="meta">${state.ds.rowCount.toLocaleString(nfLocale())} ${esc(t('rows'))} · ${esc(state.fileName)}</span>
    </div>
    <div class="row">
      <button class="btn primary big" data-act="publish" ${state.busy ? 'disabled' : ''}>${esc(state.busy ? t('publishing') : t('publish'))}</button>
      <button class="btn big" data-act="self-link">${esc(t('selfLink'))}</button>
      <button class="btn big" data-act="add-chart">${esc(t('addChart'))}</button>
      <button class="btn ghost" data-act="change-file">${esc(t('changeFile'))}</button>
    </div>
  </section>
  ${noticeHtml()}
  ${shareResultHtml()}
  ${selfLinkHtml()}
  ${previewHtml()}
  ${filtersHtml()}
  <div class="row showingRow"><span class="meta">${esc(t('showing'))} ${rows.length.toLocaleString(nfLocale())} ${esc(t('ofRows'))} ${total.toLocaleString(nfLocale())}</span></div>
  ${kpisHtml(rows)}
  ${insightsHtml(rows)}
  ${chartsHtml()}
  ${publishedHtml()}`;
}

function viewerHtml() {
  if (state.viewerError) {
    return `<section class="panel"><h2>${esc(t('readOnly'))}</h2><div class="msg bad">${esc(state.viewerError)}</div></section>`;
  }
  if (!state.ds) {
    return `<section class="panel"><h2>${esc(t('loading'))}</h2></section>`;
  }
  const rows = filteredRows();
  return `
  <section class="viewerBanner">
    <strong>${esc(t('viewOnlyBannerTitle'))}${state.inline ? ` · ${esc(t('sharedFromLink'))}` : ''}</strong>
    <span>${esc(state.inline ? t('selfLinkNote') : t('readOnlyNote'))}</span>
  </section>
  <section class="panel topbar">
    <div class="titleRow"><h2 class="viewTitle">${esc(state.title)}</h2></div>
    <div class="meta">${state.ds.rowCount.toLocaleString(nfLocale())} ${esc(t('rows'))} · ${esc(state.ds.name || '')}</div>
  </section>
  ${filtersHtml()}
  <div class="row showingRow"><span class="meta">${esc(t('showing'))} ${rows.length.toLocaleString(nfLocale())} ${esc(t('ofRows'))} ${state.ds.rowCount.toLocaleString(nfLocale())}</span></div>
  ${kpisHtml(rows)}
  ${insightsHtml(rows)}
  ${chartsHtml()}`;
}

/* ---------- chart drawing after render ---------- */

function drawCharts() {
  if (!state.ds) return;
  const rows = filteredRows();
  for (const spec of state.charts) {
    const host = document.querySelector(`[data-chart-body="${spec.id}"]`);
    if (!host) continue;
    const width = Math.max(280, Math.min(680, host.clientWidth || 340));
    const height = spec.type === 'hbar'
      ? Math.max(180, Math.min(320, (spec.limit || 10) * 30 + 20))
      : spec.type === 'pie' ? 300
      : 220;
    const { svg, empty } = renderChart(spec, state.ds, rows, { width, height, locale: locale(), otherLabel: state.lang === 'ar' ? 'غيرهم' : 'Other' });
    host.innerHTML = empty ? `<div class="emptyChart">${esc(t('emptyChart'))}</div>` : svg;
  }
}

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (state.ds && state.charts.length) drawCharts(); }, 180);
});

/* ---------- chart editor sheet ---------- */

let editing = null;

function openChartEditor(id) {
  const isNew = !id;
  const base = isNew ? defaultChart() : { ...state.charts.find((c) => c.id === id) };
  if (!base) return;
  editing = { ...base, isNew, titleTouched: false };
  const nums = state.ds.columns.filter((c) => c.type === 'number');
  const dims = state.ds.columns.filter((c) => c.type !== 'number' || c.distinct <= 40);
  const host = $('#sheetHost');
  host.innerHTML = `
  <div class="sheetBack" data-act="close-sheet"></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(t('addChart'))}">
    <div class="sheetGrab"></div>
    <div class="sheetHead"><h2>${esc(isNew ? t('addChart') : t('editChart'))}</h2><button class="iconBtn" data-act="close-sheet" aria-label="${esc(t('close'))}">✕</button></div>
    <div class="sheetBody">
      <label class="field"><span>${esc(t('chartType'))}</span>
        <select data-act="chart-type">
          ${['bar', 'hbar', 'line', 'area', 'pie', 'hist', 'scatter', 'kpi'].map((k) => `<option value="${k}" ${base.type === k ? 'selected' : ''}>${esc(t(k))}</option>`).join('')}
        </select>
      </label>
      <label class="field"><span>${esc(t('dimension'))}</span>
        <select data-act="chart-dim">
          <option value="">—</option>
          ${dims.map((c) => `<option value="${c.key}" ${base.dim === c.key ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
      </label>
      <label class="field"><span>${esc(t('measure'))}</span>
        <select data-act="chart-measure">
          <option value="">${esc(t('aggCount'))}</option>
          ${nums.map((c) => `<option value="${c.key}" ${base.measure === c.key ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
      </label>
      <label class="field"><span>${esc(t('agg'))}</span>
        <select data-act="chart-agg">
          ${['sum', 'avg', 'count', 'min', 'max'].map((k) => `<option value="${k}" ${base.agg === k ? 'selected' : ''}>${esc(t('agg' + k[0].toUpperCase() + k.slice(1)))}</option>`).join('')}
        </select>
      </label>
      <label class="field"><span>${esc(t('limit'))}</span>
        <input type="number" min="3" max="30" data-act="chart-limit" value="${base.limit || 10}">
      </label>
      <label class="field"><span>${esc(t('sort'))}</span>
        <select data-act="chart-sort">
          <option value="desc" ${base.sort === 'desc' ? 'selected' : ''}>${esc(t('sortDesc'))}</option>
          <option value="asc" ${base.sort === 'asc' ? 'selected' : ''}>${esc(t('sortAsc'))}</option>
          <option value="label" ${base.sort === 'label' ? 'selected' : ''}>${esc(t('sortLabel'))}</option>
        </select>
      </label>
      <label class="field"><span>${esc(t('chartTitle'))}</span>
        <input type="text" data-act="chart-title" value="${esc(base.title || '')}" placeholder="${esc(t('chartTitle'))}">
      </label>
      <div class="sheetPreview" id="sheetPreview"></div>
    </div>
    <div class="sheetFoot">
      <button class="btn ghost" data-act="close-sheet">${esc(t('cancel'))}</button>
      <button class="btn primary" data-act="save-chart">${esc(t('save'))}</button>
    </div>
  </div>`;
  host.hidden = false;
  updateSheetPreview();
}

function defaultChart() {
  const ds = state.ds;
  const nums = ds.columns.filter((c) => c.type === 'number' && c.distinct > 2);
  const dims = ds.columns.filter((c) => c.type === 'text' && c.distinct > 1 && c.distinct <= 40);
  const dates = ds.columns.filter((c) => c.type === 'date');
  if (dates.length && nums.length) return { id: uid(), type: 'line', dim: dates[0].key, measure: nums[0].key, agg: 'sum', title: `${nums[0].name} · ${dates[0].name}` };
  if (dims.length) return { id: uid(), type: 'hbar', dim: dims[0].key, measure: nums[0]?.key || null, agg: nums[0] ? 'sum' : 'count', limit: 10, sort: 'desc', title: dims[0].name };
  if (nums.length) return { id: uid(), type: 'hist', measure: nums[0].key, title: nums[0].name };
  return { id: uid(), type: 'kpi', measure: null, agg: 'count', title: t('rowsCount') };
}

function updateSheetPreview() {
  const host = $('#sheetPreview');
  if (!host || !editing) return;
  const spec = { ...editing };
  const width = Math.max(260, Math.min(560, host.clientWidth || 320));
  if (spec.type === 'kpi') {
    const v = spec.measure ? kpiValue(state.ds, filteredRows(), spec) : { value: filteredRows().length };
    host.innerHTML = `<div class="kpi"><div class="kpiLabel">${esc(spec.title || '')}</div><div class="kpiVal">${esc(fmtNum(v.value, locale(), false, v.unit))}</div></div>`;
    return;
  }
  const { svg, empty } = renderChart(spec, state.ds, filteredRows(), { width, height: 190, locale: locale(), otherLabel: state.lang === 'ar' ? 'غيرهم' : 'Other' });
  host.innerHTML = empty ? `<div class="emptyChart">${esc(t('emptyChart'))}</div>` : svg;
}

function closeSheet() {
  const host = $('#sheetHost');
  host.hidden = true;
  host.innerHTML = '';
  editing = null;
}

function saveChart() {
  if (!editing) return;
  const { isNew, ...spec } = editing;
  const i = state.charts.findIndex((c) => c.id === spec.id);
  if (i >= 0) state.charts[i] = spec;
  else state.charts.push(spec);
  rememberSession();
  closeSheet();
  render();
}

/* ---------- events ---------- */

function bind() {
  const app = $('#app');
  if (!app) return;
  // the chart sheet is a sibling of #app, so the handlers listen on the whole document
  document.onclick = (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (act === 'pick-file') { $('#fileInput').click(); return; }
    if (act === 'sample') { loadSample(); return; }
    if (act === 'restore') { if (restoreSession()) render(); return; }
    if (act === 'change-file') {
      localStorage.removeItem(LS.last);
      state.ds = null; state.sheets = null; state.charts = []; state.kpis = []; state.share = null; state.title = '';
      render(); return;
    }
    if (act === 'sheet') { const s = state.sheets[+el.dataset.i]; useDataset(s, state.fileName); return; }
    if (act === 'cat') {
      const key = el.dataset.key, val = el.dataset.val;
      const cur = state.filters.cat[key] || [];
      state.filters.cat[key] = cur.includes(val) ? cur.filter((v) => v !== val) : cur.concat([val]);
      refreshDynamic(); return;
    }
    if (act === 'clear-filters') { state.filters = { cat: {}, date: {}, num: {}, q: '' }; render(); return; }
    if (act === 'add-chart') { openChartEditor(null); return; }
    if (act === 'edit-chart') { openChartEditor(el.dataset.id); return; }
    if (act === 'move-chart') {
      const dir = Number(el.dataset.dir);
      const i = state.charts.findIndex((c) => c.id === el.dataset.id);
      const j = i + dir;
      if (i >= 0 && j >= 0 && j < state.charts.length) {
        const [moved] = state.charts.splice(i, 1);
        state.charts.splice(j, 0, moved);
        rememberSession();
        render();
      }
      return;
    }
    if (act === 'del-chart') {
      state.charts = state.charts.filter((c) => c.id !== el.dataset.id);
      rememberSession(); render(); return;
    }
    if (act === 'publish') { publish(); return; }
    if (act === 'self-link') { makeSelfLink(); return; }
    if (act === 'copy') {
      const url = el.dataset.url;
      const done = () => { const old = el.textContent; el.textContent = t('copied'); el.classList.add('done'); setTimeout(() => { el.textContent = old; el.classList.remove('done'); }, 1600); };
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(done).catch(() => {});
      else { const i = $('#shareUrl'); if (i) { i.select(); document.execCommand('copy'); done(); } }
      return;
    }
    if (act === 'del-share') {
      if (!confirm(t('deleteConfirm'))) return;
      const entry = state.published.find((p) => p.id === el.dataset.id) || state.share;
      if (entry) deleteShare(entry);
      return;
    }
    if (act === 'close-sheet') { closeSheet(); return; }
    if (act === 'save-chart') { saveChart(); return; }
  };

  document.oninput = (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (act === 'q') { state.filters.q = el.value; refreshDynamic(); return; }
    if (act === 'date-from' || act === 'date-to') {
      const key = el.dataset.key;
      const cur = state.filters.date[key] || {};
      const ms = el.value ? new Date(el.value + 'T00:00:00').getTime() : null;
      if (act === 'date-from') cur.from = ms; else cur.to = ms == null ? null : ms + 86399999;
      state.filters.date[key] = cur;
      refreshDynamic(); return;
    }
    if (act === 'num-min' || act === 'num-max') {
      const key = el.dataset.key;
      const cur = state.filters.num[key] || {};
      const v = el.value === '' ? null : Number(el.value);
      if (act === 'num-min') cur.min = v; else cur.max = v;
      state.filters.num[key] = cur;
      refreshDynamic(); return;
    }
    if (act === 'title') { state.title = el.value; return; }
    if (act?.startsWith('chart-')) { handleChartField(act, el); return; }
  };

  document.onchange = (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (act?.startsWith('chart-')) { handleChartField(act, el); }
  };
}

function handleChartField(act, el) {
  if (!editing) return;
  if (act === 'chart-type') editing.type = el.value;
  else if (act === 'chart-dim') editing.dim = el.value || null;
  else if (act === 'chart-measure') editing.measure = el.value || null;
  else if (act === 'chart-agg') editing.agg = el.value;
  else if (act === 'chart-limit') editing.limit = Math.max(3, Math.min(30, +el.value || 10));
  else if (act === 'chart-sort') editing.sort = el.value;
  else if (act === 'chart-title') { editing.title = el.value; editing.titleTouched = true; }
  if (!editing.titleTouched && (act === 'chart-dim' || act === 'chart-measure' || act === 'chart-type')) {
    const dim = colName(editing.dim);
    const m = colName(editing.measure);
    editing.title = dim && m ? `${m} · ${dim}` : (dim || m || '');
  }
  updateSheetPreview();
}

/* updating filters without rebuilding the whole page keeps focus in the inputs */
function refreshDynamic() {
  if (state.mode === 'viewer') { render(); return; }
  const rows = filteredRows();
  const total = state.ds.rowCount;
  const showing = document.querySelector('.showingRow .meta');
  if (showing) {
    showing.textContent = `${t('showing')} ${rows.length.toLocaleString(nfLocale())} ${t('ofRows')} ${total.toLocaleString(nfLocale())}`;
  }
  const kpiHost = document.querySelector('.kpis');
  if (kpiHost) kpiHost.outerHTML = kpisHtml(rows);
  const insHost = document.querySelector('.insights');
  if (insHost) insHost.outerHTML = insightsHtml(rows);
  const chips = document.querySelectorAll('.filters .chip');
  chips.forEach((ch) => {
    const key = ch.dataset.key;
    const sel = state.filters.cat[key] || [];
    const on = sel.includes(ch.dataset.val);
    ch.classList.toggle('on', on);
    ch.setAttribute('aria-pressed', String(on));
  });
  const countPill = document.querySelector('.filters .countPill');
  if (countPill) countPill.textContent = activeFilterCount();
  drawCharts();
}

/* ---------- boot ---------- */

function boot() {
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  $('#langBtn').onclick = () => setLang(state.lang === 'ar' ? 'en' : 'ar');
  $('#fileInput').onchange = (ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; handleFile(f); };

  const drop = () => $('#dropZone');
  document.addEventListener('dragover', (ev) => { const z = drop(); if (!z) return; ev.preventDefault(); z.classList.add('over'); });
  document.addEventListener('dragleave', () => { const z = drop(); if (z) z.classList.remove('over'); });
  document.addEventListener('drop', (ev) => {
    const z = drop();
    if (!z) return;
    ev.preventDefault(); z.classList.remove('over');
    const f = ev.dataTransfer?.files?.[0];
    if (f) handleFile(f);
  });

  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeSheet(); });

  const hash = location.hash || '';
  const m = hash.match(/^#v=([A-Za-z0-9_-]+)/);
  const d = hash.match(/^#d=([gr])([A-Za-z0-9_-]+)/);
  if (m) { loadShared(m[1]); }
  else if (d) { loadInline(d[1], d[2]); }
  else render();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

boot();
