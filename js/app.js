/* DashForge — app shell: upload, build the dashboard, publish, and the read-only view. */

import { readFile, columnRoles } from './parse.js';
import { renderChart, kpiValue, fmtNum, PALETTE } from './charts.js';
import { buildInsights } from './insights.js';

/* Where a published dashboard can live, in the order the app tries them.
   The first is the Cloudflare Worker, the second is the Reverhost backup service. */
export const HOSTS = [
  { name: 'worker', label: { ar: 'الخدمة الأساسية', en: 'main service' }, base: 'https://dashforge-api.josami0001.workers.dev' },
  { name: 'backup', label: { ar: 'الخدمة الاحتياطية', en: 'backup service' }, base: 'https://dashforge-backup-cd397311.easyhost.fun' },
].filter((h) => h.base);
export const API_BASE = HOSTS[0].base;

/** Localized name of the service that answered (worker / backup). */
function hostLabel(name) {
  const h = HOSTS.find((x) => x.name === name);
  if (!h) return name || '';
  return (h.label && (h.label[state.lang] || h.label.en)) || name;
}

const LS = {
  lang: 'df.lang',
  published: 'df.published',
  keys: 'df.keys',
  last: 'df.last',
};

const MAX_FILE_MB = 15;
const MAX_ROWS = 50000;
const MAX_PUBLISH_MB = 8;

/* ---------- text ---------- */

const T = {
  tagline: {
    ar: 'ملف إكسل أو CSV يدخل، داشبورد تفاعلي يخرج — ورابط يفتح عند أي حد من غير حساب',
    en: 'An Excel or CSV file goes in, an interactive dashboard comes out — and a link anyone can open, no account',
  },
  pageOverview: { ar: 'نظرة عامة', en: 'Overview' },
  pageDetails: { ar: 'التفاصيل', en: 'Details' },
  pages: { ar: 'صفحات التقرير', en: 'Report pages' },
  selectAll: { ar: 'تحديد الكل', en: 'Select all' },
  slicerSearch: { ar: 'بحث', en: 'Search' },
  focusMode: { ar: 'وضع التركيز', en: 'Focus mode' },
  moreOptions: { ar: 'خيارات أكتر', en: 'More options' },
  editVisual: { ar: 'تعديل الرسم', en: 'Edit visual' },
  readOnly: { ar: 'عرض للقراءة فقط', en: 'Read-only view' },
  readOnlyNote: {
    ar: 'ده الرابط اللي بتبعته لحد. بيشوف الداشبورد والفلاتر، ومش بيقدر يعدّل أو ينشر.',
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
  publish: { ar: 'انشر واعمل رابط', en: 'Publish and get a link' },
  publishTitle: { ar: 'اسم الداشبورد', en: 'Dashboard name' },
  publishing: { ar: 'بيتنشر…', en: 'Publishing…' },
  publishDone: { ar: 'الرابط جاهز', en: 'Your link is ready' },
  copy: { ar: 'انسخ', en: 'Copy' },
  copied: { ar: 'اتنسخ', en: 'Copied' },
  open: { ar: 'افتح', en: 'Open' },
  deleteLink: { ar: 'امسح الرابط', en: 'Delete the link' },
  deleteConfirm: { ar: 'تمسح الرابط ده؟ اللي معاه الرابط مش هيفتح تاني.', en: 'Delete this link? Anyone holding it will not open it again.' },
  deleted: { ar: 'الرابط اتمسح', en: 'Link deleted' },
  myLinks: { ar: 'الروابط اللي عملتها', en: 'Links you published' },
  noLinks: { ar: 'لسه مفيش رابط منشور', en: 'No published links yet' },
  clearDevice: { ar: 'امسح بيانات الجهاز', en: 'Clear this device' },
  clearDeviceAsk: { ar: 'هيتشال من المتصفح ده آخر ملف وروابطك المحفوظة. الروابط اللي نشرتها على النت مش هتتأثر. نكمل؟', en: 'This removes the last file and your saved link list from this browser. Dashboards you published stay online. Continue?' },
  clearedDevice: { ar: 'اتمسحت بيانات الجهاز', en: 'Cleared this device' },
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
  errSlow: { ar: 'الخدمة مش بترد بسرعة، فمستنيتش أكتر من كده. الرابط الاحتياطي تحت جاهز.', en: 'The service did not answer in time, so I stopped waiting. The fallback link below is ready.' },
  noStore: { ar: 'الرابط اشتغل، بس المتصفح ده مش بيحفظ بيانات هنا، فانسخ الرابط دلوقتي لأنه مش هيتسجل في قائمة روابطك.', en: 'The link works, but this browser will not save data here, so copy it now: it will not appear in your published list.' },
  errPublish: { ar: 'النشر فشل', en: 'Publishing failed' },
  errTooBig: { ar: 'الداشبورد أكبر من 8 ميجا بعد الضغط. قلّل عدد الصفوف أو الأعمدة.', en: 'This dashboard is over 8 MB compressed. Fewer rows or columns will publish.' },
  needWorker: { ar: 'خدمة الروابط مش متظبطة', en: 'The link service is not set up' },
  offlineReady: { ar: 'شغال أوفلاين', en: 'Works offline' },
  notFound: { ar: 'الرابط مش موجود أو اتمسح', en: 'This link does not exist or was deleted' },
  loading: { ar: 'بيحمّل…', en: 'Loading…' },
  sampleNote: { ar: 'ده ملف تجريبي فيه بيانات مبيعات متألفة، مفيش أي بيانات شخصية. تقدر تنزّله كمان من samples/sample-sales.xlsx', en: 'Sample sales data, made up; no personal data in it. You can also download it at samples/sample-sales.xlsx' },
  localOnly: { ar: 'الملف بيقرا على جهازك', en: 'Read on your device' },
  startOver: { ar: 'ابدأ من جديد', en: 'Start over' },
  chartAdded: { ar: 'الرسم اتضاف', en: 'Chart added' },
  rowsCount: { ar: 'صفوف', en: 'rows' },
  unpublished: { ar: 'مش منشور', en: 'Not published' },
  sharedBadge: { ar: 'رابط مشاركة', en: 'Shared link' },
  footNote: { ar: 'مجاني، مفيش حساب، والملف بيتقرا على جهازك', en: 'Free, no account, and the file is read on your device' },
  docTitle: { ar: 'Dash Forge — من إكسل لداشبورد ورابط يفتح عند أي حد', en: 'Dash Forge — from Excel to a dashboard and a link anyone can open' },
  viewOnlyBannerTitle: { ar: 'ده رابط مشاركة', en: 'This is a shared link' },
  deleteFailed: { ar: 'المسح فشل', en: 'Delete failed' },
  selfLink: { ar: 'رابط احتياطي من غير سيرفر', en: 'Backup link, no server' },
  selfLinkShort: { ar: 'رابط مستقل', en: 'Self-contained link' },
  selfLinkNote: {
    ar: 'ده رابط مستقل: البيانات كلها جوه الرابط نفسه بعد الـ #، فبيفتح حتى لو خدمة الروابط واقعة. عيبه إنه طويل ومش بيتقصّر، والحد الأقصى حوالي 20 كيلوبايت مضغوط.',
    en: 'This link carries the whole dashboard inside itself after the #, so it opens even if the link service is down. The catch: it is long, cannot be shortened, and the limit is about 20 KB compressed.',
  },
  selfLinkTooBig: {
    ar: 'البيانات كبيرة على رابط مستقل (الحد ~20 كيلوبايت مضغوط). الرابط القصير من الخدمة هو الحل هنا.',
    en: 'This data is too big for a self-contained link (limit ~20 KB compressed). The short link from the service is the way here.',
  },
  selfLinkMade: { ar: 'الرابط الاحتياطي جاهز', en: 'Your backup link is ready' },
  workerDown: {
    ar: 'خدمة الرابط القصير مش راضية، فعملتلك رابط احتياطي مستقل بدالها.',
    en: 'The short-link service did not answer, so here is a self-contained backup link instead.',
  },
  sharedFromLink: { ar: 'البيانات جوه الرابط نفسه', en: 'Data is inside the link itself' },
  insightsTitle: { ar: 'اللي البيانات بتقوله', en: 'What the data says' },
  insightsNote: { ar: 'كل جملة محسوبة من صفوف الملف، والرقم اللي بتبنيه معاها.', en: 'Every line is computed from the rows, with the number it rests on.' },
  moveUp: { ar: 'قدّم الرسم', en: 'Move chart earlier' },
  moveDown: { ar: 'أخّر الرسم', en: 'Move chart later' },
  publishedAt: { ar: 'اتنشر', en: 'published' },
  noCompare: { ar: 'مفيش عمود تاريخ، فمفيش مقارنة بالفترة اللي فاتت', en: 'no date column, so no comparison with the previous period' },
  noPrevious: { ar: 'مفيش فترة سابقة كافية للمقارنة', en: 'not enough earlier data to compare' },
  vsPrev: { ar: 'مقابل الفترة اللي فاتت', en: 'vs the previous period' },
  vsFirstHalf: { ar: 'مقابل نص الفترة الأول', en: 'vs the first half' },
  last30: { ar: 'آخر 30 يوم', en: 'last 30 days' },
  last90: { ar: 'آخر 90 يوم', en: 'last 90 days' },
  allTime: { ar: 'كل الفترة', en: 'all time' },
  searchShort: { ar: 'دوّر…', en: 'search…' },
  moreFilters: { ar: 'فلاتر الأعمدة', en: 'column filters' },
  trendTitle: { ar: 'الاتجاه على الوقت', en: 'Trend over time' },
  detailTitle: { ar: 'تفاصيل الصفوف', en: 'Row detail' },
  perPage: { ar: 'لكل صفحة', en: 'per page' },
  sortBy: { ar: 'ترتيب حسب', en: 'sort by' },
  totals: { ar: 'الإجمالي', en: 'Total' },
  prevPage: { ar: 'السابق', en: 'Previous' },
  nextPage: { ar: 'التالي', en: 'Next' },
  pageOf: { ar: 'صفحة {a} من {b}', en: 'page {a} of {b}' },
  customCharts: { ar: 'رسوم إضافية', en: 'Extra charts' },
  loadingHint: { ar: 'بيتجهّز…', en: 'getting it ready…' },
  moreValues: { ar: 'وفيه {n} كمان — ابحث فوق عشان توصلهم', en: '{n} more — search above to reach them' },
  noMatch: { ar: 'مفيش قيمة بالاسم ده', en: 'No value matches that' },
  numRange: { ar: 'مدى', en: 'Range' },
  picksNote: { ar: 'الملف فيه {total} عمود، والداشبورد بياخد {used} منهم عشان يفضل مقروء.', en: 'This file has {total} columns; the dashboard uses {used} of them to stay readable.' },
  tableOnly: { ar: 'الملف ده مفيهوش عمود أرقام ولا تواريخ، فمفيش رسم بيقول حاجة حقيقية — الجدول تحت هو أفضل عرض ليه.', en: 'This file has no number or date column, so no chart would say anything true. The table below is the honest view of it.' },
  errRate: { ar: 'الخدمة رفضت النشر دلوقتي لأن فيه نشر كتير من نفس الاتصال. جرّب تاني بعد شوية، أو استخدم الرابط المستقل تحت.', en: 'The service is refusing publishes from this connection for now (too many at once). Try again in a while, or use the self-contained link below.' },
  errFull: { ar: 'الخدمة مليانة دلوقتي (حدها 400 داشبورد). الرابط المستقل تحت بيشتغل من غير خدمة.', en: 'The service is full right now (its cap is 400 dashboards). The self-contained link below works without any service.' },
  partialPeriod: { ar: 'آخر فترة لسه مكمّلة', en: 'last period still filling' },
  errPayload: { ar: 'الرابط ده فيه بيانات أكبر من اللي الصفحة بتقدر تعرضها.', en: 'This link carries more data than the page can show.' },
};

function t(key) {
  const e = T[key];
  if (!e) return key;
  return state.lang === 'ar' ? e.ar : e.en;
}

/* ---------- state ---------- */

/* Some browsers refuse storage outright (Safari private mode, a blocked
   profile). A refused read at module scope used to kill the module before the
   app could render, so every access goes through here and falls back to memory. */
const store = (() => {
  const mem = new Map();
  let live = false;
  try {
    window.localStorage.setItem('df.probe', '1');
    window.localStorage.removeItem('df.probe');
    live = true;
  } catch { live = false; }
  return {
    ok: live,
    get(k) { try { return live ? window.localStorage.getItem(k) : (mem.has(k) ? mem.get(k) : null); } catch { return mem.has(k) ? mem.get(k) : null; } },
    set(k, v) {
      if (live) { try { window.localStorage.setItem(k, v); return true; } catch { live = false; } }
      mem.set(k, v);
      return false;
    },
    del(k) { try { if (live) window.localStorage.removeItem(k); } catch {} mem.delete(k); },
  };
})();

const state = {
  lang: store.get(LS.lang) || 'ar',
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
  notes: [],
  inline: false,
  hostUsed: null,
  page: 'overview',
  table: { page: 0, size: 25, sort: { key: null, dir: 'desc' } },
};

function readKeys() {
  try { const k = JSON.parse(store.get(LS.keys) || '{}'); return k && typeof k === 'object' ? k : {}; } catch { return {}; }
}
function saveKeys(map) { return store.set(LS.keys, JSON.stringify(map)); }

function readPublished() {
  let list = [];
  try { list = JSON.parse(store.get(LS.published) || '[]'); } catch { list = []; }
  if (!Array.isArray(list)) return [];
  /* The delete key for a published dashboard used to sit inside the same stored entry as
     the dashboard itself, so anyone who read this browser's storage got the data and the
     right to delete it together. The keys now live under their own key, and an entry that
     still carries one is moved on the first read. */
  const keys = readKeys();
  let moved = false;
  const out = list.map((e) => {
    if (e && e.id && e.key) { keys[e.id] = e.key; moved = true; const c = { ...e }; delete c.key; return c; }
    return e;
  });
  if (moved) { saveKeys(keys); store.set(LS.published, JSON.stringify(out)); }
  return out;
}
/* A second tab publishes its own link, so the list is merged with what is
   already stored; writing this tab's stale copy over it dropped the other
   tab's dashboard from the list. */
function savePublished() {
  let disk = [];
  try { disk = JSON.parse(store.get(LS.published) || '[]'); } catch { disk = []; }
  const byId = new Map();
  for (const e of [...state.published, ...(Array.isArray(disk) ? disk : [])]) {
    if (e && e.id && (!byId.has(e.id) || (e.created || 0) > (byId.get(e.id).created || 0))) byId.set(e.id, e);
  }
  const merged = [...byId.values()].sort((a, b) => (b.created || 0) - (a.created || 0)).slice(0, 40);
  const keys = readKeys();
  for (const e of merged) { if (e && e.id && e.key) keys[e.id] = e.key; }
  saveKeys(keys);
  state.published = merged.map((e) => { const c = { ...e }; delete c.key; return c; });
  const saved = store.set(LS.published, JSON.stringify(merged));
  if (!saved) state.notice = { type: 'warn', text: t('noStore') };
  return saved;
}

const $ = (sel) => document.querySelector(sel);
const cssEsc = (v) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(String(v)) : String(v).replace(/["\]]/g, '\\$&'));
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
  return filterRows(state.filters);
}

export function filterRows(filters) {
  const ds = state.ds;
  if (!ds) return [];
  const { cat, date, num, q } = filters;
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

/** What a column is good for comes from its values (see parse.js); the name is only a tiebreaker. */
const isRateName = (name) => looksLikeRate(name);

function measuresOf(ds) {
  const nums = ds.columns.filter((c) => c.type === 'number' && c.distinct >= (c.measureMin || 3));
  const usable = nums.filter((c) => !c.idLike);
  const base = usable.length ? usable : nums;
  const full = base.filter((c) => !c.mostlyEmpty);
  return (full.length ? full : base).slice().sort((a, b) => {
    const ra = isRateName(a.name) ? 1 : 0, rb = isRateName(b.name) ? 1 : 0;
    if (ra !== rb) return ra - rb;
    return (b.sum || 0) - (a.sum || 0);
  });
}
function datesOf(ds) {
  return ds.columns.filter((c) => c.role === 'date').sort((a, b) => b.distinct - a.distinct);
}
function categoriesOf(ds) {
  return ds.columns.filter((c) => c.role === 'category').sort((a, b) => a.distinct - b.distinct);
}
function highCardOf(ds) {
  return ds.columns.filter((c) => c.role === 'highcard').sort((a, b) => a.distinct - b.distinct);
}

/** The visuals proposed for a file, chosen from the shape that was found. */
function suggest(ds) {
  const charts = [];
  const kpis = [];
  const notes = [];
  const measures = measuresOf(ds);
  const dates = datesOf(ds);
  const cats = categoriesOf(ds);
  const highs = highCardOf(ds);
  const dimForBars = cats[0] || highs[0] || null;

  for (const c of measures.slice(0, 3)) {
    kpis.push({ id: uid(), type: 'kpi', measure: c.key, agg: isRateName(c.name) ? 'avg' : 'sum', title: c.name });
  }
  if (!kpis.length) kpis.push({ id: uid(), type: 'kpi', measure: null, agg: 'count', title: t('rowsCount') });

  if (dates.length) {
    const d = dates[0];
    if (measures.length) {
      const m = measures[0];
      charts.push({ id: uid(), type: 'line', dim: d.key, measure: m.key, agg: 'sum', title: `${m.name} · ${d.name}` });
    } else {
      charts.push({ id: uid(), type: 'line', dim: d.key, measure: null, agg: 'count', title: `${t('rowsCount')} · ${d.name}` });
      notes.push('time-count');
    }
  }

  if (dimForBars) {
    const m = measures[0] || null;
    charts.push({
      id: uid(), type: 'hbar', dim: dimForBars.key, measure: m ? m.key : null,
      agg: m ? 'sum' : 'count', limit: 10, sort: 'desc', others: true,
      title: m ? `${m.name} · ${dimForBars.name}` : dimForBars.name,
    });
  }

  const donut = cats.find((c) => c.distinct <= 7 && c.key !== (dimForBars && dimForBars.key));
  if (donut) {
    const m = measures[0] || null;
    charts.push({ id: uid(), type: 'pie', dim: donut.key, measure: m ? m.key : null, agg: m ? 'sum' : 'count', title: m ? `${m.name} · ${donut.name}` : donut.name });
  }

  const histCol = measures[0] || null;
  if (histCol) charts.push({ id: uid(), type: 'hist', measure: histCol.key, title: histCol.name });

  if (measures.length >= 2) {
    const x = measures[0], y = measures[1];
    charts.push({ id: uid(), type: 'scatter', dim: x.key, measure: y.key, title: `${x.name} / ${y.name}` });
  }

  if (ds.columns.length > 8) {
    const shown = new Set();
    for (const c of charts) { if (c.dim) shown.add(c.dim); if (c.measure) shown.add(c.measure); }
    for (const k of kpis) if (k.measure) shown.add(k.measure);
    notes.push('subset:' + shown.size + ':' + ds.columns.length);
  }
  if (!charts.length) notes.push('table-only');

  return { charts: charts.slice(0, 6), kpis: kpis.slice(0, 3), notes };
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
  state.notes = s.notes || [];
  state.page = 'overview';
  state.table = { page: 0, size: state.table.size, sort: { key: null, dir: 'desc' } };
  rememberSession();
  render();
}

function rememberSession() {
  try {
    if (!state.ds) return;
    const payload = { v: 1, fileName: state.fileName, title: state.title, ds: state.ds, charts: state.charts, kpis: state.kpis };
    const json = JSON.stringify(payload);
    if (json.length < 3_000_000) store.set(LS.last, json);
    else store.del(LS.last);
  } catch {}
}

function restoreSession() {
  try {
    const raw = store.get(LS.last);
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
      /* A dropped empty column leaves a hole in the middle of every row, so the
         row arrays and the column list stopped agreeing: the reader walked the
         row by position and every column after the hole showed its neighbour's
         numbers. The payload now carries only the kept cells, in column order,
         so position and column always match. */
      columns: ds.columns.map((c, i) => ({
        key: c.key, index: i, name: c.name, type: c.type, unit: c.unit || '',
        distinct: c.distinct, missing: c.missing,
        min: c.min ?? null, max: c.max ?? null, sum: c.sum ?? null,
      })),
      rows: ds.rows.map((r) => ds.columns.map((c) => (r[c.index] === undefined ? null : r[c.index]))),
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
      const ctrl = new AbortController();
      const cutoff = setTimeout(() => ctrl.abort(), 20000);
      try {
        const res = await fetch(`${host.base}/api/publish?enc=${enc}`, {
          method: 'POST',
          headers: { 'content-type': 'application/octet-stream' },
          body,
          signal: ctrl.signal,
        });
        if (!res.ok) {
          const info = await res.json().catch(() => ({}));
          const why = info.error || `HTTP ${res.status}`;
      /* the raw exception text (an English JS parse error) used to be appended
         to the Arabic notice, so the reader got a browser message in the middle
         of an Arabic sentence */
      const friendly = why === 'rate_limited' || why === 'storage_full' ? why : /^HTTP \d+$/.test(why) ? why : 'service_error';
          // a rate limit or a full store will answer the same on the other host: stop asking
          if (why === 'rate_limited' || why === 'storage_full') { lastErr = new Error(why); break; }
          throw new Error(friendly);
        }
        out = await res.json();
        usedHost = host;
        break;
      } catch (err) {
        lastErr = err && err.name === 'AbortError' ? new Error('timeout') : err;
        if (lastErr && !/^(rate_limited|storage_full|service_error|timeout)$/.test(String(lastErr.message)) && !/^HTTP \d+$/.test(String(lastErr.message))) lastErr = new Error('service_error');
      } finally {
        clearTimeout(cutoff);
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
    const rawReason = String(err.message || err);
    const reason = /^(rate_limited|storage_full|service_error|timeout)$/.test(rawReason) || /^HTTP \d+$/.test(rawReason) ? rawReason : 'service_error';
    /* a bare "service_error" or a browser message in brackets is not something
       a reader can act on, so the generic sentence carries it alone */
    const why = reason === 'rate_limited' ? t('errRate')
      : reason === 'storage_full' ? t('errFull')
      : reason === 'timeout' ? t('errSlow')
      : reason === 'service_error' ? t('workerDown')
      : `${t('workerDown')} (${reason})`;
    try {
      const made = await selfContainedUrl();
      state.selfLink = { url: made.url, bytes: made.bytes, auto: true };
      state.notice = { type: 'warn', text: why };
    } catch (err2) {
      state.notice = {
        type: 'bad',
        text: err2.message === 'too_big' ? `${t('selfLinkTooBig')} ${why}` : `${t('errPublish')}: ${why}`,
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
          headers: { 'x-edit-key': entry.key || readKeys()[entry.id] || '' },
        });
        if (res.ok || res.status === 404) { ok = true; break; }
        lastErr = new Error(`HTTP ${res.status}`);
      } catch (err) { lastErr = err; }
    }
    if (!ok) throw lastErr || new Error('no host answered');
    state.published = state.published.filter((p) => p.id !== entry.id);
    savePublished();
    const keysLeft = readKeys(); delete keysLeft[entry.id]; saveKeys(keysLeft);
    if (state.share && state.share.id === entry.id) state.share = null;
    state.notice = { type: 'ok', text: t('deleted') };
  } catch (err) {
    state.notice = { type: 'bad', text: `${t('deleteFailed')}: ${String(err.message || err)}` };
  }
  render();
}

/* Everything this browser kept about the person's own file lives under these keys:
   the last dashboard, the published list, and the delete keys for those links. One
   action removes all three, so a shared machine can be handed over clean. */
function clearDevice() {
  if (!confirm(t('clearDeviceAsk'))) return;
  store.del(LS.last);
  store.del(LS.published);
  store.del(LS.keys);
  state.published = [];
  state.share = null;
  state.ds = null;
  state.fileName = '';
  state.mode = 'editor';
  state.notice = { type: 'ok', text: t('clearedDevice') };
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
    state.charts = sanitizeCharts(p.charts, state.ds.columns);
    state.kpis = sanitizeKpis(p.kpis, state.ds.columns);
    state.title = safeText(p.title, 200);
    state.fileName = state.ds.name;
    if ((p.lang === 'ar' || p.lang === 'en') && p.lang !== state.lang) setLang(p.lang, false);
    state.filters = { cat: {}, date: {}, num: {}, q: '' };
    state.table = { page: 0, size: state.table.size, sort: { key: null, dir: 'desc' } };
    render();
  } catch (err) {
    state.viewerError = viewerErrorText(err);
    render();
  }
}

/** The message a broken shared link gets, in the reader's language. */
function viewerErrorText(err) {
  const m = String((err && err.message) || err);
  if (m === 'payload_too_big' || m === 'bad_payload') return t('errPayload');
  return m;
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
    state.charts = sanitizeCharts(p.charts, state.ds.columns);
    state.kpis = sanitizeKpis(p.kpis, state.ds.columns);
    state.title = safeText(p.title, 200);
    state.fileName = state.ds.name;
    if ((p.lang === 'ar' || p.lang === 'en') && p.lang !== state.lang) setLang(p.lang, false);
    state.filters = { cat: {}, date: {}, num: {}, q: '' };
    state.table = { page: 0, size: state.table.size, sort: { key: null, dir: 'desc' } };
    render();
  } catch (err) {
    state.viewerError = viewerErrorText(err);
    render();
  }
}

/* ---------- reading a shared payload: it is untrusted data ---------- */

const CHART_TYPES = new Set(['bar', 'hbar', 'line', 'area', 'pie', 'hist', 'scatter', 'kpi']);
const AGG_KINDS = new Set(['sum', 'avg', 'count', 'min', 'max']);
const COL_TYPES = new Set(['number', 'date', 'text']);
const KEY_RE = /^[A-Za-z0-9_-]{1,40}$/;
const MAX_SHARED_COLS = 200;
const MAX_CELL_CHARS = 2000;

const safeText = (v, max = 300) => (v == null ? '' : String(v).slice(0, max));
const safeNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Columns from a shared link: keys, types and names are all just data. */
function sanitizeColumns(raw) {
  const out = [];
  const seen = new Set();
  const usedIndex = new Set();
  for (let i = 0; i < raw.length && out.length < MAX_SHARED_COLS; i++) {
    const c = raw[i] && typeof raw[i] === 'object' ? raw[i] : {};
    let key = typeof c.key === 'string' && KEY_RE.test(c.key) ? c.key : 'c' + out.length;
    while (seen.has(key)) key = key + '_';
    seen.add(key);
    /* the row arrays are indexed by the payload's own column position; trusting
       the position in this list instead is what shifted a shared dashboard one
       column to the left after a dropped column */
    let index = Number.isInteger(c.index) && c.index >= 0 && c.index < 4096 ? c.index : out.length;
    while (usedIndex.has(index)) index++;
    usedIndex.add(index);
    out.push({
      key,
      index,
      name: safeText(c.name, 200) || 'column ' + (out.length + 1),
      type: COL_TYPES.has(c.type) ? c.type : 'text',
      unit: c.unit === '%' ? '%' : '',
      samples: Array.isArray(c.samples) ? c.samples.slice(0, 5).map((x) => safeText(x, 120)) : [],
      distinct: 0,
      missing: 0,
    });
  }
  return out;
}

function sanitizeCharts(list, columns) {
  const keys = new Set(columns.map((c) => c.key));
  const out = [];
  const seen = new Set();
  if (!Array.isArray(list)) return out;
  for (const raw of list.slice(0, 24)) {
    if (!raw || typeof raw !== 'object') continue;
    const type = CHART_TYPES.has(raw.type) ? raw.type : 'bar';
    let id = typeof raw.id === 'string' && KEY_RE.test(raw.id) ? raw.id : 'ch' + out.length;
    while (seen.has(id)) id = id + '_';
    seen.add(id);
    const dim = keys.has(raw.dim) ? raw.dim : null;
    const measure = keys.has(raw.measure) ? raw.measure : null;
    if (type === 'hist' && !measure) continue;
    if (!dim && type !== 'hist' && type !== 'kpi') continue;
    out.push({
      id, type, dim, measure,
      agg: AGG_KINDS.has(raw.agg) ? raw.agg : (measure ? 'sum' : 'count'),
      limit: Math.min(30, Math.max(3, Math.round(safeNum(raw.limit) || 10))),
      sort: raw.sort === 'asc' || raw.sort === 'label' ? raw.sort : 'desc',
      title: safeText(raw.title, 120),
    });
  }
  return out;
}

function sanitizeKpis(list, columns) {
  const keys = new Set(columns.map((c) => c.key));
  const out = [];
  if (!Array.isArray(list)) return out;
  for (const raw of list.slice(0, 6)) {
    if (!raw || typeof raw !== 'object') continue;
    const measure = keys.has(raw.measure) ? raw.measure : null;
    out.push({
      id: 'k' + out.length, type: 'kpi', measure,
      agg: AGG_KINDS.has(raw.agg) ? raw.agg : (measure ? 'sum' : 'count'),
      title: safeText(raw.title, 120),
    });
  }
  return out;
}

/** Turns a shared payload into a dataset, keeping only what the page can render. */
function hydrateDataset(ds) {
  if (!ds || typeof ds !== 'object') throw new Error('bad_payload');
  const rawRows = Array.isArray(ds.rows) ? ds.rows : [];
  if (rawRows.length > MAX_ROWS + 5) throw new Error('payload_too_big');
  const columns = sanitizeColumns(Array.isArray(ds.columns) ? ds.columns : []);
  if (!columns.length) throw new Error('bad_payload');
  /* links published before the payload was repacked still carry the dropped
     column as a hole, and their columns are keyed by the column's original
     position (c0, c1, c3, c4). When the rows are wider than the column list,
     that key is the only record of where a column really sits, so it wins. */
  const rowWidth = rawRows.reduce((m, r) => Math.max(m, Array.isArray(r) ? r.length : 0), 0);
  if (rowWidth > columns.length) {
    const fromKeys = columns.map((c) => (/^c(\d+)$/.exec(c.key) || [])[1]);
    const nums = fromKeys.map((k) => (k === undefined ? -1 : Number(k)));
    if (nums.every((n) => n >= 0 && n < rowWidth) && new Set(nums).size === nums.length) {
      columns.forEach((c, i) => { c.index = nums[i]; });
    }
  }
  const width = columns.reduce((m, c) => Math.max(m, c.index + 1), 0);
  const rows = new Array(rawRows.length);
  for (let i = 0; i < rawRows.length; i++) {
    const src = Array.isArray(rawRows[i]) ? rawRows[i] : [];
    const row = new Array(width);
    for (let j = 0; j < width; j++) {
      const v = src[j];
      row[j] = typeof v === 'number' && Number.isFinite(v) ? v : v == null ? null : String(v).slice(0, MAX_CELL_CHARS);
    }
    rows[i] = row;
  }
  for (const c of columns) {
    const seen = new Set();
    let min = Infinity, max = -Infinity, sum = 0, n = 0, missing = 0, ints = 0;
    for (const r of rows) {
      const v = r[c.index];
      if (v == null) { missing++; continue; }
      seen.add(v);
      if (c.type === 'number' && Number.isInteger(v)) ints++;
      if (c.type === 'number' || c.type === 'date') {
        if (v < min) min = v;
        if (v > max) max = v;
        sum += v; n++;
      }
    }
    c.distinct = seen.size;
    c.missing = missing;
    c.nonEmpty = rows.length - missing;
    c.missingRatio = rows.length ? missing / rows.length : 1;
    c.mostlyEmpty = rows.length > 0 && c.nonEmpty > 0 && c.missingRatio > 0.6;
    c.allUnique = c.nonEmpty > 0 && seen.size === c.nonEmpty;
    c.idLike = c.type === 'number' && c.allUnique && ints === c.nonEmpty && c.nonEmpty >= 10;
    c.boolish = false;
    c.avgLen = 0;
    if (n) { c.min = min; c.max = max; c.sum = sum; c.count = n; }
  }
  columnRoles(columns);
  return {
    name: safeText(ds.name, 120),
    sheet: safeText(ds.sheet, 60),
    columns,
    rows,
    rowCount: rows.length,
    colCount: columns.length,
    dropped: 0,
  };
}

/* ---------- rendering ---------- */

function setLang(lang, rerender = true) {
  state.lang = lang;
  store.set(LS.lang, lang);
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
  const foot = $('#footNote');
  if (foot) foot.textContent = t('footNote');
  document.title = t('docTitle');
  const langBtn = $('#langBtn');
  if (langBtn) langBtn.textContent = state.lang === 'ar' ? 'EN' : 'ع';

  const app = $('#app');
  if (state.mode === 'viewer') { app.innerHTML = viewerHtml(); bind(); drawCharts(); return; }
  app.innerHTML = editorHtml();
  bind();
  drawCharts();
}

function keptTextChip(ds) {
  const list = (ds && ds.keptText) || [];
  if (!list.length) return '';
  const ar = state.lang === 'ar';
  const names = list.slice(0, 3).map((c) => c.name).join(ar ? '، ' : ', ') + (list.length > 3 ? '…' : '');
  const label = (ar ? 'اتساب كـ نص: ' : 'kept as text: ') + names;
  return `<span class="dhChip ghost" title="${esc(list.map((c) => c.name).join(ar ? '، ' : ', '))}">${esc(label)}</span>`;
}

/* state.notice is a single slot shared by every writer in this file: file
   errors, publish results, delete results and the storage warnings. Nothing
   today writes twice in one action, but a second async writer would silently
   replace whatever is showing. If you add one, give the slot a priority rule
   (a failure holds it, a milder message waits) instead of a plain assignment. */
function noticeHtml() {  if (!state.notice) return '';
  return `<div class="msg ${state.notice.type}" role="status">${esc(state.notice.text)}</div>`;
}

function skeletonHtml() {
  return `<section class="card">
    <div class="skelTitle"></div>
    <div class="skelKpis">${'<div class="skelKpi"></div>'.repeat(4)}</div>
    <div class="skelChart"></div>
    <p class="meta" style="margin-top:10px">${esc(state.lang === 'ar' ? 'بيقرا الملف على جهازك…' : 'Reading the file on your device…')}</p>
  </section>`;
}

function editorHtml() {
  if (state.reading) return skeletonHtml();
  if (state.sheets) return sheetPickerHtml();
  if (!state.ds) return uploadHtml();
  return dashboardHtml();
}

function uploadHtml() {
  const hasLast = !!store.get(LS.last);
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
      ${hasLast || state.published.length ? `<button class="btn ghost small" data-act="clear-device">${esc(t('clearDevice'))}</button>` : ''}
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
      <span class="meta">${num(ds.rowCount)} ${esc(t('rows'))} · ${ds.colCount} ${esc(t('columns'))}${ds.dropped ? ` · ${esc(state.lang === 'ar' ? 'اتشال ' + ds.dropped + ' عمود فاضي' : ds.dropped + ' empty column dropped')}` : ''}${ds.keptText && ds.keptText.length ? ` · ${esc((state.lang === 'ar' ? 'اتساب كـ نص: ' : 'kept as text: ') + ds.keptText.map((c) => c.name).join(state.lang === 'ar' ? '، ' : ', '))}` : ''}</span>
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
            <td><span class="pill ${esc(c.type)}">${esc(typeName[c.type] || c.type)}</span></td>
            <td class="num">${c.missing ? esc(num(c.missing)) : '—'}</td>
            <td class="num">${esc(num(c.distinct))}</td>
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

/* ========== dashboard rendering, BI layout ========== */

const MEASURE_OK = (c) => c.type === 'number' && c.distinct >= (c.measureMin || 3) && !c.idLike;

function dateCol() {
  if (!state.ds) return null;
  return state.ds.columns.filter((c) => c.role === 'date' && c.min != null).sort((a, b) => b.distinct - a.distinct)[0] || null;
}

function primaryMeasure() {
  if (!state.ds) return null;
  return measuresOf(state.ds)[0] || null;
}

/** Categories a slicer can hold (small enough to list). */
function catColumns(max = 6) {
  if (!state.ds) return [];
  return categoriesOf(state.ds).slice(0, max);
}

/** Categories a ranked bar chart can hold, including wide ones. */
function barDims(max = 4) {
  if (!state.ds) return [];
  const small = categoriesOf(state.ds);
  return (small.length ? small : highCardOf(state.ds)).slice(0, max);
}

const DAY_FMT = new Map();
function fmtDay(ms) {
  const loc = state.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  try {
    let f = DAY_FMT.get(loc);
    if (!f) { f = new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short', year: 'numeric' }); DAY_FMT.set(loc, f); }
    return f.format(new Date(ms));
  } catch { return new Date(ms).toISOString().slice(0, 10); }
}

function fmtWhen(ts) {
  const mins = Math.round((Date.now() - ts) / 60000);
  if (state.lang === 'ar') {
    if (mins < 1) return 'الآن';
    if (mins < 60) return `من ${mins} دقيقة`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `من ${hrs} ساعة`;
    return fmtDay(ts);
  }
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  return fmtDay(ts);
}

function fmtCell(col, v) {
  if (v == null) return '—';
  if (col.type === 'date') return fmtDay(v);
  if (col.type === 'number') return fmtNum(v, locale(), false, col.unit);
  const s = String(v);
  return s.length > 42 ? s.slice(0, 41) + '…' : s;
}

/* ---------- header bar ---------- */

/* ---------- Power BI style visual header ---------- */

const SVG_FOCUS = '<svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 2H14v4.5M6.5 14H2V9.5M14 2l-4.6 4.6M2 14l4.6-4.6"/></svg>';
const SVG_MORE = '<svg aria-hidden="true" viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><circle cx="3" cy="8" r="1.3"/><circle cx="8" cy="8" r="1.3"/><circle cx="13" cy="8" r="1.3"/></svg>';

function visualHead(title, sub, opts = {}) {
  return `<div class="visualHead">
    <span class="vTitle">${esc(title)}${sub ? `<span class="vSub">${esc(sub)}</span>` : ''}</span>
    <span class="vIcons">
      <button class="vIcon" data-act="focus" title="${esc(t('focusMode'))}" aria-label="${esc(t('focusMode'))}">${SVG_FOCUS}</button>
      <button class="vIcon" data-act="more"${opts.chartId ? ` data-chart-id="${esc(opts.chartId)}"` : ''} title="${esc(t('moreOptions'))}" aria-label="${esc(t('moreOptions'))}">${SVG_MORE}</button>
    </span>
  </div>`;
}

function headerBarHtml() {
  const ds = state.ds;
  const dc = dateCol();
  const range = dc ? `${fmtDay(dc.min)} — ${fmtDay(dc.max)}` : '';
  const published = state.mode === 'viewer'
    ? t('sharedBadge')
    : state.share?.created ? `${t('publishedAt')} ${fmtWhen(state.share.created)}` : t('unpublished');
  return `<section class="dashHeader">
    <div class="dhLeft">
      <div class="dhTitleRow">
        <h1 class="dhTitle">${esc(state.title || ds.name || 'Dashboard')}</h1>
      </div>
      <div class="dhMeta">
        <span class="dhChip">${num(ds.rowCount)} ${esc(t('rows'))}</span>
        ${keptTextChip(ds)}
        ${range ? `<span class="dhChip">${esc(range)}</span>` : ''}
        <span class="dhChip ghost modeChip">${esc(state.mode === 'viewer' ? t('readOnly') : t('editorBadge'))}</span>
        <span class="dhChip ghost">${esc(published)}</span>
        <button class="dhChip ghost railJump" data-act="rail-jump">${esc(t('filters'))} ↓</button>
      </div>
    </div>
    <div class="dhActions">
      ${state.mode === 'editor' ? `
        <button class="btn primary" data-act="publish" ${state.busy ? 'disabled' : ''}>${esc(state.busy ? t('publishing') : t('publish'))}</button>
        <button class="btn" data-act="self-link">${esc(t('selfLink'))}</button>
        <button class="btn ghost wideOnly" data-act="change-file">${esc(t('changeFile'))}</button>` : ''}
    </div>
  </section>`;
}

/* ---------- filter rail ---------- */

/** Every distinct value of a category column, for the slicer and its search. */
function slicerValues(col) {
  if (col._vals) return col._vals;
  const seen = new Set();
  const out = [];
  for (const r of state.ds.rows) {
    const v = r[col.index];
    if (v == null) continue;
    const sv = String(v);
    if (!seen.has(sv)) { seen.add(sv); out.push(sv); }
  }
  out.sort((a, b) => a.localeCompare(b, state.lang === 'ar' ? 'ar' : 'en'));
  col._vals = out;
  return out;
}

/** The list inside one slicer. Search reaches every value, not only the first 80. */
function slicerListHtml(col, sel, needle = '') {
  const all = slicerValues(col);
  const q = String(needle || '').trim().toLowerCase();
  const vals = q ? all.filter((v) => v.toLowerCase().includes(q)) : all;
  const shown = vals.slice(0, 80);
  const item = (v) => `<label class="slicerItem">
          <input type="checkbox" data-act="cat" data-key="${esc(col.key)}" data-val="${esc(v)}" ${sel.includes(v) ? 'checked' : ''}>
          <span title="${esc(v)}">${esc(v.length > 26 ? v.slice(0, 25) + '…' : v)}</span>
        </label>`;
  const rest = vals.length - shown.length;
  return `<label class="slicerItem selectAll">
          <input type="checkbox" data-act="cat-all" data-key="${esc(col.key)}" ${sel.length ? '' : 'checked'}>
          <span>${esc(t('selectAll'))}</span>
        </label>
        ${shown.map(item).join('')}
        ${rest > 0 ? `<div class="slicerEmpty">${esc(t('moreValues').replace('{n}', String(rest)))}</div>` : ''}
        ${!vals.length ? `<div class="slicerEmpty">${esc(t('noMatch'))}</div>` : ''}`;
}

function filtersHtml() {
  const ds = state.ds;
  const f = state.filters;
  const dc = dateCol();
  const cats = catColumns(6);
  const iso = (ms) => (ms == null ? '' : new Date(ms).toISOString().slice(0, 10));
  const df = dc ? (f.date[dc.key] || {}) : {};

  const slicers = cats.map((c) => {
    const sel = f.cat[c.key] || [];
    return `<section class="slicer" data-slicer="${esc(c.key)}">
      <div class="slicerHead"><span>${esc(c.name)}</span></div>
      <div class="slicerSearch">
        <input type="search" data-act="slicer-q" aria-label="${esc(t('slicerSearch'))} ${esc(c.name)}" placeholder="${esc(t('slicerSearch'))}">
      </div>
      <div class="slicerList">${slicerListHtml(c, sel)}</div>
    </section>`;
  }).join('');

  const numCols = ds.columns.filter((c) => c.type === 'number' && !c.idLike).slice(0, 3);
  const numSlicers = numCols.map((c) => {
    const nf = f.num[c.key] || {};
    const hint = (v) => (v == null ? '' : String(Math.round(v * 100) / 100));
    return `<section class="slicer" data-numslicer="${esc(c.key)}">
      <div class="slicerHead"><span>${esc(c.name)}</span><span class="meta">${esc(t('numRange'))}</span></div>
      <div class="railDates">
        <label><span>${esc(t('from'))}</span><input type="number" inputmode="decimal" data-act="num-min" data-key="${esc(c.key)}" value="${nf.min != null ? esc(String(nf.min)) : ''}" placeholder="${esc(hint(c.min))}"></label>
        <label><span>${esc(t('to'))}</span><input type="number" inputmode="decimal" data-act="num-max" data-key="${esc(c.key)}" value="${nf.max != null ? esc(String(nf.max)) : ''}" placeholder="${esc(hint(c.max))}"></label>
      </div>
    </section>`;
  }).join('');

  return `<aside class="rail" aria-label="${esc(t('filters'))}">
    <div class="railHead">
      <h2>${esc(t('filters'))}${activeFilterCount() ? `<span class="countPill">${activeFilterCount()}</span>` : ''}</h2>
      <button class="linkBtn" data-act="clear-filters">${esc(t('clearFilters'))}</button>
    </div>
    ${dc ? `<section class="slicer">
      <div class="slicerHead"><span>${esc(dc.name)}</span></div>
      <div class="railDates">
        <label><span>${esc(t('from'))}</span><input type="date" data-act="date-from" data-key="${esc(dc.key)}" value="${esc(iso(df.from))}"></label>
        <label><span>${esc(t('to'))}</span><input type="date" data-act="date-to" data-key="${esc(dc.key)}" value="${esc(iso(df.to))}"></label>
      </div>
      <div class="quickRange">
        <button class="chip small" data-act="quick-range" data-days="30">${esc(t('last30'))}</button>
        <button class="chip small" data-act="quick-range" data-days="90">${esc(t('last90'))}</button>
        <button class="chip small" data-act="quick-range" data-days="0">${esc(t('allTime'))}</button>
      </div>
    </section>` : ''}
    ${slicers}
    ${numSlicers}
    <section class="slicer">
      <div class="slicerHead"><span>${esc(t('search'))}</span></div>
      <div class="slicerSearch">
        <input type="search" data-act="q" value="${esc(f.q)}" placeholder="${esc(t('searchShort'))}" aria-label="${esc(t('search'))}">
      </div>
    </section>
  </aside>`;
}

/* ---------- KPI cards with period comparison ---------- */

function periodWindow(rows) {
  const dc = dateCol();
  if (!dc) return null;
  let start = Infinity, end = -Infinity;
  for (const r of rows) {
    const v = r[dc.index];
    if (v == null) continue;
    if (v < start) start = v;
    if (v > end) end = v;
  }
  if (!Number.isFinite(start) || end <= start) return null;
  return { start, end, len: end - start, col: dc };
}

function previousRows(win) {
  const f = { ...state.filters, date: {} };
  const base = filterRows(f);
  const from = win.start - win.len - 86400000;
  const to = win.start - 1;
  const col = win.col;
  return base.filter((r) => {
    const v = r[col.index];
    return v != null && v >= from && v <= to;
  });
}

function aggValue(rows, spec) {
  if (!spec.measure) return rows.length;
  const col = state.ds.columns.find((c) => c.key === spec.measure);
  if (!col) return null;
  const vals = [];
  for (const r of rows) { const v = r[col.index]; if (v != null && Number.isFinite(v)) vals.push(v); }
  if (!vals.length) return null;
  const agg = spec.agg || 'sum';
  if (agg === 'count') return vals.length;
  if (agg === 'avg') return vals.reduce((a, b) => a + b, 0) / vals.length;
  if (agg === 'min') return Math.min(...vals);
  if (agg === 'max') return Math.max(...vals);
  return vals.reduce((a, b) => a + b, 0);
}

function kpiCardsHtml(rows) {
  if (!state.ds) return '';
  const win = periodWindow(rows);
  let prevRows = win ? previousRows(win) : null;
  let basis = 'previous';
  if (win && (!prevRows || prevRows.length < 3)) {
    // nothing before this range: compare the second half of the range with the first
    const mid = win.start + win.len / 2;
    const col = win.col;
    const first = rows.filter((r) => r[col.index] != null && r[col.index] < mid);
    const second = rows.filter((r) => r[col.index] != null && r[col.index] >= mid);
    if (first.length >= 3 && second.length >= 3) { prevRows = first; basis = 'halves'; }
    else prevRows = null;
  }
  const specs = state.kpis.length ? state.kpis : [];
  return `<section class="kpiGrid">${specs.map((k) => {
    const col = k.measure ? state.ds.columns.find((c) => c.key === k.measure) : null;
    const cur = aggValue(rows, k);
    const prev = prevRows ? aggValue(prevRows, k) : null;
    const aggName = { sum: t('aggSum'), avg: t('aggAvg'), count: t('aggCount'), min: t('aggMin'), max: t('aggMax') }[k.agg || (col ? 'sum' : 'count')] || '';
    let delta = '';
    if (!win) {
      delta = `<div class="kpiDelta muted">${esc(t('noCompare'))}</div>`;
    } else if (prev == null || cur == null || prev === 0) {
      delta = `<div class="kpiDelta muted">${esc(t('noPrevious'))}</div>`;
    } else {
      const pct = ((cur - prev) / Math.abs(prev)) * 100;
      const up = pct >= 0;
      delta = `<div class="kpiDelta ${up ? 'up' : 'down'}">${up ? '▲' : '▼'} ${esc(fmtNum(Math.abs(pct), locale(), false))}% <span>${esc(basis === 'halves' ? t('vsFirstHalf') : t('vsPrev'))}</span></div>`;
    }
    return `<article class="kpiCard">
      <div class="kpiLabel">${esc(k.title || (col ? col.name : t('rowsCount')))}${aggName ? `<span class="kpiAgg">${esc(aggName)}</span>` : ''}</div>
      <div class="kpiValue">${esc(fmtNum(cur, locale(), false, col && col.unit))}</div>
      ${delta}
    </article>`;
  }).join('')}</section>`;
}

/* ---------- dominant trend ---------- */

function trendHtml(rows) {
  const dc = dateCol();
  const m = primaryMeasure();
  if (!dc || !m) return '';
  const spec = { id: 'trend', type: 'area', dim: dc.key, measure: m.key, agg: 'sum', title: `${m.name} · ${dc.name}`, axisTitles: true };
  return `<section class="card chartWide">
    ${visualHead(t('trendTitle'), `${m.name} · ${dc.name}`)}
    <div class="chartBody" data-chart-body="trend"></div>
  </section>`;
}

/* ---------- ranked bars ---------- */

function rankedSpecs() {
  const m = primaryMeasure();
  const cats = barDims(4);
  const out = [];
  for (const c of cats) {
    out.push({ id: 'rank-' + c.key, type: 'hbar', dim: c.key, measure: m ? m.key : null, agg: m ? 'sum' : 'count', limit: 8, sort: 'desc', others: true, title: c.name, measureName: m ? m.name : t('rowsCount') });
    if (out.length === 2) break;
  }
  return out;
}

function rankedHtml() {
  const specs = rankedSpecs();
  if (!specs.length) return '';
  return `<div class="rankGrid">${specs.map((s) => `<section class="card">
    ${visualHead(s.title, s.measureName)}
    <div class="chartBody" data-chart-body="${esc(s.id)}"></div>
  </section>`).join('')}</div>`;
}

/* ---------- detail table ---------- */

function sortedTableRows(rows) {
  const { key, dir } = state.table.sort;
  if (!key) return rows;
  const col = state.ds.columns.find((c) => c.key === key);
  if (!col) return rows;
  const out = rows.slice();
  out.sort((a, b) => {
    const x = a[col.index], y = b[col.index];
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    if (col.type === 'number' || col.type === 'date') return dir === 'asc' ? x - y : y - x;
    return dir === 'asc' ? String(x).localeCompare(String(y), 'ar') : String(y).localeCompare(String(x), 'ar');
  });
  return out;
}

function tableHtml(rows) {
  const ds = state.ds;
  const cols = ds.columns;
  const sorted = sortedTableRows(rows);
  const size = state.table.size;
  const pages = Math.max(1, Math.ceil(sorted.length / size));
  const page = Math.min(state.table.page, pages - 1);
  const slice = sorted.slice(page * size, page * size + size);
  const arrow = (k) => (state.table.sort.key === k ? (state.table.sort.dir === 'asc' ? ' ↑' : ' ↓') : '');
  const totals = cols.map((c) => {
    if (c.type !== 'number') return '';
    let s = 0, n = 0;
    for (const r of rows) { const v = r[c.index]; if (v != null && Number.isFinite(v)) { s += v; n++; } }
    return n ? fmtNum(s, locale(), false, c.unit) : '';
  });
  return `<section class="card tableCard">
    ${visualHead(t('detailTitle'))}
    <div class="cardHead">
      <span class="cardSub">${esc(t('rows'))}: ${num(sorted.length)}</span>
      <div class="tableTools">
        <label class="miniSelect"><span>${esc(t('perPage'))}</span>
          <select data-act="table-size">
            ${[10, 25, 50, 100].map((n) => `<option value="${n}" ${size === n ? 'selected' : ''}>${n}</option>`).join('')}
          </select>
        </label>
      </div>
    </div>
    <div class="tableScroll">
      <table class="dataTable">
        <thead><tr>
          ${cols.map((c) => `<th class="sortable ${state.table.sort.key === c.key ? 'active' : ''} ${c.type === 'number' || c.type === 'date' ? 'num' : ''}"
              data-act="sort-table" data-key="${esc(c.key)}" title="${esc(t('sortBy'))} ${esc(c.name)}">${esc(c.name)}${arrow(c.key)}</th>`).join('')}
        </tr></thead>
        <tbody>
          ${slice.map((r) => `<tr>${cols.map((c) => `<td class="${c.type === 'number' || c.type === 'date' ? 'num' : ''}">${esc(fmtCell(c, r[c.index]))}</td>`).join('')}</tr>`).join('')}
        </tbody>
        <tfoot><tr>
          ${cols.map((c, i) => `<td class="${c.type === 'number' ? 'num' : ''}">${i === 0 ? esc(t('totals')) : totals[i]}</td>`).join('')}
        </tr></tfoot>
      </table>
    </div>
    <div class="pager">
      <button class="btn small" data-act="table-page" data-dir="-1" ${page === 0 ? 'disabled' : ''}>${esc(t('prevPage'))}</button>
      <span class="pageInfo">${esc(t('pageOf').replace('{a}', String(page + 1)).replace('{b}', String(pages)))}</span>
      <button class="btn small" data-act="table-page" data-dir="1" ${page >= pages - 1 ? 'disabled' : ''}>${esc(t('nextPage'))}</button>
    </div>
  </section>`;
}

/* ---------- insights ---------- */

function insightsHtml(rows) {
  if (!state.ds) return '';
  const items = buildInsights(state.ds, rows, state.lang);
  return `<section class="card insights">
    ${visualHead(t('insightsTitle'), t('insightsNote'))}
    <ul class="insightList">
      ${items.map((i) => `<li class="${i.dim ? 'muted' : ''}">${esc(i.text)}</li>`).join('')}
    </ul>
  </section>`;
}

/* ---------- custom charts ---------- */

function chartsHtml() {
  if (!state.charts.length) return '';
  return `<section class="card">
    <div class="cardHead">
      <h2>${esc(t('customCharts'))}</h2>
      <div class="cardTools"><button class="btn small" data-act="add-chart">${esc(t('addChart'))}</button></div>
    </div>
    <div class="chartGrid">${state.charts.map((c) => `
      <article class="chartCard" data-chart="${esc(c.id)}">
        <div class="chartHead">
          ${visualHead(c.title || colName(c.dim) || c.type, '', { chartId: c.id })}
          ${state.mode === 'editor' ? `<div class="chartBtns">
            <button class="iconBtn" data-act="move-chart" data-id="${esc(c.id)}" data-dir="-1" title="${esc(t('moveUp'))}" aria-label="${esc(t('moveUp'))}">
              <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5m0 0-6 6m6-6 6 6"/></svg>
            </button>
            <button class="iconBtn" data-act="move-chart" data-id="${esc(c.id)}" data-dir="1" title="${esc(t('moveDown'))}" aria-label="${esc(t('moveDown'))}">
              <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14m0 0 6-6m6 6-6-6"/></svg>
            </button>
            <button class="iconBtn" data-act="edit-chart" data-id="${esc(c.id)}" title="${esc(t('editChart'))}" aria-label="${esc(t('editChart'))}">
              <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
            <button class="iconBtn danger" data-act="del-chart" data-id="${esc(c.id)}" title="${esc(t('remove'))}" aria-label="${esc(t('remove'))}">
              <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>
            </button>
          </div>` : ''}
        </div>
        <div class="chartBody" data-chart-body="${esc(c.id)}"></div>
      </article>`).join('')}</div>
  </section>`;
}

/* ---------- share blocks ---------- */

function publishedHtml() {
  const list = state.published;
  if (!list.length) return '';
  return `<section class="card">
    <div class="cardHead"><h2>${esc(t('myLinks'))}</h2>
      <button class="btn ghost small" data-act="clear-device">${esc(t('clearDevice'))}</button></div>
    <div class="pubList">${list.map((p) => `
      <div class="pubRow">
        <div class="pubInfo">
          <div class="pubTitle">${esc(p.title || p.id)}</div>
          <div class="pubUrl" dir="ltr">${esc(p.url)}</div>
          <div class="meta">${num(p.rows || 0)} ${esc(t('rows'))}${p.host ? ` · ${esc(hostLabel(p.host))}` : ''}</div>
        </div>
        <div class="pubBtns">
          <a class="btn small" href="${esc(p.url)}" target="_blank" rel="noopener">${esc(t('open'))}</a>
          <button class="btn small" data-act="copy" data-url="${esc(p.url)}">${esc(t('copy'))}</button>
          <button class="btn small danger" data-act="del-share" data-id="${p.id}">${esc(t('deleteLink'))}</button>
        </div>
      </div>`).join('')}</div>
  </section>`;
}

function shareResultHtml() {
  if (!state.share) return '';
  return `<section class="card shareBox">
    <div class="cardHead"><h2>${esc(t('publishDone'))}</h2>${state.share.host ? `<span class="cardSub">${esc(hostLabel(state.share.host))}</span>` : ''}</div>
    <div class="linkRow">
      <button class="btn primary" data-act="copy" data-url="${esc(state.share.url)}">${esc(t('copy'))}</button>
      <input class="link" dir="ltr" readonly value="${esc(state.share.url)}" id="shareUrl">
    </div>
    <p class="meta">${esc(t('readOnlyNote'))}</p>
    <div class="row">
      <a class="btn" href="${esc(state.share.url)}" target="_blank" rel="noopener">${esc(t('open'))}</a>
      <button class="btn danger" data-act="del-share" data-id="${state.share.id}">${esc(t('deleteLink'))}</button>
    </div>
  </section>`;
}

function selfLinkHtml() {
  if (!state.selfLink) return '';
  return `<section class="card shareBox alt">
    <div class="cardHead"><h2>${esc(t('selfLinkShort'))}</h2><span class="cardSub">${esc(state.lang === 'ar' ? 'مفيش سيرفر' : 'no server')}</span></div>
    <div class="linkRow">
      <button class="btn primary" data-act="copy" data-url="${esc(state.selfLink.url)}">${esc(t('copy'))}</button>
      <input class="link" dir="ltr" readonly value="${esc(state.selfLink.url)}" id="selfUrl" aria-label="${esc(t('selfLinkShort'))}">
    </div>
    <p class="meta">${esc(t('selfLinkNote'))} · ${esc(num(Math.round((state.selfLink.bytes / 1024) * 10) / 10))} KB</p>
    <div class="row"><a class="btn" href="${esc(state.selfLink.url)}" target="_blank" rel="noopener">${esc(t('open'))}</a></div>
  </section>`;
}

/* ---------- page assembly ---------- */

function pageTabsHtml() {
  const pages = [['overview', t('pageOverview')], ['details', t('pageDetails')]];
  return `<nav class="pageTabs" aria-label="${esc(t('pages'))}">${pages.map(([id, label]) =>
    `<button class="pageTab ${state.page === id ? 'active' : ''}" data-act="page" data-page="${id}" aria-current="${state.page === id ? 'page' : 'false'}">${esc(label)}</button>`).join('')}</nav>`;
}

function picksHtml() {
  const note = (state.notes || []).find((n) => String(n).startsWith('subset:'));
  if (!note) return '';
  const parts = note.split(':');
  return `<p class="picksNote">${esc(t('picksNote').replace('{total}', parts[2]).replace('{used}', parts[1]))}</p>`;
}

function reportBodyHtml(rows) {
  if (state.page === 'details') {
    return `${tableHtml(rows)}
      ${chartsHtml()}
      <details class="card previewCard">
        <summary>${esc(t('understood'))}</summary>
        ${previewTableHtml()}
      </details>`;
  }
  const noVisuals = !dateCol() && !primaryMeasure() && !barDims(1).length && !state.charts.length;
  return `${kpiCardsHtml(rows)}
    ${picksHtml()}
    ${insightsHtml(rows)}
    ${noVisuals ? `<section class="card"><p class="tableOnlyNote">${esc(t('tableOnly'))}</p></section>${tableHtml(rows)}` : ''}
    ${trendHtml(rows)}
    ${rankedHtml()}`;
}

function dashboardHtml() {
  const rows = filteredRows();
  return `
  ${headerBarHtml()}
  ${noticeHtml()}
  ${state.page === 'overview' ? shareResultHtml() + selfLinkHtml() : selfLinkHtml()}
  <div class="dashBody">
    ${filtersHtml()}
    <div class="dashMain">
      ${reportBodyHtml(rows)}
    </div>
  </div>
  ${state.page === 'overview' ? publishedHtml() : ''}
  ${pageTabsHtml()}`;
}

function viewerHtml() {
  if (state.viewerError) {
    return `<section class="card"><h2>${esc(t('readOnly'))}</h2><div class="msg bad">${esc(state.viewerError)}</div></section>`;
  }
  if (!state.ds) return `<section class="card"><h2>${esc(t('loading'))}</h2><p class="hint">${esc(t('loadingHint'))}</p></section>`;
  const rows = filteredRows();
  return `
  <section class="viewerBanner">
    <strong>${esc(t('viewOnlyBannerTitle'))}${state.inline ? ` · ${esc(t('sharedFromLink'))}` : ''}</strong>
    <span>${esc(state.inline ? t('selfLinkNote') : t('readOnlyNote'))}${state.hostUsed ? ` · ${esc(hostLabel(state.hostUsed.name))}` : ''}</span>
  </section>
  ${headerBarHtml()}
  <div class="dashBody">
    ${filtersHtml()}
    <div class="dashMain">
      ${reportBodyHtml(rows)}
    </div>
  </div>
  ${pageTabsHtml()}`;
}

function previewTableHtml() {
  const ds = state.ds;
  const typeName = { number: t('typeNumber'), date: t('typeDate'), text: t('typeText') };
  return `<div class="tableWrap">
    <table class="cols">
      <thead><tr><th>${esc(t('colName'))}</th><th>${esc(t('colType'))}</th><th>${esc(t('colMissing'))}</th><th>${esc(t('colDistinct'))}</th><th>${esc(t('colSample'))}</th></tr></thead>
      <tbody>${ds.columns.map((c) => `<tr>
        <td class="cname">${esc(c.name)}</td>
        <td><span class="pill ${esc(c.type)}">${esc(typeName[c.type] || c.type)}</span></td>
        <td class="num">${c.missing ? num(c.missing) : '—'}</td>
        <td class="num">${num(c.distinct)}</td>
        <td class="samp">${esc(c.samples.slice(0, 3).join(' · ') || '—')}</td>
      </tr>`).join('')}</tbody>
    </table>
  </div>`;
}

function drawCharts() {
  if (!state.ds) return;
  const rows = filteredRows();
  const specs = [];
  const dc = dateCol();
  const m = primaryMeasure();
  if (dc && m) specs.push({ id: 'trend', type: 'area', dim: dc.key, measure: m.key, agg: 'sum', axisTitles: true });
  specs.push(...rankedSpecs());
  specs.push(...state.charts);
  for (const spec of specs) {
    const host = document.querySelector(`[data-chart-body="${cssEsc(spec.id)}"]`);
    if (!host) continue;
    const width = Math.max(260, Math.min(760, host.clientWidth || 340));
    const dimCol = spec.dim ? state.ds.columns.find((c) => c.key === spec.dim) : null;
    const bars = dimCol ? Math.min(spec.limit || 8, dimCol.distinct) + (dimCol.distinct > (spec.limit || 8) ? 1 : 0) : 8;
    const height = spec.id === 'trend' ? 300
      : spec.type === 'hbar' ? Math.max(120, bars * 34 + 20)
      : spec.type === 'pie' ? 300
      : 240;
    const { svg, empty } = renderChart(spec, state.ds, rows, { width, height, locale: locale(), otherLabel: state.lang === 'ar' ? 'أخرى' : 'Others', partialLabel: t('partialPeriod') });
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
        <input type="number" min="3" max="30" data-act="chart-limit" value="${esc(String(base.limit || 10))}">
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
  const nums = ds.columns.filter((c) => c.type === 'number' && c.distinct >= (c.measureMin || 3));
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
  const { svg, empty } = renderChart(spec, state.ds, filteredRows(), { width, height: 190, locale: locale(), otherLabel: state.lang === 'ar' ? 'غيرهم' : 'Other', partialLabel: t('partialPeriod') });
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
      store.del(LS.last);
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
    if (act === 'rail-jump') {
      const rail = document.querySelector('.rail');
      if (rail) rail.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (act === 'clear-filters') { state.filters = { cat: {}, date: {}, num: {}, q: '' }; state.table.page = 0; render(); return; }
    if (act === 'page') { state.page = el.dataset.page === 'details' ? 'details' : 'overview'; window.scrollTo(0, 0); render(); return; }
    if (act === 'focus') {
      const card = el.closest('.card,.chartCard');
      if (card) card.classList.toggle('focusMode');
      return;
    }
    if (act === 'more') {
      if (el.dataset.chartId) { openChartEditor(el.dataset.chartId); return; }
      const card = el.closest('.card,.chartCard');
      if (card) card.classList.toggle('focusMode');
      return;
    }
    if (act === 'cat-all') {
      const key = el.dataset.key;
      if (state.filters.cat[key]) delete state.filters.cat[key];
      refreshDynamic();
      const box = document.querySelector(`.slicer[data-slicer="${cssEsc(key)}"] input[data-act="cat-all"]`);
      if (box) box.checked = true;
      document.querySelectorAll(`.slicer[data-slicer="${cssEsc(key)}"] input[data-act="cat"]`).forEach((c) => { c.checked = false; });
      return;
    }
    if (act === 'sort-table') {
      const key = el.dataset.key;
      const cur = state.table.sort;
      state.table.sort = { key, dir: cur.key === key && cur.dir === 'desc' ? 'asc' : 'desc' };
      state.table.page = 0;
      render(); return;
    }
    if (act === 'table-page') {
      state.table.page = Math.max(0, state.table.page + Number(el.dataset.dir));
      render(); return;
    }
    if (act === 'quick-range') {
      const days = Number(el.dataset.days);
      const dc = dateCol();
      if (dc) {
        if (!days) delete state.filters.date[dc.key];
        else state.filters.date[dc.key] = { from: dc.max - days * 86400000, to: dc.max };
      }
      render(); return;
    }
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
    if (act === 'clear-device') { clearDevice(); return; }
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
    if (act === 'slicer-q') {
      const box = el.closest('.slicer');
      const key = box && box.dataset.slicer;
      const col = state.ds && state.ds.columns.find((c) => c.key === key);
      const list = box && box.querySelector('.slicerList');
      if (col && list) list.innerHTML = slicerListHtml(col, state.filters.cat[key] || [], el.value);
      return;
    }
    if (act === 'cat-select') {
      const key = el.dataset.key;
      state.filters.cat[key] = el.value ? [el.value] : [];
      refreshDynamic(); return;
    }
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
    if (act === 'table-size') { state.table.size = Number(el.value) || 25; state.table.page = 0; render(); return; }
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
  if (state.mode === 'viewer' || !state.ds) { render(); return; }
  const rows = filteredRows();
  const swap = (sel, html) => { const el = document.querySelector(sel); if (el && html) el.outerHTML = html; };
  swap('.kpiGrid', kpiCardsHtml(rows));
  swap('.insights', insightsHtml(rows));
  swap('.tableCard', tableHtml(rows));
  const head = document.querySelector('.rail .railHead h2');
  if (head) head.innerHTML = `${esc(t('filters'))}${activeFilterCount() ? `<span class="countPill">${activeFilterCount()}</span>` : ''}`;
  drawCharts();
}

/* ---------- boot ---------- */

function initTooltip() {
  const tip = document.getElementById('tip');
  if (!tip) return;
  const show = (el, x, y) => {
    const text = el.getAttribute('data-tip');
    if (!text) return;
    tip.textContent = text;
    tip.classList.add('on');
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let left = x + 12;
    let top = y - h - 12;
    if (left + w > window.innerWidth - 8) left = x - w - 12;
    if (left < 8) left = 8;
    if (top < 8) top = y + 18;
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  };
  const hide = () => tip.classList.remove('on');
  document.addEventListener('pointermove', (e) => {
    const el = e.target.closest ? e.target.closest('[data-tip]') : null;
    if (el) show(el, e.clientX, e.clientY); else hide();
  });
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest ? e.target.closest('[data-tip]') : null;
    if (el) { show(el, e.clientX, e.clientY); setTimeout(hide, 2400); } else hide();
  }, { passive: true });
  document.addEventListener('scroll', hide, { passive: true });
}

function boot() {
  initTooltip();
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  $('#langBtn').onclick = () => setLang(state.lang === 'ar' ? 'en' : 'ar');
  $('#fileInput').onchange = (ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; handleFile(f); };

  const drop = () => $('#dropZone');
  /* on a phone "drop it here" is an instruction nobody can follow and the dashed
     box is the biggest target on the screen, so a tap on it opens the picker;
     a tap on the button inside it is left to the button, which is why the guard
     looks at what was clicked rather than at the zone alone */
  document.addEventListener('click', (ev) => {
    const z = drop();
    if (!z || !z.contains(ev.target)) return;
    if (ev.target.closest('button,a,label,input,select')) return;
    const inp = $('#fileInput');
    if (inp) inp.click();
  });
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

  /* the hash was only read once at boot, so pasting a share link into an open
     tab, or pressing back or forward, changed the URL and nothing else */
  window.addEventListener('hashchange', () => {
    const h = location.hash || '';
    const hm = h.match(/^#v=([A-Za-z0-9_-]+)/);
    const hd = h.match(/^#d=([gr])([A-Za-z0-9_-]+)/);
    if (hm) { loadShared(hm[1]); return; }
    if (hd) { loadInline(hd[1], hd[2]); return; }
    state.mode = 'editor';
    state.viewerError = '';
    state.selfLink = null;
    render();
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

boot();
