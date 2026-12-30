// Gemensamma hjälpfunktioner för TV- och mobilsidan
const PEER_PREFIX = 'nyarsquiz-v1-';
const TEAM_COLORS = ['#ff4d6d', '#3fa7ff', '#ffd23f', '#5ee08a'];
// En färg per deltagare (person eller lag vid en gemensam skärm)
const PLAYER_COLORS = ['#ff4d6d', '#3fa7ff', '#ffd23f', '#5ee08a', '#c77dff', '#ff9f1c', '#2ec4b6', '#ff70a6',
  '#9bf6ff', '#caffbf', '#ffc6ff', '#fdffb6', '#e76f51', '#8ecae6', '#b5e48c', '#f4a261'];
const OPT_COLORS = ['#e63950', '#2f7de1', '#d99a0b', '#2fae5f'];
const OPT_SHAPES = ['▲', '◆', '●', '■'];
const TYPE_LABEL = { choice: 'Flerval', text: 'Fritext', map: 'Kartnål', date: 'Datum', number: 'Gissa siffran', order: 'Rätt ordning', words: 'Ordjakt', board: 'Whiteboard', pick: 'Välj de största' };
const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
const CLOSEST_TYPES = ['map', 'date', 'number', 'order', 'words', 'pick'];   // typer där "närmast vinner"
const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTR = '© OpenStreetMap';

// Kartstilar för kartnålsfrågor. Alla utom 'labels' saknar text (namn på länder, städer, hav).
//   borders   – ljusgrå karta med landsgränser och kustlinjer, inga namn (standard, Esri)
//   dark      – mörkgrå karta med landsgränser, inga namn (Esri)
//   carto / carto-dark – CARTO:s färgkarta / mörka karta utan namn; kräver cartoKey
//   relief    – terrängkarta: berg, öknar, skog – inga gränser, inga namn (svårast)
//   satellite – satellitbild, inga gränser, inga namn
//   labels    – vanlig karta med alla namn (används på TV:n vid svaret)
// Upphovsrätten kräver att källan står i kartans hörn; den raden är det enda med text.
const MAP_STYLES = {
  borders:   { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', attr: 'Esri, HERE, Garmin, © OpenStreetMap', max: 16 },
  dark:      { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', attr: 'Esri, HERE, Garmin, © OpenStreetMap', max: 16 },
  // CARTO kräver en gratis nyckel (carto.com/basemaps/apikey) – ange den som cartoKey i questions.js
  carto:     { url: 'https://basemaps.cartocdn.com/rastertiles/voyager_nolabels/{z}/{x}/{y}.png?key={key}', attr: '© OpenStreetMap © CARTO', sub: 'abcd', max: 19, carto: true },
  'carto-dark': { url: 'https://basemaps.cartocdn.com/rastertiles/dark_nolabels/{z}/{x}/{y}.png?key={key}', attr: '© OpenStreetMap © CARTO', sub: 'abcd', max: 19, carto: true },
  relief:    { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Physical_Map/MapServer/tile/{z}/{y}/{x}', attr: 'Esri, US NPS', max: 8 },
  satellite: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', attr: 'Esri, Maxar, Earthstar', max: 18 },
  labels:    { url: OSM_URL, attr: OSM_ATTR, max: 19 }
};
// Svenska namn som kan skrivas i questions.js och i frågeskissens "Kartläge"
const MAP_ALIASES = { karta: 'borders', gränser: 'borders', grans: 'borders', mörk: 'dark', terräng: 'relief', natur: 'relief', satellit: 'satellite', namn: 'labels', vanlig: 'labels' };
function mapStyleName(s) { s = String(s || '').toLowerCase(); s = MAP_ALIASES[s] || s; return MAP_STYLES[s] ? s : 'borders'; }
function mapLayer(style, cartoKey, extra) {
  let m = MAP_STYLES[mapStyleName(style)];
  if (m.carto && !cartoKey) m = MAP_STYLES.borders;   // ingen nyckel → Esri i stället
  return L.tileLayer(m.url, Object.assign({ attribution: m.attr, subdomains: m.sub || 'abc', key: cartoKey || '', maxNativeZoom: m.max, maxZoom: Math.max(m.max, 12) + 4 }, extra || {}));
}

function $(s) { return document.querySelector(s); }

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function norm(s) {
  return String(s || '').toLowerCase()
    .replace(/[.,!?;:'"()\-]/g, ' ').replace(/\s+/g, ' ').trim();
}

function lev(a, b) {
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

// Godkänner små stavfel: 1 fel för ord ≥5 tecken, 2 fel för ≥9 tecken
function textMatch(value, q) {
  const x = norm(value);
  if (!x) return false;
  return [q.answer].concat(q.accept || []).map(norm).some(c => {
    if (c === x) return true;
    const tol = c.length >= 9 ? 2 : c.length >= 5 ? 1 : 0;
    return lev(c, x) <= tol;
  });
}

function haversine(a, b) {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function fmtKm(km) {
  if (km == null) return '';
  if (km < 1) return Math.round(km * 1000) + ' m';
  if (km < 10) return km.toFixed(1).replace('.', ',') + ' km';
  return Math.round(km).toLocaleString('sv-SE') + ' km';
}

// ---------- Datum ----------
// precision: 'day' (ÅÅÅÅ-MM-DD), 'month' (ÅÅÅÅ-MM) eller 'year' (årtal, negativt = f.Kr.)
function datePrecision(q) { return q.precision === 'month' || q.precision === 'year' ? q.precision : 'day'; }

// Läser ett årtal: 1938, -500, '500 f.Kr.', '1066 e.Kr.'
function parseYear(v) {
  if (typeof v === 'number') return Number.isInteger(v) && v !== 0 ? v : null;
  const s = String(v || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const m = s.match(/^(-?\d{1,5})\s*(f\.?\s*kr\.?|e\.?\s*kr\.?|bc|ad)?$/);
  if (!m) return null;
  let y = parseInt(m[1], 10);
  if (m[2] && /^(f|bc)/.test(m[2])) y = -Math.abs(y);
  return y === 0 ? null : y;
}

// Gör om ett datumsvar till ett heltal i frågans enhet (dagar, månader eller år)
function dateUnits(q, v) {
  const p = datePrecision(q);
  if (p === 'year') {
    const y = parseYear(v);
    return y === null ? null : (y < 0 ? y + 1 : y);           // inget år 0: 1 f.Kr. → 0
  }
  const s = String(v || '');
  if (p === 'month') {
    const m = s.match(/^(-?\d{1,5})-(\d{1,2})/);
    if (!m) return null;
    const mo = +m[2];
    return mo >= 1 && mo <= 12 ? (+m[1]) * 12 + mo - 1 : null;
  }
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(t);
  if (d.getUTCMonth() !== +m[2] - 1) return null;               // t.ex. 31 februari
  return Math.round(t / 864e5);
}

function dateMaxDiff(q) {
  if (q.maxDiff > 0) return q.maxDiff;
  return { day: 365, month: 24, year: 50 }[datePrecision(q)];
}

function fmtYear(y) { return y < 0 ? (-y) + ' f.Kr.' : String(y); }

function fmtDate(q, v) {
  const p = datePrecision(q);
  if (p === 'year') { const y = parseYear(v); return y === null ? String(v) : fmtYear(y); }
  const m = String(v || '').match(/^(-?\d{1,5})-(\d{1,2})(?:-(\d{1,2}))?/);
  if (!m) return String(v || '');
  const y = fmtYear(+m[1]), mo = MONTHS[+m[2] - 1] || '';
  return p === 'month' ? `${mo} ${y}` : `${+m[3]} ${mo} ${y}`;
}

function fmtDateDiff(q, d) {
  const p = datePrecision(q);
  if (d === 0) return 'exakt rätt';
  if (p === 'year') return d + (d === 1 ? ' år' : ' år') + ' fel';
  if (p === 'month') return d + (d === 1 ? ' månad' : ' månader') + ' fel';
  return d + (d === 1 ? ' dag' : ' dagar') + ' fel';
}

// ---------- Gissa siffran ----------
// answer kan vara ett tal (5) eller flera tal ([5, 1], t.ex. ett matchresultat)
function numAnswers(q) { return Array.isArray(q.answer) ? q.answer : [q.answer]; }

function parseNum(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const s = String(v == null ? '' : v).replace(/[\s\u00a0]/g, '').replace(',', '.').replace('−', '-');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return parseFloat(s);
}

// Gränsen för 0 poäng för fält nr i: maxDiff som tal, '50%' eller lista per fält
function numLimit(q, i) {
  const ans = numAnswers(q)[i];
  let m = Array.isArray(q.maxDiff) ? q.maxDiff[i] : q.maxDiff;
  if (m == null || m === '') m = '50%';
  if (typeof m === 'string' && m.trim().endsWith('%')) {
    const pct = parseFloat(m) / 100;
    return Math.max(Math.abs(ans) * pct, q.step || 1);
  }
  m = parseNum(m);
  return m > 0 ? m : 1;
}

function fmtNum(n) {
  if (n == null || !isFinite(n)) return '';
  return Number(n).toLocaleString('sv-SE', { maximumFractionDigits: 6 });
}

// Matchresultat visas som 5–1, ett enda tal som "5 mål"
function fmtNumValue(q, v) {
  const arr = Array.isArray(v) ? v : [v];
  const s = arr.map(x => x == null ? '–' : fmtNum(x)).join(arr.length === 2 ? '–' : ' / ');
  return q.unit ? s + ' ' + q.unit : s;
}

// ---------- Rätt ordning ----------
function orderItems(q) { return (q.items || []).map(x => typeof x === 'string' ? { text: x } : x); }

// ---------- Välj de största (pick) ----------
// items: [{ text, value }] – värdet (t.ex. intäkter) visas först i facit. pick = hur många man väljer.
function pickItems(q) { return (q.items || []).map(x => typeof x === 'string' ? { text: x, value: 0 } : x); }
function pickN(q) { return q.pick || 3; }
// Visningsordning på TV och mobil: bokstavsordning, så att listan inte avslöjar något
function pickOrder(q) { const it = pickItems(q); return it.map((_, i) => i).sort((a, b) => it[a].text.localeCompare(it[b].text, 'sv')); }
function pickBest(q) { return pickItems(q).map(x => x.value).sort((a, b) => b - a).slice(0, pickN(q)).reduce((s, x) => s + x, 0); }
function fmtPickValue(q, v) { return fmtNum(Math.round(v)) + (q.unit ? ' ' + q.unit : ''); }

// ---------- Gemensamt ----------
function fmtValue(q, v) {
  if (v == null) return '';
  if (q.type === 'choice') return q.options[v];
  if (q.type === 'text') return v;
  if (q.type === 'date') return fmtDate(q, v);
  if (q.type === 'number') return fmtNumValue(q, v);
  if (q.type === 'order') { const it = orderItems(q); return v.map(i => (it[i] || {}).text).join(' → '); }
  if (q.type === 'pick') { const it = pickItems(q); return v.map(i => (it[i] || {}).text).join(', '); }
  return '';
}

// Ett heltal i datumenhet tillbaka till text (för tidslinjens ändar)
function unitsLabel(q, x) {
  const p = datePrecision(q);
  if (p === 'year') return fmtYear(x <= 0 ? x - 1 : x);
  if (p === 'month') { const y = Math.floor(x / 12), m = ((x % 12) + 12) % 12; return MONTHS[m].slice(0, 3) + ' ' + fmtYear(y); }
  const d = new Date(x * 864e5);
  return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()].slice(0, 3) + ' ' + d.getUTCFullYear();
}

// ---------- Ordjakt ----------
// Bokstäverna som får användas (gemener, bara bokstäver)
function wordLetters(q) { return String(q.letters || '').toLowerCase().replace(/[^a-zåäöüéæø]/g, '').split(''); }
function normWord(w) { return String(w || '').toLowerCase().trim().replace(/[\s\-]/g, ''); }
// Går ordet att bilda av bokstäverna? (varje bokstav högst så många gånger som den finns)
function wordFits(letters, w) {
  const left = {};
  letters.forEach(c => { left[c] = (left[c] || 0) + 1; });
  for (const c of w) { if (!left[c]) return false; left[c]--; }
  return w.length > 0;
}
function wordMin(q) { return q.minLength > 0 ? q.minLength : 3; }
// Grundpoäng: kortaste godkända ordet ger 100, sedan +100 per bokstav
function wordBase(q, w) { return (w.length - wordMin(q) + 1) * 100; }

// ---------- Whiteboard ----------
// Gästerna skriver på en egen whiteboard, värden rättar på TV:n.
// parts: [{ q: 'fråga', a: 'svar' }, …] – eller bara answer för en enda fråga
function boardParts(q) {
  if (Array.isArray(q.parts) && q.parts.length) return q.parts.map(p => typeof p === 'string' ? { q: p, a: '' } : p);
  return [{ q: '', a: q.answer || '' }];
}
// Antal rättbara svar: en del med n: 4 (t.ex. fyra artister) räknas som fyra
function boardItems(q) { return boardParts(q).reduce((s, p) => s + (p.n > 1 ? p.n : 1), 0); }
// En whiteboardfråga är värd 1000 p (eller points), lika delat på alla rättbara svar
function boardEach(q) { return q.pointsEach > 0 ? q.pointsEach : Math.round((q.points || 1000) / boardItems(q)); }

// Frågenummer: frågor med samma tema (följer på varandra) blir 1a, 1b, 1c …
// Frågor utan tema får ett eget nummer.
function questionNumbers(qs) {
  const out = []; let n = 0, prev = null, k = 0;
  qs.forEach((q, i) => {
    const t = q.tema || null;
    if (t === null || t !== prev) { n++; k = 0; } else k++;
    out.push({ n, k, tema: t });
    prev = t;
  });
  return out.map((o, i) => {
    const size = out.filter(x => x.n === o.n).length;
    return size > 1 ? o.n + 'abcdefghijklmnopqrstuvwxyz'[o.k] : String(o.n);
  });
}
