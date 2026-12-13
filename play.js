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
  let team = get('nq-team') === null ? null : +get('nq-team');

  let hello = null, st = null, peer = null, conn = null, connecting = false, retry = 0, retryTimer = null;
  let editing = false, lastKey = '', deadline = 0, pmap = null, pendingAt = 0;
  // Skolquizet: planet som visades senast och nålen (följer med vid byte av plan)
  const VB = { x: 8, y: 2, w: 470, h: 200 }, FLOORS = [100, 200, 300, 400, 500], ZS = [1, 1.5, 2, 3, 4];
  let floor = +get('nq-floor') || 0, ppin = null, pzi = 0, practice = false, ptab = 'skola';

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
    app.innerHTML = `<div class="pcard center"><div class="spinner"></div><p>${esc(text)}</p></div>`;
  }
  function screenJoin() {
    editing = true; lastKey = '';
    app.innerHTML = `<div class="pcard"><h1>${esc(hello.title || 'Quiz')}</h1>
      <label>Ditt namn</label><input id="nm" maxlength="24" value="${esc(name)}" placeholder="t.ex. Kalle" autocomplete="off">
      <label>Välj lag</label>
      <div class="teampick">${hello.teams.map((t, i) => `<button class="tbtn ${team === i ? 'sel' : ''}" data-i="${i}" style="--c:${TEAM_COLORS[i % 4]}">${esc(t)}</button>`).join('')}</div>
      <button class="btn" id="ok">Gå med!</button><p class="err" id="err"></p></div>`;
    document.querySelectorAll('.tbtn').forEach(b => b.onclick = () => {
      team = +b.dataset.i;
      document.querySelectorAll('.tbtn').forEach(x => x.classList.toggle('sel', x === b));
    });
    $('#ok').onclick = () => {
      const n = $('#nm').value.trim();
      if (!n) { $('#err').textContent = 'Skriv ett namn'; return; }
      if (team === null || team >= hello.teams.length) { $('#err').textContent = 'Välj ett lag'; return; }
      name = n; set('nq-name', name); set('nq-team', team); set('nq-room', room);
      if (send({ t: 'join', pid, name, team })) { editing = false; screenWait('Går med…'); }
    };
  }

  function render() {
    const s = st;
    if (s.phase === 'question') deadline = Date.now() + s.remaining;
    const key = [s.phase, s.qi, s.answered ? 1 : 0, s.result ? JSON.stringify(s.result) : '', s.phase === 'scores' || s.phase === 'end' ? s.me.score + '/' + s.rank : ''].join('|');
    if (key === lastKey) { tick(); return; }
    lastKey = key;
    if (pmap) { pmap.remove(); pmap = null; }
    pendingAt = 0;
    if (s.qi !== render.qi) {
      // första bilden visar alltid startplanet, även om man har övat på ett annat
      if (s.qi === 0 && s.q && s.q.start) floor = s.q.start;
      render.qi = s.qi; ppin = null; pzi = 0;
    }
    practice = s.phase === 'lobby' && !!s.practice;
    const top = `<div class="ptop" style="--c:${TEAM_COLORS[s.me.team % 4]}"><span>${esc(s.me.name)} · ${esc(s.teams[s.me.team])}</span><b>${s.me.score} p</b></div>`;
    let html = '';
    if (s.phase === 'lobby' && s.practice) html = practiceView(s);
    else if (s.phase === 'lobby') html = `<div class="pcard center"><div class="big">🥂</div><h2>Du är med!</h2>
      <p>Titta på TV:n – quizet börjar snart.</p><button class="link" id="edit">Byt namn eller lag</button></div>`;
    else if (s.phase === 'announce') html = `<div class="pcard center announce"><div class="big">🌲</div><h2>Utflyktsbild!</h2>
      <p>Nästa bild är från en utflykt. Nu blir det en karta över Östergötland i stället för skolkartan.</p><p class="muted">Titta på TV:n!</p></div>`;
    else if (s.phase === 'question') html = questionView(s);
    else if (s.phase === 'reveal') html = revealView(s);
    else html = scoreView(s);
    app.innerHTML = top + html;
    bind(s);
    tick();
  }

  function myAnswerText(s) {
    if (s.q.type === 'choice') return s.q.options[s.my];
    if (s.q.type === 'text') return '”' + s.my + '”';
    if (s.q.type === 'plan' && s.my) return 'Plan ' + s.my.plan + ' 📍';
    return 'Nålen är satt 📍';
  }

  function questionView(s) {
    const q = s.q;
    const head = `<div class="pq"><div class="pmeta"><span>Fråga ${s.qi + 1}/${s.total} · ${q.label || TYPE_LABEL[q.type]}</span><span id="ptimer" class="ptimer"></span></div>
      <p class="ptext">${esc(q.text)}</p></div>`;
    if (s.answered) return head + `<div class="pcard center"><div class="big">✅</div><h2>Svar inskickat</h2>
      <p>${esc(myAnswerText(s))}</p><p class="muted">Titta på TV:n!</p></div>`;
    if (q.type === 'choice') return head + `<div class="pchoices">${q.options.map((o, i) =>
      `<button class="pchoice" data-i="${i}" style="--c:${OPT_COLORS[i % 4]}"><span class="shape">${OPT_SHAPES[i % 4]}</span>${esc(o)}</button>`).join('')}</div>`;
    if (q.type === 'text') return head + `<div class="pcard"><input id="ans" maxlength="60" autocomplete="off" placeholder="Ditt svar">
      <button class="btn" id="send">Skicka</button></div>`;
    if (q.type === 'plan') return head + planView(s);
    return head + `<div class="pmapwrap"><div id="pmap"></div><button class="btn" id="send" disabled>Tryck på kartan för att sätta nålen</button></div>`;
  }

  // ---------- Skolquizet: planritning med våningsknappar ----------
  function pinSvg(x, y, col, cls) {
    return `<g transform="translate(${x} ${y})"><g class="${cls || ''}"><path d="M0 0 C-1.6 -3 -4 -4.6 -4 -7.2 A4 4 0 1 1 4 -7.2 C4 -4.6 1.6 -3 0 0Z" fill="${col}" stroke="#fff" stroke-width=".8"/><circle cy="-7.2" r="1.5" fill="#fff"/></g></g>`;
  }
  function starSvg(x, y) {
    let p = '';
    for (let k = 0; k < 10; k++) { const r = k % 2 ? 1.6 : 3.8, a = -Math.PI / 2 + k * Math.PI / 5; p += (k ? 'L' : 'M') + (x + r * Math.cos(a)).toFixed(2) + ' ' + (y + r * Math.sin(a)).toFixed(2); }
    return `<path class="a-star" d="${p}Z" fill="#f5c84c" stroke="#1f2a44" stroke-width=".5"/>`;
  }
  function planMap(src, marks, cls) {
    return `<div class="pview ${cls || ''}" id="pview"><div class="pvstage" id="pvstage" style="--z:${ZS[pzi]}">
      <img id="pimg" src="${src}" alt="Planritning" draggable="false">
      <svg class="pmarks" id="pmarks" viewBox="${VB.x} ${VB.y} ${VB.w} ${VB.h}" preserveAspectRatio="none">${marks}</svg></div></div>`;
  }
  function planView(s) {
    if (!FLOORS.includes(floor)) floor = s.q.start || 300;
    return `<div class="pplan">
      <div class="pfloorbtns">${FLOORS.map(f => `<button class="pfb" data-f="${f}" aria-pressed="${f === floor}">${f}</button>`).join('')}</div>
      ${planMap(`kartor/plan-${floor}.svg`, ppin ? pinSvg(ppin.x, ppin.y, '#ff4d6d', 'a-pin') : '')}
      <div class="pzoom"><button class="pzb" data-z="-1" aria-label="Zooma ut">−</button><button class="pzb" data-z="1" aria-label="Zooma in">+</button>
        <span class="muted" id="phint">${ppin ? 'Plan ' + floor : 'Plan ' + floor + ' – tryck där bilden är tagen'}</span></div>
      <button class="btn" id="send" ${ppin ? '' : 'disabled'}>${ppin ? 'Lås svar 📍' : 'Sätt nålen på kartan'}</button></div>`;
  }
  function bindPlan(s, practiceMode) {
    const view = $('#pview'), img = $('#pimg'), marks = $('#pmarks'), btn = $('#send');
    const draw = () => {
      marks.innerHTML = ppin ? pinSvg(ppin.x, ppin.y, '#ff4d6d', 'a-pin') : '';
      btn.disabled = !ppin; btn.textContent = ppin ? 'Lås svar 📍' : 'Sätt nålen på kartan';
      $('#phint').textContent = 'Plan ' + floor + (ppin ? '' : ' – tryck där bilden är tagen');
    };
    document.querySelectorAll('.pfb').forEach(b => b.onclick = () => {
      floor = +b.dataset.f; set('nq-floor', floor);
      document.querySelectorAll('.pfb').forEach(x => x.setAttribute('aria-pressed', x === b));
      img.src = `kartor/plan-${floor}.svg`; draw();
    });
    document.querySelectorAll('.pzb').forEach(b => b.onclick = () => {
      const cx = (view.scrollLeft + view.clientWidth / 2) / view.scrollWidth, cy = (view.scrollTop + view.clientHeight / 2) / view.scrollHeight;
      pzi = Math.max(0, Math.min(ZS.length - 1, pzi + +b.dataset.z));
      $('#pvstage').style.setProperty('--z', ZS[pzi]);
      requestAnimationFrame(() => { view.scrollLeft = cx * view.scrollWidth - view.clientWidth / 2; view.scrollTop = cy * view.scrollHeight - view.clientHeight / 2; });
    });
    let down = null;
    view.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
    view.addEventListener('click', e => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return;
      const r = img.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      ppin = { x: VB.x + (e.clientX - r.left) / r.width * VB.w, y: VB.y + (e.clientY - r.top) / r.height * VB.h };
      draw();
    });
    btn.onclick = () => {
      if (!ppin) return;
      if (practiceMode) toast('Bra! Plan ' + floor + ' – så låser du ditt svar på riktigt.');
      else answer({ plan: floor, x: ppin.x, y: ppin.y });
    };
  }
  function planReveal(s) {
    const r = s.result || {}, t = r.target;
    if (!t) return '';
    const my = s.my, same = my && my.plan === t.plan;
    let marks = starSvg(t.x, t.y);
    if (same) marks = `<line x1="${my.x}" y1="${my.y}" x2="${t.x}" y2="${t.y}" stroke="#ff4d6d" stroke-width="1.2" stroke-dasharray="3 2"/>` + marks + pinSvg(my.x, my.y, '#ff4d6d');
    // zooma så att stjärnan (och nålen) syns
    const pts = same ? [t, my] : [t], m = 26;
    const x0 = Math.min(...pts.map(p => p.x)) - m, x1 = Math.max(...pts.map(p => p.x)) + m, y0 = Math.min(...pts.map(p => p.y)) - m, y1 = Math.max(...pts.map(p => p.y)) + m;
    const z = Math.max(1, Math.min(3, VB.w / (x1 - x0), VB.h / (y1 - y0)));
    const cx = ((x0 + x1) / 2 - VB.x) / VB.w, cy = ((y0 + y1) / 2 - VB.y) / VB.h;
    const tx = Math.min(0, Math.max(1 - z, .5 - cx * z)), ty = Math.min(0, Math.max(1 - z, .5 - cy * z));
    return `<div class="pview done"><div class="pvstage fixed" style="--z:${z};--tx:${tx * 100}%;--ty:${ty * 100}%">
      <img src="kartor/plan-${t.plan}-nummer.svg" alt="Planritning"><svg class="pmarks" viewBox="${VB.x} ${VB.y} ${VB.w} ${VB.h}" preserveAspectRatio="none">${marks}</svg></div></div>`;
  }

  // ---------- Övning i väntan på att quizet startar ----------
  function practiceView(s) {
    const pr = s.practice;
    const tabs = pr.trips ? `<div class="ptabs"><button class="ptab" data-tab="skola" aria-pressed="${ptab === 'skola'}">🏫 Skolkartan</button>
      <button class="ptab" data-tab="ute" aria-pressed="${ptab === 'ute'}">🌲 Östergötland</button></div>` : '';
    const body = ptab === 'ute' && pr.trips
      ? `<div class="pmapwrap small"><div id="pmap"></div><button class="btn" id="send" disabled>Tryck på kartan för att sätta nålen</button></div>
         <p class="muted">På utflyktsbilderna sätter du nålen på den här kartan. Nyp eller dra för att zooma.</p>`
      : planView({ q: { start: pr.start } }) + `<p class="muted">Byt plan med knapparna, zooma med + och −, och tryck där bilden är tagen.</p>`;
    return `<div class="pcard practice"><h2>Du är med! 🥂</h2><p>Medan ni väntar: öva på kartan. Inget räknas.</p>
      <button class="link" id="edit">Byt namn eller lag</button></div>${tabs}${body}`;
  }
  function bindPractice(s) {
    document.querySelectorAll('.ptab').forEach(b => b.onclick = () => { ptab = b.dataset.tab; lastKey = ''; render(); });
    if (ptab === 'ute' && s.practice.trips) bindLeaflet(s.practice.center, s.practice.zoom, () => toast('Bra! Så låser du ditt svar på riktigt.'));
    else bindPlan(s, true);
  }
  function bindLeaflet(center, zoom, onSend) {
    if (typeof L === 'undefined') return;
    pmap = L.map('pmap', { worldCopyJump: true }).setView(center || [20, 0], zoom || 2);
    L.tileLayer(OSM_URL, { attribution: OSM_ATTR, maxZoom: 18 }).addTo(pmap);
    const icon = L.divIcon({ className: 'pin', html: '📍', iconSize: [40, 40], iconAnchor: [20, 38] });
    let mk = null;
    const btn = $('#send');
    pmap.on('click', ev => {
      if (mk) mk.setLatLng(ev.latlng); else mk = L.marker(ev.latlng, { draggable: true, icon }).addTo(pmap);
      btn.disabled = false; btn.textContent = 'Lås svar 📍';
    });
    btn.onclick = () => { if (!mk) return; const ll = mk.getLatLng().wrap(); onSend({ lat: ll.lat, lng: ll.lng }); };
    setTimeout(() => pmap && pmap.invalidateSize(), 150);
  }
  function tripRevealMap(s) {
    const t = s.result && s.result.target;
    if (!t || typeof L === 'undefined' || !$('#prmap')) return;
    pmap = L.map('prmap', { zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false });
    L.tileLayer(OSM_URL, { maxZoom: 18 }).addTo(pmap);
    const pts = [[t.lat, t.lng]];
    L.marker([t.lat, t.lng], { icon: L.divIcon({ className: 'star', html: '⭐', iconSize: [34, 34], iconAnchor: [17, 17] }) }).addTo(pmap);
    if (s.my && isFinite(s.my.lat)) {
      L.polyline([[t.lat, t.lng], [s.my.lat, s.my.lng]], { color: '#ff4d6d', weight: 3, dashArray: '6 6' }).addTo(pmap);
      L.circleMarker([s.my.lat, s.my.lng], { radius: 8, color: '#fff', weight: 3, fillColor: '#ff4d6d', fillOpacity: 1 }).addTo(pmap);
      pts.push([s.my.lat, s.my.lng]);
    }
    if (pts.length > 1) pmap.fitBounds(pts, { padding: [30, 30], maxZoom: 14 }); else pmap.setView(pts[0], 12);
    setTimeout(() => pmap && pmap.invalidateSize(), 150);
  }

  function revealView(s) {
    const r = s.result || {}, q = s.q;
    const ok = q.type === 'map' || q.type === 'plan' ? r.points > 0 : r.correct;
    let icon, title;
    if (!s.answered) { icon = '⌛'; title = 'Inget svar'; }
    else if (q.type === 'map') { icon = r.points >= 800 ? '🎯' : r.points > 0 ? '👍' : '🙈'; title = r.points >= 800 ? 'Prickskytt!' : r.points > 0 ? 'Inte illa!' : 'Långt bort…'; }
    else if (q.type === 'plan') {
      if (r.df) { icon = '🛗'; title = 'Fel plan'; }
      else { icon = r.points >= 1000 ? '🎯' : r.points > 0 ? '👍' : '🙈'; title = r.points >= 1000 ? 'Full pott!' : r.points >= 700 ? 'Nära!' : r.points > 0 ? 'Rätt plan!' : 'Långt bort…'; }
    }
    else { icon = ok ? '🎉' : '😬'; title = ok ? 'Rätt!' : 'Fel'; }
    return `<div class="pcard center ${ok ? 'good' : 'bad'}"><div class="big">${icon}</div><h2>${title}</h2>
      ${q.type === 'map' && r.km != null ? `<p>Du var ${fmtKm(r.km)} ifrån</p>` : ''}
      ${q.type === 'plan' && s.answered && r.m != null ? `<p>${r.df ? `Du valde plan ${s.my.plan}. ` : ''}${r.df ? 'I sidled var det' : 'Du var'} ${fmtM(r.m)} ifrån</p>` : ''}
      <p class="pts">+${r.points || 0} p</p><p class="muted">Rätt svar: <b>${esc(r.answerText)}</b></p>
      ${q.type === 'plan' ? planReveal(s) : ''}${q.type === 'map' && s.result && s.result.target ? '<div id="prmap" class="prmap"></div>' : ''}</div>`;
  }

  function scoreView(s) {
    const order = s.teams.map((t, i) => ({ t, i, s: s.teamScores[i] })).sort((a, b) => b.s - a.s);
    const tie = order.length > 1 && order[0].s === order[1].s;
    const h = s.phase === 'end' ? (tie ? 'Oavgjort!' : '🏆 ' + esc(order[0].t) + ' vinner!') : 'Ställning';
    return `<div class="pcard center"><h2>${h}</h2>
      ${order.map(o => `<div class="prow" style="--c:${TEAM_COLORS[o.i % 4]}"><span>${esc(o.t)}</span><b>${o.s}</b></div>`).join('')}
      <p class="muted">Du: ${s.me.score} p · plats ${s.rank} av ${s.nPlayers}</p></div>`;
  }

  function bind(s) {
    const e = $('#edit');
    if (e) e.onclick = screenJoin;
    if (practice) { bindPractice(s); return; }
    if (s.phase === 'reveal' && s.q && s.q.type === 'map') { tripRevealMap(s); return; }
    if (s.phase !== 'question' || s.answered) return;
    const q = s.q;
    if (q.type === 'choice') {
      document.querySelectorAll('.pchoice').forEach(b => b.onclick = () => answer(+b.dataset.i, b));
    } else if (q.type === 'text') {
      const inp = $('#ans');
      $('#send').onclick = () => { const v = inp.value.trim(); if (v) answer(v); };
      inp.onkeydown = ev => { if (ev.key === 'Enter') $('#send').click(); };
    } else if (q.type === 'plan') {
      bindPlan(s);
    } else {
      bindLeaflet(q.center, q.zoom, v => answer(v));
    }
  }

  function answer(v, el) {
    if (pendingAt) return;
    if (Date.now() > deadline + 500) { toast('Tiden är ute!'); return; }
    if (!send({ t: 'answer', qi: st.qi, value: v })) return;
    pendingAt = Date.now();
    if (el) el.classList.add('picked');
    document.querySelectorAll('.pchoice, #send, .pfb').forEach(b => b.disabled = true);
  }

  function tick() {
    const t = $('#ptimer');
    if (!t || !st || st.phase !== 'question' || st.answered) return;
    const rem = Math.ceil((deadline - Date.now()) / 1000);
    t.textContent = rem > 0 ? '⏱ ' + rem : 'Tiden är ute';
    t.classList.toggle('low', rem <= 5);
    if (rem <= 0) document.querySelectorAll('.pchoice, #send, .pfb').forEach(b => b.disabled = true);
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
      if (name && team !== null && team < d.teams.length && get('nq-room') === room) send({ t: 'join', pid, name, team });
      else screenJoin();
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
    if (!peer || peer.destroyed || peer.disconnected) {
      if (peer) { try { peer.destroy(); } catch (e) { } }
      peer = new Peer();
      peer.on('error', onPeerError);
    }
    const p = peer;
    const go = () => {
      if (p !== peer) return;
      const c = peer.connect(PEER_PREFIX + room, { reliable: true });
      conn = c;
      const to = setTimeout(() => {
        if (!c.open && conn === c) { try { c.close(); } catch (e) { } conn = null; connecting = false; later(); }
      }, 10000);
      c.on('open', () => { clearTimeout(to); connecting = false; retry = 0; setNet(true); });
      c.on('data', onData);
      c.on('close', () => { clearTimeout(to); if (conn === c) { conn = null; connecting = false; setNet(false); later(); } });
      c.on('error', () => { });
    };
    if (peer.open) go(); else peer.once('open', go);
  }
  function onPeerError(e) {
    console.warn('peer error', e.type, e);
    connecting = false;
    if (e.type === 'peer-unavailable') {
      conn = null;
      if (!st && !hello && retry >= 2) { retry = 0; screenCode('Hittar inget quiz med koden ' + room + '. Kolla koden på TV:n.'); return; }
    } else if (peer) { try { peer.destroy(); } catch (_) { } peer = null; }
    setNet(false); later();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !(conn && conn.open)) { retry = 0; connecting = false; connect(); }
  });

  if (!room) screenCode(); else connect();
})();
