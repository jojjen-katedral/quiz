// sound.js – bakgrundsmusik och ljudeffekter, skapade direkt i webbläsaren (Web Audio).
// Inga ljudfiler och inga rättigheter behövs. Används bara av TV:n (host.html).
//
//   Music.question(seed)   starta frågemusiken (en av flera varianter)
//   Music.mood(name)       'lobby' (mjuk), 'calm' (lågmäld, vid rättning), 'party' (vinnaren)
//   Music.stop()           tona ut
//   Music.countdown(ms)    anropas löpande: tickar de sista 10 sekunderna
//   Music.sfx('timeup' | 'reveal' | 'answer' | 'start')
//   Music.setLevel(0..2)   0 = av, 1 = låg, 2 = normal  (sparas i webbläsaren)
(function () {
  const STORE = 'nyarsquiz-ljud';
  let ctx = null, master = null, musicBus = null, sfxBus = null, comp = null;
  let level = 2;
  try { const v = localStorage.getItem(STORE); if (v !== null) level = +v; } catch (e) {}
  const LEVEL_GAIN = [0, 0.35, 0.8];

  let playing = false, timer = null, nextTime = 0, step = 0, song = null, lastTick = null;

  function init() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 3;
    master = ctx.createGain(); master.gain.value = LEVEL_GAIN[level];
    musicBus = ctx.createGain(); musicBus.gain.value = 0;
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9;
    musicBus.connect(comp); sfxBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
    return true;
  }
  // Webbläsare kräver ett klick/tangenttryck innan ljud får spelas
  const unlock = () => { if (init() && ctx.state === 'suspended') ctx.resume(); };
  ['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, unlock, { capture: true }));

  // ---------- Instrument ----------
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  function env(g, t, a, peak, d, sus = 0.0001) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(sus, 0.0001), t + a + d);
  }
  function osc(type, freq, t, dur, peak, out, opts = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (opts.detune) o.detune.value = opts.detune;
    if (opts.slide) o.frequency.exponentialRampToValueAtTime(opts.slide, t + dur);
    let node = o;
    if (opts.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = opts.lp; f.Q.value = opts.q || 0.7; o.connect(f); node = f; }
    node.connect(g); g.connect(out);
    env(g, t, opts.a || 0.005, peak, dur);
    o.start(t); o.stop(t + dur + 0.05);
  }
  let noiseBuf = null;
  function noise(t, dur, peak, out, hp = 7000) {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = hp;
    s.connect(f); f.connect(g); g.connect(out); env(g, t, 0.002, peak, dur);
    s.start(t); s.stop(t + dur + 0.05);
  }
  const kick = (t, out) => osc('sine', 140, t, 0.28, 0.9, out, { slide: 45 });
  const hat = (t, out, v = 0.12) => noise(t, 0.05, v, out);
  const snare = (t, out) => { noise(t, 0.16, 0.25, out, 1800); osc('triangle', 190, t, 0.1, 0.25, out); };

  // ---------- Låtar: korta loopar i olika tonarter/tempon, så frågorna inte låter likadant ----------
  // prog = ackordens grundtoner (MIDI), q = kvalitet (0 = dur, 1 = moll)
  // drums: 2 = fullt komp, 1 = lätt (bara hi-hat och mjuk bas), 0 = inga trummor
  const MOODS = {
    lobby: { bpm: 84, prog: [53, 50, 46, 48], q: [0, 1, 0, 0], arp: [0, 7, 12, 16, 12, 7, 4, 7], drums: 0, gain: 0.32, arpWave: 'triangle', arpGain: 0.07 },
    calm:  { bpm: 92, prog: [48, 57, 53, 55], q: [0, 1, 0, 0], arp: [12, 7, 4, 7, 12, 7, 4, 0], drums: 1, gain: 0.26, arpWave: 'triangle', arpGain: 0.06 },
    party: { bpm: 124, prog: [48, 55, 57, 53], q: [0, 0, 1, 0], arp: [0, 4, 7, 12, 16, 12, 7, 4], drums: 2, gain: 0.6, arpWave: 'square', arpGain: 0.07 }
  };
  const SONGS = [
    { bpm: 104, prog: [57, 53, 48, 55], q: [1, 0, 0, 0], arp: [0, 7, 12, 7, 3, 7, 12, 15] },   // Am F C G – spänd
    { bpm: 96,  prog: [50, 46, 53, 48], q: [1, 0, 0, 0], arp: [0, 3, 7, 12, 7, 3, 7, 10] },   // Dm Bb F C – lugn
    { bpm: 112, prog: [52, 48, 55, 50], q: [1, 0, 0, 0], arp: [12, 7, 3, 7, 12, 15, 12, 7] }, // Em C G D – drivande
    { bpm: 100, prog: [48, 57, 53, 55], q: [0, 1, 0, 0], arp: [0, 4, 7, 12, 7, 4, 7, 11] }    // C Am F G – glad
  ];
  function chord(root, minor) { return [root, root + (minor ? 3 : 4), root + 7]; }

  function scheduleStep(t) {
    const s = song, bar = Math.floor(step / 16) % 4, i = step % 16;
    const root = s.prog[bar], minor = s.q[bar], tri = chord(root, minor);
    const sixteenth = 60 / s.bpm / 4;
    const dr = s.drums != null ? s.drums : 2;
    // trummor
    if (dr === 2 && i % 8 === 0) kick(t, musicBus);
    if (dr === 2 && (i === 4 || i === 12)) snare(t, musicBus);
    if (dr >= 1 && i % 2 === 0) hat(t, musicBus, (i % 4 === 2 ? 0.1 : 0.05) * (dr === 1 ? 0.6 : 1));
    // bas på åttondelar (bara på taktslagen i de lugna lägena)
    if (dr === 2 ? i % 2 === 0 : i % 4 === 0) osc('triangle', mtof(root - 12 + (i === 6 || i === 14 ? 7 : 0)), t, sixteenth * (dr === 2 ? 1.6 : 3.5), dr === 0 ? 0.25 : 0.32, musicBus, { lp: 600 });
    // arpeggio
    const a = s.arp[i % 8];
    const third = minor ? 3 : 4;
    const semi = a === 3 || a === 4 ? third : a === 15 || a === 16 ? 12 + third : a;
    if (dr === 2 || i % 2 === 0) osc(s.arpWave || 'square', mtof(root + 12 + semi), t, sixteenth * (dr === 2 ? 0.9 : 1.8), s.arpGain || 0.06, musicBus, { lp: dr === 2 ? 2200 : 1600 });
    // mjuk ackordmatta i början av varje takt
    if (i === 0) tri.forEach(n => {
      osc('sawtooth', mtof(n + 12), t, sixteenth * 15, 0.035, musicBus, { lp: 900, a: 0.25, detune: -7 });
      osc('sawtooth', mtof(n + 12), t, sixteenth * 15, 0.035, musicBus, { lp: 900, a: 0.25, detune: 7 });
    });
    step++;
    return sixteenth;
  }
  function scheduler() {
    while (nextTime < ctx.currentTime + 0.15) nextTime += scheduleStep(nextTime);
  }

  let current = null;   // vad som spelas: 'q<seed>' eller ett mood-namn
  function startSong(sg, name, fadeIn = 1.2) {
    if (level === 0 || !init()) return;
    if (ctx.state === 'suspended') ctx.resume();
    if (playing && current === name) return;
    stopNow();
    song = sg; current = name;
    step = 0; lastTick = null; nextTime = ctx.currentTime + 0.08; playing = true;
    const g = musicBus.gain, t = ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(0.0001, t); g.exponentialRampToValueAtTime(sg.gain || 0.55, t + fadeIn);
    timer = setInterval(scheduler, 25); scheduler();
  }
  function question(seed) { startSong(SONGS[Math.abs(seed | 0) % SONGS.length], 'q' + seed); }
  function mood(name) { if (MOODS[name]) startSong(MOODS[name], name, name === 'party' ? 0.3 : 2); }
  function stopNow() { clearInterval(timer); timer = null; playing = false; current = null; }
  function stop(fade = 0.8) {
    if (!ctx || !playing) return;
    current = null;
    const g = musicBus.gain, t = ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(Math.max(g.value, 0.0001), t); g.exponentialRampToValueAtTime(0.0001, t + fade);
    const tm = timer; timer = null; playing = false;
    setTimeout(() => clearInterval(tm), fade * 1000 + 100);
  }

  // Tick de sista 10 sekunderna (ljusare och starkare de sista 5)
  function countdown(ms) {
    if (!ctx || level === 0) return;
    const s = Math.ceil(ms / 1000);
    if (s > 10 || s < 1 || s === lastTick) return;
    lastTick = s;
    const t = ctx.currentTime + 0.01, hi = s <= 5;
    osc('sine', hi ? 1760 : 1320, t, 0.07, hi ? 0.5 : 0.3, sfxBus);
    osc('square', hi ? 880 : 660, t, 0.04, 0.06, sfxBus, { lp: 3000 });
  }

  function sfx(kind) {
    if (level === 0 || !init()) return;
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime + 0.02;
    if (kind === 'timeup') {          // gong
      stop(0.25);
      [110, 220, 330.5, 441.7].forEach((f, i) => osc('sine', f, t, 2.4 - i * 0.4, [0.5, 0.25, 0.15, 0.08][i], sfxBus, { a: 0.01 }));
      noise(t, 0.3, 0.15, sfxBus, 2500);
    } else if (kind === 'reveal') {   // klockspel uppåt
      stop(0.4);
      [72, 76, 79, 84].forEach((m, i) => osc('triangle', mtof(m), t + i * 0.09, 0.9, 0.3, sfxBus));
      [84, 88].forEach(m => osc('sine', mtof(m), t + 0.36, 1.3, 0.12, sfxBus));
    } else if (kind === 'answer') {   // litet plopp när någon svarar
      osc('sine', 900, t, 0.09, 0.22, sfxBus, { slide: 1500 });
    } else if (kind === 'start') {    // ny fråga
      [67, 74].forEach((m, i) => osc('triangle', mtof(m), t + i * 0.08, 0.35, 0.22, sfxBus));
    } else if (kind === 'pop') {      // en nål ploppar upp (lite olika tonhöjd varje gång)
      const f = 500 + Math.random() * 500;
      osc('sine', f, t, 0.12, 0.35, sfxBus, { slide: f * 2.2 });
      noise(t, 0.03, 0.08, sfxBus, 4000);
    } else if (kind === 'target') {   // rätt plats avslöjas
      stop(0.3);
      osc('sine', 1568, t, 1.6, 0.25, sfxBus); osc('sine', 2093, t + 0.12, 1.4, 0.18, sfxBus);
      noise(t, 0.6, 0.06, sfxBus, 6000);
    } else if (kind === 'tally') {    // poäng räknas upp
      osc('triangle', mtof(79 + Math.floor(Math.random() * 3) * 2), t, 0.1, 0.18, sfxBus);
    } else if (kind === 'drumroll') { // trumvirvel, ca 3 s, växande
      stop(0.3);
      for (let k = 0; k < 66; k++) {
        const tt = t + k * 0.045, v = 0.05 + 0.3 * (k / 66);
        noise(tt, 0.05, v, sfxBus, 1500);
        if (k % 2 === 0) osc('triangle', 180, tt, 0.04, v * 0.4, sfxBus);
      }
    } else if (kind === 'fanfare') {  // fanfar + cymbal
      noise(t, 1.8, 0.35, sfxBus, 5000); kick(t, sfxBus);
      const seq = [[60, 0], [64, 0.14], [67, 0.28], [72, 0.42], [67, 0.66], [72, 0.8]];
      seq.forEach(([m, dt], i) => [0, 7, 12].forEach(iv => {
        const last = i === seq.length - 1;
        osc('sawtooth', mtof(m + (iv === 12 ? 0 : -12) + (iv === 7 ? 7 : 0)), t + dt, last ? 1.6 : 0.22, last ? 0.12 : 0.09, sfxBus, { lp: 2600, a: 0.02, detune: iv === 12 ? 6 : -6 });
      }));
    } else if (kind === 'place') {    // plats 3 och 2 visas
      osc('triangle', mtof(67), t, 0.5, 0.25, sfxBus); osc('triangle', mtof(71), t + 0.1, 0.6, 0.2, sfxBus);
    }
  }

  function setLevel(v) {
    level = Math.max(0, Math.min(2, v | 0));
    try { localStorage.setItem(STORE, String(level)); } catch (e) {}
    if (master) master.gain.setTargetAtTime(LEVEL_GAIN[level], ctx.currentTime, 0.05);
    if (level === 0) stop(0.2);
    return level;
  }

  // Förhandslyssning: rendera en låt + nedräkning + gong till en ljudbuffert (används för test)
  async function renderDemo(seed, secs) {
    const save = { ctx, master, musicBus, sfxBus, comp, level, step, song, lastTick };
    const off = new OfflineAudioContext(2, Math.ceil(44100 * (secs + 3)), 44100);
    ctx = off; level = 2;
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
    master = ctx.createGain(); master.gain.value = LEVEL_GAIN[2];
    musicBus = ctx.createGain(); sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9;
    musicBus.gain.setValueAtTime(0.0001, 0); musicBus.gain.exponentialRampToValueAtTime(0.55, 1.2);
    musicBus.gain.setValueAtTime(0.55, secs - 0.01); musicBus.gain.exponentialRampToValueAtTime(0.0001, secs + 0.25);
    musicBus.connect(comp); sfxBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
    song = SONGS[seed % SONGS.length]; step = 0;
    for (let t = 0.05; t < secs; ) t += scheduleStep(t);
    for (let k = 10; k >= 1; k--) {
      const t = secs - k, hi = k <= 5;
      osc('sine', hi ? 1760 : 1320, t, 0.07, hi ? 0.5 : 0.3, sfxBus);
      osc('square', hi ? 880 : 660, t, 0.04, 0.06, sfxBus, { lp: 3000 });
    }
    [110, 220, 330.5, 441.7].forEach((f, i) => osc('sine', f, secs, 2.4 - i * 0.4, [0.5, 0.25, 0.15, 0.08][i], sfxBus, { a: 0.01 }));
    const buf = await off.startRendering();
    ({ ctx, master, musicBus, sfxBus, comp, level, step, song, lastTick } = save);
    return buf;
  }

  window.Music = { _renderDemo: renderDemo, question, mood, get current() { return current; }, stop, countdown, sfx, setLevel, get level() { return level; }, get playing() { return playing; } };
})();
