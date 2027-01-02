// Quiz-editor: skapa och ändra quiz med samma frågetyper som TV-sidan.
// Quizen sparas som quizzes/<namn>.json i GitHub-repot och spelas med host.html?quiz=<namn>.
(() => {
  const R = { owner: 'jojjen-katedral', repo: 'quiz', branch: 'main' };
  const LS = { work: 'quizEditor:work', token: 'quizEditor:token', preview: 'quizEditor:preview' };
  const DEFAULTS = {
    scoring: { rankPoints: 500, closePoints: 500, choiceGrace: 5, choiceMin: 500 },
    showTop: 0, mapStyle: 'carto', revealStyle: 'labels', cartoKey: 'cb1_5vk6_1_446233c8ab8c6a5fa739bf1c'
  };
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = o => JSON.parse(JSON.stringify(o));
  const LET = 'ABCDEFGHIJ';

  // ---------- Frågetyper ----------
  const TYPES = {
    choice: { icon: '🔘', label: 'Flerval', desc: '2–4 alternativ, gärna med bilder', make: () => ({ type: 'choice', text: '', options: ['', '', '', ''], answer: 0, time: 20 }) },
    text: { icon: '✍️', label: 'Fritext', desc: 'Skrivs på mobilen (rättas automatiskt) eller på whiteboard', make: () => ({ type: 'text', text: '', answer: '', accept: [], time: 30 }) },
    map: { icon: '📍', label: 'Kartnål', desc: 'Sätt en nål på kartan – närmast vinner', make: () => ({ type: 'map', text: 'Var är bilden tagen?', target: { lat: 59.3293, lng: 18.0686, name: '' }, maxKm: 1500, time: 30 }) },
    date: { icon: '📅', label: 'Datum', desc: 'Dag, månad eller årtal – närmast vinner', make: () => ({ type: 'date', text: '', answer: '', precision: 'day', time: 30 }) },
    number: { icon: '🔢', label: 'Siffror', desc: 'Gissa siffran, matchresultat eller talföljder', make: () => ({ type: 'number', text: '', answer: 0, unit: '', maxDiff: '50%', time: 30 }) },
    order: { icon: '↕️', label: 'Rätt ordning', desc: 'Dra i ordning på mobilen', make: () => ({ type: 'order', text: 'Sätt i rätt ordning!', items: ['', '', ''], ends: ['Tidigast', 'Senast'], time: 40 }) },
    words: { icon: '🔤', label: 'Ordjakt', desc: 'Bilda ord av bokstäverna i ett ord', make: () => ({ type: 'words', text: 'Bilda det längsta ordet du kan av bokstäverna!', letters: '', words: [], mode: 'longest', time: 90 }) },
    pick: { icon: '📊', label: 'Välj de största', desc: 'Välj de tre största – störst summa vinner', make: () => ({ type: 'pick', text: '', items: [{ text: '', value: 0 }, { text: '', value: 0 }, { text: '', value: 0 }, { text: '', value: 0 }], pick: 3, unit: '', time: 60 }) },
    board: { icon: '🖊️', label: 'Whiteboard med delfrågor', desc: 'Flera delsvar a, b, c som du rättar för hand', make: () => ({ type: 'board', text: '', parts: [{ q: '', a: '' }, { q: '', a: '' }], time: 60 }) }
  };
  const typeLabel = q => q.type === 'board' && !q.parts ? 'Fritext (whiteboard)' : q.type === 'text' ? 'Fritext (mobil)' : (TYPES[q.type] || { label: q.type }).label;
  const typeIcon = q => (TYPES[q.type] || { icon: '❓' }).icon;

  // ---------- Tillstånd ----------
  let Q = null, slug = '', sha = null, cur = 0, dirty = false, src = '';
  const imgs = new Map();
  function newQuiz() { return Object.assign({ title: 'Nytt quiz' }, clone(DEFAULTS), { questions: [TYPES.choice.make()] }); }
  function saveWork() { try { localStorage.setItem(LS.work, JSON.stringify({ Q, slug, sha, cur, src, dirty })); } catch (e) { } }
  function setDirty(v = true) { dirty = v; $('#dirty').textContent = dirty ? '● ej sparat på GitHub' : (slug ? '✓ sparat' : ''); saveWork(); }
  function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : ''); clearTimeout(t._t); t._t = setTimeout(() => t.className = 'toast', err ? 6000 : 2500); }
  const slugify = s => String(s || 'quiz').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'quiz';

  // ---------- Sökvägar i frågeobjektet ----------
  const getP = (o, p) => p.split('.').reduce((a, k) => a == null ? a : a[k], o);
  function setP(o, p, v) {
    const ks = p.split('.'); let a = o;
    for (let i = 0; i < ks.length - 1; i++) { if (a[ks[i]] == null) a[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {}; a = a[ks[i]]; }
    const k = ks[ks.length - 1];
    if (v === undefined) { if (Array.isArray(a)) a[k] = ''; else delete a[k]; } else a[k] = v;
  }
  const splitList = s => String(s).split(/[,\n]/).map(x => x.trim()).filter(Boolean);
  function parse(kind, el) {
    const v = el.type === 'checkbox' ? el.checked : el.value;
    switch (kind) {
      case 'num': return v === '' ? undefined : Number(String(v).replace(',', '.'));
      case 'numopt': return v === '' ? undefined : Number(String(v).replace(',', '.'));
      case 'opt': return String(v).trim() === '' ? undefined : v;
      case 'csv': return splitList(v);
      case 'csvopt': { const a = splitList(v); return a.length ? a : undefined; }
      case 'bool': return v ? true : undefined;
      case 'maxdiff': { const t = String(v).trim(); return t === '' ? undefined : /%$/.test(t) ? t : Number(t.replace(',', '.')); }
      case 'year': { const t = String(v).trim(); return /^-?\d+$/.test(t) ? Number(t) : t; }
      default: return v;
    }
  }

  // ---------- Kontroll av frågor ----------
  function problems(q) {
    const p = [];
    if (!String(q.text || '').trim()) p.push('Frågetexten saknas');
    if (!(q.time > 0)) p.push('Svarstiden saknas');
    if (q.type === 'choice') {
      const n = (q.images || q.options || []).length;
      if (n < 2) p.push('Minst två alternativ behövs');
      if (!q.images && (q.options || []).some(o => !String(o).trim())) p.push('Något alternativ är tomt');
      if (q.images && q.images.some(o => !String(o).trim())) p.push('Någon bild saknar filnamn');
      if (!(q.answer >= 0 && q.answer < n)) p.push('Välj rätt svar');
    }
    if (q.type === 'text' && !String(q.answer || '').trim()) p.push('Rätt svar saknas');
    if (q.type === 'map') { const t = q.target || {}; if (!isFinite(t.lat) || !isFinite(t.lng)) p.push('Sätt en nål på kartan'); if (!String(t.name || '').trim()) p.push('Platsens namn saknas (visas i facit)'); }
    if (q.type === 'date' && (q.answer === '' || q.answer == null)) p.push('Rätt datum saknas');
    if (q.type === 'number') { const a = [].concat(q.answer); if (a.some(x => !isFinite(x))) p.push('Något rätt tal saknas'); }
    if (q.type === 'order' && (q.items || []).filter(i => String(i.text || i).trim()).length < 3) p.push('Minst tre saker att ordna');
    if (q.type === 'words') { if (!String(q.letters || '').trim()) p.push('Ordet med bokstäverna saknas'); if (!(q.words || []).length) p.push('Listan med godkända ord är tom'); }
    if (q.type === 'pick') { const it = q.items || []; if (it.length <= (q.pick || 3)) p.push('Fler alternativ än antalet som ska väljas behövs'); if (it.some(x => !String(x.text || '').trim())) p.push('Något alternativ saknar namn'); }
    if (q.type === 'board') {
      if (q.parts) { if (!q.parts.length) p.push('Minst en delfråga'); if (q.parts.some(x => !String(x.a || '').trim())) p.push('Något facit saknas'); }
      else if (!String(q.answer || '').trim()) p.push('Facit saknas');
    }
    return p;
  }

  // ---------- Listan ----------
  function renderList() {
    const L = $('#list'); let prev = null, html = '';
    Q.questions.forEach((q, i) => {
      if ((q.tema || '') !== prev) { if (q.tema) html += `<li class="tema">${esc(q.tema)}</li>`; prev = q.tema || ''; }
      const pr = problems(q);
      html += `<li data-i="${i}" draggable="true" class="${i === cur ? 'on' : ''}"><span class="n">${i + 1}</span>
        <span class="t"><b>${esc(q.text || '(ingen text)')}</b><small>${typeIcon(q)} ${esc(typeLabel(q))} · ${q.time || '?'} s${q.double ? ' · ×2' : ''}</small></span>
        <span class="warn" title="${esc(pr.join('\n'))}">${pr.length ? '⚠' : ''}</span></li>`;
    });
    L.innerHTML = html || '<li class="tema">Inga frågor än</li>';
    $('#count').textContent = `(${Q.questions.length})`;
    let from = null;
    L.querySelectorAll('li[data-i]').forEach(li => {
      li.onclick = () => { cur = +li.dataset.i; renderAll(); };
      li.ondragstart = e => { from = +li.dataset.i; li.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; };
      li.ondragend = () => li.classList.remove('drag');
      li.ondragover = e => { e.preventDefault(); li.classList.add('over'); };
      li.ondragleave = () => li.classList.remove('over');
      li.ondrop = e => { e.preventDefault(); li.classList.remove('over'); const to = +li.dataset.i; if (from === null || from === to) return; move(from, to); };
    });
  }
  function move(from, to) {
    const [q] = Q.questions.splice(from, 1); Q.questions.splice(to, 0, q); cur = to; setDirty(); renderAll();
  }

  // ---------- Formulär ----------
  const F = (label, path, kind = 'str', o = {}) => {
    const q = Q.questions[cur]; let v = getP(q, path);
    if (kind === 'csv' || kind === 'csvopt') v = (v || []).join(', ');
    const attr = `data-b="${path}" data-k="${kind}" ${o.list ? `list="${o.list}"` : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}`;
    let input;
    if (o.area) input = `<textarea ${attr} rows="${o.rows || 3}">${esc(v == null ? '' : v)}</textarea>`;
    else if (o.sel) input = `<select ${attr}>${o.sel.map(([val, t]) => `<option value="${esc(val)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    else if (kind === 'bool') input = `<label class="row"><input type="checkbox" ${attr} ${v ? 'checked' : ''}> ${esc(o.cb || '')}</label>`;
    else input = `<input type="${o.type || (kind.startsWith('num') ? 'number' : 'text')}" ${o.step ? `step="${o.step}"` : ''} ${attr} value="${esc(v == null ? '' : v)}">`;
    return `<label class="field"><span>${label}</span>${input}${o.help ? `<small>${o.help}</small>` : ''}</label>`;
  };
  const imgField = (path, label = 'Bild på TV:n') => {
    const v = getP(Q.questions[cur], path) || '';
    const th = v && imgs.get(v.split('/').pop().replace(/\.[^.]+$/, '').toLowerCase());
    return F(label, path, 'opt', { list: 'imglist', ph: 'bilder/filnamn.jpg', help: `Filen läses från bildmappen som väljs i lobbyn – bilderna publiceras inte.${th ? `<br><img class="thumb" src="${th}">` : v && imgs.size ? ' <b>Hittades inte i vald mapp.</b>' : ''}` });
  };

  function renderForm() {
    const el = $('#form'), q = Q.questions[cur];
    if (map) { map.remove(); map = null; }
    if (!q) { el.innerHTML = '<p class="empty">Lägg till en fråga med <b>＋ Ny fråga</b>.</p>'; return; }
    const pr = problems(q), temas = [...new Set(Q.questions.map(x => x.tema).filter(Boolean))];
    const isFree = q.type === 'text' || (q.type === 'board' && !q.parts);
    el.innerHTML = `
      <div class="qhead"><h2>Fråga ${cur + 1}</h2><span class="typebadge">${typeIcon(q)} ${esc(typeLabel(q))}</span><span class="sp"></span>
        <button data-act="up" title="Flytta upp">↑</button><button data-act="down" title="Flytta ned">↓</button>
        <button data-act="dup">⧉ Kopiera</button><button data-act="preview">▶ Visa på TV:n</button><button data-act="del" class="danger">🗑 Ta bort</button></div>
      ${pr.length ? `<div class="warnbox">Att fixa:<ul>${pr.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
      ${isFree ? `<div class="card"><h3>Var skrivs svaret?</h3><div class="seg">
          <button data-free="text" class="${q.type === 'text' ? 'on' : ''}">📱 På mobilen</button><button data-free="board" class="${q.type === 'board' ? 'on' : ''}">🖊️ På whiteboard</button></div>
          <p class="help">${q.type === 'text' ? 'Svaret rättas automatiskt (små stavfel godkänns). Vid facit kan du klicka på ett svar för att ändra rätt/fel.' : 'Lagen skriver på sina whiteboards, mobilen visar bara frågan. Du rättar med ✓/✗ vid facit.'}</p></div>` : ''}
      <div class="card"><h3>Frågan</h3>
        ${F('Frågetext', 'text', 'str', { area: true, rows: 2 })}
        <div class="grid">
          ${F('Tema', 'tema', 'opt', { list: 'temalist', ph: 't.ex. OS i Cortina', help: 'Ställningen visas när ett tema tar slut.' })}
          ${F('Svarstid (sekunder)', 'time', 'num')}
          ${q.type === 'board' || q.type === 'text' || q.type === 'choice' ? F('Poäng', 'points', 'numopt', { ph: '1000' }) : ''}
        </div>
        ${F('', 'double', 'bool', { cb: 'Dubbla poäng (visas som "Dubbla poäng!" på TV:n)' })}
        ${imgField('image')}
        <datalist id="temalist">${temas.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
      </div>
      <div class="card"><h3>${esc(typeLabel(q))}</h3>${typeForm(q)}</div>
      <details class="adv card"><summary>Avancerat – frågan som JSON (YouTube-klipp, tabell, extra karta m.m.)</summary>
        <p class="help">Här syns allt, även fält som saknar egna rutor ovan (t.ex. <code>clips</code>, <code>sequence</code>, <code>groups</code>, <code>table</code>, <code>showMap</code>). Se instruktionerna överst i questions.js.</p>
        <textarea id="json">${esc(JSON.stringify(q, null, 2))}</textarea>
        <div class="row"><button id="applyjson">Använd JSON</button><span id="jsonerr" class="muted"></span></div></details>`;
    bindForm(el);
    if (q.type === 'map') drawPickMap(q);
  }

  function rowsEditor(path, items, rowFn, addLabel, opts = {}) {
    return `<div class="rows">${items.map((it, i) => `<div class="row ${opts.right && opts.right(i) ? 'right' : ''}">${rowFn(it, i)}
      ${items.length > (opts.min || 1) ? `<button class="icon" data-rm="${path}.${i}" title="Ta bort">✕</button>` : ''}
      ${opts.reorder && i > 0 ? `<button class="icon" data-swap="${path}.${i}" title="Flytta upp">↑</button>` : ''}</div>`).join('')}</div>
      ${!opts.max || items.length < opts.max ? `<button class="small" data-add="${path}">＋ ${addLabel}</button>` : ''}`;
  }
  const inp = (path, v, kind = 'str', ph = '', cls = 'grow', type = 'text') =>
    `<input type="${type}" class="${cls}" data-b="${path}" data-k="${kind}" value="${esc(v == null ? '' : v)}" placeholder="${esc(ph)}">`;

  function typeForm(q) {
    switch (q.type) {
      case 'choice': {
        const useImg = !!q.images, n = (q.images || q.options || []).length;
        const opt = q.options || [];
        return `${F('', '_img', 'x', {})}`.replace(/<label class="field"><span><\/span>.*<\/label>/, '') +
          `<label class="row"><input type="checkbox" id="useimg" ${useImg ? 'checked' : ''}> Alternativen är bilder (visas märkta A–D på TV:n)</label>
          <p class="help">Markera rätt svar med rundknappen.${useImg ? ' Namnen är valfria – utelämna dem om de avslöjar svaret.' : ''}</p>
          ${rowsEditor(useImg ? 'images' : 'options', Array.from({ length: n }), (_, i) => `<span class="lbl">${LET[i]}</span>
            <label class="ok"><input type="radio" name="ans" data-ans="${i}" ${q.answer === i ? 'checked' : ''}> rätt</label>
            ${useImg ? inp(`images.${i}`, q.images[i], 'str', 'bilder/bild.jpg', 'grow').replace('<input', '<input list="imglist"') : ''}
            ${inp(`options.${i}`, opt[i], useImg ? 'opt' : 'str', useImg ? 'namn (valfritt)' : `Alternativ ${LET[i]}`)}`, 'alternativ', { min: 2, max: 4, right: i => q.answer === i })}
          ${useImg ? `<div class="thumbs">${(q.images || []).map((f, i) => { const t = f && imgs.get(f.split('/').pop().replace(/\.[^.]+$/, '').toLowerCase()); return t ? `<span>${LET[i]} <img class="thumb" src="${t}"></span>` : ''; }).join('')}</div>` : ''}`;
      }
      case 'text': return `${F('Rätt svar', 'answer')}${F('Godkänn också', 'accept', 'csv', { ph: 'varianter, separerade med komma', help: 'Små stavfel godkänns automatiskt ändå.' })}`;
      case 'board':
        if (!q.parts) return `${F('Facit (visas vid svaret)', 'answer', 'str', { area: true, rows: 2 })}
          <p class="help">Vill du ha flera delsvar (a, b, c)? <button class="link" id="toparts">Gör om till delfrågor</button></p>`;
        return `<p class="help">Varje delfråga rättas för sig och får en bokstav a, b, c … Poängen delas lika. "Antal" = hur många svar delen räknas som (t.ex. 2 för "vilka två artister?").</p>
          ${rowsEditor('parts', q.parts, (p, i) => `<span class="lbl">${'abcdefghij'[i]}</span>${inp(`parts.${i}.q`, p.q, 'str', 'Delfråga')}${inp(`parts.${i}.a`, p.a, 'str', 'Facit')}
            ${inp(`parts.${i}.n`, p.n, 'numopt', 'antal', 'num', 'number')}`, 'delfråga')}`;
      case 'map': {
        const t = q.target || {};
        return `<p class="help">Klicka på kartan (eller dra nålen) där rätt svar ligger, eller sök efter en plats.</p>
          <div class="row"><input id="geoq" class="grow" placeholder="Sök plats, t.ex. Eiffeltornet"><button id="geogo">Sök</button></div>
          <div id="pickmap"></div>
          <div class="grid">${F('Platsens namn (visas i facit)', 'target.name')}${F('Latitud', 'target.lat', 'num', { step: 'any' })}${F('Longitud', 'target.lng', 'num', { step: 'any' })}
            ${F('Maxavstånd (km)', 'maxKm', 'num', { help: 'Här blir närhetspoängen noll.' })}
            ${F('Karta på TV:n vid facit', 'revealStyle', 'opt', { sel: [['', 'Quizets standard'], ['labels', 'Med namn'], ['carto', 'Färg, utan namn'], ['borders', 'Ljus med gränser'], ['satellite', 'Satellit']] })}</div>
          <p class="help">${t.lat != null ? `Nålen: ${(+t.lat).toFixed(4)}, ${(+t.lng).toFixed(4)}` : ''}</p>`;
      }
      case 'date': {
        const p = q.precision || 'day', type = p === 'day' ? 'date' : p === 'month' ? 'month' : 'text';
        return `<div class="grid">${F('Precision', 'precision', 'str', { sel: [['day', 'Dag (datumhjul)'], ['month', 'Månad + år'], ['year', 'Årtal']] })}
          ${F('Rätt svar', 'answer', p === 'year' ? 'year' : 'str', { type, ph: p === 'year' ? '1938 eller 500 f.Kr.' : '' })}
          ${F(`Maxavvikelse (${p === 'day' ? 'dagar' : p === 'month' ? 'månader' : 'år'})`, 'maxDiff', 'numopt', { ph: p === 'day' ? '365' : p === 'month' ? '24' : '50' })}
          ${p !== 'year' ? F('Tidigast', 'min', 'opt', { type }) + F('Senast', 'max', 'opt', { type }) : F('', 'bc', 'bool', { cb: 'Visa knappen f.Kr.' })}</div>`;
      }
      case 'number': {
        const multi = Array.isArray(q.answer);
        return `<label class="row"><input type="checkbox" id="multinum" ${multi ? 'checked' : ''}> Flera tal (t.ex. talföljder eller ett matchresultat)</label>
          ${multi ? `<p class="help">Varje rad får en bokstav a, b, c. Talföljder: skriv följden med <b>?</b> där svaret ska in, t.ex. "1, 1, 2, 3, 5, ?". Förklaringen visas vid facit.</p>
            ${rowsEditor('answer', q.answer, (a, i) => `<span class="lbl">${'abcdefghij'[i]}</span>${inp(`labels.${i}`, (q.labels || [])[i], 'str', 'Etikett / talföljd')}
              ${inp(`answer.${i}`, a, 'num', 'svar', 'num', 'number')}${inp(`explain.${i}`, (q.explain || [])[i], 'opt', 'förklaring (valfritt)')}`, 'tal')}
            ${F('Maxavvikelse', 'maxDiff', 'maxdiff', { ph: '0 = bara exakt rätt', help: 'Lämna tomt eller 0 för att bara räkna exakt rätt svar.' })}`
            : `<div class="grid">${F('Rätt svar', 'answer', 'num', { step: 'any' })}${F('Enhet', 'unit', 'opt', { ph: 't.ex. meter' })}
              ${F('Maxavvikelse', 'maxDiff', 'maxdiff', { ph: '50%', help: 'Tal i samma enhet, eller procent, t.ex. 50%.' })}</div>`}`;
      }
      case 'order':
        return `<p class="help">Skriv sakerna i <b>rätt ordning</b> uppifrån – appen blandar dem på mobilen. "Info" visas vid facit.</p>
          ${rowsEditor('items', q.items, (it, i) => `<span class="lbl">${i + 1}</span>${inp(`items.${i}${typeof it === 'object' ? '.text' : ''}`, typeof it === 'object' ? it.text : it, 'str', 'Sak att ordna')}
            <input class="num" data-info="${i}" value="${esc(typeof it === 'object' ? it.info || '' : '')}" placeholder="info">`, 'sak', { min: 2, max: 8, reorder: true })}
          <div class="grid">${F('Överst står', 'ends.0')}${F('Nederst står', 'ends.1')}</div>`;
      case 'words':
        return `<div class="grid">${F('Bokstäverna (ett ord)', 'letters', 'str', { ph: 'HORMUZSUNDET' })}
          ${F('Läge', 'mode', 'opt', { sel: [['longest', 'Längsta ordet vinner'], ['', 'Flest ordpoäng vinner']] })}
          ${F('Kortaste ord', 'minLength', 'numopt', { ph: '3' })}</div>
          ${F('Ord som inte räknas', 'banned', 'csvopt', { ph: 't.ex. sund, sundet' })}
          ${F(`Godkända ord (${(q.words || []).length} st)`, 'words', 'csv', { area: true, rows: 6, help: 'Komma eller ny rad mellan orden. Vanligaste först. Claude kan ta fram en ordlista åt dig. Ord som saknas kan godkännas på TV:n vid facit.' })}
          ${F('', 'scramble', 'bool', { cb: 'Blanda bokstäverna i stället för att visa ordet' })}`;
      case 'pick':
        return `<p class="help">Listan visas i bokstavsordning. Lagen väljer de ${q.pick || 3} de tror är störst – största summan vinner. Värdet visas vid facit.</p>
          ${rowsEditor('items', q.items, (it, i) => `<span class="lbl">${i + 1}</span>${inp(`items.${i}.text`, it.text, 'str', 'Namn')}${inp(`items.${i}.value`, it.value, 'num', 'värde', 'num', 'number')}`, 'alternativ', { min: 2 })}
          <div class="grid">${F('Antal att välja', 'pick', 'num')}${F('Enhet', 'unit', 'opt', { ph: 't.ex. mn $' })}${F('"Välj de som …"', 'hint', 'opt', { ph: 'drog in mest' })}</div>`;
      default: return '<p class="help">Den här frågetypen redigeras under Avancerat nedan.</p>';
    }
  }

  function bindForm(el) {
    const q = () => Q.questions[cur];
    el.querySelectorAll('[data-b]').forEach(inpEl => {
      const ev = inpEl.tagName === 'SELECT' || inpEl.type === 'checkbox' || inpEl.type === 'date' || inpEl.type === 'month' ? 'change' : 'input';
      inpEl.addEventListener(ev, () => {
        setP(q(), inpEl.dataset.b, parse(inpEl.dataset.k, inpEl)); setDirty(); renderList(); refreshWarn();
        if (['precision', 'pick', 'letters'].includes(inpEl.dataset.b) || inpEl.dataset.b === 'words') { if (inpEl.dataset.b === 'precision') renderForm(); }
        if (/^target\.(lat|lng)$/.test(inpEl.dataset.b) && marker) { const t = q().target; if (isFinite(t.lat) && isFinite(t.lng)) { marker.setLatLng([t.lat, t.lng]); } }
      });
    });
    el.querySelectorAll('[data-info]').forEach(e => e.addEventListener('input', () => {
      const i = +e.dataset.info, it = q().items[i], t = typeof it === 'object' ? it.text : it;
      q().items[i] = e.value.trim() ? { text: t, info: e.value } : t; setDirty(); if ((typeof it === 'object') !== !!e.value.trim()) renderForm();
    }));
    el.querySelectorAll('[data-ans]').forEach(r => r.onchange = () => { q().answer = +r.dataset.ans; setDirty(); renderAll(); });
    el.querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
      const p = b.dataset.add, arr = getP(q(), p);
      const blank = p === 'parts' ? { q: '', a: '' } : p === 'items' && q().type === 'pick' ? { text: '', value: 0 } : p === 'answer' ? 0 : '';
      arr.push(blank);
      if (q().type === 'choice') { if (q().images && p === 'images' && q().options) q().options.push(''); }
      if (p === 'answer') { q().labels = q().labels || []; q().labels.push(''); }
      setDirty(); renderAll();
    });
    el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => {
      const ks = b.dataset.rm.split('.'), i = +ks.pop(), p = ks.join('.');
      getP(q(), p).splice(i, 1);
      const qq = q();
      if (qq.type === 'choice') { for (const k of ['options', 'images']) if (k !== p && Array.isArray(qq[k]) && qq[k].length > i) qq[k].splice(i, 1); if (qq.answer >= i && qq.answer > 0) qq.answer--; }
      if (qq.type === 'number' && p === 'answer') for (const k of ['labels', 'explain']) if (Array.isArray(qq[k])) qq[k].splice(i, 1);
      setDirty(); renderAll();
    });
    el.querySelectorAll('[data-swap]').forEach(b => b.onclick = () => { const ks = b.dataset.swap.split('.'), i = +ks.pop(), a = getP(q(), ks.join('.')); [a[i - 1], a[i]] = [a[i], a[i - 1]]; setDirty(); renderAll(); });
    el.querySelectorAll('[data-free]').forEach(b => b.onclick = () => {
      const x = q(), to = b.dataset.free; if (x.type === to) return;
      if (to === 'board') { x.type = 'board'; } else { x.type = 'text'; if (x.parts) { x.answer = (x.parts[0] || {}).a || ''; delete x.parts; } x.accept = x.accept || []; }
      setDirty(); renderAll();
    });
    const tp = $('#toparts'); if (tp) tp.onclick = () => { const x = q(); x.parts = [{ q: 'Svar', a: x.answer || '' }]; delete x.answer; delete x.accept; setDirty(); renderAll(); };
    const ui = $('#useimg'); if (ui) ui.onchange = () => {
      const x = q();
      if (ui.checked) { x.images = (x.options || ['', '', '', '']).map(() => ''); if ((x.options || []).every(o => !o)) delete x.options; }
      else { x.options = (x.images || []).map((_, i) => (x.options || [])[i] || ''); delete x.images; }
      setDirty(); renderAll();
    };
    const mn = $('#multinum'); if (mn) mn.onchange = () => {
      const x = q();
      if (mn.checked) { x.answer = [isFinite(x.answer) ? x.answer : 0, 0]; x.labels = ['', '']; x.maxDiff = 0; delete x.unit; }
      else { x.answer = [].concat(x.answer)[0] || 0; delete x.labels; delete x.explain; x.maxDiff = '50%'; }
      setDirty(); renderAll();
    };
    el.querySelectorAll('[data-act]').forEach(b => b.onclick = () => act(b.dataset.act));
    const aj = $('#applyjson'); if (aj) aj.onclick = () => {
      try { const o = JSON.parse($('#json').value); if (!o.type) throw new Error('fältet "type" saknas'); Q.questions[cur] = o; setDirty(); renderAll(); toast('JSON använd'); }
      catch (e) { $('#jsonerr').textContent = 'Fel i JSON: ' + e.message; }
    };
  }
  function refreshWarn() {
    const pr = problems(Q.questions[cur]), box = $('#form .warnbox');
    if (!pr.length) { if (box) box.remove(); return; }
    const html = `Att fixa:<ul>${pr.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
    if (box) box.innerHTML = html; else $('#form .qhead').insertAdjacentHTML('afterend', `<div class="warnbox">${html}</div>`);
    const j = $('#json'); if (j && document.activeElement !== j) j.value = JSON.stringify(Q.questions[cur], null, 2);
  }

  // ---------- Karta för kartnål ----------
  let map = null, marker = null;
  function drawPickMap(q) {
    q.target = q.target || { lat: 59.33, lng: 18.07, name: '' };
    map = L.map('pickmap', { worldCopyJump: true }).setView([q.target.lat, q.target.lng], 5);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', { attribution: '© OpenStreetMap © CARTO', subdomains: 'abcd', maxZoom: 19 }).addTo(map);
    marker = L.marker([q.target.lat, q.target.lng], { draggable: true }).addTo(map);
    const put = ll => {
      const x = Q.questions[cur]; x.target.lat = +ll.lat.toFixed(5); x.target.lng = +L.Util.wrapNum(ll.lng, [-180, 180], true).toFixed(5);
      marker.setLatLng([x.target.lat, x.target.lng]);
      const a = document.querySelector('[data-b="target.lat"]'), b = document.querySelector('[data-b="target.lng"]');
      if (a) a.value = x.target.lat; if (b) b.value = x.target.lng; setDirty(); renderList(); refreshWarn();
    };
    map.on('click', e => put(e.latlng)); marker.on('dragend', () => put(marker.getLatLng()));
    const go = async () => {
      const s = $('#geoq').value.trim(); if (!s) return;
      try {
        const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=sv&q=' + encodeURIComponent(s));
        const a = await r.json(); if (!a.length) return toast('Hittade ingen plats', true);
        const ll = { lat: +a[0].lat, lng: +a[0].lon }; map.setView(ll, 12); put(ll);
        const x = Q.questions[cur]; if (!x.target.name) { x.target.name = a[0].display_name.split(',').slice(0, 2).join(','); renderForm(); }
      } catch (e) { toast('Sökningen fungerade inte: ' + e.message, true); }
    };
    $('#geogo').onclick = go; $('#geoq').onkeydown = e => { if (e.key === 'Enter') go(); };
    setTimeout(() => map && map.invalidateSize(), 50);
  }

  // ---------- Åtgärder ----------
  function act(a) {
    const n = Q.questions.length;
    if (a === 'up' && cur > 0) move(cur, cur - 1);
    if (a === 'down' && cur < n - 1) move(cur, cur + 1);
    if (a === 'dup') { Q.questions.splice(cur + 1, 0, clone(Q.questions[cur])); cur++; setDirty(); renderAll(); }
    if (a === 'del' && confirm('Ta bort fråga ' + (cur + 1) + '?')) { Q.questions.splice(cur, 1); cur = Math.max(0, Math.min(cur, Q.questions.length - 1)); setDirty(); renderAll(); }
    if (a === 'preview') preview(cur);
  }
  function addQuestion(t) {
    const q = TYPES[t].make(), prev = Q.questions[cur];
    if (prev && prev.tema) q.tema = prev.tema;
    Q.questions.splice(cur + 1, 0, q); cur = Math.min(cur + 1, Q.questions.length - 1); setDirty(); renderAll();
    const f = document.querySelector('[data-b="text"]'); if (f) f.focus();
  }
  function renderAll() {
    $('#qtitle').value = Q.title || '';
    $('#slug').textContent = slug ? `quizzes/${slug}.json` : src === 'questions.js' ? 'från questions.js (sparas som kopia)' : 'inte sparat än';
    renderList(); renderForm(); setDirty(dirty);
  }

  // Rensar tomma fält innan quizet sparas
  function normalized() {
    const o = clone(Q);
    o.questions = o.questions.map(q => {
      for (const k of Object.keys(q)) if (q[k] === '' || q[k] === null || (Array.isArray(q[k]) && !q[k].length && !['words', 'accept', 'options', 'items', 'parts'].includes(k))) delete q[k];
      if (q.type === 'choice' && q.images && q.options && q.options.every(x => !String(x || '').trim())) delete q.options;
      if (q.type === 'number' && Array.isArray(q.answer)) { if (q.explain && q.explain.every(x => !x)) delete q.explain; }
      if (q.type === 'board' && q.parts) q.parts = q.parts.map(p => { const r = { q: p.q, a: p.a }; if (p.n > 1) r.n = p.n; for (const k in p) if (!['q', 'a', 'n'].includes(k)) r[k] = p[k]; return r; });
      return q;
    });
    return o;
  }
  function preview(i) {
    try { localStorage.setItem(LS.preview, JSON.stringify(normalized())); } catch (e) { return toast('Kunde inte spara förhandsvisningen: ' + e.message, true); }
    window.open(`host.html?quiz=local&granska=${(i || 0) + 1}`, 'quizpreview');
  }

  // ---------- GitHub ----------
  const api = p => `https://api.github.com/repos/${R.owner}/${R.repo}/contents/${p}`;
  const token = () => localStorage.getItem(LS.token) || '';
  const hdr = (extra = {}) => Object.assign({ Accept: 'application/vnd.github+json' }, token() ? { Authorization: 'Bearer ' + token() } : {}, extra);
  const b64 = s => btoa(unescape(encodeURIComponent(s)));
  const unb64 = s => decodeURIComponent(escape(atob(s.replace(/\s/g, ''))));
  async function ghList() {
    const r = await fetch(api('quizzes') + '?ref=' + R.branch, { headers: hdr() });
    if (r.status === 404) return [];
    if (!r.ok) throw new Error('GitHub svarade ' + r.status);
    return (await r.json()).filter(f => /\.json$/.test(f.name));
  }
  async function ghOpen(name) {
    const r = await fetch(api('quizzes/' + name + '.json') + '?ref=' + R.branch + '&t=' + Date.now(), { headers: hdr() });
    if (!r.ok) throw new Error('GitHub svarade ' + r.status);
    const j = await r.json(); return { quiz: JSON.parse(unb64(j.content)), sha: j.sha };
  }
  async function ghSave(name) {
    if (!token()) { tokenDialog(() => ghSave(name).catch(e => toast(e.message, true))); return false; }
    const path = 'quizzes/' + name + '.json';
    let s = null;
    const g = await fetch(api(path) + '?ref=' + R.branch + '&t=' + Date.now(), { headers: hdr() });
    if (g.ok) s = (await g.json()).sha; else if (g.status !== 404) throw new Error(g.status === 401 ? 'GitHub-nyckeln godtogs inte (401)' : 'GitHub svarade ' + g.status);
    const body = { message: `Editor: spara ${name}`, content: b64(JSON.stringify(normalized(), null, 2) + '\n'), branch: R.branch };
    if (s) body.sha = s;
    const r = await fetch(api(path), { method: 'PUT', headers: hdr({ 'Content-Type': 'application/json' }), body: JSON.stringify(body) });
    if (!r.ok) { const t = await r.text(); throw new Error(r.status === 401 || r.status === 403 ? 'Nyckeln saknar skrivrätt till repot (' + r.status + ')' : r.status === 409 ? 'Filen ändrades någon annanstans – öppna den igen' : 'GitHub svarade ' + r.status + ' ' + t.slice(0, 120)); }
    sha = (await r.json()).content.sha; slug = name; src = 'github'; setDirty(false); renderAll();
    toast('Sparat som quizzes/' + name + '.json ✓');
  }

  // ---------- Dialoger ----------
  const dlg = $('#dlg');
  function dialog(html, bind) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); if (bind) bind(dlg); dlg.querySelectorAll('[data-close]').forEach(b => b.onclick = () => dlg.close()); }
  function tokenDialog(then) {
    dialog(`<h3>GitHub-nyckel</h3>
      <p>För att spara i repot <b>${R.owner}/${R.repo}</b> behöver editorn en nyckel (token) från GitHub. Den sparas bara i den här webbläsaren.</p>
      <ol class="help"><li>Öppna <a class="link" href="https://github.com/settings/personal-access-tokens/new" target="_blank">github.com → Settings → Fine-grained tokens → Generate new token</a>.</li>
        <li>Repository access: <b>Only select repositories</b> → <b>${R.repo}</b>.</li>
        <li>Permissions → Repository → <b>Contents: Read and write</b>.</li><li>Skapa, kopiera nyckeln och klistra in här.</li></ol>
      <input id="tok" type="password" placeholder="github_pat_…" value="${esc(token())}">
      <div class="foot">${token() ? '<button id="tokdel" class="danger">Glöm nyckeln</button>' : ''}<button data-close>Avbryt</button><button id="tokok" class="primary">Spara nyckeln</button></div>`, d => {
      d.querySelector('#tokok').onclick = () => { const v = d.querySelector('#tok').value.trim(); if (!v) return; localStorage.setItem(LS.token, v); d.close(); toast('Nyckeln sparad'); if (then) then(); };
      const del = d.querySelector('#tokdel'); if (del) del.onclick = () => { localStorage.removeItem(LS.token); d.close(); toast('Nyckeln borttagen'); };
    });
  }
  function saveDialog() {
    const name = slug || slugify(Q.title);
    const bad = Q.questions.map((q, i) => problems(q).length ? i + 1 : 0).filter(Boolean);
    dialog(`<h3>Spara till GitHub</h3>
      <label class="field"><span>Filnamn</span><div class="row"><span class="muted">quizzes/</span><input id="fname" class="grow" value="${esc(name)}"><span class="muted">.json</span></div>
        <small>Spelas sedan med host.html?quiz=<b id="fprev">${esc(name)}</b> – eller välj quizet i lobbyn.</small></label>
      ${bad.length ? `<div class="warnbox">Fråga ${bad.join(', ')} har saker att fixa. Du kan spara ändå.</div>` : ''}
      <div class="foot"><button data-close>Avbryt</button><button id="saveok" class="primary">💾 Spara</button></div>`, d => {
      const f = d.querySelector('#fname'); f.oninput = () => { f.value = f.value.toLowerCase().replace(/[^a-z0-9_-]/g, '-'); d.querySelector('#fprev').textContent = f.value; };
      d.querySelector('#saveok').onclick = async () => {
        const b = d.querySelector('#saveok'); b.disabled = true; b.textContent = 'Sparar …';
        try { if (await ghSave(f.value || name) !== false) d.close(); } catch (e) { b.disabled = false; b.textContent = '💾 Spara'; toast(e.message, true); }
      };
    });
  }
  async function openDialog() {
    dialog(`<h3>Öppna quiz</h3><div class="files" id="files"><button data-src="questions">🎆 Nyårsquiz 2026 <span class="muted">(questions.js – öppnas som kopia)</span></button><p class="muted">Hämtar quiz från GitHub …</p></div>
      <p class="help">Eller <label class="link">importera en JSON-fil<input type="file" id="impfile" accept=".json,application/json" hidden></label>.</p>
      <div class="foot"><button data-close>Stäng</button></div>`, d => {
      d.querySelector('#impfile').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => { load(JSON.parse(t), '', null, 'fil'); d.close(); }).catch(err => toast('Kunde inte läsa filen: ' + err.message, true)); };
      bindOpen(d);
    });
    try {
      const list = await ghList();
      const box = dlg.querySelector('#files'); if (!box) return;
      box.querySelector('p').remove();
      box.insertAdjacentHTML('beforeend', list.map(f => `<button data-gh="${esc(f.name.replace(/\.json$/, ''))}">📄 ${esc(f.name.replace(/\.json$/, ''))}</button>`).join('') || '<p class="muted">Inga sparade quiz i repot än.</p>');
      bindOpen(dlg);
    } catch (e) { const p = dlg.querySelector('#files p'); if (p) p.textContent = 'Kunde inte hämta listan: ' + e.message; }
  }
  function bindOpen(d) {
    d.querySelectorAll('[data-gh]').forEach(b => b.onclick = async () => {
      if (dirty && !confirm('Ändringar som inte sparats på GitHub försvinner. Öppna ändå?')) return;
      try { const r = await ghOpen(b.dataset.gh); load(r.quiz, b.dataset.gh, r.sha, 'github'); d.close(); } catch (e) { toast(e.message, true); }
    });
    d.querySelectorAll('[data-src="questions"]').forEach(b => b.onclick = async () => {
      if (dirty && !confirm('Ändringar som inte sparats på GitHub försvinner. Öppna ändå?')) return;
      try { load(await loadQuestionsJs(), '', null, 'questions.js'); d.close(); toast('Nyårsquizet öppnat – sparas som en egen fil i quizzes/'); } catch (e) { toast('Kunde inte läsa questions.js: ' + e.message, true); }
    });
  }
  async function loadQuestionsJs() {
    const t = await (await fetch('questions.js?t=' + Date.now())).text();
    const w = {}; new Function('window', t)(w);
    const q = clone(w.QUIZ); delete q.storeKey; return q;
  }
  function moreDialog() {
    dialog(`<h3>Fler val</h3><div class="files">
      <button id="m-set">⚙️ Inställningar för quizet (kartor, poäng)</button>
      <button id="m-exp">⬇️ Exportera som JSON-fil</button>
      <button id="m-tv">📺 Öppna TV-sidan med det sparade quizet</button>
      <button id="m-tok">🔑 GitHub-nyckel</button></div>
      <div class="foot"><button data-close>Stäng</button></div>`, d => {
      d.querySelector('#m-exp').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(normalized(), null, 2)], { type: 'application/json' })); a.download = (slug || slugify(Q.title)) + '.json'; a.click(); };
      d.querySelector('#m-tv').onclick = () => { if (!slug) return toast('Spara quizet på GitHub först', true); window.open('host.html?quiz=' + encodeURIComponent(slug), '_blank'); };
      d.querySelector('#m-tok').onclick = () => tokenDialog();
      d.querySelector('#m-set').onclick = settingsDialog;
    });
  }
  function settingsDialog() {
    const sc = Q.scoring || {};
    const styles = [['carto', 'Färg, utan namn'], ['carto-dark', 'Mörk, utan namn'], ['borders', 'Ljus med gränser'], ['dark', 'Mörk med gränser'], ['relief', 'Terräng'], ['satellite', 'Satellit'], ['labels', 'Vanlig karta med namn']];
    const sel = (id, v) => `<select id="${id}">${styles.map(([k, t]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    dialog(`<h3>Inställningar för quizet</h3><div class="grid">
      <label class="field"><span>Karta på mobilen</span>${sel('s-map', Q.mapStyle || 'carto')}</label>
      <label class="field"><span>Karta på TV:n vid facit</span>${sel('s-rev', Q.revealStyle || 'labels')}</label>
      <label class="field"><span>Poäng för placering</span><input id="s-rank" type="number" value="${sc.rankPoints ?? 500}"><small>Relativa frågor (kartor, datum …)</small></label>
      <label class="field"><span>Poäng för närhet</span><input id="s-close" type="number" value="${sc.closePoints ?? 500}"></label>
      <label class="field"><span>Visa bara de bästa</span><input id="s-top" type="number" value="${Q.showTop || 0}"><small>0 = visa alla lag i facit</small></label></div>
      <label class="field"><span>CARTO-nyckel</span><input id="s-key" value="${esc(Q.cartoKey || '')}"></label>
      <div class="foot"><button data-close>Avbryt</button><button id="s-ok" class="primary">Spara</button></div>`, d => {
      d.querySelector('#s-ok').onclick = () => {
        Q.mapStyle = d.querySelector('#s-map').value; Q.revealStyle = d.querySelector('#s-rev').value;
        Q.scoring = Object.assign({}, DEFAULTS.scoring, Q.scoring, { rankPoints: +d.querySelector('#s-rank').value, closePoints: +d.querySelector('#s-close').value });
        Q.showTop = +d.querySelector('#s-top').value || 0; Q.cartoKey = d.querySelector('#s-key').value.trim();
        setDirty(); d.close(); toast('Inställningarna ändrade');
      };
    });
  }

  function load(quiz, name, s, from) {
    if (!quiz || !Array.isArray(quiz.questions)) return toast('Det där ser inte ut som ett quiz', true);
    Q = Object.assign(clone(DEFAULTS), quiz); slug = name || ''; sha = s || null; src = from || ''; cur = 0;
    setDirty(from !== 'github'); renderAll();
  }

  // ---------- Start ----------
  $('#addmenu').innerHTML = Object.entries(TYPES).map(([k, t]) => `<button data-t="${k}">${t.icon} <b>${t.label}</b><small>${t.desc}</small></button>`).join('');
  $('#btnAdd').onclick = e => { e.stopPropagation(); $('#addmenu').classList.toggle('hidden'); };
  document.addEventListener('click', () => $('#addmenu').classList.add('hidden'));
  $('#addmenu').querySelectorAll('[data-t]').forEach(b => b.onclick = () => addQuestion(b.dataset.t));
  $('#qtitle').oninput = e => { Q.title = e.target.value; setDirty(); };
  $('#btnNew').onclick = () => { if (dirty && !confirm('Ändringar som inte sparats på GitHub försvinner. Börja på ett nytt quiz?')) return; load(newQuiz(), '', null, 'nytt'); };
  $('#btnOpen').onclick = openDialog;
  $('#btnSave').onclick = saveDialog;
  $('#btnPreview').onclick = () => preview(cur);
  $('#btnMore').onclick = moreDialog;
  $('#imgdir').onchange = e => {
    for (const f of e.target.files) if (/^image\//.test(f.type)) imgs.set(f.name.replace(/\.[^.]+$/, '').toLowerCase(), URL.createObjectURL(f));
    $('#imglist').innerHTML = [...e.target.files].filter(f => /^image\//.test(f.type)).map(f => `<option value="bilder/${esc(f.name)}">`).join('');
    $('#imgcount').textContent = imgs.size + ' bilder'; renderForm();
  };
  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); saveDialog(); } });

  (async () => {
    const want = new URLSearchParams(location.search).get('quiz');
    let work = null; try { work = JSON.parse(localStorage.getItem(LS.work)); } catch (e) { }
    if (want && want !== 'local' && !(work && work.slug === want && work.dirty)) {
      try { const r = await ghOpen(want); return load(r.quiz, want, r.sha, 'github'); } catch (e) { toast('Kunde inte öppna ' + want + ': ' + e.message, true); }
    }
    if (work && work.Q) { Q = work.Q; slug = work.slug || ''; sha = work.sha || null; cur = work.cur || 0; src = work.src || ''; dirty = !!work.dirty; renderAll(); return; }
    load(newQuiz(), '', null, 'nytt');
  })();
  window.__editor = { get Q() { return Q; }, load, normalized, problems, setCur: i => { cur = i; renderAll(); } };
})();
