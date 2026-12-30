// Mobilsidan: ansluter till TV:n och skickar svar
(function () {
  'use strict';
  const app = $('#app'), netEl = $('#net');
  const qp = new URLSearchParams(location.search);
  // ?t=1 = testspelare: egen identitet per flik
  const store = qp.has('t') ? sessionStorage : localStorage;
  const get = k => { try { return store.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { store.setItem(k, v); } catch (e) { } };

  let room = (qp.get('r') || '').toUpperCase().replace(/[^A-Z]/g, '');
  let pid = get('nq-pid');
  if (!pid) {
    pid = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'p' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    set('nq-pid', pid);
  }
  let name = get('nq-name') || '';

  let hello = null, st = null, peer = null, conn = null, connecting = false, retry = 0, retryTimer = null;
  let editing = false, lastKey = '', deadline = 0, pmap = null, pendingAt = 0, endShown = false, endTimer = null;

  // ---------- Skärmar ----------
  function screenCode(msg) {
    editing = false;
    app.innerHTML = `<div class="pcard"><h1>🎆 Quiz</h1>${msg ? `<p class="err">${esc(msg)}</p>` : ''}
      <label>Koden som står på TV:n</label>
      <input id="code" maxlength="4" autocapitalize="characters" autocomplete="off" value="${esc(room)}" placeholder="ABCD">
      <button class="btn" id="ok">Fortsätt</button></div>`;
    const inp = $('#code');
    $('#ok').onclick = () => {
      const v = inp.value.toUpperCase().replace(/[^A-Z]/g, '');
      if (v.length !== 4) return;
      room = v; history.replaceState(null, '', '?r=' + room + (qp.has('t') ? '&t=1' : ''));
      hello = st = null; lastKey = ''; retry = 0; teardown(); connect();
    };
    inp.onkeydown = e => { if (e.key === 'Enter') $('#ok').click(); };
  }
  function screenWait(text) {
    lastKey = '';
    app.innerHTML = `<div class="pcard center"><div class="spinner"></div><p>${esc(text)}</p><p class="muted" id="netstep"></p><p class="muted" id="nethelp"></p></div>`;
  }
  // Visar hur långt anslutningen har kommit (för felsökning)
  let attempts = 0;
  function netStep(msg) {
    const el = $('#netstep'); if (el) el.textContent = msg + (attempts > 1 ? ` (försök ${attempts})` : '');
    const h = $('#nethelp');
    if (h && attempts >= 2) h.innerHTML = '<b>Tips: stäng av wifi på mobilen och använd mobildata.</b> Vissa wifi-nät blockerar kontakten mellan mobilen och TV:n. Kolla också att TV:n visar Online och samma kod.';
  }
  function screenJoin() {
    editing = true; lastKey = '';
    app.innerHTML = `<div class="pcard"><h1>${esc(hello.title || 'Quiz')}</h1>
      <label>Ditt namn (eller lagets)</label><input id="nm" maxlength="24" value="${esc(name)}" placeholder="t.ex. Kalle eller Raketerna" autocomplete="off">
      <button class="btn" id="ok">Gå med!</button><p class="err" id="err"></p></div>`;
    const nm = $('#nm'); nm.onkeydown = ev => { if (ev.key === 'Enter') $('#ok').click(); };
    $('#ok').onclick = () => {
      const n = $('#nm').value.trim();
      if (!n) { $('#err').textContent = 'Skriv ett namn'; return; }
      name = n; set('nq-name', name); set('nq-room', room);
      if (send({ t: 'join', pid, name })) { editing = false; screenWait('Går med…'); }
    };
  }

  function render() {
    const s = st;
    if (s.phase === 'question') deadline = Date.now() + s.remaining;
    const key = [s.phase, s.qi, s.answered ? 1 : 0, s.result ? JSON.stringify(s.result) : '', s.phase === 'scores' || s.phase === 'end' ? s.me.score + '/' + s.rank : ''].join('|');
    if (key === lastKey) { if (s.phase === 'question' && s.q && s.q.type === 'words') showWords(s); tick(); return; }
    lastKey = key;
    if (pmap) { pmap.remove(); pmap = null; }
    pendingAt = 0;
    const top = `<div class="ptop" style="--c:${s.me.color || '#ff4d6d'}"><span>${esc(s.me.name)}</span><b>${s.phase === 'end' && !endShown ? '' : s.me.score + ' p'}</b></div>`;
    let html = '';
    if (s.phase === 'lobby') html = `<div class="pcard center"><div class="big">🥂</div><h2>Du är med!</h2>
      <p>Titta på TV:n – quizet börjar snart.</p><button class="link" id="edit">Byt namn</button></div>`;
    else if (s.phase === 'question') html = questionView(s);
    else if (s.phase === 'reveal') html = revealView(s);
    else if (s.phase === 'end' && !endShown) {
      // samma spänning som på TV:n: vinnaren visas först när den avslöjats där
      html = `<div class="pcard center"><div class="big">🥁</div><h2>Och vinnaren är …</h2><p>Titta på TV:n!</p></div>`;
      clearTimeout(endTimer); endTimer = setTimeout(() => { endShown = true; lastKey = ''; render(); }, 7400);
    }
    else html = scoreView(s);
    if (s.phase !== 'end') { endShown = false; clearTimeout(endTimer); }
    app.innerHTML = top + html;
    bind(s);
    tick();
  }

  function myAnswerText(s) {
    const q = s.q;
    if (q.type === 'choice') return q.options[s.my];
    if (q.type === 'text') return '”' + s.my + '”';
    if (q.type === 'date') return fmtDate(q, s.my);
    if (q.type === 'number') return fmtNumValue(q, s.my);
    if (q.type === 'order') return 'Ordningen är låst 🔒';
    if (q.type === 'pick') { const m = new Map(q.pickList.map(x => [x.i, x.t])); return (s.my || []).map(i => m.get(i)).join(', '); }
    if (q.type === 'words') return `Du skickade ${s.words.ok.length + s.words.bad.length} ord`;
    return 'Nålen är satt 📍';
  }

  function questionView(s) {
    const q = s.q;
    const head = `<div class="pq"><div class="pmeta"><span>Fråga ${s.nr || s.qi + 1} · ${TYPE_LABEL[q.type]}</span><span id="ptimer" class="ptimer"></span></div>
      <p class="ptext">${esc(q.text)}</p></div>`;
    if (s.answered) return head + `<div class="pcard center"><div class="big">✅</div><h2>Svar inskickat</h2>
      <p>${esc(myAnswerText(s))}</p><p class="muted">Titta på TV:n!</p></div>`;
    if (q.type === 'choice') return head + `<div class="pchoices">${q.options.map((o, i) =>
      `<button class="pchoice ${o.length === 1 ? 'letter' : ''}" data-i="${i}" style="--c:${OPT_COLORS[i % 4]}"><span class="shape">${OPT_SHAPES[i % 4]}</span>${esc(o)}</button>`).join('')}</div>${q.options.every(o => o.length === 1) ? '<p class="muted center">Titta på bilderna på TV:n</p>' : ''}`;
    if (q.type === 'text') return head + `<div class="pcard"><input id="ans" maxlength="60" autocomplete="off" placeholder="Ditt svar">
      <button class="btn" id="send">Skicka</button></div>`;
    if (q.type === 'date') return head + `<div class="pcard">${dateInput(q)}<p class="err" id="err"></p>
      <button class="btn" id="send">Skicka</button></div>`;
    if (q.type === 'number') return head + `<div class="pcard">${q.fields.map((f, i) => `
      ${f ? `<label>${q.fields.length > 1 ? `<b class="flet">${'abcdefghij'[i]})</b> ` : ''}${esc(f)}</label>` : ''}<div class="stepper">
        <button class="sbtn" data-f="${i}" data-d="-1" aria-label="minska">−</button>
        <input class="numin" data-f="${i}" inputmode="decimal" autocomplete="off" value="${esc(startVal(q, i))}" placeholder="?">
        <button class="sbtn" data-f="${i}" data-d="1" aria-label="öka">+</button></div>`).join('')}
      ${q.unit ? `<p class="muted center">${esc(q.unit)}</p>` : ''}<p class="err" id="err"></p>
      <button class="btn" id="send">Skicka</button></div>`;
    if (q.type === 'board') return head + `<div class="pcard center"><div class="big">✍️</div>
      <h2>Skriv ${q.parts.filter(Boolean).length > 1 ? 'dina svar' : 'ditt svar'} på whiteboarden!</h2>
      ${q.parts.filter(Boolean).length ? `<ol class="pparts">${q.parts.filter(Boolean).map(p => `<li>${esc(p)}</li>`).join('')}</ol>` : ''}
      <p class="muted">Värden rättar när svaret visas på TV:n.</p></div>`;
    if (q.type === 'words') return head + `<div class="pwords">
      <div class="ptiles" id="ptiles">${q.tiles.map((c, i) => `<button class="ptile" data-c="${esc(c.toLowerCase())}">${esc(c)}</button>`).join('')}</div>
      <div class="wentry"><input id="wordin" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" placeholder="Ditt ord" maxlength="24">
        <button class="sbtn" id="wback" aria-label="sudda">⌫</button></div>
      <div class="wbtns"><button class="btn alt" id="wmix">🔀 Blanda</button><button class="btn" id="send">Skicka ord</button></div>
      <p class="wmsg" id="wmsg"></p>
      <div class="mywords" id="mywords"></div>
      <button class="link" id="wdone">Jag är klar</button></div>`;
    if (q.type === 'pick') return head + `<div class="ppick"><p class="muted center" id="pickcount">Välj ${q.pick}</p>
      <div class="pickbtns">${q.pickList.map(x => `<button class="pickbtn" data-i="${x.i}">${esc(x.t)}</button>`).join('')}</div>
      <button class="btn" id="send" disabled>Välj ${q.pick} till</button></div>`;
    if (q.type === 'order') return head + `<div class="porder">${q.ends ? `<div class="oend">${esc(q.ends[0])}</div>` : ''}
      <div id="olist">${q.items.map((t, i) => `<div class="oitem" data-i="${i}"><span class="grip">☰</span><span class="otxt">${esc(t)}</span>
        <span class="obtns"><button class="obtn" data-mv="-1" aria-label="upp">▲</button><button class="obtn" data-mv="1" aria-label="ner">▼</button></span></div>`).join('')}</div>
      ${q.ends ? `<div class="oend">${esc(q.ends[1])}</div>` : ''}
      <button class="btn" id="send">Lås ordningen 🔒</button></div>`;
    return head + `<div class="pmapwrap"><div id="pmap"></div><button class="btn" id="send" disabled>Tryck på kartan för att sätta nålen</button></div>`;
  }

  function startVal(q, i) {
    const st = Array.isArray(q.start) ? q.start[i] : q.start;
    if (st != null) return String(st);
    return q.fields.length > 1 ? '0' : '';
  }

  function dateInput(q) {
    const p = q.precision === 'month' || q.precision === 'year' ? q.precision : 'day';
    if (p === 'day' && q.picker !== 'native') return dayWheels(q);
    if (p === 'day') return `<input type="date" id="dval" ${q.min ? `min="${esc(q.min)}"` : ''} ${q.max ? `max="${esc(q.max)}"` : ''} value="${esc(q.start || '')}">`;
    const bc = q.bc || (typeof q.min === 'number' && q.min < 0) || (typeof q.min === 'string' && /f/i.test(q.min));
    const yearIn = `<input id="dyear" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="Årtal" value="${q.start && p === 'year' ? esc(Math.abs(parseYear(q.start))) : ''}">`;
    const era = bc ? `<div class="era"><button class="ebtn sel" data-e="1">e.Kr.</button><button class="ebtn" data-e="-1">f.Kr.</button></div>` : '';
    if (p === 'year') return yearIn + era;
    return `<select id="dmonth"><option value="">Månad</option>${MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('')}</select>` + yearIn + era;
  }

  // ---------- Snurror (hjul) för datum ----------
  function wheelYears(q) {
    const y = v => v ? parseInt(String(v).slice(0, 4), 10) : null;
    const a = y(q.min) || y(q.answer), b = y(q.max) || y(q.answer);
    const out = []; for (let i = Math.min(a, b); i <= Math.max(a, b); i++) out.push(i);
    return out;
  }
  function wheel(id, items, sel) {
    return `<div class="wheel" id="${id}" data-sel="${sel}"><div class="wpad"></div>${items.map((t, i) =>
      `<div class="witem" data-i="${i}">${esc(t)}</div>`).join('')}<div class="wpad"></div></div>`;
  }
  function dayWheels(q) {
    const st = String(q.start || q.min || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    const ys = wheelYears(q);
    const d = st ? +st[3] - 1 : 14, m = st ? +st[2] - 1 : 5, y = st ? Math.max(0, ys.indexOf(+st[1])) : 0;
    const days = Array.from({ length: 31 }, (_, i) => String(i + 1));
    return `<div class="wheels ${ys.length > 1 ? 'three' : ''}">
      ${wheel('wday', days, d)}${wheel('wmonth', MONTHS.map(x => x[0].toUpperCase() + x.slice(1)), m)}${ys.length > 1 ? wheel('wyear', ys, y) : ''}
      <div class="wband"></div></div>
      ${ys.length === 1 ? `<p class="muted center wyearl">${ys[0]}</p>` : ''}`;
  }
  const WH = 46;
  function bindWheel(el, onChange) {
    const items = [...el.querySelectorAll('.witem')];
    let idx = +el.dataset.sel || 0, raf = 0, endT = 0;
    const paint = () => {
      raf = 0;
      const pos = el.scrollTop / WH;
      items.forEach((it, i) => {
        const dlt = i - pos, a = Math.max(-1, Math.min(1, dlt / 3));
        it.style.transform = `rotateX(${-a * 55}deg) scale(${1 - Math.abs(a) * .12})`;
        it.style.opacity = it.classList.contains('off') ? .18 : Math.max(.15, 1 - Math.abs(dlt) * .28);
      });
      const n = Math.max(0, Math.min(items.length - 1, Math.round(pos)));
      if (n !== idx) { idx = n; if (navigator.vibrate) try { navigator.vibrate(4); } catch (e) {} onChange && onChange(idx, false); }
    };
    el.addEventListener('scroll', () => {
      if (!raf) raf = requestAnimationFrame(paint);
      clearTimeout(endT); endT = setTimeout(() => onChange && onChange(idx, true), 140);
    }, { passive: true });
    items.forEach((it, i) => it.onclick = () => el.scrollTo({ top: i * WH, behavior: 'smooth' }));
    const api = {
      get: () => idx,
      set: (i, smooth) => { idx = i; el.scrollTo({ top: i * WH, behavior: smooth ? 'smooth' : 'auto' }); paint(); },
      mark: n => items.forEach((it, i) => it.classList.toggle('off', i >= n))
    };
    requestAnimationFrame(() => api.set(idx));
    return api;
  }
  function bindDayWheels(q, onTouch) {
    const ys = wheelYears(q);
    let D, M, Y, ready = false;
    setTimeout(() => { ready = true; }, 600);   // ignorera hjulens egen startinställning
    const touched = st => { if (st && ready && onTouch) onTouch(); };
    const dim = () => new Date(Y ? ys[Y.get()] : ys[0], M.get() + 1, 0).getDate();
    const fix = settled => { const n = dim(); D.mark(n); if (settled && D.get() >= n) D.set(n - 1, true); };
    D = bindWheel($('#wday'), (i, st) => { if (st) { fix(true); touched(st); } });
    M = bindWheel($('#wmonth'), (i, st) => { fix(st); touched(st); });
    if ($('#wyear')) Y = bindWheel($('#wyear'), (i, st) => { fix(st); touched(st); });
    requestAnimationFrame(() => fix(false));
    return () => {
      const y = Y ? ys[Y.get()] : ys[0], m = M.get() + 1, d = Math.min(D.get() + 1, dim());
      return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    };
  }

  function revealView(s) {
    const r = s.result || {}, q = s.q;
    if (r.pending) return `<div class="pcard center"><div class="big">👀</div><h2>Titta på TV:n!</h2>
      <p class="muted">${q.type === 'map' ? 'Snart visas var den rätta platsen ligger …' : 'Värden visar facit snart …'}</p></div>`;
    const ok = q.type === 'map' ? r.points > 0 : r.correct;
    const closest = CLOSEST_TYPES.includes(q.type);
    let icon, title;
    if (!s.answered) { icon = '⌛'; title = 'Inget svar'; }
    else if (q.type === 'board' && !r.marked) { icon = '🧐'; title = 'Värden rättar…'; }
    else if (q.type === 'board') {
      const tot = r.items || r.parts;
      icon = r.right === tot ? '🎉' : r.right > 0 ? '👍' : '😬';
      title = r.right === tot ? (tot > 1 ? 'Alla rätt!' : 'Rätt!') : r.right > 0 ? 'Delvis rätt' : 'Fel';
    }
    else if (q.type === 'words') {
      icon = r.rank === 1 ? '🏆' : r.points > 0 ? '👏' : '🙈';
      title = r.rank === 1 ? (q.mode === 'longest' ? 'Längst ord!' : 'Flest ordpoäng!') : r.points > 0 ? 'Bra jobbat!' : 'Inga godkända ord';
    }
    else if (closest) {
      icon = r.points >= 1000 ? '🎯' : r.points >= 800 ? '🔥' : r.points > 0 ? '👍' : '🙈';
      title = r.points >= 1000 ? 'Exakt rätt!' : r.points >= 800 ? 'Nära!' : r.points > 0 ? 'Inte illa!' : 'Långt bort…';
    }
    else { icon = ok ? '🎉' : '😬'; title = ok ? 'Rätt!' : 'Fel'; }
    let detail = '';
    if (s.answered) {
      if (q.type === 'map' && r.km != null) detail = `Du var ${fmtKm(r.km)} ifrån`;
      if (q.type === 'date') detail = `Du svarade ${esc(r.myText)} · ${esc(r.diffText)}`;
      if (q.type === 'number') detail = `Du svarade ${esc(r.myText)}`;
      if (q.type === 'order') detail = `${r.right} av ${q.items.length} på rätt plats`;
      if (q.type === 'pick') detail = `Dina val: ${esc(r.myText)} · summa ${esc(r.sumText)}`;
      if (q.type === 'board' && r.marked && (r.items || r.parts) > 1) detail = `${r.right} av ${r.items || r.parts} rätt`;
      if (q.type === 'words') detail = q.mode === 'longest' ? `Ditt längsta ord: ${esc((r.longest || '–').toUpperCase())} (${r.raw} bokstäver)` : `Du hittade ${r.count} godkända ord (${r.raw} ordpoäng)${r.longest ? ` · längsta: ${esc(r.longest.toUpperCase())}` : ''}`;
    }
    const rank = s.answered && closest && r.rank ? `<p class="muted">Plats ${r.rank} av ${r.nAnswers}</p>` : '';
    return `<div class="pcard center ${ok ? 'good' : 'bad'}"><div class="big">${icon}</div><h2>${title}</h2>
      ${detail ? `<p>${detail}</p>` : ''}
      <p class="pts">+${r.points || 0} p</p>${rank}<p class="muted">${q.type === 'words' ? 'Längsta möjliga' : 'Rätt svar'}: <b>${esc(r.answerText)}</b></p></div>`;
  }

  function scoreView(s) {
    const top = s.top || [], best = top.length ? top[0].score : 0, win = top.filter(x => x.score === best);
    const end = s.phase === 'end';
    const h = end ? (win.length > 1 ? (s.me.score === best ? '🏆 Delad seger – du är en av vinnarna!' : '🏆 Delad seger!') : s.rank === 1 ? '🏆 Du vann!' : '🏆 ' + esc(win[0] ? win[0].name : '') + ' vinner!') : 'Ställning';
    return `<div class="pcard center ${end && s.rank === 1 ? 'good' : ''}"><h2>${h}</h2>
      ${top.map((o, i) => `<div class="prow" style="--c:${o.color}"><span>${i + 1}. ${esc(o.name)}</span><b>${o.score}</b></div>`).join('')}
      <p class="muted">Du: ${s.me.score} p · plats ${s.rank} av ${s.nPlayers}</p></div>`;
  }

  function bind(s) {
    const e = $('#edit');
    if (e) e.onclick = screenJoin;
    if (s.phase !== 'question' || s.answered) return;
    const q = s.q;
    if (q.type === 'choice') {
      document.querySelectorAll('.pchoice').forEach(b => b.onclick = () => answer(+b.dataset.i, b));
    } else if (q.type === 'text') {
      const inp = $('#ans');
      $('#send').onclick = () => { const v = inp.value.trim(); if (v) answer(v); };
      inp.oninput = () => { const v = inp.value.trim(); if (v) sendDraft(st.qi, v); };
      inp.onkeydown = ev => { if (ev.key === 'Enter') $('#send').click(); };
    } else if (q.type === 'date') bindDate(q);
    else if (q.type === 'number') bindNumber(q);
    else if (q.type === 'order') bindOrder();
    else if (q.type === 'pick') bindPick(q);
    else if (q.type === 'words') bindWords(s);
    else if (typeof L !== 'undefined' && document.getElementById('pmap')) {
      pmap = L.map('pmap', { worldCopyJump: true }).setView([25, 10], 1);   // alltid utzoomad världskarta
      mapLayer(q.mapStyle, q.cartoKey).addTo(pmap);
      const icon = L.divIcon({ className: 'pin', html: '📍', iconSize: [40, 40], iconAnchor: [20, 38] });
      let mk = null;
      const btn = $('#send');
      // Nålens position skickas som utkast, så den räknas även om man inte hinner låsa
      let draftT = 0;
      const draft = () => {
        clearTimeout(draftT);
        draftT = setTimeout(() => { if (!mk || pendingAt) return; const ll = mk.getLatLng().wrap(); send({ t: 'draft', qi: s.qi, value: { lat: ll.lat, lng: ll.lng } }); }, 300);
      };
      pmap.on('click', ev => {
        if (mk) mk.setLatLng(ev.latlng); else { mk = L.marker(ev.latlng, { draggable: true, icon }).addTo(pmap); mk.on('dragend', draft); }
        btn.disabled = false; btn.textContent = 'Lås svar 📍';
        draft();
      });
      btn.onclick = () => { if (!mk) return; const ll = mk.getLatLng().wrap(); answer({ lat: ll.lat, lng: ll.lng }); };
      setTimeout(() => pmap && pmap.invalidateSize(), 150);
    }
  }

  function err(msg) { const e = $('#err'); if (e) e.textContent = msg || ''; }

  // Utkast: det man fyllt i men inte hunnit skicka räknas ändå när tiden tar slut
  let draftTimer = 0;
  function sendDraft(qi, value) {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => { if (!pendingAt && value != null) send({ t: 'draft', qi, value }); }, 300);
  }
  function bindDate(q) {
    const p = q.precision === 'month' || q.precision === 'year' ? q.precision : 'day';
    let era = 1;
    document.querySelectorAll('.ebtn').forEach(b => b.onclick = () => {
      era = +b.dataset.e;
      document.querySelectorAll('.ebtn').forEach(x => x.classList.toggle('sel', x === b));
    });
    if (q.start && p === 'year' && parseYear(q.start) < 0) document.querySelector('.ebtn[data-e="-1"]')?.click();
    const qi = st.qi;
    const wheelVal = $('#wday') ? bindDayWheels(q, () => sendDraft(qi, wheelVal())) : null;
    const readDraft = () => {
      if (p === 'day') { const v = $('#dval').value; return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null; }
      const y = parseInt(($('#dyear').value || '').replace(/\D/g, ''), 10);
      if (!y) return null;
      if (p === 'year') return era * y;
      const m = $('#dmonth').value; return m ? era * y + '-' + String(m).padStart(2, '0') : null;
    };
    if (!wheelVal) document.querySelectorAll('#dval, #dyear, #dmonth, .ebtn').forEach(el => {
      el.addEventListener('change', () => sendDraft(qi, readDraft())); el.addEventListener('input', () => sendDraft(qi, readDraft())); el.addEventListener('click', () => setTimeout(() => sendDraft(qi, readDraft()), 0));
    });
    $('#send').onclick = () => {
      let v;
      if (wheelVal) v = wheelVal();
      else if (p === 'day') {
        v = $('#dval').value;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return err('Välj ett datum');
      } else {
        const y = parseInt(($('#dyear').value || '').replace(/\D/g, ''), 10);
        if (!y) return err('Skriv ett årtal');
        const yy = era * y;
        if (p === 'year') v = yy;
        else {
          const m = $('#dmonth').value;
          if (!m) return err('Välj en månad');
          v = yy + '-' + String(m).padStart(2, '0');
        }
      }
      err(''); answer(v);
    };
  }

  function bindNumber(q) {
    const inputs = [...document.querySelectorAll('.numin')], step = q.step || 1;
    const dec = String(step).includes('.') ? String(step).split('.')[1].length : 0;
    document.querySelectorAll('.sbtn').forEach(b => b.onclick = () => {
      const inp = inputs[+b.dataset.f];
      let v = parseNum(inp.value);
      if (v === null) v = typeof q.min === 'number' ? q.min : 0;
      else v += step * +b.dataset.d;
      if (typeof q.min === 'number') v = Math.max(q.min, v);
      if (typeof q.max === 'number') v = Math.min(q.max, v);
      inp.value = String(+v.toFixed(dec)).replace('.', ',');
      inp.dataset.touched = '1'; numDraft();
    });
    const qi = st.qi;
    // Även delvis ifyllda svar skickas som utkast (tomma/orörda fält räknas inte)
    const numDraft = () => {
      const vals = inputs.map(i => i.dataset.touched || parseNum(i.value) !== parseNum(i.defaultValue) ? parseNum(i.value) : null);
      if (vals.some(v => v !== null)) sendDraft(qi, inputs.length > 1 ? vals : vals[0]);
    };
    inputs.forEach(inp => { inp.oninput = () => { inp.dataset.touched = '1'; numDraft(); }; });
    inputs.forEach(inp => inp.onkeydown = ev => { if (ev.key === 'Enter') $('#send').click(); });
    $('#send').onclick = () => {
      const vals = inputs.map(i => parseNum(i.value));
      if (vals.some(v => v === null)) return err(inputs.length > 1 ? 'Fyll i alla fält' : 'Skriv ett tal');
      err(''); answer(inputs.length > 1 ? vals : vals[0]);
    };
  }

  // Välj de största: tryck för att välja/avvälja, max q.pick st
  function bindPick(q) {
    const qi = st.qi, k = q.pick, sel = [];
    const btns = [...document.querySelectorAll('.pickbtn')], send = $('#send'), cnt = $('#pickcount');
    const upd = () => {
      btns.forEach(b => { const on = sel.includes(+b.dataset.i); b.classList.toggle('on', on); b.disabled = !on && sel.length >= k; });
      cnt.textContent = sel.length < k ? `Välj ${k - sel.length} till (${sel.length}/${k})` : `${k} valda – lås när du är nöjd`;
      send.disabled = sel.length !== k;
      send.textContent = sel.length === k ? 'Lås valet 🔒' : `Välj ${k - sel.length} till`;
      if (sel.length) sendDraft(qi, sel.slice());
    };
    btns.forEach(b => b.onclick = () => {
      if (pendingAt) return;
      const i = +b.dataset.i, j = sel.indexOf(i);
      if (j >= 0) sel.splice(j, 1); else if (sel.length < k) sel.push(i);
      upd();
    });
    send.onclick = () => { if (sel.length === k) answer(sel.slice()); };
    upd();
  }
  // Dra-och-släpp (fungerar med finger och mus) + pilknappar
  function bindOrder() {
    const list = $('#olist');
    let drag = null;
    list.querySelectorAll('.obtn').forEach(b => b.onclick = ev => {
      ev.stopPropagation();
      const it = b.closest('.oitem');
      if (+b.dataset.mv < 0 && it.previousElementSibling) list.insertBefore(it, it.previousElementSibling);
      else if (+b.dataset.mv > 0 && it.nextElementSibling) list.insertBefore(it.nextElementSibling, it);
      flash(it); orderDraft();
    });
    const qi = st.qi, orderDraft = () => sendDraft(qi, [...list.children].map(x => +x.dataset.i));
    list.querySelectorAll('.oitem').forEach(it => {
      it.addEventListener('pointerdown', ev => {
        if (ev.target.closest('.obtn') || pendingAt) return;
        ev.preventDefault();
        it.setPointerCapture(ev.pointerId);
        drag = { it, grab: ev.clientY - it.getBoundingClientRect().top };
        it.classList.add('dragging');
      });
      it.addEventListener('pointermove', ev => {
        if (!drag || drag.it !== it) return;
        it.style.transform = '';
        let base = it.getBoundingClientRect().top;
        const y = ev.clientY - drag.grab;          // önskad överkant
        const prev = it.previousElementSibling, next = it.nextElementSibling;
        if (prev && y < prev.getBoundingClientRect().top + prev.offsetHeight / 2) list.insertBefore(it, prev);
        else if (next && y + it.offsetHeight > next.getBoundingClientRect().top + next.offsetHeight / 2) list.insertBefore(next, it);
        base = it.getBoundingClientRect().top;
        it.style.transform = `translateY(${y - base}px)`;
      });
      const end = () => { if (!drag || drag.it !== it) return; it.classList.remove('dragging'); it.style.transform = ''; drag = null; orderDraft(); };
      it.addEventListener('pointerup', end);
      it.addEventListener('pointercancel', end);
    });
    $('#send').onclick = () => answer([...list.children].map(x => +x.dataset.i));
  }
  // ---------- Ordjakt ----------
  function bindWords(s) {
    const inp = $('#wordin'), tilesEl = $('#ptiles');
    const tileBtns = () => [...tilesEl.children];
    const letters = s.q.tiles.map(c => c.toLowerCase());
    // Markera brickor som används av ordet i rutan
    // picked = de brickor som används, i ordningen bokstäverna står – så att just den bricka man tryckte på markeras
    let picked = [];
    const sync = () => {
      const w = [...normWord(inp.value)], next = [];
      w.forEach((c, i) => {
        let b = picked[i] && picked[i].dataset.c === c && !next.includes(picked[i]) ? picked[i] : null;
        if (!b) b = tileBtns().find(x => x.dataset.c === c && !next.includes(x) && !picked.includes(x))
          || tileBtns().find(x => x.dataset.c === c && !next.includes(x));
        if (b) next.push(b);
      });
      picked = next;
      tileBtns().forEach(b => b.classList.toggle('used', picked.includes(b)));
      const bad = !wordFits(letters, w) && w.length > 0;
      inp.classList.toggle('bad', bad);
    };
    tileBtns().forEach(b => b.onclick = () => { if (b.classList.contains('used') || pendingAt) return; picked.length = [...normWord(inp.value)].length; picked.push(b); inp.value += b.textContent; sync(); });
    inp.oninput = () => { inp.value = inp.value.toUpperCase(); sync(); };
    inp.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); $('#send').click(); } };
    $('#wback').onclick = () => { inp.value = inp.value.slice(0, -1); sync(); };
    $('#wmix').onclick = () => {
      const bs = tileBtns();
      for (let i = bs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bs[i], bs[j]] = [bs[j], bs[i]]; }
      bs.forEach(b => tilesEl.appendChild(b));
    };
    $('#send').onclick = () => {
      const w = normWord(inp.value);
      if (!w) return;
      if (!wordFits(letters, w)) return wmsg('Det går inte att bilda av bokstäverna', 'no');
      if (w.length < s.q.minLength) return wmsg(`Minst ${s.q.minLength} bokstäver`, 'no');
      if (st.words.ok.includes(w) || st.words.bad.includes(w)) return wmsg('Redan inskickat', 'no');
      if (Date.now() > deadline + 500) return wmsg('Tiden är ute!', 'no');
      if (!send({ t: 'word', qi: st.qi, w })) return;
      inp.value = ''; sync();
    };
    $('#wdone').onclick = () => {
      if (!confirm('Är du klar? Du kan inte skicka fler ord.')) return;
      send({ t: 'done', qi: st.qi });
    };
    showWords(s);
  }
  function wmsg(text, cls) { const m = $('#wmsg'); if (m) { m.textContent = text; m.className = 'wmsg ' + (cls || ''); } }
  function showWords(s) {
    const el = $('#mywords');
    if (!el || !s.words) return;
    const ok = s.words.ok, bad = s.words.bad;
    el.innerHTML = `<div class="muted">${ok.length} ord${bad.length ? ` · ${bad.length} okända` : ''}</div>` +
      ok.slice().reverse().map(w => `<span class="wchip ok">${esc(w.toUpperCase())}</span>`).join('') +
      bad.slice().reverse().map(w => `<span class="wchip unk" title="Finns inte i ordlistan – värden kan godkänna det">${esc(w.toUpperCase())}?</span>`).join('');
  }
  function onWordRes(d) {
    const msg = { ok: d.longest ? `✓ ${d.w.toUpperCase()} · ${d.w.length} bokstäver` : `✓ ${d.w.toUpperCase()} · ${d.base} ordpoäng`, unknown: `${d.w.toUpperCase()} finns inte i ordlistan (värden kan godkänna det)`, dup: 'Redan inskickat', banned: `${d.w.toUpperCase()} räknas inte i den här frågan`, letters: 'Det går inte att bilda av bokstäverna', short: 'För kort ord' }[d.status];
    wmsg(msg, d.status === 'ok' ? 'ok' : 'no');
  }

  function flash(el) { el.classList.remove('moved'); void el.offsetWidth; el.classList.add('moved'); }

  function answer(v, el) {
    if (pendingAt) return;
    if (Date.now() > deadline + 500) { toast('Tiden är ute!'); return; }
    if (!send({ t: 'answer', qi: st.qi, value: v })) return;
    pendingAt = Date.now();
    if (el) el.classList.add('picked');
    document.querySelectorAll('.pchoice, #send, .sbtn, .obtn').forEach(b => b.disabled = true);
  }

  function tick() {
    const t = $('#ptimer');
    if (!t || !st || st.phase !== 'question' || st.answered) return;
    const rem = Math.ceil((deadline - Date.now()) / 1000);
    t.textContent = rem > 0 ? '⏱ ' + rem : 'Tiden är ute';
    t.classList.toggle('low', rem <= 5);
    if (rem <= 0) document.querySelectorAll('.pchoice, #send, .ptile').forEach(b => b.disabled = true);
    // Om svaret aldrig bekräftades (tappad anslutning): lås upp igen
    if (pendingAt && Date.now() - pendingAt > 4000) { pendingAt = 0; lastKey = ''; render(); }
  }
  setInterval(tick, 250);

  let toastTimer;
  function toast(msg) {
    let el = $('#toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
    el.textContent = msg; el.className = 'show';
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.className = '', 2500);
  }

  // ---------- Nätverk ----------
  function onData(d) {
    if (!d) return;
    if (d.t === 'hello') {
      hello = d;
      if (editing) return;
      if (name && get('nq-room') === room) send({ t: 'join', pid, name });
      else screenJoin();
    } else if (d.t === 'wordres') {
      onWordRes(d);
    } else if (d.t === 'kicked') {
      // Värden tog bort oss – välj namn och lag på nytt
      st = null; name = '';
      try { store.removeItem('nq-name'); } catch (e) { }
      if (hello) screenJoin(); else screenWait('Du togs bort av värden. Ladda om sidan för att gå med igen.');
    } else if (d.t === 'state') {
      st = d;
      if (!editing) render();
    }
  }
  function send(o) {
    if (conn && conn.open) { try { conn.send(o); return true; } catch (e) { } }
    toast('Inte ansluten – försöker igen…');
    connect();
    return false;
  }
  function setNet(ok) { netEl.className = 'net ' + (ok ? 'ok' : 'bad'); netEl.textContent = ok ? '' : 'Återansluter…'; }
  function teardown() {
    clearTimeout(retryTimer);
    if (conn) { try { conn.close(); } catch (e) { } conn = null; }
    if (peer) { try { peer.destroy(); } catch (e) { } peer = null; }
    connecting = false;
  }
  function later() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, Math.min(8000, 800 * Math.pow(1.6, retry++)));
  }
  function connect() {
    if (!room) { screenCode(); return; }
    if (typeof Peer === 'undefined') { app.innerHTML = '<div class="pcard"><p class="err">Kunde inte ladda PeerJS. Har du internet?</p></div>'; return; }
    if (connecting || (conn && conn.open)) return;
    connecting = true; clearTimeout(retryTimer);
    if (!st && !hello) screenWait('Ansluter till ' + room + '…');
    attempts++;
    if (!peer || peer.destroyed || peer.disconnected) {
      if (peer) { try { peer.destroy(); } catch (e) { } }
      netStep('Steg 1 av 3: kontaktar servern…');
      peer = new Peer();
      peer.on('error', onPeerError);
    }
    const p = peer;
    const go = () => {
      if (p !== peer) return;
      netStep('Steg 2 av 3: servern svarar – letar efter TV:n…');
      const c = peer.connect(PEER_PREFIX + room, { reliable: true });
      // Om TV:n hittas men ingen direktkontakt uppstår fastnar det här
      setTimeout(() => { if (conn === c && !c.open) netStep('Steg 3 av 3: TV:n hittad – försöker koppla upp direkt…'); }, 2500);
      conn = c;
      const to = setTimeout(() => {
        if (!c.open && conn === c) { try { c.close(); } catch (e) { } conn = null; connecting = false; later(); }
      }, 10000);
      c.on('open', () => { clearTimeout(to); connecting = false; retry = 0; attempts = 0; setNet(true); });
      c.on('data', onData);
      c.on('close', () => { clearTimeout(to); if (conn === c) { conn = null; connecting = false; setNet(false); later(); } });
      c.on('error', () => { });
    };
    if (peer.open) go(); else peer.once('open', go);
  }
  function onPeerError(e) {
    console.warn('peer error', e.type, e);
    netStep('Fel: ' + ({ 'peer-unavailable': 'hittar ingen TV med den koden', network: 'når inte servern', 'server-error': 'servern svarar inte', 'socket-error': 'tappade kontakten med servern', 'browser-incompatible': 'webbläsaren stöds inte' }[e.type] || e.type));
    connecting = false;
    if (e.type === 'peer-unavailable') {
      conn = null;
      if (!st && !hello && retry >= 2) { retry = 0; screenCode('Hittar inget quiz med koden ' + room + '. Kolla koden på TV:n.'); return; }
    } else if (peer) { try { peer.destroy(); } catch (_) { } peer = null; }
    setNet(false); later();
  }
  // Håll mobilskärmen tänd medan quizet pågår (Wake Lock, stöds i de flesta nya mobiler)
  let wake = null;
  async function keepAwake() {
    if (wake || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch (e) { wake = null; }
  }
  ['click', 'touchend'].forEach(ev => document.addEventListener(ev, keepAwake, { passive: true }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });
  keepAwake();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !(conn && conn.open)) { retry = 0; connecting = false; connect(); }
  });

  if (!room) screenCode(); else connect();
})();
