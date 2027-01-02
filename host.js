// TV-sidan: håller spelet, tar emot svar och räknar poäng
(function () {
  'use strict';
  const Q = window.QUIZ, QS = Q.questions, STORE = 'nyarsquiz-host-v1' + (Q.storeKey ? '-' + Q.storeKey : '');
  // Bildalternativ: flervalsfråga med images – alternativen heter A, B, C, D om inget annat anges
  QS.forEach(q => { if (q.type === 'choice' && Array.isArray(q.images) && !q.options) q.options = q.images.map((_, i) => 'ABCDEFGH'[i]); });
  const LETTERS = 'ABCDEFGH';

  // ---------- Bilder från en mapp på datorn ----------
  // Bilderna (t.ex. pressbilder) publiceras aldrig: värden väljer en mapp på datorn
  // (gärna Google Drive-mappen) en gång. Filerna sparas i webbläsaren (IndexedDB)
  // och används när questions.js nämner samma filnamn, t.ex. image: 'bilder/caracas.jpg'.
  const localImgs = new Map();                                   // filnamn → objekt-URL
  const imgName = p => String(p || '').split('/').pop().toLowerCase();
  const imgStem = n => n.replace(/\.[a-z0-9]+$/, '');
  // Hitta bilden i den valda mappen; filändelsen (.jpg/.jpeg/.png …) behöver inte stämma
  function imgSrc(p) {
    const n = imgName(p); if (localImgs.has(n)) return localImgs.get(n);
    const st = imgStem(n); for (const [k, v] of localImgs) if (imgStem(k) === st) return v;
    return p;
  }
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
      return `<div class="iopt ${e.cls}" style="--c:${OPT_COLORS[i % 4]}"><div class="ibox"><img src="${esc(imgSrc(src))}" alt="">
        <span class="ilabel"><span class="shape">${e.mark || OPT_SHAPES[i % 4]}</span>${LETTERS[i]}${q.options[i] !== LETTERS[i] ? ' · ' + esc(q.options[i]) : ''}</span>${e.html}</div></div>`;
    }).join('')}</div>`;
  }
  const app = $('#app');
  // Poängregler (kan ändras med scoring: {…} i questions.js)
  const SC = Object.assign({ max: 1000, rankPoints: 800, closePoints: 200, choiceGrace: 5, choiceMin: 500 }, Q.scoring || {});
  // Versionsstämpel (från ?v= i host.html) – syns i lobbyn och granskningsläget
  const BUILD = (() => { const m = (document.currentScript && document.currentScript.src || '').match(/[?&]v=(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)/); return m ? `${+m[3]}/${+m[2]} ${m[4]}:${m[5]}` : 'okänd'; })();
  // Bildalternativ: välj antal kolumner så att bilderna blir så stora som möjligt på skärmen
  function fitIopts() {
    const g = document.querySelector('.iopts');
    if (!g) return;
    const imgs = [...g.querySelectorAll('img')];
    const layout = () => {
      const n = imgs.length, gap = parseFloat(getComputedStyle(g).columnGap) || 12;
      const W = g.clientWidth, H = g.clientHeight;
      if (!n || !W || !H) return;
      const ar = imgs.map(i => i.naturalWidth && i.naturalHeight ? i.naturalWidth / i.naturalHeight : 1);
      const a = ar.reduce((x, y) => x + y, 0) / n;
      let best = 1, bestArea = 0;
      for (let c = 1; c <= n; c++) {
        const r = Math.ceil(n / c), cw = (W - gap * (c - 1)) / c, ch = (H - gap * (r - 1)) / r;
        const w = Math.min(cw, ch * a), h = w / a, area = w * h * n;
        if (area > bestArea * 1.0001) { bestArea = area; best = c; }
      }
      g.style.gridTemplateColumns = `repeat(${best}, minmax(0, 1fr))`;
      void g.offsetWidth;
      // Varje bild (med ram) får exakt sin egen form – ramen följer bildens kant
      imgs.forEach((img, i) => {
        const cell = img.closest('.iopt'), box = img.parentElement;
        const bw = box.offsetWidth - box.clientWidth || 10;
        const cw = cell.clientWidth - bw, ch = cell.clientHeight - bw;
        if (cw <= 0 || ch <= 0) return;
        const w = Math.min(cw, ch * ar[i]);
        img.style.width = Math.floor(w) + 'px'; img.style.height = Math.floor(w / ar[i]) + 'px';
      });
      // Kolumnerna krymper till bildernas bredd så att bilderna hamnar nära varandra
      g.style.gridTemplateColumns = `repeat(${best}, max-content)`;
    };
    layout();
    imgs.forEach(i => { if (!i.complete) i.addEventListener('load', layout, { once: true }); });
  }
  window.addEventListener('resize', () => { fitScreen(); fitIopts(); });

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
      c.on('open', () => send(c, { t: 'hello', title: Q.title }));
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
      if (p.color == null) {   // varje deltagare (person eller lag vid en skärm) får en egen färg
        const used = new Set(Object.values(S.players).map(x => x.color));
        let k = 0; while (used.has(k) && k < PLAYER_COLORS.length) k++;
        p.color = k < PLAYER_COLORS.length ? k : Object.keys(S.players).length - 1;
      }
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
        if ((q.banned || []).map(normWord).includes(w)) status = 'banned';
        else if (a.value.includes(w) || a.bad.includes(w)) status = 'dup';
        else if (!wordFits(wordLetters(q), w)) status = 'letters';
        else if (w.length < wordMin(q)) status = 'short';
        else if (wordSet(q).has(w)) { a.value.push(w); status = 'ok'; }
        else { a.bad.push(w); status = 'unknown'; }
        a.ms = Date.now() - S.qStart;
        send(c, { t: 'wordres', w, status, base: status === 'ok' ? wordBase(q, w) : 0, longest: q.mode === 'longest' });
      }
      save(); sendState(pid); live();
      if (allAnswered()) setTimeout(() => { if (S.phase === 'question' && allAnswered()) reveal(); }, 1500);
    } else if (d.t === 'draft') {
      const pid = c.pid, q = QS[S.qi];
      if (!pid || !S.players[pid] || S.phase !== 'question' || d.qi !== S.qi || !['map', 'number', 'date', 'text', 'order', 'pick'].includes(q.type)) return;
      if ((S.answers[S.qi] || {})[pid]) return;
      const v = clean(q, d.value, true);
      if (v === null) return;
      S.drafts = S.drafts || {}; (S.drafts[S.qi] = S.drafts[S.qi] || {})[pid] = v;
      save();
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
  function clean(q, v, partial) {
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
      const out = arr.map(x => x == null || x === '' ? null : parseNum(x));
      if (partial ? out.every(x => x === null) : out.some(x => x === null)) return null;
      return Array.isArray(q.answer) ? out : out[0];
    }
    if (q.type === 'pick') {
      const n = pickItems(q).length, k = pickN(q);
      if (!Array.isArray(v)) return null;
      const out = [...new Set(v.map(x => x | 0))].filter(x => x >= 0 && x < n);
      if (!out.length || out.length > k || (!partial && out.length !== k)) return null;
      return out;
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
        // Flerval: full poäng under betänketiden, sedan linjärt ner till minimum vid tidens slut
        const grace = SC.choiceGrace * 1000, T = q.time * 1000;
        const f = a.ms <= grace ? 1 : Math.max(0, 1 - (a.ms - grace) / Math.max(1, T - grace));
        a.correct = a.value === q.answer;
        a.points = a.correct ? Math.round(SC.choiceMin + (SC.max - SC.choiceMin) * f) : 0;
      } else if (q.type === 'text') {
        a.correct = a.override !== undefined ? a.override : textMatch(a.value, q);
        a.points = a.correct ? 1000 : 0;
      } else if (q.type === 'map') {
        a.km = haversine(a.value, q.target);
        a.err = a.km; a.close = Math.max(0, 1 - a.km / (q.maxKm || 1000));
      } else if (q.type === 'date') {
        a.diff = Math.abs(dateUnits(q, a.value) - dateUnits(q, q.answer));
        a.err = a.diff; a.close = Math.max(0, 1 - a.diff / dateMaxDiff(q));
      } else if (q.type === 'number') {
        const ans = numAnswers(q), val = Array.isArray(a.value) ? a.value : [a.value];
        a.diff = ans.reduce((d, x, i) => d + (val[i] == null ? Math.abs(x) + 1e9 : Math.abs(val[i] - x)), 0);
        if (ans.length > 1) {   // flera tal (t.ex. talföljder): varje del rätt eller fel
          const tol = q.tolerance || 0;
          a.right = ans.filter((x, i) => val[i] != null && Math.abs(val[i] - x) <= tol).length;
          a.points = Math.round(SC.max * a.right / ans.length);
          a.correct = a.right > 0;
        } else { a.err = a.diff; a.close = Math.max(0, 1 - a.diff / numLimit(q, 0)); }
      } else if (q.type === 'board') {
        const ps = boardParts(q);
        a.right = ps.reduce((sum, p, i) => sum + markValue(p, a.marks[i]), 0);
        a.items = boardItems(q);
        a.points = q.pointsEach > 0 ? a.right * q.pointsEach : Math.round((q.points || 1000) * a.right / a.items);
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
      } else if (q.type === 'pick') {
        // Summan av de valda: störst summa vinner (relativ poäng)
        const it = pickItems(q), best = pickBest(q);
        a.sum = a.value.reduce((t, i) => t + ((it[i] || {}).value || 0), 0);
        a.diff = best - a.sum; a.err = a.diff; a.close = best ? a.sum / best : 0;
      } else if (q.type === 'order') {
        a.right = a.value.filter((x, i) => x === i).length;
        a.points = Math.round(1000 * a.right / a.value.length);
        a.correct = a.points > 0;
      }
    }
    if (q.type === 'words') {
      const best = Math.max(0, ...Object.values(A).map(a => a.raw || 0));
      for (const pid in A) { const a = A[pid]; a.err = -(a.raw || 0); a.close = best ? (a.raw || 0) / best : 0; if (!a.raw) a.err = Infinity; }
    }
    if (isRelative(q)) relativePoints(qi);
    // Placering för "närmast vinner"-typer
    if (CLOSEST_TYPES.includes(q.type)) closest(qi).forEach((pid, i) => { A[pid].rank = i + 1; });
  }
  // Relativ poäng: placering (rankPoints fördelas jämnt från bäst till sist, efter hur många
  // som tävlar) + närhet (closePoints × hur nära rätt svaret var). Lika svar delar placering.
  function isRelative(q) {
    return q.type === 'map' || q.type === 'date' || q.type === 'words' || q.type === 'pick' || (q.type === 'number' && numAnswers(q).length === 1);
  }
  function relativePoints(qi) {
    const q = QS[qi], A = S.answers[qi] || {}, w = q.weight || 1;
    const ids = Object.keys(A).filter(pid => A[pid].err !== Infinity && A[pid].err != null).sort((x, y) => A[x].err - A[y].err);
    const N = Math.max(Object.keys(S.players).length, Object.keys(A).length, 1);
    for (const pid in A) { A[pid].points = 0; A[pid].correct = false; }
    let i = 0;
    while (i < ids.length) {
      let j = i; while (j + 1 < ids.length && A[ids[j + 1]].err === A[ids[i]].err) j++;
      const r = (i + j) / 2;   // delad placering = medel av platserna
      const rankPts = N > 1 ? SC.rankPoints * (N - 1 - r) / (N - 1) : SC.rankPoints;
      for (let k = i; k <= j; k++) {
        const a = A[ids[k]];
        a.points = Math.round(w * (rankPts + SC.closePoints * Math.max(0, Math.min(1, a.close || 0))));
        a.correct = a.points > 0;
      }
      i = j + 1;
    }
  }
  // Hur många spelare som hittade ordet w
  function wordCount(qi, w) {
    const A = S.answers[qi] || {};
    return Object.values(A).filter(a => validWords(qi, a).includes(w)).length;
  }
  // Svaren sorterade från bäst till sämst
  function closest(qi) {
    const q = QS[qi], A = S.answers[qi] || {};
    const d = a => q.type === 'map' ? a.km : q.type === 'order' ? -a.right : q.type === 'words' ? -a.count : q.type === 'pick' ? a.err : a.diff;
    return Object.keys(A).sort((x, y) => (A[y].points - A[x].points) || (d(A[x]) - d(A[y])) || (A[x].ms - A[y].ms));
  }
  // Antal svar att visa på TV:n (0 = alla). showTop kan sättas per fråga eller för hela quizet.
  function topN(q) { const n = q.showTop != null ? q.showTop : Q.showTop; return n > 0 ? n : 0; }
  function score(pid) {
    let s = 0;
    for (const qi in S.answers) { const a = S.answers[qi][pid]; if (a && a.points) s += a.points; }
    return s + ((S.adj || {})[pid] || 0);
  }
  const pcol = pid => PLAYER_COLORS[((S.players[pid] || {}).color || 0) % PLAYER_COLORS.length];
  function ranking() {
    return Object.keys(S.players).map(pid => Object.assign({ pid, score: score(pid) }, S.players[pid]))
      .sort((a, b) => b.score - a.score);
  }
  function answerText(q) {
    if (q.type === 'map') return q.target.name;
    if (q.type === 'order') return orderItems(q).map(x => x.text).join(' → ');
    if (q.type === 'pick') { const it = pickItems(q); return it.map((x, i) => i).sort((a, b) => it[b].value - it[a].value).slice(0, pickN(q)).map(i => it[i].text).join(', '); }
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
      t: 'state', phase: S.phase, qi: S.qi, total: QS.length, nr: qnr(S.qi), title: Q.title,
      me: { name: p.name, color: pcol(pid), score: score(pid) }
    };
    if (q && (S.phase === 'question' || S.phase === 'reveal')) {
      v.q = { type: q.type, text: q.text, options: q.options, center: q.center, zoom: q.zoom, time: q.time,
        mode: q.mode, mapStyle: q.mapStyle || Q.mapStyle, cartoKey: Q.cartoKey, precision: q.precision, min: q.min, max: q.max, start: q.start, bc: q.bc, unit: q.unit, step: q.step,
        fields: q.type === 'number' ? (q.labels || numAnswers(q).map(() => '')) : undefined, ends: q.ends };
      if (q.type === 'order') v.q.items = shownItems(S.qi).map(x => x.text);
      if (q.type === 'pick') { const it = pickItems(q); v.q.pickList = pickOrder(q).map(i => ({ i, t: it[i].text })); v.q.pick = pickN(q); }
      if (q.type === 'words') { v.q.tiles = tiles(S.qi); v.q.minLength = wordMin(q); }
      if (q.type === 'board') v.q.parts = boardParts(q).map(p => p.q);
      const a = (S.answers[S.qi] || {})[pid];
      v.answered = q.type === 'words' ? !!(a && a.done) : !!a;
      if (q.type === 'words') v.words = a ? { ok: a.value, bad: a.bad } : { ok: [], bad: [] };
      v.my = a ? a.value : null;
      if (q.type === 'words' && S.phase === 'reveal') v.answered = !!a;
      if (q.type === 'board') v.answered = S.phase !== 'question';
      if (S.phase === 'question') v.remaining = Math.max(0, q.time * 1000 - (Date.now() - S.qStart));
      else if (twoStep(q) && !S.step) v.result = { pending: true };
      else v.result = {
        points: a ? a.points : 0, correct: a ? !!a.correct : false, km: a ? a.km : null, answerText: answerText(q),
        myText: a ? (q.type === 'words' ? `${a.count} ord` : fmtValue(q, a.value)) : '', diff: a ? a.diff : null, right: a ? a.right : null,
        count: a ? a.count : 0, longest: a ? a.longest : '', raw: a ? a.raw : 0,
        marked: q.type === 'board' ? !!(a && a.marks.some(m => m !== null)) : undefined, items: q.type === 'board' ? boardItems(q) : undefined,
        parts: q.type === 'board' ? boardParts(q).length : undefined,
        diffText: a && q.type === 'date' ? fmtDateDiff(q, a.diff) : '',
        sumText: a && q.type === 'pick' ? fmtPickValue(q, a.sum) : '', bestText: q.type === 'pick' ? fmtPickValue(q, pickBest(q)) : '',
        rank: a ? a.rank : null, nAnswers: Object.keys(S.answers[S.qi] || {}).length
      };
    }
    if (S.phase === 'scores' || S.phase === 'end') {
      const r = ranking();
      v.rank = r.findIndex(x => x.pid === pid) + 1;
      v.nPlayers = r.length;
      v.top = r.slice(0, 5).map(x => ({ name: x.name, score: x.score, color: pcol(x.pid) }));
    }
    return v;
  }

  // ---------- Spelflöde ----------
  function setPhase(p) { S.phase = p; peek = false; save(); render(); broadcast(); }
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
    revealNames = false; peek = false;
    S.qi = i; S.qStart = Date.now(); S.answers[i] = S.answers[i] || {};
    S.perm = S.perm || {};
    if (QS[i].type === 'order' && !S.perm[i]) S.perm[i] = shuffle(orderItems(QS[i]).length);
    if (QS[i].type === 'words' && QS[i].scramble && !S.perm[i]) S.perm[i] = shuffle(wordLetters(QS[i]).length);
    setPhase('question');
  }
  // Kart- och whiteboardfrågor avslöjas i två steg: först svaren, sedan (på tryck) facit
  const twoStep = q => q && (q.type === 'map' || q.type === 'board');
  function reveal() {
    if (S.phase !== 'question') return;
    applyDrafts(S.qi);
    S.step = 0;
    grade(S.qi); setPhase('reveal');
  }
  // En nål som satts ut men inte låsts räknas som svar när tiden är slut
  function applyDrafts(qi) {
    const q = QS[qi], D = (S.drafts || {})[qi], A = S.answers[qi] || (S.answers[qi] = {});
    if (!D) return;
    for (const pid in D) if (!A[pid] && S.players[pid]) A[pid] = { value: D[pid], ms: q.time * 1000, draft: true };
  }
  const LETTERS_LC = 'abcdefghijklmnopqrstuvwxyz';
  // Tabell på TV:n (t.ex. medaljligan). En cell { hide: 'Nederländerna' } visas som ??? tills facit visas.
  function tableHTML(q, reveal) {
    const t = q.table; if (!t) return '';
    const cell = c => c && typeof c === 'object' ? (reveal ? `<b class="trev">${esc(c.hide)}</b>` : '<b class="thide">???</b>') : esc(c);
    return `<table class="qtable ${reveal ? 'pop' : ''}">${t.head ? `<thead><tr>${t.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>` : ''}
      <tbody>${t.rows.map(r => `<tr class="${r.some(c => c && typeof c === 'object') ? 'hl' : ''}">${r.map(c => `<td>${cell(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  const shortPart = t => { t = String(t || ''); return t.length > 34 ? t.slice(0, 32) + '…' : t; };
  // Facit får alltid plats: innehållet skalas (font-size) tills inget rullar eller klipps – och växer
  // upp till 30 % när det finns tomt utrymme.
  const FITCHK = '.maplist, .bcards, .olist, .pickres, .bparts, .tiles, .qtable, .wcol';
  function fitOver(box) {
    // liten marginal: rätt svar förstoras 3 % med transform, det ska inte räknas som att något inte får plats
    const tol = 4 + box.clientHeight * 0.03;
    if (box.scrollHeight > box.clientHeight + tol || box.scrollWidth > box.clientWidth + 4 + box.clientWidth * 0.02) return true;
    // (bara höjd för listorna – animationer som glider in i sidled ska inte räknas)
    for (const e of box.querySelectorAll(FITCHK)) if (e.scrollHeight > e.clientHeight + 1) return true;
    return false;
  }
  function fitScreen() {
    const box = document.querySelector('#app .rbody'); if (!box) return;
    const hiMax = box.classList.contains('nogrow') ? 1 : 1.3;
    const set = v => box.style.setProperty('--fit', v.toFixed(3));
    set(hiMax);
    if (fitOver(box)) {
      let lo = 0.35, hi = hiMax;
      for (let k = 0; k < 9; k++) { const mid = (lo + hi) / 2; set(mid); if (fitOver(box)) hi = mid; else lo = mid; }
      set(lo);
    }
    if (map) try { map.invalidateSize({ animate: false }); } catch (e) { }
  }
  function revealStep() { S.step = 1; peek = false; save(); render(true); broadcast(); }
  function scoresAfter(i) {
    const a = QS[i], b = QS[i + 1];
    if (!b) return false;
    return b.type === 'map' || (a.tema && b.tema && a.tema !== b.tema);
  }
  function next() {
    if (S.phase === 'reveal' && twoStep(QS[S.qi]) && !S.step) return revealStep();
    if (PREVIEW) {
      if (S.phase === 'lobby') return QS.length && startQuestion(0);
      if (S.phase === 'question') return reveal();
      if (S.qi + 1 < QS.length) return startQuestion(S.qi + 1);
      return setPhase('end');
    }
    if (S.phase === 'lobby') { if (QS.length) startQuestion(0); }
    else if (S.phase === 'question') reveal();
    else if (S.phase === 'reveal') {
      // Ställningen visas bara när ett frågebatteri är slut (före nästa kartfråga); efter sista frågan direkt till vinnaren
      if (S.qi + 1 >= QS.length) setPhase('end');
      else if (scoresAfter(S.qi)) setPhase('scores');
      else startQuestion(S.qi + 1);
    }
    else if (S.phase === 'scores') { if (S.qi + 1 < QS.length) startQuestion(S.qi + 1); else setPhase('end'); }
  }
  // Steg bakåt under ett riktigt quiz: facit → rättning, ställning/vinnare → facit, och från en
  // nystartad fråga (innan någon svarat) tillbaka till förra frågans facit. Rättningen kan då ändras.
  function canBack() {
    if (PREVIEW) return S.phase !== 'lobby';
    if (S.phase === 'reveal') return !!S.step;
    if (S.phase === 'scores' || S.phase === 'end') return S.qi >= 0;
    if (S.phase === 'question') {
      const A = S.answers[S.qi] || {}, D = (S.drafts || {})[S.qi] || {};
      return S.qi > 0 && !Object.keys(A).length && !Object.keys(D).length;
    }
    return false;
  }
  function backToReveal(qi) {
    if (ytCur) ytStop();
    S.qi = qi; peek = false; grade(qi);
    S.step = twoStep(QS[qi]) ? 1 : 0;
    setPhase('reveal');
  }
  function prev() {
    if (!PREVIEW) {
      if (!canBack()) return;
      peek = false;
      if (S.phase === 'reveal') { S.step = 0; save(); render(true); broadcast(); return; }
      if (S.phase === 'question') return backToReveal(S.qi - 1);
      return backToReveal(S.qi);
    }
    if (S.phase === 'reveal' && S.step) { S.step = 0; return render(true); }
    if (S.phase === 'reveal') return startQuestion(S.qi);
    if (S.phase === 'end') { S.qi = QS.length - 1; grade(S.qi); return setPhase('reveal'); }
    if (S.phase === 'question' && S.qi > 0) { S.qi--; grade(S.qi); return setPhase('reveal'); }
  }
  const qnr = i => String(i + 1);   // huvudfrågorna numreras 1, 2, 3 …; delfrågor inom en fråga heter a, b, c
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
    if (S.adj) delete S.adj[pid];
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
  // En del kan ha n > 1 (t.ex. fyra artister): värden markerar hur många som var rätt (0–n)
  function markValue(p, m) { const n = p.n || 1; return m === true ? n : typeof m === 'number' ? Math.max(0, Math.min(n, m)) : 0; }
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
  // Låtgrupper (groups): varje grupp är ett eget medley med egen knapp
  function groupsOf(q) {
    if (!Array.isArray(q.groups)) return [];
    let k = 0;
    return q.groups.map((g, gi) => { const from = k; k += (g.clips || []).length; return { label: g.label || 'Grupp ' + (gi + 1), from, to: k - 1 }; });
  }
  function clipsOf(q) {
    const c = q.groups ? q.groups.flatMap(g => g.clips || []) : q.clips || (q.clip ? [q.clip] : []);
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
    if (q.groups) return `<div class="clips groups">${groupsOf(q).map((g, gi) =>
      `<button class="clipbtn seqbtn grp" data-clip="g${gi}" data-label="${esc(g.label)}"></button>`).join('')}</div>
      <p class="cliperr" id="cliperr"></p>`;
    const seq = q.sequence ? `<button class="clipbtn seqbtn" data-clip="seq" data-label="${esc(q.sequence.label || 'Spela medleyt')}"></button>` : '';
    return `<div class="clips ${q.sequence ? 'hasseq' : ''}">${seq}${c.map((x, i) => `<button class="clipbtn ${q.sequence ? 'small' : ''}" data-clip="${i}"
      data-label="${esc(q.sequence ? String(i + 1) : x.label || (c.length > 1 ? 'Låt ' + (i + 1) : 'Spela klippet'))}"></button>`).join('')}</div>
      <p class="cliperr" id="cliperr"></p>`;
  }
  // Två dolda spelare ("däck") som turas om. Ett klipp spelas på det ena däcket medan nästa
  // klipp i ett medley laddas tyst på det andra; vid slutet tonas de över i varandra.
  const ytBox = document.createElement('div');
  ytBox.id = 'ytbox'; ytBox.innerHTML = '<div class="ytdeck" id="ytp0"></div><div class="ytdeck" id="ytp1"></div>';
  document.body.appendChild(ytBox);
  const decks = [{ el: 'ytp0' }, { el: 'ytp1' }];
  let ytWaiting = [], ytErrs = {}, ytCur = null, ytTimer = null, ytFade = [null, null];
  const nDecksReady = () => decks.filter(d => d.ready).length;
  function ytLoad() {
    if (window.YT && YT.Player) return ytInit();
    if (document.getElementById('ytapi')) return;
    const sc = document.createElement('script'); sc.id = 'ytapi'; sc.src = 'https://www.youtube.com/iframe_api';
    sc.onerror = () => { ytWaiting = []; ytErrs.api = true; ytCur = null; ytButtons(); };
    window.onYouTubeIframeAPIReady = ytInit; document.head.appendChild(sc);
  }
  function ytInit() {
    decks.forEach((d, k) => {
      if (d.pl) return;
      d.pl = new YT.Player(d.el, {
        width: '100%', height: '100%',
        playerVars: { controls: 0, disablekb: 1, rel: 0, playsinline: 1, iv_load_policy: 3, fs: 0 },
        events: {
          onReady: () => { d.ready = true; if (nDecksReady() === 2) { const w = ytWaiting; ytWaiting = []; w.forEach(f => f()); } },
          onStateChange: e => deckState(k, e.data),
          onError: e => deckError(k, e.data)
        }
      });
    });
  }
  function withDecks(f) { if (nDecksReady() === 2) return f(); ytWaiting.push(f); ytLoad(); }
  function srcOf(job) { const c = clipsOf(QS[job.qi])[job.i]; return c.srcs[job.alt || 0] || c; }
  const clipVol = job => { const v = srcOf(job).volume; return v != null ? v : 100; };
  // Är däcket verkligen på RÄTT video och nära klippets start? (YouTube rapporterar
  // en stund tid och status från förra videon direkt efter ett byte.)
  function deckAt(d) {
    const job = d.job; if (!job || !d.pl) return false;
    const c = srcOf(job);
    try {
      const vid = d.pl.getVideoData && d.pl.getVideoData().video_id;
      if (vid && vid !== c.id) return false;
      const t = d.pl.getCurrentTime();
      return t >= c.start - 2 && t <= c.start + 6;
    } catch (e) { return false; }
  }
  function deckLoad(k, job, mode) {
    const d = decks[k], c = srcOf(job);
    d.job = { ...job, mode, started: false, ready: false };
    try {
      clearInterval(ytFade[k]);
      if (mode === 'preload') d.pl.mute(); else { d.pl.unMute(); d.pl.setVolume(clipVol(job)); }
      d.pl.loadVideoById({ videoId: c.id, startSeconds: c.start });
    } catch (e) { }
  }
  function deckState(k, st) {
    const d = decks[k], job = d.job;
    if (!job) return;
    if (st === 1 && !job.started && deckAt(d)) {
      job.started = true;
      if (job.mode === 'preload') {   // laddad och buffrad: vänta tyst på startpositionen
        try { d.pl.pauseVideo(); d.pl.seekTo(srcOf(job).start, true); } catch (e) { }
        job.ready = true;
      }
    }
    if (st === 0 && job.started && job.mode === 'play' && ytCur && ytCur.deck === k) clipEnded();
    ytButtons();
  }
  function deckError(k, code) {
    const d = decks[k], job = d.job;
    if (!job) return;
    console.warn('YouTube-fel', code, 'för', srcOf(job).id);
    const n = clipsOf(QS[job.qi])[job.i].srcs.length;
    if ((job.alt || 0) + 1 < n) return deckLoad(k, { ...job, alt: (job.alt || 0) + 1 }, job.mode);   // prova reserv
    ytErrs[job.qi + ':' + job.i] = code;
    job.failed = true; job.started = true; job.ready = true;
    if (job.mode === 'play' && ytCur && ytCur.deck === k) clipEnded();
    ytButtons();
  }
  function fadeDeck(k, to, secs, then) {
    const pl = decks[k].pl; clearInterval(ytFade[k]);
    let from; try { from = pl.getVolume(); } catch (e) { from = to; }
    const t0 = Date.now(), ms = Math.max(1, secs * 1000);
    ytFade[k] = setInterval(() => {
      const f = Math.min(1, (Date.now() - t0) / ms);
      try { pl.setVolume(Math.round(from + (to - from) * f)); } catch (e) { }
      if (f >= 1) { clearInterval(ytFade[k]); then && then(); }
    }, 40);
  }
  // Starta klippet på däcket: direkt om det redan är förladdat, annars ladda det nu
  function deckPlay(k, job, fadeIn) {
    const d = decks[k];
    const same = d.job && d.job.qi === job.qi && d.job.i === job.i && !d.job.failed;
    if (same && d.job.mode === 'preload') {
      d.job.mode = 'play';
      try {
        d.pl.setVolume(fadeIn ? 0 : clipVol(job)); d.pl.unMute();
        if (d.job.ready) { d.pl.seekTo(srcOf(d.job).start, true); d.pl.playVideo(); }
      } catch (e) { }
      if (fadeIn) fadeDeck(k, clipVol(job), fadeIn);
    } else deckLoad(k, job, 'play');
  }
  function deckSilence(k) {
    const d = decks[k]; clearInterval(ytFade[k]);
    d.job = null;
    try { d.pl && d.pl.stopVideo(); } catch (e) { }
  }

  function ytPlay(job) {
    Music.stop(0.3);
    withDecks(() => {
      if (!ytCur || ytCur.token !== job.token) return;
      const k = 0, c = srcOf(job);
      deckSilence(1);
      ytCur.deck = k;
      ytBox.classList.toggle('show', !!c.show); ytBox.dataset.deck = k;
      deckPlay(k, job);
      if (job.seq) preloadNext();
    });
    clearInterval(ytTimer); ytTimer = setInterval(ytWatch, 100);
    ytButtons();
  }
  const seqEnd = cur => cur.last != null ? cur.last + 1 : clipsOf(QS[cur.qi]).length;
  function seqOpts(q) {
    const s = q.sequence || q.groupOptions || {};
    return { xf: s.crossfade != null ? s.crossfade : 0.6, gap: s.gap != null ? s.gap : 0 };
  }
  function preloadNext() {
    const cur = ytCur; if (!cur || !cur.seq) return;
    if (cur.i + 1 < seqEnd(cur)) deckLoad(1 - cur.deck, { qi: cur.qi, i: cur.i + 1, seq: true }, 'preload');
  }
  // Körs var 100 ms medan något spelas: sluttid, övertoning till nästa låt, knapptexter
  function ytWatch() {
    const cur = ytCur;
    if (!cur || cur.deck == null) return ytButtons();
    const d = decks[cur.deck], job = d.job;
    if (!job || !job.started) return ytButtons();
    const c = srcOf(job); let t;
    try { t = d.pl.getCurrentTime(); } catch (e) { return; }
    if (cur.seq && !cur.switching) {
      const q = QS[cur.qi], { xf, gap } = seqOpts(q), has = cur.i + 1 < seqEnd(cur);
      if (has && c.end != null && t >= c.end - (gap > 0 ? 0 : xf)) { switchToNext(xf, gap); return ytButtons(); }
    }
    if (c.end != null && t >= c.end + 0.2 && !cur.switching) clipEnded();
    ytButtons();
  }
  function switchToNext(xf, gap) {
    const cur = ytCur, from = cur.deck, to = 1 - from, next = { qi: cur.qi, i: cur.i + 1, seq: true };
    cur.switching = true;
    const go = () => {
      if (ytCur !== cur) return;
      deckPlay(to, next, gap > 0 ? 0 : xf);
      cur.deck = to; cur.i = next.i; cur.switching = false; ytBox.dataset.deck = to;
      setTimeout(() => { if (ytCur === cur) preloadNext(); }, (xf + 0.3) * 1000);
      ytButtons();
    };
    if (gap > 0) {
      fadeDeck(from, 0, 0.25, () => { try { decks[from].pl.pauseVideo(); } catch (e) { } });
      cur.gap = true; setTimeout(() => { cur.gap = false; go(); }, gap * 1000);
    } else {
      fadeDeck(from, 0, xf, () => { try { decks[from].pl.pauseVideo(); } catch (e) { } });
      go();
    }
  }
  // Ett klipp (eller hela medleyt) tog slut av sig självt
  function clipEnded() {
    const cur = ytCur;
    if (!cur) return;
    if (cur.seq) {   // ett felande klipp mitt i medleyt: hoppa vidare
      if (cur.i + 1 < seqEnd(cur) && !cur.switching) return switchToNext(0.05, 0);
    }
    ytStop(true);
  }
  function ytStop(natural) {
    const cur = ytCur;
    clearInterval(ytTimer); ytCur = null; ytWaiting = []; ytBox.classList.remove('show');
    decks.forEach((d, k) => { if (d.pl) { if (natural && d.job && d.job.mode === 'play') fadeDeck(k, 0, 0.3, () => deckSilence(k)); else deckSilence(k); } });
    ytButtons();
    if (natural && cur) afterClip();
  }
  let ytToken = 0;
  function ytToggle(i) {
    if (typeof i === 'string' && i[0] === 'g') {   // en låtgrupp
      const gi = +i.slice(1), g = groupsOf(QS[S.qi])[gi];
      if (ytCur && ytCur.qi === S.qi && ytCur.seq && ytCur.g === gi) return ytStop();
      ytStop(); ytCur = { qi: S.qi, i: g.from, last: g.to, g: gi, seq: true, token: ++ytToken };
      return ytPlay({ ...ytCur });
    }
    if (i === 'seq') {
      if (ytCur && ytCur.qi === S.qi && ytCur.seq) return ytStop();
      ytStop(); ytCur = { qi: S.qi, i: 0, seq: true, token: ++ytToken };
      return ytPlay({ ...ytCur });
    }
    if (ytCur && ytCur.qi === S.qi && ytCur.i === i && !ytCur.seq) return ytStop();
    ytStop(); ytCur = { qi: S.qi, i, token: ++ytToken };
    ytPlay({ ...ytCur });
  }
  function ytButtons() {
    const c = QS[S.qi] ? clipsOf(QS[S.qi]) : [];
    const errBox = document.getElementById('cliperr');
    if (errBox) {
      const bad = c.map((x, i) => ytErrs[S.qi + ':' + i] ? `${x.label || 'Klipp ' + (i + 1)}: ${[101, 150].includes(ytErrs[S.qi + ':' + i]) ? 'YouTube tillåter inte att videon spelas här' : 'YouTube-fel ' + ytErrs[S.qi + ':' + i]}` : '').filter(Boolean);
      errBox.textContent = bad.length ? '⚠ ' + bad.join(' · ') : '';
    }
    const cur = ytCur && ytCur.qi === S.qi ? ytCur : null;
    const d = cur && cur.deck != null ? decks[cur.deck] : null;
    const loading = !d || !d.job || !d.job.started || cur.gap;
    let remain = null, now = null;
    if (!loading) {
      try { now = d.pl.getCurrentTime(); const x = srcOf(d.job); if (x.end != null) remain = Math.max(0, x.end - now); } catch (e) { }
    }
    document.querySelectorAll('[data-clip]').forEach(b => {
      if (b.dataset.clip === 'seq' || b.dataset.clip[0] === 'g') {
        const gi = b.dataset.clip[0] === 'g' ? +b.dataset.clip.slice(1) : null;
        const on = cur && cur.seq && (gi === null ? cur.g == null : cur.g === gi);
        b.classList.toggle('playing', !!on);
        let t = '▶ ' + b.dataset.label;
        if (on) {
          const g = gi === null ? { from: 0, to: c.length - 1 } : groupsOf(QS[S.qi])[gi];
          const part = (gi === null ? '' : b.dataset.label + ' · ') + 'låt ' + (cur.i - g.from + 1) + ' av ' + (g.to - g.from + 1);
          t = '⏹ ' + part + (loading ? ' · laddar…' : remain != null ? ' · ' + fmtSecs(remain) + ' kvar' : '');
        }
        b.textContent = t; return;
      }
      const i = +b.dataset.clip, on = cur && cur.i === i;
      const err = ytErrs[S.qi + ':' + i] || (on ? null : ytErrs.api && 'api');
      b.classList.toggle('playing', !!on); b.classList.toggle('err', !!err && !on);
      let t = '▶ ' + b.dataset.label;
      if (on && b.classList.contains('small')) t = '♪ ' + b.dataset.label;
      else if (on) t = loading ? '⏳ Laddar…' : '⏹ ' + b.dataset.label + ' · ' + (remain != null ? fmtSecs(remain) + ' kvar' : fmtSecs(now || 0));
      else if (err && b.classList.contains('small')) t = '⚠ ' + b.dataset.label;
      else if (err) t = err === 101 || err === 150 ? '⚠ ' + b.dataset.label + ' – får inte spelas inbäddat' : err === 'api' ? '⚠ YouTube nås inte' : '⚠ ' + b.dataset.label + ' – fel ' + err;
      b.textContent = t;
    });
  }

  // Ljud: mjuk musik i lobbyn, frågemusik (ej på frågor med klipp förrän klippet är slut),
  // lågmäld musik vid rättning och ställning, egen vinnarsekvens på slutet
  let soundKey = null;
  function soundForPhase() {
    const q = QS[S.qi], key = S.phase + '|' + S.qi + '|' + (S.step || 0);
    if (key === soundKey) return;
    const prev = (soundKey || '').split('|'); soundKey = key;
    const stepOnly = prev[0] === S.phase && +prev[1] === S.qi;
    if (S.phase === 'lobby') Music.mood('lobby');
    else if (S.phase === 'question' && q) {
      if (stepOnly) return;
      Music.sfx('start');
      if (q.music !== false && !clipsOf(q).length) Music.question(S.qi); else Music.stop(0.3);
    } else if (S.phase === 'reveal') {
      if (stepOnly) return;   // steg 2 sköts av kartan själv
      Music.sfx('reveal');
      setTimeout(() => { if (S.phase === 'reveal' && !ytCur && !(q.type === 'map')) Music.mood('calm'); }, 1600);
      if (q.type === 'map') setTimeout(() => { if (S.phase === 'reveal' && !S.step && !ytCur) Music.mood('calm'); }, 1600 + 5000);
    } else if (S.phase === 'scores') { if (!ytCur) Music.mood('calm'); }
  }
  // När ett klipp har spelat klart: musik om det finns betänketid kvar, annars lugn musik
  function afterClip() {
    const q = QS[S.qi];
    if (!q || q.music === false) return;
    if (S.phase === 'question') {
      const rem = q.time * 1000 - (Date.now() - S.qStart);
      if (PREVIEW || rem > 6000) Music.question(S.qi);
    } else if (S.phase === 'reveal' || S.phase === 'scores') Music.mood('calm');
  }
  function full() {
    soundForPhase();
    if (map) { try { map.stop(); map.remove(); } catch (e) { } map = null; }
    if (ytCur && (ytCur.qi !== S.qi || S.phase === 'lobby' || S.phase === 'end')) ytStop();
    const q = QS[S.qi];
    if (S.phase === 'lobby') app.innerHTML = lobbyHTML();
    else if (S.phase === 'question') { app.innerHTML = questionHTML(q); if (q.showMap) drawShowMap(q); }
    else if (S.phase === 'reveal' && peek) { app.innerHTML = questionHTML(q, true); if (q.showMap) drawShowMap(q); }
    else if (S.phase === 'reveal') { app.innerHTML = revealHTML(q); if (q.type === 'map') drawMap(q); }
    else app.innerHTML = scoresHTML(S.phase === 'end');
    if (S.phase === 'end') { playEnd(); const re = $('#replayend'); if (re) re.onclick = () => { re.blur(); render(true); };
      const rb = $('#resultsbtn'); if (rb) rb.onclick = () => { rb.blur(); showResults(); }; }
    else { endTimers.forEach(clearTimeout); endTimers = []; }
    fitIopts();
    app.querySelectorAll('img').forEach(im => { if (!im.complete) im.addEventListener('load', () => { fitScreen(); fitIopts(); }, { once: true }); });
    const go = $('#go');
    if (go) go.onclick = () => { go.blur(); next(); };
    const bk = $('#back'); if (bk) bk.onclick = () => { bk.blur(); prev(); };
    const pk = $('#peek'); if (pk) pk.onclick = () => { pk.blur(); peek = !peek; render(true); };
    const rs = $('#reset');
    if (rs) rs.onclick = resetGame;
    const tb = $('#test'); if (tb) tb.onclick = openTest;
    ['imgdir', 'imgfiles'].forEach(id => { const el = $('#' + id); if (el) el.onchange = () => pickImgs(el.files); });
    const ic = $('#imgclear'); if (ic) ic.onclick = clearImgs;
    imgStatus();
    const ka = $('#kickall'); if (ka) ka.onclick = kickAll;
    const qp = $('#quizpick'); if (qp) fillQuizPick(qp);
    const at = $('#adjtoggle'); if (at) at.onclick = () => { adjOpen = !adjOpen; render(true); };
    if (S.phase !== 'scores') adjOpen = false;
    document.querySelectorAll('[data-adj]').forEach(el => el.onclick = () => { const k = el.dataset.adj, j = k.lastIndexOf('|'); adjust(k.slice(0, j), +k.slice(j + 1)); });
    document.querySelectorAll('[data-toggle]').forEach(el => el.onclick = () => toggleText(el.dataset.toggle));
    document.querySelectorAll('[data-approve]').forEach(el => el.onclick = () => toggleWord(el.dataset.approve));
    document.querySelectorAll('[data-clip]').forEach(el => el.onclick = () => { el.blur(); const v = el.dataset.clip; ytToggle(v === 'seq' || v[0] === 'g' ? v : +v); });
    ytButtons();
    document.querySelectorAll('[data-mark]').forEach(el => el.onclick = () => { const [pid, i, v] = el.dataset.mark.split('|'); markBoard(pid, +i, v[0] === 'n' ? +v.slice(1) : v === '1'); });
    document.querySelectorAll('[data-markall]').forEach(el => el.onclick = () => { const [pid, v] = el.dataset.markall.split('|'); markBoard(pid, -1, v === '1'); });
    fitScreen(); clearTimeout(fitT1); clearTimeout(fitT2);
    fitT1 = setTimeout(fitScreen, 400); fitT2 = setTimeout(fitScreen, 1500);   // efter bilder, klippknappar och animationer
  }
  let fitT1 = 0, fitT2 = 0;

  function joinUrl() { return new URL('play.html?r=' + S.room, location.href).href; }
  function qrImg(text) {
    try { const qr = qrcode(0, 'M'); qr.addData(text); qr.make(); return qr.createImgTag(8, 8, 'QR-kod'); }
    catch (e) { return '<p class="hint">(QR-koden kunde inte skapas)</p>'; }
  }
  function head(q) {
    return `<div class="qtop"><span class="badge">Fråga ${S.qi + 1} / ${QS.length}</span>
      <span class="badge alt">${TYPE_LABEL[q.type]}</span>${q.double ? '<span class="badge dbl">✨ Dubbla poäng!</span>' : ''}</div>`;
  }

  // Välj quiz i lobbyn: nyårsquizet (questions.js) eller de som sparats från editorn i repots mapp quizzes/
  let quizList = null;
  function fillQuizPick(sel) {
    const cur = window.QUIZ_SLUG || '';
    const draw = list => {
      sel.innerHTML = `<option value="">Nyårsquiz 2026 (questions.js)</option>` + list.map(f =>
        `<option value="${esc(f)}" ${f === cur ? 'selected' : ''}>${esc(f)}</option>`).join('') +
        (cur === 'local' ? '<option value="local" selected>Förhandsvisning från editorn</option>' : '');
      sel.onchange = () => { const u = new URL(location.href); if (sel.value) u.searchParams.set('quiz', sel.value); else u.searchParams.delete('quiz'); location.href = u.toString(); };
    };
    if (quizList) return draw(quizList);
    const R = window.QUIZ_REPO || { owner: 'jojjen-katedral', repo: 'quiz', branch: 'main' };
    fetch(`https://api.github.com/repos/${R.owner}/${R.repo}/contents/quizzes?ref=${R.branch}`).then(r => r.ok ? r.json() : [])
      .then(a => { quizList = (Array.isArray(a) ? a : []).filter(f => /\.json$/.test(f.name)).map(f => f.name.replace(/\.json$/, '')); draw(quizList); })
      .catch(() => draw([]));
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
        <div id="teams" class="players"></div>
        <button class="btn big" id="go">Starta quizet ▶</button>
        <p class="hint" id="imgstatus"></p>
        <p class="hint"><label class="link">välj bildmapp på datorn<input type="file" id="imgdir" webkitdirectory multiple hidden></label> ·
          <label class="link">välj bildfiler<input type="file" id="imgfiles" accept="image/*" multiple hidden></label> ·
          <button class="link" id="imgclear">glöm bilderna</button></p>
        <p class="hint">Mellanslag = nästa steg ·
          <a class="link" href="host.html?granska${window.QUIZ_SLUG ? '&quiz=' + encodeURIComponent(window.QUIZ_SLUG) : ''}" target="_blank">granska frågorna</a> ·
          <button class="link" id="test">öppna testspelare</button> ·
          <button class="link" id="kickall">ta bort alla spelare</button> ·
          <button class="link" id="reset">nollställ poäng</button></p>
        <p class="hint">Quiz: <select id="quizpick" class="qpick"><option>${esc(Q.title)}</option></select> ·
          <a class="link" href="editor.html${window.QUIZ_SLUG ? '?quiz=' + encodeURIComponent(window.QUIZ_SLUG) : ''}" target="_blank">✏️ öppna editorn</a></p>
        <p class="hint ver">Version ${BUILD}</p>
      </div></div>`;
  }

  function questionHTML(q, pk) {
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
    else if (q.type === 'number') body = (Array.isArray(q.labels) ? `<ol class="bparts ${q.labels.every(l => /^[\d\s,.;:–-]+$/.test(l)) ? 'seq' : ''}">${q.labels.map(l => `<li>${esc(l).replace(/,\s*/g, ', ')}${/^[\d\s,.;:–-]+$/.test(l) ? ', <span class="qm">?</span>' : ''}</li>`).join('')}</ol>` : '') +
      `<p class="hint big">🔢 Skriv ${Array.isArray(q.answer) ? 'dina svar' : 'din gissning'} på mobilen${q.unit ? ` (${esc(q.unit)})` : ''}</p>`;
    else if (q.type === 'order') body = `<div class="olist">${q.ends ? `<div class="oend">${esc(q.ends[0])}</div>` : ''}
      ${shownItems(S.qi).map(x => `<div class="oitem tv">${esc(x.text)}</div>`).join('')}
      ${q.ends ? `<div class="oend">${esc(q.ends[1])}</div>` : ''}</div>
      <p class="hint">🔀 Dra alternativen i rätt ordning på mobilen</p>`;
    else if (q.type === 'pick') { const it = pickItems(q);
      body = `<div class="picklist">${pickOrder(q).map(i => `<div class="pickitem">${esc(it[i].text)}</div>`).join('')}</div>
      <p class="hint">👆 Välj de ${pickN(q)} som du tror ${esc(q.hint || 'är störst')} – på mobilen. Störst summa vinner!</p>`; }
    else if (q.type === 'words') body = `<div class="tiles">${tiles(S.qi).map(c => `<span class="tile">${esc(c)}</span>`).join('')}</div>
      <p class="hint center">${q.mode === 'longest'
        ? `🔤 Hitta det längsta ordet! Skicka gärna flera – ditt längsta räknas · längst får ${q.maxPoints || 1500} p`
        : `🔤 Bilda ord på mobilen · minst ${wordMin(q)} bokstäver · längre ord ger fler ordpoäng${q.unique !== false ? ' · ord som bara du hittar ger dubbelt' : ''} · bäst får ${q.maxPoints || 1500} p`}</p>`;
    else body = `<p class="hint big">📍 Sätt ut en kartnål på mobilen</p>`;
    return `<div class="qwrap ${q.image || q.showMap ? 'hasimg' : ''} ${q.images ? 'hasiopts' : ''} ${clipsOf(q).length ? 'hasclips' : ''} ${pk ? 'peek' : ''}">${head(q)}
      ${pk ? '<div class="peekbar">🖼️ Frågan som den visades – tryck <b>Tillbaka till facit</b> för att fortsätta</div>' : '<div class="timer"><div class="bar" id="bar"></div><span id="secs"></span></div>'}
      <h2 class="qtext">${esc(q.text)}</h2>
      <div class="rbody qbody ${q.image || q.showMap || q.images ? 'nogrow' : ''}">
      ${clipBtns(q)}
      ${tableHTML(q, !!pk)}
      ${q.image ? `<div class="qimgwrap"><img src="${esc(imgSrc(q.image))}" alt=""></div>` : ''}
      ${q.showMap ? `<div class="mapside"><div id="qmap" class="qmap"></div>${body}</div>` : body}
      </div>
      <div class="qfoot">${pk ? '<div class="answered"></div>' : '<div id="answered" class="answered"></div>'}
      <div class="ctrl">${pk ? '<button class="btn" id="peek">◀ Tillbaka till facit</button>'
        : `${canBack() ? '<button class="btn alt back" id="back" title="Tillbaka till förra frågans facit (←)">◀ Förra facit</button>' : ''}<button class="btn" id="go">Visa svar</button>`}</div></div></div>`;
  }

  function revealHTML(q) {
    const A = S.answers[S.qi] || {}, P = S.players;
    const pl = pid => P[pid] || { name: '?' };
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
      const ids = Object.keys(P).sort((a, b) => P[a].name.localeCompare(P[b].name, 'sv'));
      const mk = pid => (A[pid] && A[pid].marks) || ps.map(() => null);
      const full = (x, i) => markValue(ps[i], x) === (ps[i].n || 1), zero = (x, i) => x !== null && markValue(ps[i], x) === 0;
      const state = m => m.every(x => x === null) ? '' : m.every(full) ? 'ok' : m.every(zero) ? 'no' : (m.some((x, i) => markValue(ps[i], x) > 0) ? 'part' : 'no');
      body = (S.step && q.table ? tableHTML(q, true) : '') + (S.step ? `<ol class="bparts answers pop">${ps.map(p => `<li>${p.q ? esc(p.q) + ' → ' : ''}<b>${esc(p.a)}</b></li>`).join('')}</ol>`
          : `<p class="answer muted">🔒 Facit är dolt – tryck <b>Visa facit</b> när alla är klara</p>`) + `
        <div class="bcards">${ids.map(pid => {
          const m = mk(pid), pts = A[pid] ? A[pid].points : 0;
          const btns = (i, extra) => (ps[i].n || 1) > 1
            ? `<span class="bbtns cnt ${extra || ''}">${Array.from({ length: ps[i].n + 1 }, (_, k) => {
                const v = markValue(ps[i], m[i]), on = m[i] !== null && m[i] !== undefined && v === k;
                return `<button class="${k === 0 ? 'bno' : 'bok'} ${on ? 'on' : ''}" data-mark="${esc(pid)}|${i}|n${k}" title="${k} av ${ps[i].n} rätt">${k}</button>`; }).join('')}</span>`
            : `<span class="bbtns ${extra || ''}"><button class="bok ${m[i] === true ? 'on' : ''}" data-mark="${esc(pid)}|${i}|1">✓</button><button class="bno ${m[i] === false ? 'on' : ''}" data-mark="${esc(pid)}|${i}|0">✗</button></span>`;
          return `<div class="bcard ${state(m)}" style="--c:${pcol(pid)}">
            <div class="bhead"><span class="bname">${esc(pl(pid).name)}</span>${multi ? `<span class="bpts">+${pts}</span>` : btns(0)}</div>
            ${multi ? `<div class="brows">${ps.map((p, i) => `<div class="brow"><span class="bnum">${LETTERS_LC[i] || i + 1}</span><span class="blbl">${esc(shortPart(p.q))}</span>${btns(i)}</div>`).join('')}</div>
              <div class="ball"><button data-markall="${esc(pid)}|1">alla ✓</button><button data-markall="${esc(pid)}|0">alla ✗</button></div>` : ''}
          </div>`;
        }).join('') || '<p class="hint">Inga spelare</p>'}</div>
        <p class="hint">Rätta mot whiteboardsen: ✓ = rätt, ✗ = fel${ps.some(p => (p.n || 1) > 1) ? ', siffror = antal rätt (t.ex. artister)' : ''}. Klicka igen för att ångra. ${multi ? `${boardEach(q)} p per rätt ${ps.some(p => (p.n || 1) > 1) ? 'svar' : 'delsvar'}.` : ''}</p>`;
    } else if (q.type === 'text') {
      const ids = Object.keys(A).sort((a, b) => (A[b].correct ? 1 : 0) - (A[a].correct ? 1 : 0));
      body = `<div class="answer">Rätt svar: <b>${esc(q.answer)}</b></div>
        <div class="cards">${ids.map(pid => `<button class="acard ${A[pid].correct ? 'ok' : 'no'}" data-toggle="${esc(pid)}" style="--c:${pcol(pid)}">
          <span class="aname">${esc(pl(pid).name)}</span><span class="aval">${esc(A[pid].value)}</span>
          <span class="amark">${A[pid].correct ? '✓' : '✗'}</span></button>`).join('') || '<p class="hint">Inga svar</p>'}</div>
        <p class="hint">Klicka på ett svar för att ändra rätt/fel</p>`;
    } else if (q.type === 'map') {
      const ids = shown(q);
      body = S.step ? `<div class="mapwrap"><div class="mapcell"><div id="map"></div><button class="btn alt mapbtn" id="maptoggle">${revealNames ? '🗺️ Dölj namn' : '🏷️ Visa namn'}</button></div>
        <ol class="maplist anim">${ids.map((pid, i) => `<li style="--c:${pcol(pid)};--d:${2.2 + i * 0.25}s">
          <b>${esc(pl(pid).name)}</b><span>${fmtKm(A[pid].km)}${A[pid].draft ? ' <small>(ej låst)</small>' : ''}</span><span class="pts">+${A[pid].points}</span></li>`).join('') || '<li>Inga nålar</li>'}</ol></div>${summary(q)}`
        : `<div class="mapwrap one"><div class="mapcell"><div id="map"></div><button class="btn alt mapbtn" id="maptoggle">${revealNames ? '🗺️ Dölj namn' : '🏷️ Visa namn'}</button></div></div>`;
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
        <ol class="maplist">${ids.map(pid => `<li style="--c:${pcol(pid)}">
          <b>${esc(pl(pid).name)}</b><span>${q.mode === 'longest' ? `${A[pid].raw} bokstäver` : `${A[pid].count} ord · ${A[pid].raw} ordp.`}</span><span class="pts">+${A[pid].points} <small>${esc((A[pid].longest || '').toUpperCase())}</small></span></li>`).join('') || '<li>Inga ord</li>'}</ol>
        <div class="wcol"><h3>Längsta orden</h3>${longest.map(w => `<div class="wrow"><b>${esc(w.toUpperCase())}</b><span>${esc(found.get(w).join(', '))}</span></div>`).join('') || '<p class="hint">Inga ord</p>'}</div>
        <div class="wcol"><h3>Ingen hittade</h3><div class="wchips">${missed.map(w => `<span class="wchip">${esc(w.toUpperCase())}</span>`).join('')}</div>
          ${unk.length ? `<h3>Finns inte i ordlistan</h3><div class="wchips">${unk.map(w => `<button class="wchip unk ${ap.includes(w) ? 'ok' : ''}" data-approve="${esc(w)}">${ap.includes(w) ? '✓ ' : ''}${esc(w.toUpperCase())}${unknown[w] > 1 ? ` ×${unknown[w]}` : ''}</button>`).join('')}</div>
          <p class="hint">Klicka på ett ord för att godkänna det</p>` : ''}</div>
      </div>${summary(q)}`;
    } else if (q.type === 'pick') {
      const ids = shown(q), it = pickItems(q), rank = it.map((_, i) => i).sort((a, b) => it[b].value - it[a].value);
      const max = Math.max(1, ...it.map(x => x.value)), k = pickN(q);
      const who = i => Object.keys(A).filter(pid => (A[pid].value || []).includes(i));
      body = `<div class="mapwrap"><div class="pickres">${rank.map((i, r) => `<div class="pkrow ${r < k ? 'top' : ''}" style="--d:${(rank.length - r) * 0.12}s">
          <span class="pnum">${r + 1}</span><span class="ptitle">${esc(it[i].text)}</span>
          <span class="pbar"><i style="width:${it[i].value / max * 100}%"></i></span><span class="pval">${esc(fmtPickValue(q, it[i].value))}</span>
          <span class="pwho">${who(i).map(pid => `<b style="--c:${pcol(pid)}" title="${esc(pl(pid).name)}">${esc(pl(pid).name.slice(0, 1).toUpperCase())}</b>`).join('')}</span></div>`).join('')}</div>
        <ol class="maplist">${ids.map(pid => `<li style="--c:${pcol(pid)}">
          <b>${esc(pl(pid).name)}</b><span>${esc(fmtPickValue(q, A[pid].sum))}${A[pid].draft ? ' <small>(ej låst)</small>' : ''}</span><span class="pts">+${A[pid].points}</span></li>`).join('') || '<li>Inga svar</li>'}</ol></div>${summary(q)}`;
    } else if (q.type === 'order') {
      const ids = shown(q), n = orderItems(q).length;
      body = `<div class="mapwrap"><div class="olist">${q.ends ? `<div class="oend">${esc(q.ends[0])}</div>` : ''}
          ${orderItems(q).map((x, i) => `<div class="oitem tv right"><span class="onum">${i + 1}</span><span class="otxt">${esc(x.text)}</span>${x.info ? `<span class="oinfo">${esc(x.info)}</span>` : ''}</div>`).join('')}
          ${q.ends ? `<div class="oend">${esc(q.ends[1])}</div>` : ''}</div>
        <ol class="maplist">${ids.map(pid => `<li style="--c:${pcol(pid)}">
          <b>${esc(pl(pid).name)}</b><span>${A[pid].right}/${n} rätt</span><span class="pts">+${A[pid].points}</span></li>`).join('') || '<li>Inga svar</li>'}</ol></div>${summary(q)}`;
    } else {
      // datum och siffror: tidslinje/tallinje + lista
      const ids = shown(q), multi = q.type === 'number' && Array.isArray(q.answer);
      const val = pid => q.type === 'date' ? dateUnits(q, A[pid].value) : A[pid].value;
      const sub = pid => q.type === 'date' ? fmtDateDiff(q, A[pid].diff) : A[pid].diff === 0 ? 'exakt rätt' : `${fmtNum(A[pid].diff)} ifrån`;
      body = `${multi ? '' : lineHTML(q, ids, val)}
        <ol class="maplist cols">${ids.map((pid, i) => `<li style="--c:${pcol(pid)}">
          <b>${i + 1}. ${esc(pl(pid).name)}</b><span>${esc(fmtValue(q, A[pid].value))}</span><span class="pts">+${A[pid].points} <small>${esc(sub(pid))}</small></span></li>`).join('') || '<li>Inga svar</li>'}</ol>${summary(q)}`;
    }
    return `<div class="qwrap reveal ${q.images ? 'hasiopts' : ''}">${head(q)}
      <h2 class="qtext small">${esc(q.text)}</h2>
      <div class="rbody ${q.type === 'map' || q.images ? 'nogrow' : ''}">
      ${clipBtns(q)}
      ${q.type === 'map' ? (S.step ? `<div class="answer pop">📍 Rätt plats: ${esc(q.target.name)}</div>` : `<div class="answer muted">📍 ${Object.keys(A).length} nålar – var ligger rätt plats?</div>`) : ''}
      ${q.type === 'date' || (q.type === 'number' && !seqReveal(q)) ? `<div class="answer">Rätt svar: <b>${esc(answerText(q))}</b></div>` : ''}
      ${seqReveal(q)}
      ${q.type === 'pick' ? `<div class="answer">Största möjliga summa (de ${pickN(q)} översta): <b>${esc(fmtPickValue(q, pickBest(q)))}</b></div>` : ''}
      ${q.type === 'order' ? `<div class="answer">Rätt ordning:</div>` : ''}
      ${q.type === 'words' ? `<div class="answer">Längsta möjliga: <b>${esc(answerText(q))}</b> · ${wordSet(q).size} ord i ordlistan</div>` : ''}
      ${body}
      </div>
      <div class="ctrl">${canBack() ? `<button class="btn alt back" id="back" title="Ett steg tillbaka (←)">◀ ${q.type === 'map' ? 'Nålarna' : 'Dölj facit'}</button>` : ''}<button class="btn alt" id="peek" title="Visa frågan med bild, karta och alternativ">🖼️ Visa frågan</button><button class="btn" id="go">${twoStep(q) && !S.step ? (q.type === 'map' ? 'Visa rätt plats 📍' : 'Visa facit ✔') : PREVIEW ? (S.qi + 1 < QS.length ? 'Nästa fråga ▶' : 'Till slutet ▶') : S.qi + 1 >= QS.length ? 'Visa vinnaren 🏆' : scoresAfter(S.qi) ? 'Visa ställning' : 'Nästa fråga ▶'}</button></div></div>`;
  }

  // Talföljder: hela följden med rätt tal insatt (och ev. förklaring) så att logiken syns
  function seqReveal(q) {
    if (q.type !== 'number' || !Array.isArray(q.labels) || !Array.isArray(q.answer)) return '';
    if (!q.labels.every(l => /^[\d\s,.;:–?-]+$/.test(l))) return '';
    return `<ol class="bparts seq rseq pop">${q.labels.map((l, i) => {
      const a = `<span class="ans">${esc(fmtNum(q.answer[i]))}</span>`;
      const txt = /\?/.test(l) ? esc(l).replace(/,\s*/g, ', ').replace('?', a) : esc(l).replace(/,\s*/g, ', ') + ', ' + a;
      const ex = q.explain && q.explain[i] ? `<span class="sexp">${esc(q.explain[i])}</span>` : '';
      return `<li>${txt}${ex}</li>`;
    }).join('')}</ol>`;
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
      const p = S.players[pid] || { name: '?' };
      return `<div class="ldot ${i % 2 ? 'up2' : 'up'}" style="left:${pos(val(pid))}%;--c:${pcol(pid)}"><span>${esc(p.name)}</span></div>`;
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
    const m = map = L.map(el, { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false, zoomSnap: 0.25 })
      .setView(sm.center || ll, sm.zoom || 7);
    if (sm.bounds) m.fitBounds(sm.bounds, { padding: [10, 10], animate: false });
    mapLayer(sm.style || Q.mapStyle, Q.cartoKey, { detectRetina: true }).addTo(m);
    setTimeout(() => { if (m !== map) return; m.invalidateSize({ animate: false }); if (sm.bounds) m.fitBounds(sm.bounds, { padding: [10, 10], animate: false }); }, 50);
    if (sm.marker !== false) L.circleMarker(ll, { radius: 14, color: '#fff', weight: 4, fillColor: '#f5c84c', fillOpacity: 1 }).addTo(map);
  }
  let mapToken = 0, revealNames = false, peek = false;   // peek = visa frågan igen under facit
  const TPIN = '<span class="sdrop"><svg viewBox="0 0 44 58" width="44" height="58"><path d="M22 57C22 57 3 33 3 21a19 19 0 0 1 38 0c0 12-19 36-19 36z" fill="#ffd23f" stroke="#1a1030" stroke-width="3"/><circle cx="22" cy="21" r="8" fill="#1a1030"/></svg></span>';
  function drawMap(q) {
    if (typeof L === 'undefined') return;
    const tok = ++mapToken, later = (ms, f) => setTimeout(() => { if (tok === mapToken && map) f(); }, ms);
    const A = S.answers[S.qi] || {};
    map = L.map('map', { zoomControl: false, attributionControl: true, zoomSnap: 0.25 });
    // Samma karta som spelarna hade; knappen "Visa namn" byter till kartan med namn
    const plain = q.mapStyle || Q.mapStyle, named = q.revealStyle || Q.revealStyle || 'labels';
    let layer = mapLayer(revealNames ? named : plain, Q.cartoKey).addTo(map);
    const tg = $('#maptoggle');
    if (tg) tg.onclick = () => {
      tg.blur(); revealNames = !revealNames;
      const m = map, oldL = layer, nl = mapLayer(revealNames ? named : plain, Q.cartoKey).addTo(m);
      layer = nl;
      const drop = () => { if (m === map && m.hasLayer(oldL)) m.removeLayer(oldL); };
      nl.once('load', drop); setTimeout(drop, 2500);
      tg.textContent = revealNames ? '🗺️ Dölj namn' : '🏷️ Visa namn';
    };
    const t = [q.target.lat, q.target.lng];
    const ids = shown(q).filter(pid => A[pid] && A[pid].value);
    const ll = pid => [A[pid].value.lat, A[pid].value.lng];
    const pin = (pid, anim) => L.marker(ll(pid), {
      icon: L.divIcon({ className: 'mpin' + (anim ? ' pop' : ''), html: `<span style="--c:${pcol(pid)}"></span>`, iconSize: [26, 26], iconAnchor: [13, 13] })
    }).addTo(map).bindTooltip(esc((S.players[pid] || { name: '?' }).name), { permanent: true, direction: 'right', className: 'tip' + (anim ? ' pop' : '') });
    const fit = (pts, opts) => {
      if (pts.length > 1) map.fitBounds(pts, { padding: [70, 70], maxZoom: 12, ...opts });
      else if (pts.length === 1) map.setView(pts[0], 5);
      else map.setView([25, 10], 2);
    };
    if (!S.step) {
      // Steg 1: deltagarnas nålar ploppar upp en och en, i slumpad ordning
      fit(ids.map(ll));
      const order = ids.slice().sort(() => Math.random() - 0.5);
      const gap = Math.max(250, Math.min(650, 4000 / Math.max(1, order.length)));
      order.forEach((pid, i) => later(700 + i * gap, () => { pin(pid, true); Music.sfx('pop'); }));
      return;
    }
    // Steg 2: nålarna står kvar, kartan glider ut, stjärnan landar, streck och avstånd ritas
    ids.forEach(pid => pin(pid, false));
    fit(ids.map(ll));
    later(250, () => {
      if (ids.length) map.flyToBounds([t, ...ids.map(ll)], { padding: [80, 80], maxZoom: 12, duration: 1.1 });
      else map.flyTo(t, 6, { duration: 1.1 });
    });
    later(1450, () => {
      // Rätt plats: en nål vars spets står exakt på platsen, plus en pulserande ring runt punkten
      L.marker(t, { interactive: false, icon: L.divIcon({ className: 'tring', html: '<span></span>', iconSize: [0, 0] }), zIndexOffset: 900 }).addTo(map);
      L.marker(t, { icon: L.divIcon({ className: 'tpin', html: TPIN, iconSize: [44, 58], iconAnchor: [22, 58] }), zIndexOffset: 1000 }).addTo(map);
      Music.sfx('target');
    });
    ids.slice().reverse().forEach((pid, i) => later(1900 + i * 140, () => {
      const line = L.polyline([t, ll(pid)], { color: pcol(pid), weight: 3, opacity: .9, className: 'mline' }).addTo(map);
      const el = line.getElement && line.getElement();
      if (el) { el.setAttribute('pathLength', '1'); }
      const mid = [(t[0] + ll(pid)[0]) / 2, (t[1] + ll(pid)[1]) / 2];
      L.marker(mid, { interactive: false, icon: L.divIcon({ className: 'kmtag', html: `<span style="--c:${pcol(pid)}">${fmtKm(A[pid].km)}</span>`, iconSize: [0, 0] }) }).addTo(map);
    }));
    ids.forEach((pid, i) => later(2200 + i * 250, () => Music.sfx('tally')));
    later(2600 + ids.length * 250, () => { if (S.phase === 'reveal' && !ytCur) Music.mood('calm'); });
  }

  // Manuell poängjustering på ställningssidan (t.ex. felrättat eller bonus)
  let adjOpen = false;
  function adjust(pid, d) {
    if (!S.players[pid]) return;
    S.adj = S.adj || {};
    S.adj[pid] = (S.adj[pid] || 0) + d;
    if (!S.adj[pid]) delete S.adj[pid];
    save(); render(true); broadcast();
  }
  function scoresHTML(end) {
    if (end) return endHTML();
    const r = ranking(), max = Math.max(1, ...r.map(p => p.score));
    const adj = S.adj || {};
    const rows = r.slice(0, 12).map((p, i) => `<div class="tbar" style="--c:${pcol(p.pid)};--d:${i * 0.07}s">
      <span class="tname">${i + 1}. ${esc(p.name)}</span><div class="track"><div class="fill" style="width:${Math.max(0, p.score) / max * 100}%"></div></div>
      <span class="tscore">${p.score}${adj[p.pid] ? `<small class="adjnote">${adj[p.pid] > 0 ? '+' : ''}${adj[p.pid]} just.</small>` : ''}</span>
      ${adjOpen ? `<span class="adjbtns">${[-100, -10, 10, 100].map(d => `<button class="btn alt sm" data-adj="${esc(p.pid)}|${d}">${d > 0 ? '+' : '−'}${Math.abs(d)}</button>`).join('')}</span>` : ''}</div>`).join('') || '<p class="hint">Inga deltagare</p>';
    const more = r.length > 12 ? `<p class="hint">… och ${r.length - 12} till</p>` : '';
    return `<div class="scores${adjOpen ? ' adjusting' : ''}"><h1 class="title">Ställning efter fråga ${qnr(S.qi)}</h1>
      <div class="bars">${rows}</div>${more}
      <div class="ctrl">${canBack() ? '<button class="btn alt back" id="back" title="Tillbaka till facit (←)">◀ Facit</button>' : ''}<button class="btn alt" id="adjtoggle">${adjOpen ? '✓ Klar' : '✏️ Justera poäng'}</button><button class="btn" id="go">${S.qi + 1 < QS.length ? 'Nästa fråga ▶' : 'Visa vinnaren 🏆'}</button></div></div>`;
  }
  // Slutskärmen: plats 3 och 2 visas, trumvirvel, sedan vinnaren med fanfar och konfetti
  function endHTML() {
    const r = ranking(), top = r.length ? r[0].score : 0;
    const winners = r.filter(p => p.score === top && r.length);
    const pod = (p, place) => p ? `<div class="pod p${place} hide" data-place="${place}" style="--c:${pcol(p.pid)}">
      <div class="pname">${esc(p.name)}</div><div class="pscore">${p.score} p</div><div class="pblock">${place}</div></div>` : '<div class="pod empty"></div>';
    const second = winners.length > 1 ? null : r[1], third = winners.length > 1 ? null : r[2];
    const firstHTML = winners.length > 1
      ? `<div class="pod p1 hide" data-place="1" style="--c:#ffd23f"><div class="pname">${winners.map(w => esc(w.name)).join(' & ')}</div><div class="pscore">${top} p</div><div class="pblock">1</div></div>`
      : pod(r[0], 1);
    const rest = r.slice(winners.length > 1 ? winners.length : 3).map((p, i) => `<li style="--c:${pcol(p.pid)}"><span>${(winners.length > 1 ? winners.length : 3) + i + 1}. ${esc(p.name)}</span><b>${p.score}</b></li>`).join('');
    return `<div class="scores end"><h1 class="title" id="endtitle">${r.length ? 'Och vinnaren är …' : 'Slut!'}</h1>
      <div class="podium">${pod(second, 2)}${firstHTML}${pod(third, 3)}</div>
      ${rest ? `<ol class="plist rest hide">${rest}</ol>` : ''}
      <div class="ctrl hide" id="endctrl">${canBack() ? '<button class="btn alt back" id="back" title="Tillbaka till sista frågans facit (←)">◀ Facit</button>' : ''}<button class="btn alt" id="resultsbtn">📊 Visa resultat från alla frågor</button><button class="btn alt" id="replayend">🔁 Visa igen</button><button class="btn alt" id="kickall">Töm listan</button><button class="btn" id="reset">Till lobbyn – spela igen</button></div>
      <canvas id="fireworks"></canvas><div id="confetti"></div></div>`;
  }
  // Tabell: poäng per fråga och deltagare
  function resultsHTML() {
    const r = ranking();
    const short = t => { t = String(t || ''); return t.length > 46 ? t.slice(0, 44) + '…' : t; };
    const rows = QS.map((q, i) => {
      const A = S.answers[i] || {}, pts = r.map(p => (A[p.pid] && A[p.pid].points) || 0), best = Math.max(...pts);
      return `<tr><td class="rq"><b>${i + 1}</b> ${esc(short(q.text))}${q.tema ? `<small>${esc(q.tema)}</small>` : ''}</td>${pts.map(x =>
        `<td class="${x > 0 && x === best ? 'best' : ''}">${A && Object.keys(A).length ? x : '–'}</td>`).join('')}</tr>`;
    }).join('');
    const adj = S.adj || {}, hasAdj = r.some(p => adj[p.pid]);
    return `<div class="resmodal" id="resmodal"><div class="rescard">
      <div class="reshead"><h2>Resultat fråga för fråga</h2><button class="btn" id="resclose">Stäng ✕</button></div>
      <div class="resscroll"><table class="restable"><thead><tr><th></th>${r.map(p => `<th style="--c:${pcol(p.pid)}">${esc(p.name)}</th>`).join('')}</tr></thead>
      <tbody>${rows}${hasAdj ? `<tr class="adjrow"><td class="rq">Poängjustering</td>${r.map(p => `<td>${adj[p.pid] ? (adj[p.pid] > 0 ? '+' : '') + adj[p.pid] : '–'}</td>`).join('')}</tr>` : ''}</tbody>
      <tfoot><tr><td class="rq">Totalt</td>${r.map(p => `<td>${p.score}</td>`).join('')}</tr></tfoot></table></div></div></div>`;
  }
  function showResults() {
    const old = $('#resmodal'); if (old) old.remove();
    document.body.insertAdjacentHTML('beforeend', resultsHTML());
    $('#resclose').onclick = () => $('#resmodal').remove();
    $('#resmodal').onclick = e => { if (e.target.id === 'resmodal') e.currentTarget.remove(); };
  }
  // Fyrverkerier på en canvas bakom pallen
  let fwRaf = 0;
  function fireworks(ms) {
    const cv = $('#fireworks'); if (!cv) return;
    cancelAnimationFrame(fwRaf);
    const ctx = cv.getContext('2d'), W = cv.width = cv.offsetWidth, H = cv.height = cv.offsetHeight;
    const cols = ['#ff4d6d', '#3fa7ff', '#ffd23f', '#5ee08a', '#c77dff', '#ff9f1c', '#ffffff'];
    const rockets = [], sparks = [], stopAt = performance.now() + ms;
    let last = performance.now(), nextLaunch = 0;
    const launch = () => rockets.push({ x: W * (0.12 + Math.random() * 0.76), y: H, vx: (Math.random() - .5) * 1.5, vy: -(H / 75) * (0.75 + Math.random() * 0.3), c: cols[Math.random() * cols.length | 0] });
    const burst = r => {
      const n = 70 + Math.random() * 50 | 0, sp = 2.5 + Math.random() * 3, two = Math.random() < .35 ? cols[Math.random() * cols.length | 0] : null;
      for (let i = 0; i < n; i++) { const a = Math.PI * 2 * i / n, v = sp * (0.6 + Math.random() * 0.5);
        sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, c: two && i % 2 ? two : r.c }); }
      if (Math.random() < .5) Music.sfx('pop');
    };
    const tick = now => {
      const dt = Math.min(3, (now - last) / 16.7); last = now;
      if (S.phase !== 'end' || !document.body.contains(cv)) return;
      if (now < stopAt && now > nextLaunch) { launch(); if (Math.random() < .4) launch(); nextLaunch = now + 350 + Math.random() * 600; }
      ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = rockets.length - 1; i >= 0; i--) { const r = rockets[i];
        r.x += r.vx * dt; r.y += r.vy * dt; r.vy += 0.12 * dt;
        ctx.fillStyle = '#fff6d0'; ctx.beginPath(); ctx.arc(r.x, r.y, 2.5, 0, 7); ctx.fill();
        if (r.vy >= -1.5) { burst(r); rockets.splice(i, 1); } }
      for (let i = sparks.length - 1; i >= 0; i--) { const p = sparks[i];
        p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 0.05 * dt; p.vx *= 0.985; p.vy *= 0.985; p.life -= 0.012 * dt;
        if (p.life <= 0) { sparks.splice(i, 1); continue; }
        ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, 2.2, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
      if (now < stopAt || rockets.length || sparks.length) fwRaf = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, W, H);
    };
    fwRaf = requestAnimationFrame(tick);
  }
  let endTimers = [];
  function playEnd() {
    endTimers.forEach(clearTimeout); endTimers = [];
    const at = (ms, f) => endTimers.push(setTimeout(() => { if (S.phase === 'end') f(); }, ms));
    const show = sel => { const el = document.querySelector(sel); if (el) el.classList.remove('hide'); };
    const r = ranking(), top = r.length ? r[0].score : 0, winners = r.filter(p => p.score === top);
    if (!r.length) { show('#endctrl'); return; }
    Music.stop(0.5);
    let t = 600;
    if (document.querySelector('.pod.p3')) { at(t, () => { show('.pod.p3'); Music.sfx('place'); }); t += 1600; }
    if (document.querySelector('.pod.p2')) { at(t, () => { show('.pod.p2'); Music.sfx('place'); }); t += 1700; }
    at(t, () => { Music.sfx('drumroll'); const ti = $('#endtitle'); if (ti) ti.classList.add('tense'); });
    t += 3000;
    at(t, () => {
      show('.pod.p1'); Music.sfx('fanfare'); confetti(); fireworks(16000);
      const ti = $('#endtitle');
      if (ti) { ti.classList.remove('tense'); ti.textContent = winners.length > 1 ? '🎆 Delad seger! 🎆' : `🎆 ${winners[0].name} vinner! 🎆`; }
    });
    at(t + 2200, () => { Music.mood('party'); show('.plist.rest'); show('#endctrl'); });
  }
  function confetti() {
    const box = $('#confetti'); if (!box) return;
    const cols = ['#ff4d6d', '#3fa7ff', '#ffd23f', '#5ee08a', '#c77dff', '#ff9f1c', '#fff'];
    let h = '';
    for (let i = 0; i < 160; i++) {
      h += `<i style="left:${Math.random() * 100}%;background:${cols[i % cols.length]};--x:${(Math.random() * 2 - 1) * 25}vw;--r:${Math.random() * 720 - 360}deg;animation-delay:${Math.random() * 1.2}s;animation-duration:${2.8 + Math.random() * 2.2}s;${i % 3 ? '' : 'border-radius:50%;'}"></i>`;
    }
    box.innerHTML = h;
  }

  // Delar som uppdateras utan att hela skärmen ritas om
  function live() {
    const st = $('#status');
    if (st) st.innerHTML = `<span class="dot ${peerOk ? 'ok' : 'bad'}"></span>${typeof Peer === 'undefined' ? 'PeerJS saknas (internet?)' : peerOk ? 'Online' : 'Ansluter…'}
      · Kod <b>${S.room}</b> · ${conns.size} anslutna`;
    const t = $('#teams');
    if (t) {
      const ids = Object.keys(S.players).sort((a, b) => S.players[a].joined - S.players[b].joined);
      const chips = ids.map(pid => `<span class="chip ${conns.has(pid) ? '' : 'off'}" style="--c:${pcol(pid)}">${esc(S.players[pid].name)}${S.phase === 'lobby' ? `<button class="kick" data-kick="${esc(pid)}" title="Ta bort">✕</button>` : ''}</span>`).join('');
      t.innerHTML = `<div class="team"><h3>Med i quizet · ${ids.length}</h3>${chips || '<span class="empty">Inga deltagare än – skanna QR-koden</span>'}</div>`;
    }
    if (t) t.onclick = ev => { const b = ev.target.closest('[data-kick]'); if (b) kick(b.dataset.kick); };
    const bkq = $('#back'); if (bkq && S.phase === 'question' && !canBack()) bkq.remove();
    const an = $('#answered');
    if (an && S.phase === 'question') {
      const A = S.answers[S.qi] || {};
      const ids = Object.keys(S.players).filter(pid => conns.has(pid) || A[pid]);
      if (QS[S.qi].type === 'board') { an.innerHTML = `<div class="count">✍️ ${ids.length} spelare skriver på sina whiteboards – du rättar när svaret visas</div>`; tick(); return; }
      an.innerHTML = (QS[S.qi].type === 'words'
        ? `<div class="count">Antal ord · ${Object.values(A).filter(a => a.done).length} / ${ids.length} är klara</div>`
        : `<div class="count">${Object.keys(A).length} / ${ids.length} har svarat</div>`) +
        (QS[S.qi].type === 'words'
          ? ids.map(pid => `<span class="chip ${A[pid] && A[pid].done ? 'done' : ''}" style="--c:${pcol(pid)}">${A[pid] && A[pid].done ? '✓ ' : ''}${esc(S.players[pid].name)} · ${A[pid] ? A[pid].value.length + A[pid].bad.length : 0}</span>`).join('')
          : ids.map(pid => `<span class="chip ${A[pid] ? 'done' : ''}" style="--c:${pcol(pid)}">${A[pid] ? '✓ ' : ''}${esc(S.players[pid].name)}</span>`).join(''));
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
    if (q.music !== false && !ytCur) Music.countdown(rem);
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
    if (l > 0 && !Music.playing && !ytCur) { soundKey = null; soundForPhase(); }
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
      <span>→/mellanslag nästa · ← tillbaka · version ${BUILD}</span>`;
    document.body.appendChild(bar);
    const sel = bar.querySelector('#pvjump');
    sel.innerHTML = QS.map((q, i) => `<option value="${i}">${qnr(i)}. ${esc((q.text || '').slice(0, 50))}</option>`).join('');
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
  // Varning om sidan lämnas mitt i ett quiz (bakåtknapp, stänga fliken, ladda om)
  window.addEventListener('beforeunload', e => {
    if (PREVIEW || S.phase === 'lobby' || S.phase === 'end') return;
    e.preventDefault(); e.returnValue = '';
  });
  window.__quizHost = { get S() { return S; }, next, prev, jump, grade, fitReport: () => { const b = document.querySelector('#app .rbody'); return b ? { over: fitOver(b), fit: b.style.getPropertyValue('--fit') } : null; } };   // för felsökning i konsolen
})();
