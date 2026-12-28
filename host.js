// TV-sidan: håller spelet, tar emot svar och räknar poäng
(function () {
  'use strict';
  const Q = window.QUIZ, QS = Q.questions, STORE = 'nyarsquiz-host-v1';
  // Bildalternativ: flervalsfråga med images – alternativen heter A, B, C, D om inget annat anges
  QS.forEach(q => { if (q.type === 'choice' && Array.isArray(q.images) && !q.options) q.options = q.images.map((_, i) => 'ABCDEFGH'[i]); });
  const LETTERS = 'ABCDEFGH';

  // ---------- Bilder från en mapp på datorn ----------
  // Bilderna (t.ex. pressbilder) publiceras aldrig: värden väljer en mapp på datorn
  // (gärna Google Drive-mappen) en gång. Filerna sparas i webbläsaren (IndexedDB)
  // och används när questions.js nämner samma filnamn, t.ex. image: 'bilder/caracas.jpg'.
  const localImgs = new Map();                                   // filnamn → objekt-URL
  const imgName = p => String(p || '').split('/').pop().toLowerCase();
  function imgSrc(p) { return localImgs.get(imgName(p)) || p; }
  function neededImgs() {
    const s = new Set();
    QS.forEach(q => { if (q.image) s.add(q.image); (q.images || []).forEach(x => s.add(x)); });
    return [...s];
  }
  const imgOk = {};                                               // sökväg → true/false (laddas den?)
  function checkImgs() {
    neededImgs().forEach(p => {
      const im = new Image();
      im.onload = () => { imgOk[p] = true; imgStatus(); };
      im.onerror = () => { imgOk[p] = false; imgStatus(); };
      im.src = imgSrc(p);
    });
  }
  function imgStatus() {
    const el = $('#imgstatus'); if (!el) return;
    const all = neededImgs(), missing = all.filter(p => imgOk[p] === false);
    const done = all.filter(p => imgOk[p] === true).length;
    el.innerHTML = !all.length ? '' : `🖼 Bilder: <b>${done} av ${all.length}</b> klara` +
      (missing.length ? ` · saknas: ${missing.map(p => esc(imgName(p))).join(', ')}` : ' ✓') +
      (localImgs.size ? ` · ${localImgs.size} från datorn` : '');
  }
  function idb() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('nyarsquiz-bilder', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function loadLocalImgs() {
    try {
      const db = await idb(), st = db.transaction('files').objectStore('files');
      await new Promise(res => {
        const c = st.openCursor();
        c.onsuccess = () => {
          const cur = c.result; if (!cur) return res();
          localImgs.set(cur.key, URL.createObjectURL(cur.value)); cur.continue();
        };
        c.onerror = () => res();
      });
    } catch (e) { }
    checkImgs(); if (S.phase !== 'lobby') render(true);
  }
  // Stora bilder förminskas till högst 2560 px (JPEG) innan de sparas – en TV behöver inte mer
  async function shrink(f) {
    if (/svg|gif/i.test(f.type) || f.size < 1.5e6) return f;
    try {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
      if (k === 1 && f.size < 4e6) return f;
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);   // genomskinligt → vitt
      g.drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
      return blob && blob.size < f.size ? blob : f;
    } catch (e) { return f; }
  }
  async function pickImgs(files) {
    let imgs = [...files].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|svg|avif)$/i.test(f.name));
    if (!imgs.length) return;
    const st = $('#imgstatus'); if (st) st.textContent = '🖼 Läser in bilderna…';
    imgs = await Promise.all(imgs.map(async f => ({ name: f.name, blob: await shrink(f) })));
    try {
      const db = await idb(), tx = db.transaction('files', 'readwrite');
      imgs.forEach(f => tx.objectStore('files').put(f.blob, f.name.toLowerCase()));
      await new Promise(res => { tx.oncomplete = res; tx.onerror = res; });
    } catch (e) { }
    imgs.forEach(f => { const k = f.name.toLowerCase(); if (localImgs.has(k)) URL.revokeObjectURL(localImgs.get(k)); localImgs.set(k, URL.createObjectURL(f.blob)); });
    checkImgs();
  }
  async function clearImgs() {
    if (!confirm('Glöm bilderna som valts från datorn?')) return;
    try { const db = await idb(), tx = db.transaction('files', 'readwrite'); tx.objectStore('files').clear(); } catch (e) { }
    localImgs.forEach(u => URL.revokeObjectURL(u)); localImgs.clear(); checkImgs();
  }
  // Bildalternativen på TV:n: bild med bokstav, färg och form i hörnet
  function imgOpts(q, extra) {
    return `<div class="iopts n${q.images.length}">${q.images.map((src, i) => {
      const e = extra ? extra(i) : { cls: '', html: '' };
      return `<div class="iopt ${e.cls}" style="--c:${OPT_COLORS[i % 4]}"><img src="${esc(imgSrc(src))}" alt="">
        <span class="ilabel"><span class="shape">${e.mark || OPT_SHAPES[i % 4]}</span>${LETTERS[i]}${q.options[i] !== LETTERS[i] ? ' · ' + esc(q.options[i]) : ''}</span>${e.html}</div>`;
    }).join('')}</div>`;
  }
  const app = $('#app');

  // ---------- Tillstånd ----------
  function newCode() {
    const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    let c = '';
    for (let i = 0; i < 4; i++) c += L[Math.floor(Math.random() * L.length)];
    return c;
  }
  function newState(room) {
    return { room: room || newCode(), phase: 'lobby', qi: -1, players: {}, answers: {}, qStart: 0, created: Date.now() };
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE));
      if (s && Date.now() - s.created < 12 * 3600e3) return s;
    } catch (e) { }
    return null;
  }
  // Granskningsläge (host.html?granska): bläddra igenom frågor och svar utan spelare.
  // Sparar ingenting och rör inte det riktiga quizet.
  const PREVIEW = new URLSearchParams(location.search).has('granska');
  function save() { if (PREVIEW) return; try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { } }

  let S = PREVIEW ? newState() : (load() || newState());
  const conns = new Map();          // pid -> DataConnection
  let peer = null, peerOk = false, idRetries = 0;

  // ---------- Nätverk (PeerJS) ----------
  function startPeer() {
    if (typeof Peer === 'undefined') { peerOk = false; live(); return; }
    if (peer) { try { peer.destroy(); } catch (e) { } }
    peer = new Peer(PEER_PREFIX + S.room);
    peer.on('open', () => { peerOk = true; idRetries = 0; render(true); });
    peer.on('connection', c => {
      c.on('open', () => send(c, { t: 'hello', title: Q.title, teams: Q.teams }));
      c.on('data', d => onData(c, d));
      c.on('close', () => { if (c.pid && conns.get(c.pid) === c) { conns.delete(c.pid); live(); } });
      c.on('error', () => { });
    });
    peer.on('disconnected', () => {
      peerOk = false; live();
      setTimeout(() => { if (peer && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 2000);
    });
    peer.on('error', err => {
      console.warn('peer error', err.type, err);
      if (err.type === 'unavailable-id') {
        // Koden hålls kvar en stund efter omladdning – försök igen, annars ny kod
        if (++idRetries < 6) setTimeout(startPeer, 3000);
        else { S.room = newCode(); save(); idRetries = 0; startPeer(); render(true); }
      } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) {
        peerOk = false; live(); setTimeout(startPeer, 4000);
      }
    });
  }
  function send(c, o) { try { if (c.open) c.send(o); } catch (e) { } }
  function sendState(pid) { const c = conns.get(pid); if (c && S.players[pid]) send(c, viewFor(pid)); }
  function broadcast() { for (const pid of conns.keys()) sendState(pid); }

  function onData(c, d) {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'join') {
      const pid = String(d.pid || '').slice(0, 64);
      if (!pid) return;
      const p = S.players[pid] || (S.players[pid] = { joined: Date.now() });
      p.name = String(d.name || '').trim().slice(0, 24) || 'Anonym';
      p.team = Math.max(0, Math.min(Q.teams.length - 1, d.team | 0));
      c.pid = pid;
      const old = conns.get(pid);
      conns.set(pid, c);
      if (old && old !== c) { try { old.close(); } catch (e) { } }
      save(); live(); sendState(pid);
    } else if (d.t === 'word' || d.t === 'done') {
      const pid = c.pid, q = QS[S.qi];
      if (!pid || !S.players[pid] || S.phase !== 'question' || d.qi !== S.qi || q.type !== 'words') return;
      if (Date.now() - S.qStart > q.time * 1000 + 1500) return;
      const A = S.answers[S.qi] || (S.answers[S.qi] = {});
      const a = A[pid] || (A[pid] = { value: [], bad: [], ms: 0 });
      if (d.t === 'done') { a.done = true; a.ms = Date.now() - S.qStart; }
      else {
        const w = normWord(d.w).slice(0, 24);
        let status;
        if (!w) return;
        if (a.value.includes(w) || a.bad.includes(w)) status = 'dup';
        else if (!wordFits(wordLetters(q), w)) status = 'letters';
        else if (w.length < wordMin(q)) status = 'short';
        else if (wordSet(q).has(w)) { a.value.push(w); status = 'ok'; }
        else { a.bad.push(w); status = 'unknown'; }
        a.ms = Date.now() - S.qStart;
        send(c, { t: 'wordres', w, status, base: status === 'ok' ? wordBase(q, w) : 0, longest: q.mode === 'longest' });
      }
      save(); sendState(pid); live();
      if (allAnswered()) setTimeout(() => { if (S.phase === 'question' && allAnswered()) reveal(); }, 1500);
    } else if (d.t === 'answer') {
      const pid = c.pid;
      if (!pid || !S.players[pid] || S.phase !== 'question' || d.qi !== S.qi) return;
      const q = QS[S.qi];
      const A = S.answers[S.qi] || (S.answers[S.qi] = {});
      if (A[pid]) { sendState(pid); return; }
      if (Date.now() - S.qStart > q.time * 1000 + 1500) return;   // för sent
      const v = clean(q, d.value);
      if (v === null) return;
      A[pid] = { value: v, ms: Date.now() - S.qStart };
      Music.sfx('answer');
      save(); sendState(pid); live();
      if (allAnswered()) setTimeout(() => { if (S.phase === 'question' && allAnswered()) reveal(); }, 1500);
    }
  }
  function clean(q, v) {
    if (q.type === 'choice') { v = v | 0; return v >= 0 && v < q.options.length ? v : null; }
    if (q.type === 'text') { v = String(v || '').trim().slice(0, 60); return v || null; }
    if (q.type === 'map') {
      if (!v || !isFinite(v.lat) || !isFinite(v.lng)) return null;
      return { lat: +v.lat, lng: +v.lng };
    }
    if (q.type === 'date') {
      v = typeof v === 'number' ? v : String(v || '').slice(0, 20);
      return dateUnits(q, v) === null ? null : v;
    }
    if (q.type === 'number') {
      const n = numAnswers(q).length, arr = Array.isArray(v) ? v : [v];
      if (arr.length !== n) return null;
      const out = arr.map(parseNum);
      if (out.some(x => x === null)) return null;
      return Array.isArray(q.answer) ? out : out[0];
    }
    if (q.type === 'order') {
      // mobilen skickar ordningen som index i den blandade listan → gör om till originalindex
      const perm = (S.perm || {})[S.qi], n = orderItems(q).length;
      if (!perm || !Array.isArray(v) || v.length !== n) return null;
      const seen = new Set(v.map(x => x | 0));
      if (seen.size !== n || [...seen].some(x => x < 0 || x >= n)) return null;
      return v.map(x => perm[x | 0]);
    }
    return null;
  }
  function allAnswered() {
    const A = S.answers[S.qi] || {};
    const active = [...conns.keys()].filter(pid => S.players[pid]);
    if (QS[S.qi].type === 'board') return false;          // svaren står på whiteboarden
    if (QS[S.qi].type === 'words') return active.length > 0 && active.every(pid => A[pid] && A[pid].done);
    return active.length > 0 && active.every(pid => A[pid]);
  }
  // Ordlistan som Set (byggs en gång per fråga)
  const wordSets = new Map();
  function wordSet(q) {
    if (!wordSets.has(q)) wordSets.set(q, new Set((q.words || []).map(normWord)));
    return wordSets.get(q);
  }
  function approved(qi) { return ((S.approved || {})[qi]) || []; }
  // Ett spelares godkända ord: i ordlistan + de som värden godkänt på TV:n
  function validWords(qi, a) { const ap = approved(qi); return a.value.concat(a.bad.filter(w => ap.includes(w))); }

  // ---------- Poäng ----------
  function grade(qi) {
    const q = QS[qi], A = S.answers[qi] || {};
    for (const pid in A) {
      const a = A[pid];
      if (q.type === 'choice') {
        a.correct = a.value === q.answer;
        a.points = a.correct ? Math.round(500 + 500 * Math.max(0, 1 - a.ms / (q.time * 1000))) : 0;
      } else if (q.type === 'text') {
        a.correct = a.override !== undefined ? a.override : textMatch(a.value, q);
        a.points = a.correct ? 1000 : 0;
      } else if (q.type === 'map') {
        a.km = haversine(a.value, q.target);
        a.points = Math.round(1000 * Math.max(0, 1 - a.km / (q.maxKm || 1000)));
        a.correct = a.points > 0;
      } else if (q.type === 'date') {
        a.diff = Math.abs(dateUnits(q, a.value) - dateUnits(q, q.answer));
        a.points = Math.round(1000 * Math.max(0, 1 - a.diff / dateMaxDiff(q)));
        a.correct = a.points > 0;
      } else if (q.type === 'number') {
        const ans = numAnswers(q), val = Array.isArray(a.value) ? a.value : [a.value];
        const parts = ans.map((x, i) => Math.max(0, 1 - Math.abs(val[i] - x) / numLimit(q, i)));
        a.diff = ans.reduce((d, x, i) => d + Math.abs(val[i] - x), 0);
        a.points = Math.round(1000 * parts.reduce((x, y) => x + y, 0) / ans.length);
        a.correct = a.points > 0;
      } else if (q.type === 'board') {
        a.right = a.marks.filter(m => m === true).length;
        a.points = a.right * boardEach(q);
        a.correct = a.right > 0;
      } else if (q.type === 'words') {
        const nLetters = wordLetters(q).length, multi = Object.keys(A).length > 1;
        const ws = validWords(qi, a);
        let pts = 0;
        for (const w of ws) {
          let p = wordBase(q, w);
          if (q.unique !== false && multi && wordCount(qi, w) === 1) p *= 2;     // bara du hittade det
          if (w.length === nLetters) p += q.fullBonus != null ? q.fullBonus : 500; // alla bokstäver
          pts += p;
        }
        a.count = ws.length;
        a.longest = ws.slice().sort((x, y) => y.length - x.length)[0] || '';
        a.raw = q.mode === 'longest' ? a.longest.length : pts;   // ordpoäng (eller längsta ordets längd); skalas om nedan
      } else if (q.type === 'order') {
        a.right = a.value.filter((x, i) => x === i).length;
        a.points = Math.round(1000 * a.right / a.value.length);
        a.correct = a.points > 0;
      }
    }
    // Ordjakt: bästa spelaren får maxPoints, övriga i proportion till sina ordpoäng
    if (q.type === 'words') {
      const best = Math.max(0, ...Object.values(A).map(a => a.raw || 0));
      for (const pid in A) {
        A[pid].points = best ? Math.round((q.maxPoints || 1500) * A[pid].raw / best) : 0;
        A[pid].correct = A[pid].points > 0;
      }
    }
    // Placering för "närmast vinner"-typer
    if (CLOSEST_TYPES.includes(q.type)) closest(qi).forEach((pid, i) => { A[pid].rank = i + 1; });
  }
  // Hur många spelare som hittade ordet w
  function wordCount(qi, w) {
    const A = S.answers[qi] || {};
    return Object.values(A).filter(a => validWords(qi, a).includes(w)).length;
  }
  // Svaren sorterade från bäst till sämst
  function closest(qi) {
    const q = QS[qi], A = S.answers[qi] || {};
    const d = a => q.type === 'map' ? a.km : q.type === 'order' ? -a.right : q.type === 'words' ? -a.count : a.diff;
    return Object.keys(A).sort((x, y) => (A[y].points - A[x].points) || (d(A[x]) - d(A[y])) || (A[x].ms - A[y].ms));
  }
  // Antal svar att visa på TV:n (0 = alla). showTop kan sättas per fråga eller för hela quizet.
  function topN(q) { const n = q.showTop != null ? q.showTop : Q.showTop; return n > 0 ? n : 0; }
  function score(pid) {
    let s = 0;
    for (const qi in S.answers) { const a = S.answers[qi][pid]; if (a && a.points) s += a.points; }
    return s;
  }
  function teamScores() {
    const sum = Q.teams.map(() => 0), n = Q.teams.map(() => 0);
    for (const pid in S.players) { const t = S.players[pid].team; sum[t] += score(pid); n[t]++; }
    return Q.teamScoring === 'average' ? sum.map((s, i) => n[i] ? Math.round(s / n[i]) : 0) : sum;
  }
  function ranking() {
    return Object.keys(S.players).map(pid => Object.assign({ pid, score: score(pid) }, S.players[pid]))
      .sort((a, b) => b.score - a.score);
  }
  function answerText(q) {
    if (q.type === 'map') return q.target.name;
    if (q.type === 'order') return orderItems(q).map(x => x.text).join(' → ');
    if (q.type === 'words') return bestWords(q, 2).join(', ').toUpperCase();
    if (q.type === 'board') return boardParts(q).map(p => p.a).join(' · ');
    return fmtValue(q, q.answer);
  }

  // De längsta orden i ordlistan
  function bestWords(q, n) { return [...wordSet(q)].sort((a, b) => b.length - a.length).slice(0, n); }
  function tiles(qi) {
    const q = QS[qi], letters = wordLetters(q), p = (S.perm || {})[qi];
    return (p || letters.map((_, i) => i)).map(i => letters[i].toUpperCase());
  }

  // Det som skickas till en mobil (aldrig rätt svar under pågående fråga)
  function viewFor(pid) {
    const p = S.players[pid], q = QS[S.qi];
    const v = {
      t: 'state', phase: S.phase, qi: S.qi, total: QS.length, title: Q.title, teams: Q.teams,
      me: { name: p.name, team: p.team, score: score(pid) }, teamScores: teamScores()
    };
    if (q && (S.phase === 'question' || S.phase === 'reveal')) {
      v.q = { type: q.type, text: q.text, options: q.options, center: q.center, zoom: q.zoom, time: q.time,
        mode: q.mode, mapStyle: q.mapStyle || Q.mapStyle, cartoKey: Q.cartoKey, precision: q.precision, min: q.min, max: q.max, start: q.start, bc: q.bc, unit: q.unit, step: q.step,
        fields: q.type === 'number' ? (q.labels || numAnswers(q).map(() => '')) : undefined, ends: q.ends };
      if (q.type === 'order') v.q.items = shownItems(S.qi).map(x => x.text);
      if (q.type === 'words') { v.q.tiles = tiles(S.qi); v.q.minLength = wordMin(q); }
      if (q.type === 'board') v.q.parts = boardParts(q).map(p => p.q);
      const a = (S.answers[S.qi] || {})[pid];
      v.answered = q.type === 'words' ? !!(a && a.done) : !!a;
      if (q.type === 'words') v.words = a ? { ok: a.value, bad: a.bad } : { ok: [], bad: [] };
      v.my = a ? a.value : null;
      if (q.type === 'words' && S.phase === 'reveal') v.answered = !!a;
      if (q.type === 'board') v.answered = S.phase !== 'question';
      if (S.phase === 'question') v.remaining = Math.max(0, q.time * 1000 - (Date.now() - S.qStart));
      else v.result = {
        points: a ? a.points : 0, correct: a ? !!a.correct : false, km: a ? a.km : null, answerText: answerText(q),
        myText: a ? (q.type === 'words' ? `${a.count} ord` : fmtValue(q, a.value)) : '', diff: a ? a.diff : null, right: a ? a.right : null,
        count: a ? a.count : 0, longest: a ? a.longest : '', raw: a ? a.raw : 0,
        marked: q.type === 'board' ? !!(a && a.marks.some(m => m !== null)) : undefined,
        parts: q.type === 'board' ? boardParts(q).length : undefined,
        diffText: a && q.type === 'date' ? fmtDateDiff(q, a.diff) : '',
        rank: a ? a.rank : null, nAnswers: Object.keys(S.answers[S.qi] || {}).length
      };
    }
    if (S.phase === 'scores' || S.phase === 'end') {
      const r = ranking();
      v.rank = r.findIndex(x => x.pid === pid) + 1;
      v.nPlayers = r.length;
    }
    return v;
  }

  // ---------- Spelflöde ----------
  function setPhase(p) { S.phase = p; save(); render(); broadcast(); }
  function shuffle(n) {
    const a = [...Array(n).keys()];
    if (n < 2) return a;
    do {
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    } while (a.every((x, i) => x === i));                       // aldrig redan rätt ordning
    return a;
  }
  // Ordningsfrågans alternativ i den blandade ordning som visas (samma för alla)
  function shownItems(qi) { const it = orderItems(QS[qi]), p = (S.perm || {})[qi] || it.map((_, i) => i); return p.map(i => it[i]); }
  function startQuestion(i) {
    S.qi = i; S.qStart = Date.now(); S.answers[i] = S.answers[i] || {};
    S.perm = S.perm || {};
    if (QS[i].type === 'order' && !S.perm[i]) S.perm[i] = shuffle(orderItems(QS[i]).length);
    if (QS[i].type === 'words' && QS[i].scramble && !S.perm[i]) S.perm[i] = shuffle(wordLetters(QS[i]).length);
    setPhase('question');
  }
  function reveal() {
    if (S.phase !== 'question') return;
    grade(S.qi); setPhase('reveal');
  }
  function next() {
    if (PREVIEW) {
      if (S.phase === 'lobby') return QS.length && startQuestion(0);
      if (S.phase === 'question') return reveal();
      if (S.qi + 1 < QS.length) return startQuestion(S.qi + 1);
      return setPhase('end');
    }
    if (S.phase === 'lobby') { if (QS.length) startQuestion(0); }
    else if (S.phase === 'question') reveal();
    else if (S.phase === 'reveal') setPhase('scores');
    else if (S.phase === 'scores') { if (S.qi + 1 < QS.length) startQuestion(S.qi + 1); else setPhase('end'); }
  }
  function prev() {
    if (!PREVIEW) return;
    if (S.phase === 'reveal') return startQuestion(S.qi);
    if (S.phase === 'end') { S.qi = QS.length - 1; grade(S.qi); return setPhase('reveal'); }
    if (S.phase === 'question' && S.qi > 0) { S.qi--; grade(S.qi); return setPhase('reveal'); }
  }
  function jump(i) { if (PREVIEW && i >= 0 && i < QS.length) startQuestion(i); }
  function resetGame() {
    if (S.phase !== 'end' && !confirm('Starta om från början? Alla poäng nollställs (spelarna är kvar).')) return;
    const players = S.players;
    S = newState(S.room);
    S.players = players;
    save(); render(true); broadcast();
  }
  // Ta bort en spelare (t.ex. gamla testspelare). Mobilen får välja namn och lag igen.
  function kick(pid) {
    const c = conns.get(pid);
    if (c) { send(c, { t: 'kicked' }); conns.delete(pid); setTimeout(() => { try { c.close(); } catch (e) { } }, 400); }
    delete S.players[pid];
    for (const qi in S.answers) delete S.answers[qi][pid];
    save(); render(true);
  }
  function kickAll() {
    if (!confirm('Ta bort alla spelare från lagen?')) return;
    Object.keys(S.players).forEach(kick);
  }
  // Testspelare i ett eget litet fönster, så att TV:n och mobilen syns samtidigt
  let testN = 0;
  function openTest() {
    const w = window.open(joinUrl() + '&t=1', 'testspelare' + (++testN), 'popup,width=420,height=820,left=' + (40 + testN * 30) + ',top=' + (40 + testN * 30));
    if (!w) window.open(joinUrl() + '&t=1', '_blank');
  }
  function toggleText(pid) {
    const a = (S.answers[S.qi] || {})[pid];
    if (!a) return;
    a.override = !a.correct;
    grade(S.qi); save(); render(true); broadcast();
  }

  // Värden rättar en whiteboard: del i (eller -1 = alla) blir rätt/fel; samma klick igen ångrar
  function markBoard(pid, i, val) {
    const q = QS[S.qi], n = boardParts(q).length;
    const A = S.answers[S.qi] || (S.answers[S.qi] = {});
    const a = A[pid] || (A[pid] = { value: null, marks: Array(n).fill(null), ms: 0 });
    if (i < 0) a.marks = Array(n).fill(val);
    else a.marks[i] = a.marks[i] === val ? null : val;
    grade(S.qi); save(); render(true); broadcast();
  }
  function toggleWord(w) {
    S.approved = S.approved || {};
    const ap = S.approved[S.qi] = S.approved[S.qi] || [];
    const i = ap.indexOf(w);
    if (i >= 0) ap.splice(i, 1); else ap.push(w);
    grade(S.qi); save(); render(true); broadcast();
  }

  // ---------- Rendering ----------
  let lastKey = '', map = null;
  function render(force) {
    const key = S.phase + ':' + S.qi;
    if (force || key !== lastKey) { lastKey = key; full(); }
    quitBtn.hidden = S.phase === 'lobby' || S.phase === 'end';
    live();
  }
  // Avsluta-knapp i hörnet under hela quizet: hoppar till vinnaren
  const quitBtn = document.createElement('button');
  quitBtn.className = 'quit'; quitBtn.textContent = '⏹ Avsluta quizet'; quitBtn.hidden = true;
  quitBtn.onclick = () => { if (confirm('Avsluta quizet nu och visa vinnaren?')) setPhase('end'); };
  document.body.appendChild(quitBtn);

  // ---------- YouTube-klipp: spelas i en dold spelare på TV:n ----------
  function clipsOf(q) {
    const c = q.clips || (q.clip ? [q.clip] : []);
    const norm = (x, base) => {
      if (typeof x === 'string') x = { youtube: x };
      const url = String(x.youtube || x.url || ''), m = url.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/);
      const t = url.match(/[?&]t=(\d+)/);
      const st = x.start != null ? x.start : t ? +t[1] : base ? base.startRaw : 0;
      const len = x.length != null ? x.length : base ? base.length : null;
      const start = secs(st);
      return { ...x, startRaw: st, length: len, id: m ? m[1] : url.trim(), start,
        end: x.end != null ? secs(x.end) : (len != null ? start + secs(len) : null) };
    };
    return c.map(x => {
      const main = norm(x);
      // Reservuppladdningar: provas i tur och ordning om YouTube vägrar spela huvudvideon
      main.srcs = [main, ...((typeof x === 'object' && x.alt) || []).map(a => norm(a, main))];
      return main;
    });
  }
  function secs(v) {
    if (typeof v === 'number') return v;
    const p = String(v).trim().split(':').map(Number);
    return p.reduce((a, b) => a * 60 + b, 0);
  }
  function fmtSecs(n) { return Math.floor(n / 60) + ':' + String(Math.round(n % 60)).padStart(2, '0'); }
  function clipBtns(q) {
    const c = clipsOf(q);
    if (!c.length) return '';
    const seq = q.sequence ? `<button class="clipbtn seqbtn" data-clip="seq" data-label="${esc(q.sequence.label || 'Spela medleyt')}"></button>` : '';
    return `<div class="clips ${q.sequence ? 'hasseq' : ''}">${seq}${c.map((x, i) => `<button class="clipbtn ${q.sequence ? 'small' : ''}" data-clip="${i}"
      data-label="${esc(q.sequence ? String(i + 1) : x.label || (c.length > 1 ? 'Låt ' + (i + 1) : 'Spela klippet'))}"></button>`).join('')}</div>
      <p class="cliperr" id="cliperr"></p>`;
  }
  const ytBox = document.createElement('div');
  ytBox.id = 'ytbox'; ytBox.innerHTML = '<div id="ytplayer"></div>';
  document.body.appendChild(ytBox);
  let yt = null, ytReady = false, ytPending = null, ytCur = null, ytTimer = null, ytErrs = {}, ytNext = null;
  function ytLoad() {
    if (window.YT && YT.Player) return ytInit();
    if (document.getElementById('ytapi')) return;
    const sc = document.createElement('script'); sc.id = 'ytapi'; sc.src = 'https://www.youtube.com/iframe_api';
    sc.onerror = () => { ytPending = null; ytErrs.api = true; ytButtons(); };
    window.onYouTubeIframeAPIReady = ytInit; document.head.appendChild(sc);
  }
  function ytInit() {
    if (yt) return;
    yt = new YT.Player('ytplayer', {
      width: '100%', height: '100%',
      playerVars: { controls: 0, disablekb: 1, rel: 0, playsinline: 1, iv_load_policy: 3, fs: 0 },
      events: {
        onReady: () => { ytReady = true; if (ytPending) { const p = ytPending; ytPending = null; ytPlay(p); } },
        onStateChange: e => {
          if (!ytCur) return ytButtons();
          // Räkna bara klippet som igång när RÄTT video spelar från rätt ställe –
          // direkt efter ett byte rapporterar YouTube ofta tid/status från förra videon.
          if (e.data === 1 && !ytCur.started && ytIsCurrent()) ytCur.started = true;
          if (e.data === 0 && ytCur.started) return ytEnded();
          ytButtons();
        },
        onError: e => {
          if (!ytCur) return;
          const cur = ytCur, all = clipsOf(QS[cur.qi])[cur.i].srcs;
          console.warn('YouTube-fel', e.data, 'för', srcOf(cur).id);
          if ((cur.alt || 0) + 1 < all.length) return ytPlay({ ...cur, alt: (cur.alt || 0) + 1 });   // prova reserv
          ytErrs[cur.qi + ':' + cur.i] = e.data;
          ytCur.started = true; ytEnded();
        }
      }
    });
  }
  function srcOf(p) { const c = clipsOf(QS[p.qi])[p.i]; return c.srcs[p.alt || 0] || c; }
  function ytIsCurrent() {
    if (!ytCur || !yt) return false;
    const c = srcOf(ytCur);
    try {
      const vid = yt.getVideoData && yt.getVideoData().video_id;
      if (vid && vid !== c.id) return false;
      const t = yt.getCurrentTime();
      return t >= c.start - 2 && t <= c.start + 6;   // nära klippets egen start, inte förra låtens tid
    } catch (e) { return false; }
  }
  function ytPlay(p) {
    Music.stop(0.3);
    const c = srcOf(p);
    ytCur = { ...p, started: false }; ytBox.classList.toggle('show', !!c.show);
    if (!ytReady) { ytPending = p; ytButtons(); return ytLoad(); }
    const o = { videoId: c.id, startSeconds: c.start };
    if (c.end != null) o.endSeconds = c.end;
    yt.loadVideoById(o);
    if (c.volume != null) yt.setVolume(c.volume);
    clearInterval(ytTimer);
    ytTimer = setInterval(() => {   // reserv om endSeconds inte respekteras
      if (!ytCur || !yt.getCurrentTime) return;
      if (!ytCur.started) {
        if (yt.getPlayerState && yt.getPlayerState() === 1 && ytIsCurrent()) ytCur.started = true;
        return ytButtons();
      }
      if (c.end != null && yt.getCurrentTime() >= c.end + .3) ytEnded();
      ytButtons();
    }, 250);
    ytButtons();
  }
  // Ett klipp tog slut av sig självt: i ett medley går vi vidare till nästa
  function ytEnded() {
    const cur = ytCur;
    if (!cur || !cur.seq) return ytStop();
    const q = QS[cur.qi], n = clipsOf(q).length;
    if (cur.i + 1 >= n) return ytStop();
    clearInterval(ytTimer);
    try { yt.stopVideo(); } catch (e) {}   // stop (inte paus) nollställer tiden inför nästa låt
    const gap = q.sequence && q.sequence.gap != null ? q.sequence.gap : 1;
    ytCur = { ...cur, gap: true }; ytButtons();
    ytNext = setTimeout(() => { ytNext = null; if (ytCur && ytCur.seq) ytPlay({ qi: cur.qi, i: cur.i + 1, seq: true }); }, gap * 1000);
  }
  function ytStop() {
    clearTimeout(ytNext); ytNext = null;
    clearInterval(ytTimer); ytCur = null; ytPending = null; ytBox.classList.remove('show');
    try { if (yt && yt.stopVideo) yt.stopVideo(); } catch (e) {}
    ytButtons();
  }
  function ytToggle(i) {
    if (i === 'seq') {
      if (ytCur && ytCur.qi === S.qi && ytCur.seq) return ytStop();
      clearTimeout(ytNext); return ytPlay({ qi: S.qi, i: 0, seq: true });
    }
    if (ytCur && ytCur.qi === S.qi && ytCur.i === i && !ytCur.seq) return ytStop();
    clearTimeout(ytNext); ytPlay({ qi: S.qi, i });
  }
  function ytButtons() {
    const c = QS[S.qi] ? clipsOf(QS[S.qi]) : [];
    const errBox = document.getElementById('cliperr');
    if (errBox) {
      const bad = c.map((x, i) => ytErrs[S.qi + ':' + i] ? `${x.label || 'Klipp ' + (i + 1)}: ${[101, 150].includes(ytErrs[S.qi + ':' + i]) ? 'YouTube tillåter inte att videon spelas här' : 'YouTube-fel ' + ytErrs[S.qi + ':' + i]}` : '').filter(Boolean);
      errBox.textContent = bad.length ? '⚠ ' + bad.join(' · ') : '';
    }
    document.querySelectorAll('[data-clip]').forEach(b => {
      if (b.dataset.clip === 'seq') {
        const on = ytCur && ytCur.qi === S.qi && ytCur.seq;
        b.classList.toggle('playing', !!on);
        let t = '▶ ' + b.dataset.label;
        if (on) {
          const x = srcOf(ytCur), st = yt && yt.getPlayerState ? yt.getPlayerState() : -1;
          const part = 'låt ' + (ytCur.i + 1) + ' av ' + c.length;
          if (ytCur.gap) t = '⏹ ' + part + ' · nästa…';
          else if (!ytReady || !ytCur.started || st === 3 || st === -1 || st === 5) t = '⏹ ' + part + ' · laddar…';
          else t = '⏹ ' + part + (x.end != null ? ' · ' + fmtSecs(Math.max(0, x.end - yt.getCurrentTime())) + ' kvar' : '');
        }
        b.textContent = t; return;
      }
      const i = +b.dataset.clip, on = ytCur && ytCur.qi === S.qi && ytCur.i === i && (!ytCur.seq || !ytCur.gap);
      const err = ytErrs[S.qi + ':' + i] || (on ? null : ytErrs.api && 'api');
      b.classList.toggle('playing', !!on); b.classList.toggle('err', !!err);
      let t = '▶ ' + b.dataset.label;
      if (on && b.classList.contains('small')) { b.classList.remove('err'); b.textContent = '♪ ' + b.dataset.label; return; }
      const x = on ? srcOf(ytCur) : c[i];
      if (on) {
        const st = yt && yt.getPlayerState ? yt.getPlayerState() : -1;
        if (!ytReady || !ytCur.started || st === 3 || st === -1 || st === 5) t = '⏳ Laddar…';
        else { const now = yt.getCurrentTime ? yt.getCurrentTime() : x.start;
          t = '⏹ ' + b.dataset.label + ' · ' + (x.end != null ? fmtSecs(Math.max(0, x.end - now)) + ' kvar' : fmtSecs(now)); }
      } else if (err && b.classList.contains('small')) t = '⚠ ' + b.dataset.label;
      else if (err) t = err === 101 || err === 150 ? '⚠ ' + b.dataset.label + ' – får inte spelas inbäddat' : err === 'api' ? '⚠ YouTube nås inte' : '⚠ ' + b.dataset.label + ' – fel ' + err;
      b.textContent = t;
    });
  }

  // Ljud: musik under frågor (inte på frågor med egna klipp), effekter vid fasbyten
  let soundKey = null;
  function soundForPhase() {
    const q = QS[S.qi], key = S.phase + '|' + S.qi;
    if (key === soundKey) return;
    const prev = soundKey; soundKey = key;
    if (S.phase === 'question' && q) {
      Music.sfx('start');
      if (q.music !== false && !clipsOf(q).length) Music.question(S.qi);
      else Music.stop(0.3);
    } else if (S.phase === 'reveal') {
      Music.sfx('reveal');
    } else Music.stop();
  }
  function full() {
    soundForPhase();
    if (map) { map.remove(); map = null; }
    if (ytCur && (ytCur.qi !== S.qi || S.phase === 'lobby' || S.phase === 'end')) ytStop();
    const q = QS[S.qi];
    if (S.phase === 'lobby') app.innerHTML = lobbyHTML();
    else if (S.phase === 'question') { app.innerHTML = questionHTML(q); if (q.showMap) drawShowMap(q); }
    else if (S.phase === 'reveal') { app.innerHTML = revealHTML(q); if (q.type === 'map') drawMap(q); }
    else app.innerHTML = scoresHTML(S.phase === 'end');
    const go = $('#go');
    if (go) go.onclick = () => { go.blur(); next(); };
    const rs = $('#reset');
    if (rs) rs.onclick = resetGame;
    const tb = $('#test'); if (tb) tb.onclick = openTest;
    ['imgdir', 'imgfiles'].forEach(id => { const el = $('#' + id); if (el) el.onchange = () => pickImgs(el.files); });
    const ic = $('#imgclear'); if (ic) ic.onclick = clearImgs;
    imgStatus();
    const ka = $('#kickall'); if (ka) ka.onclick = kickAll;
    document.querySelectorAll('[data-toggle]').forEach(el => el.onclick = () => toggleText(el.dataset.toggle));
    document.querySelectorAll('[data-approve]').forEach(el => el.onclick = () => toggleWord(el.dataset.approve));
    document.querySelectorAll('[data-clip]').forEach(el => el.onclick = () => { el.blur(); ytToggle(el.dataset.clip === 'seq' ? 'seq' : +el.dataset.clip); });
    ytButtons();
    document.querySelectorAll('[data-mark]').forEach(el => el.onclick = () => { const [pid, i, v] = el.dataset.mark.split('|'); markBoard(pid, +i, v === '1'); });
    document.querySelectorAll('[data-markall]').forEach(el => el.onclick = () => { const [pid, v] = el.dataset.markall.split('|'); markBoard(pid, -1, v === '1'); });
  }

  function joinUrl() { return new URL('play.html?r=' + S.room, location.href).href; }
  function qrImg(text) {
    try { const qr = qrcode(0, 'M'); qr.addData(text); qr.make(); return qr.createImgTag(8, 8, 'QR-kod'); }
    catch (e) { return '<p class="hint">(QR-koden kunde inte skapas)</p>'; }
  }
  function head(q) {
    return `<div class="qtop"><span class="badge">Fråga ${S.qi + 1} / ${QS.length}</span>
      <span class="badge alt">${TYPE_LABEL[q.type]}</span></div>`;
  }

  function lobbyHTML() {
    const url = joinUrl();
    return `<div class="lobby">
      <div class="card join">
        <h1 class="title">${esc(Q.title)}</h1>
        <p class="lead">Skanna med mobilen för att vara med</p>
        <div class="qr">${qrImg(url)}</div>
        <div class="code">Kod <b>${S.room}</b></div>
        <div class="url">${esc(url.replace(/^https?:\/\//, ''))}</div>
      </div>
      <div class="side">
        <div id="teams" class="teams"></div>
        <button class="btn big" id="go">Starta quizet ▶</button>
        <p class="hint" id="imgstatus"></p>
        <p class="hint"><label class="link">välj bildmapp på datorn<input type="file" id="imgdir" webkitdirectory multiple hidden></label> ·
          <label class="link">välj bildfiler<input type="file" id="imgfiles" accept="image/*" multiple hidden></label> ·
          <button class="link" id="imgclear">glöm bilderna</button></p>
        <p class="hint">Mellanslag = nästa steg ·
          <a class="link" href="host.html?granska" target="_blank">granska frågorna</a> ·
          <button class="link" id="test">öppna testspelare</button> ·
          <button class="link" id="kickall">ta bort alla spelare</button> ·
          <button class="link" id="reset">nollställ poäng</button></p>
      </div></div>`;
  }

  function questionHTML(q) {
    let body;
    if (q.type === 'choice' && q.images) body = imgOpts(q);
    else if (q.type === 'choice') {
      body = `<div class="opts">${q.options.map((o, i) =>
        `<div class="opt" style="--c:${OPT_COLORS[i % 4]}"><span class="shape">${OPT_SHAPES[i % 4]}</span><span class="otext">${esc(o)}</span></div>`).join('')}</div>`;
    } else if (q.type === 'text') body = `<p class="hint big">✍️ Skriv ditt svar på mobilen</p>`;
    else if (q.type === 'board') {
      const ps = boardParts(q).filter(p => p.q);
      body = (ps.length ? `<ol class="bparts">${ps.map(p => `<li>${esc(p.q)}</li>`).join('')}</ol>` : '') +
        `<p class="hint big">✍️ (skriv ${ps.length > 1 ? 'dina svar' : 'ditt svar'} på whiteboarden)</p>`;
    }
    else if (q.type === 'date') body = `<p class="hint big">📅 Ställ in ${{ day: 'datumet', month: 'månad och år', year: 'årtalet' }[datePrecision(q)]} på mobilen</p>`;
    else if (q.type === 'number') body = (Array.isArray(q.labels) ? `<ol class="bparts">${q.labels.map(l => `<li>${esc(l)}</li>`).join('')}</ol>` : '') +
      `<p class="hint big">🔢 Skriv ${Array.isArray(q.answer) ? 'dina svar' : 'din gissning'} på mobilen${q.unit ? ` (${esc(q.unit)})` : ''}</p>`;
    else if (q.type === 'order') body = `<div class="olist">${q.ends ? `<div class="oend">${esc(q.ends[0])}</div>` : ''}
      ${shownItems(S.qi).map(x => `<div class="oitem tv">${esc(x.text)}</div>`).join('')}
      ${q.ends ? `<div class="oend">${esc(q.ends[1])}</div>` : ''}</div>
      <p class="hint">🔀 Dra alternativen i rätt ordning på mobilen</p>`;
    else if (q.type === 'words') body = `<div class="tiles">${tiles(S.qi).map(c => `<span class="tile">${esc(c)}</span>`).join('')}</div>
      <p class="hint center">${q.mode === 'longest'
        ? `🔤 Hitta det längsta ordet! Skicka gärna flera – ditt längsta räknas · längst får ${q.maxPoints || 1500} p`
        : `🔤 Bilda ord på mobilen · minst ${wordMin(q)} bokstäver · längre ord ger fler ordpoäng${q.unique !== false ? ' · ord som bara du hittar ger dubbelt' : ''} · bäst får ${q.maxPoints || 1500} p`}</p>`;
    else body = `<p class="hint big">📍 Sätt ut en kartnål på mobilen</p>`;
    return `<div class="qwrap ${q.image || q.showMap ? 'hasimg' : ''} ${clipsOf(q).length ? 'hasclips' : ''}">${head(q)}
      <div class="timer"><div class="bar" id="bar"></div><span id="secs"></span></div>
      <h2 class="qtext">${esc(q.text)}</h2>
      ${clipBtns(q)}
      ${q.image ? `<div class="qimgwrap"><img src="${esc(imgSrc(q.image))}" alt=""></div>` : ''}
      ${q.showMap ? `<div class="mapside"><div id="qmap" class="qmap"></div>${body}</div>` : body}
      <div class="qfoot"><div id="answered" class="answered"></div>
      <div class="ctrl"><button class="btn" id="go">Visa svar</button></div></div></div>`;
  }

  function revealHTML(q) {
    const A = S.answers[S.qi] || {}, P = S.players;
    const pl = pid => P[pid] || { name: '?', team: 0 };
    let body;
    if (q.type === 'choice' && q.images) {
      body = imgOpts(q, i => {
        const who = Object.keys(A).filter(pid => A[pid].value === i).map(pid => esc(pl(pid).name));
        return { cls: i === q.answer ? 'right' : 'wrong', mark: i === q.answer ? '✓' : '',
          html: `<span class="iwho"><b>${who.length}</b> ${who.join(', ')}</span>` };
      });
    } else if (q.type === 'choice') {
      body = `<div class="opts">${q.options.map((o, i) => {
        const who = Object.keys(A).filter(pid => A[pid].value === i).map(pid => esc(pl(pid).name));
        return `<div class="opt ${i === q.answer ? 'right' : 'wrong'}" style="--c:${OPT_COLORS[i % 4]}">
          <span class="shape">${i === q.answer ? '✓' : OPT_SHAPES[i % 4]}</span>
          <span class="otext">${esc(o)}<small>${who.join(', ')}</small></span>
          <span class="cnt">${who.length}</span></div>`;
      }).join('')}</div>`;
    } else if (q.type === 'board') {
      const ps = boardParts(q), multi = ps.length > 1;
      const ids = Object.keys(P).sort((a, b) => (P[a].team - P[b].team) || P[a].name.localeCompare(P[b].name, 'sv'));
      const mk = pid => (A[pid] && A[pid].marks) || ps.map(() => null);
      const state = m => m.every(x => x === null) ? '' : m.every(x => x === true) ? 'ok' : m.every(x => x === false) ? 'no' : (m.some(x => x === true) ? 'part' : 'no');
      body = `<ol class="bparts answers">${ps.map(p => `<li>${p.q ? esc(p.q) + ' → ' : ''}<b>${esc(p.a)}</b></li>`).join('')}</ol>
        <div class="bcards">${ids.map(pid => {
          const m = mk(pid), pts = A[pid] ? A[pid].points : 0;
          const btns = (i, extra) => `<span class="bbtns ${extra || ''}"><button class="bok ${m[i] === true ? 'on' : ''}" data-mark="${esc(pid)}|${i}|1">✓</button><button class="bno ${m[i] === false ? 'on' : ''}" data-mark="${esc(pid)}|${i}|0">✗</button></span>`;
          return `<div class="bcard ${state(m)}" style="--c:${TEAM_COLORS[pl(pid).team % 4]}">
            <div class="bhead"><span class="bname">${esc(pl(pid).name)}</span>${multi ? `<span class="bpts">+${pts}</span>` : btns(0)}</div>
            ${multi ? `<div class="brows">${ps.map((_, i) => `<span class="brow"><span class="bnum">${i + 1}</span>${btns(i)}</span>`).join('')}</div>
              <div class="ball"><button data-markall="${esc(pid)}|1">alla ✓</button><button data-markall="${esc(pid)}|0">alla ✗</button></div>` : ''}
          </div>`;
        }).join('') || '<p class="hint">Inga spelare</p>'}</div>
        <p class="hint">Rätta mot whiteboardsen: ✓ = rätt, ✗ = fel. Klicka igen för att ångra. ${multi ? `${boardEach(q)} p per rätt delsvar.` : ''}</p>`;
    } else if (q.type === 'text') {
      const ids = Object.keys(A).sort((a, b) => (A[b].correct ? 1 : 0) - (A[a].correct ? 1 : 0));
      body = `<div class="answer">Rätt svar: <b>${esc(q.answer)}</b></div>
        <div class="cards">${ids.map(pid => `<button class="acard ${A[pid].correct ? 'ok' : 'no'}" data-toggle="${esc(pid)}" style="--c:${TEAM_COLORS[pl(pid).team % 4]}">
          <span class="aname">${esc(pl(pid).name)}</span><span class="aval">${esc(A[pid].value)}</span>
          <span class="amark">${A[pid].correct ? '✓' : '✗'}</span></button>`).join('') || '<p class="hint">Inga svar</p>'}</div>
        <p class="hint">Klicka på ett svar för att ändra rätt/fel</p>`;
    } else if (q.type === 'map') {
      const ids = shown(q);
      body = `<div class="mapwrap"><div id="map"></div>
        <ol class="maplist">${ids.map(pid => `<li style="--c:${TEAM_COLORS[pl(pid).team % 4]}">
          <b>${esc(pl(pid).name)}</b><span>${fmtKm(A[pid].km)}</span><span class="pts">+${A[pid].points}</span></li>`).join('') || '<li>Inga nålar</li>'}</ol></div>${summary(q)}`;
    } else if (q.type === 'words') {
      const ids = shown(q), found = new Map();
      for (const pid in A) for (const w of validWords(S.qi, A[pid])) {
        if (!found.has(w)) found.set(w, []);
        found.get(w).push(pl(pid).name);
      }
      const longest = [...found.keys()].sort((a, b) => b.length - a.length || a.localeCompare(b, 'sv')).slice(0, 8);
      const missed = (q.words || []).map(normWord).filter(w => !found.has(w) && w.length >= Math.max(5, wordMin(q))).slice(0, 10);
      const unknown = {};
      for (const pid in A) for (const w of A[pid].bad) unknown[w] = (unknown[w] || 0) + 1;
      const ap = approved(S.qi), unk = Object.keys(unknown).sort();
      body = `<div class="wordgrid">
        <ol class="maplist">${ids.map(pid => `<li style="--c:${TEAM_COLORS[pl(pid).team % 4]}">
          <b>${esc(pl(pid).name)}</b><span>${q.mode === 'longest' ? `${A[pid].raw} bokstäver` : `${A[pid].count} ord · ${A[pid].raw} ordp.`}</span><span class="pts">+${A[pid].points} <small>${esc((A[pid].longest || '').toUpperCase())}</small></span></li>`).join('') || '<li>Inga ord</li>'}</ol>
        <div class="wcol"><h3>Längsta orden</h3>${longest.map(w => `<div class="wrow"><b>${esc(w.toUpperCase())}</b><span>${esc(found.get(w).join(', '))}</span></div>`).join('') || '<p class="hint">Inga ord</p>'}</div>
        <div class="wcol"><h3>Ingen hittade</h3><div class="wchips">${missed.map(w => `<span class="wchip">${esc(w.toUpperCase())}</span>`).join('')}</div>
          ${unk.length ? `<h3>Finns inte i ordlistan</h3><div class="wchips">${unk.map(w => `<button class="wchip unk ${ap.includes(w) ? 'ok' : ''}" data-approve="${esc(w)}">${ap.includes(w) ? '✓ ' : ''}${esc(w.toUpperCase())}${unknown[w] > 1 ? ` ×${unknown[w]}` : ''}</button>`).join('')}</div>
          <p class="hint">Klicka på ett ord för att godkänna det</p>` : ''}</div>
      </div>${summary(q)}`;
    } else if (q.type === 'order') {
      const ids = shown(q), n = orderItems(q).length;
      body = `<div class="mapwrap"><div class="olist">${q.ends ? `<div class="oend">${esc(q.ends[0])}</div>` : ''}
          ${orderItems(q).map((x, i) => `<div class="oitem tv right"><span class="onum">${i + 1}</span><span class="otxt">${esc(x.text)}</span>${x.info ? `<span class="oinfo">${esc(x.info)}</span>` : ''}</div>`).join('')}
          ${q.ends ? `<div class="oend">${esc(q.ends[1])}</div>` : ''}</div>
        <ol class="maplist">${ids.map(pid => `<li style="--c:${TEAM_COLORS[pl(pid).team % 4]}">
          <b>${esc(pl(pid).name)}</b><span>${A[pid].right}/${n} rätt</span><span class="pts">+${A[pid].points}</span></li>`).join('') || '<li>Inga svar</li>'}</ol></div>${summary(q)}`;
    } else {
      // datum och siffror: tidslinje/tallinje + lista
      const ids = shown(q), multi = q.type === 'number' && Array.isArray(q.answer);
      const val = pid => q.type === 'date' ? dateUnits(q, A[pid].value) : A[pid].value;
      const sub = pid => q.type === 'date' ? fmtDateDiff(q, A[pid].diff) : A[pid].diff === 0 ? 'exakt rätt' : `${fmtNum(A[pid].diff)} ifrån`;
      body = `${multi ? '' : lineHTML(q, ids, val)}
        <ol class="maplist cols">${ids.map((pid, i) => `<li style="--c:${TEAM_COLORS[pl(pid).team % 4]}">
          <b>${i + 1}. ${esc(pl(pid).name)}</b><span>${esc(fmtValue(q, A[pid].value))}</span><span class="pts">+${A[pid].points} <small>${esc(sub(pid))}</small></span></li>`).join('') || '<li>Inga svar</li>'}</ol>${summary(q)}`;
    }
    return `<div class="qwrap reveal">${head(q)}
      <h2 class="qtext small">${esc(q.text)}</h2>
      ${clipBtns(q)}
      ${q.type === 'map' ? `<div class="answer">⭐ ${esc(q.target.name)}</div>` : ''}
      ${q.type === 'date' || q.type === 'number' ? `<div class="answer">Rätt svar: <b>${esc(answerText(q))}</b></div>` : ''}
      ${q.type === 'order' ? `<div class="answer">Rätt ordning:</div>` : ''}
      ${q.type === 'words' ? `<div class="answer">Längsta möjliga: <b>${esc(answerText(q))}</b> · ${wordSet(q).size} ord i ordlistan</div>` : ''}
      ${body}
      <div class="ctrl"><button class="btn" id="go">${PREVIEW ? (S.qi + 1 < QS.length ? 'Nästa fråga ▶' : 'Till slutet ▶') : 'Visa ställning'}</button></div></div>`;
  }

  function shown(q) { const ids = closest(S.qi), n = topN(q); return n ? ids.slice(0, n) : ids; }
  function summary(q) {
    const A = S.answers[S.qi] || {}, all = Object.keys(A).length, n = topN(q);
    if (!n || all <= n) return '';
    const got = Object.values(A).filter(a => a.points > 0).length;
    return `<p class="hint">Topp ${n} av ${all} svar · ${got} av ${all} fick poäng · alla ser sin placering på mobilen</p>`;
  }
  // Horisontell tidslinje/tallinje med rätt svar och gästernas svar
  function lineHTML(q, ids, val) {
    const A = S.answers[S.qi] || {};
    const correct = q.type === 'date' ? dateUnits(q, q.answer) : q.answer;
    const xs = ids.map(val).concat([correct]);
    let lo = Math.min(...xs), hi = Math.max(...xs);
    if (hi === lo) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.06, allPos = xs.every(x => x >= 0);
    lo -= pad; hi += pad;
    if (q.type === 'number' && allPos) lo = Math.max(lo, 0);
    const pos = x => ((x - lo) / (hi - lo) * 100).toFixed(2);
    const lbl = x => q.type === 'number' ? fmtNum(x) : unitsLabel(q, x);
    const dots = ids.map((pid, i) => {
      const p = S.players[pid] || { name: '?', team: 0 };
      return `<div class="ldot ${i % 2 ? 'up2' : 'up'}" style="left:${pos(val(pid))}%;--c:${TEAM_COLORS[p.team % 4]}"><span>${esc(p.name)}</span></div>`;
    }).join('');
    return `<div class="line"><div class="laxis"></div>${dots}
      <div class="lstar" style="left:${pos(correct)}%">⭐<span>${esc(answerText(q))}</span></div>
      <span class="lend l">${esc(lbl(Math.round(lo)))}</span><span class="lend r">${esc(lbl(Math.round(hi)))}</span></div>`;
  }

  // showMap: { lat, lng, zoom, style } – en karta med en nål på TV:n under frågan, i stället för en bild
  function drawShowMap(q) {
    const el = $('#qmap'), sm = q.showMap;
    if (!el || typeof L === 'undefined') return;
    const ll = [sm.lat, sm.lng];
    map = L.map(el, { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false })
      .setView(sm.center || ll, sm.zoom || 7);
    mapLayer(sm.style || Q.mapStyle, Q.cartoKey, { detectRetina: true }).addTo(map);
    setTimeout(() => map && map.invalidateSize(), 50);
    if (sm.marker !== false) L.circleMarker(ll, { radius: 14, color: '#fff', weight: 4, fillColor: '#f5c84c', fillOpacity: 1 }).addTo(map);
  }
  function drawMap(q) {
    if (typeof L === 'undefined') return;
    const A = S.answers[S.qi] || {};
    map = L.map('map', { zoomControl: false, attributionControl: true });
    mapLayer(q.revealStyle || Q.revealStyle || 'labels', Q.cartoKey).addTo(map);
    const t = [q.target.lat, q.target.lng], pts = [t];
    for (const pid of shown(q)) {
      const p = S.players[pid] || { name: '?', team: 0 }, a = A[pid], ll = [a.value.lat, a.value.lng];
      const col = TEAM_COLORS[p.team % 4];
      L.polyline([t, ll], { color: col, weight: 3, dashArray: '6 8' }).addTo(map);
      L.circleMarker(ll, { radius: 10, color: '#fff', weight: 3, fillColor: col, fillOpacity: 1 }).addTo(map)
        .bindTooltip(esc(p.name), { permanent: true, direction: 'right', className: 'tip' });
      pts.push(ll);
    }
    L.marker(t, { icon: L.divIcon({ className: 'star', html: '⭐', iconSize: [44, 44], iconAnchor: [22, 22] }) }).addTo(map);
    if (pts.length > 1) map.fitBounds(pts, { padding: [70, 70], maxZoom: 13 });
    else map.setView(t, 6);
  }

  function scoresHTML(end) {
    const ts = teamScores(), max = Math.max(1, ...ts);
    const order = Q.teams.map((n, i) => ({ n, i, s: ts[i] })).sort((a, b) => b.s - a.s);
    const tie = order.length > 1 && order[0].s === order[1].s;
    const title = end ? (tie ? '🎆 Oavgjort! 🎆' : `🎆 ${esc(order[0].n)} vinner! 🎆`) : `Ställning efter fråga ${S.qi + 1}`;
    const bars = Q.teams.map((n, i) => `<div class="tbar" style="--c:${TEAM_COLORS[i % 4]}">
      <span class="tname">${esc(n)}</span><div class="track"><div class="fill" style="width:${ts[i] / max * 100}%"></div></div>
      <span class="tscore">${ts[i]}</span></div>`).join('');
    const pl = ranking().map(p => `<li style="--c:${TEAM_COLORS[p.team % 4]}"><span>${esc(p.name)}</span><b>${p.score}</b></li>`).join('');
    const btn = end ? `<button class="btn alt" id="kickall">Töm lagen</button><button class="btn" id="reset">Till lobbyn – spela igen</button>`
      : `<button class="btn" id="go">${S.qi + 1 < QS.length ? 'Nästa fråga ▶' : 'Visa vinnaren 🏆'}</button>`;
    return `<div class="scores ${end ? 'end' : ''}"><h1 class="title">${title}</h1>
      <div class="bars">${bars}</div><ol class="plist">${pl}</ol><div class="ctrl">${btn}</div></div>`;
  }

  // Delar som uppdateras utan att hela skärmen ritas om
  function live() {
    const st = $('#status');
    if (st) st.innerHTML = `<span class="dot ${peerOk ? 'ok' : 'bad'}"></span>${typeof Peer === 'undefined' ? 'PeerJS saknas (internet?)' : peerOk ? 'Online' : 'Ansluter…'}
      · Kod <b>${S.room}</b> · ${conns.size} anslutna`;
    const t = $('#teams');
    if (t) t.innerHTML = Q.teams.map((name, i) => {
      const chips = Object.keys(S.players).filter(pid => S.players[pid].team === i)
        .map(pid => `<span class="chip ${conns.has(pid) ? '' : 'off'}">${esc(S.players[pid].name)}${S.phase === 'lobby' ? `<button class="kick" data-kick="${esc(pid)}" title="Ta bort">✕</button>` : ''}</span>`).join('');
      return `<div class="team" style="--c:${TEAM_COLORS[i % 4]}"><h3>${esc(name)}</h3>${chips || '<span class="empty">Inga spelare än</span>'}</div>`;
    }).join('');
    if (t) t.onclick = ev => { const b = ev.target.closest('[data-kick]'); if (b) kick(b.dataset.kick); };
    const an = $('#answered');
    if (an && S.phase === 'question') {
      const A = S.answers[S.qi] || {};
      const ids = Object.keys(S.players).filter(pid => conns.has(pid) || A[pid]);
      if (QS[S.qi].type === 'board') { an.innerHTML = `<div class="count">✍️ ${ids.length} spelare skriver på sina whiteboards – du rättar när svaret visas</div>`; tick(); return; }
      an.innerHTML = (QS[S.qi].type === 'words'
        ? `<div class="count">Antal ord · ${Object.values(A).filter(a => a.done).length} / ${ids.length} är klara</div>`
        : `<div class="count">${Object.keys(A).length} / ${ids.length} har svarat</div>`) +
        (QS[S.qi].type === 'words'
          ? ids.map(pid => `<span class="chip ${A[pid] && A[pid].done ? 'done' : ''}" style="--c:${TEAM_COLORS[S.players[pid].team % 4]}">${A[pid] && A[pid].done ? '✓ ' : ''}${esc(S.players[pid].name)} · ${A[pid] ? A[pid].value.length + A[pid].bad.length : 0}</span>`).join('')
          : ids.map(pid => `<span class="chip ${A[pid] ? 'done' : ''}" style="--c:${TEAM_COLORS[S.players[pid].team % 4]}">${A[pid] ? '✓ ' : ''}${esc(S.players[pid].name)}</span>`).join(''));
    }
    tick();
  }
  function tick() {
    if (S.phase !== 'question') return;
    const q = QS[S.qi], rem = q.time * 1000 - (Date.now() - S.qStart);
    const bar = $('#bar'), secs = $('#secs');
    if (bar) bar.style.width = Math.max(0, rem / (q.time * 1000) * 100) + '%';
    if (secs) secs.textContent = Math.max(0, Math.ceil(rem / 1000));
    if (PREVIEW) { if (bar) bar.style.width = '100%'; if (secs) secs.textContent = q.time; return; }
    if (q.music !== false && !clipsOf(q).length) Music.countdown(rem);
    if (rem <= 0) { Music.sfx('timeup'); reveal(); }
  }

  // ---------- Start ----------
  document.addEventListener('keydown', e => {
    if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.code === 'Space' || e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft' || e.key === 'Backspace') { e.preventDefault(); prev(); }
  });
  const sndBtn = document.createElement('button');
  sndBtn.className = 'fsbtn sndbtn';
  const SND = ['🔇', '🔉', '🔊'], SNDT = ['Ljud av', 'Ljud lågt', 'Ljud på'];
  const showSnd = () => { sndBtn.textContent = SND[Music.level]; sndBtn.title = SNDT[Music.level] + ' (M)'; };
  const cycleSnd = () => {
    const l = Music.setLevel((Music.level + 2) % 3);   // 2 → 1 → 0 → 2
    showSnd();
    if (l > 0 && S.phase === 'question' && !Music.playing && QS[S.qi] && QS[S.qi].music !== false && !clipsOf(QS[S.qi]).length) Music.question(S.qi);
  };
  sndBtn.onclick = e => { e.currentTarget.blur(); cycleSnd(); };
  document.body.appendChild(sndBtn); showSnd();
  document.addEventListener('keydown', e => { if (e.key === 'm' || e.key === 'M') { if (!['INPUT', 'TEXTAREA'].includes(e.target.tagName)) cycleSnd(); } });
  $('#fs').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => { });
  };
  setInterval(tick, 200);
  if (PREVIEW) {
    document.body.classList.add('preview');
    const bar = document.createElement('div'); bar.className = 'pvbar';
    bar.innerHTML = `<b>👀 Granskningsläge</b><button id="pvprev">◀</button><select id="pvjump"></select><button id="pvnext">▶</button>
      <span>→/mellanslag nästa · ← tillbaka</span>`;
    document.body.appendChild(bar);
    const sel = bar.querySelector('#pvjump');
    sel.innerHTML = QS.map((q, i) => `<option value="${i}">${i + 1}. ${esc((q.text || '').slice(0, 50))}</option>`).join('');
    sel.onchange = () => { jump(+sel.value); sel.blur(); };
    bar.querySelector('#pvprev').onclick = e => { e.target.blur(); prev(); };
    bar.querySelector('#pvnext').onclick = e => { e.target.blur(); next(); };
    setInterval(() => { if (document.activeElement !== sel) sel.value = S.qi || 0; }, 300);
    document.title = 'Granska · ' + document.title;
    const n = parseInt(new URLSearchParams(location.search).get('granska'), 10);
    if (n >= 1 && n <= QS.length) startQuestion(n - 1); else if (QS.length) startQuestion(0);
  }
  render(true);
  if (!PREVIEW) startPeer();
  loadLocalImgs();
  window.__quizHost = { get S() { return S; }, next, prev, jump };   // för felsökning i konsolen
})();
