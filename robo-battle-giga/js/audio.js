/* ROBO BATTLE GIGA - all sound is synthesised (no audio files) */
'use strict';
const Sound = {
  ctx: null, muted: false, last: {}, intensity: 1, song: null,
  /* phones: only a finished tap may start audio, the ring/silent switch mutes the default session, and a context can die silently */
  unlock(gesture = true) {
    if (!gesture && !this.ctx) return; try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { }
    if (Input.touch && gesture) { if (!this.keep) { const a = this.keep = document.createElement('audio'); a.loop = true; a.setAttribute('playsinline', ''); a.src = this.silence(); } if (this.keep.paused) { const q = this.keep.play(); if (q) q.catch(() => { }); } }
    const now = performance.now(), C = this.ctx; if (gesture && C && now - (this.chkT || now) > 900) { if (C.currentTime === this.chkC || C.state === 'closed') { if (C.state !== 'closed') C.close().catch(() => { }); this.ctx = null; this.rebuilt = (this.rebuilt || 0) + 1; } this.chkT = 0; }
    if (!this.ctx) { this.init(); this.last = {}; this.next = 0; this.cT = 0; this.chkT = 0; const s = this.ctx.createBufferSource(); s.buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate); s.connect(this.ctx.destination); s.start(0); }
    if (!this.chkT) { this.chkT = now; this.chkC = this.ctx.currentTime; } if (this.ctx.state !== 'running') { const q = this.ctx.resume(); if (q) q.catch(() => { }); }
  },
  silence() { const n = 4000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), s = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); }; s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44); return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); },
  sleep() { if (this.ctx) this.ctx.suspend(); if (this.keep) this.keep.pause(); this.chkT = 0; },
  init(ctx) {
    const C = this.ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    this.master = C.createGain(); this.master.gain.value = this.muted ? 0 : .5;
    const comp = C.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 6; comp.attack.value = .003; comp.release.value = .16;
    this.master.connect(comp); comp.connect(C.destination);
    this.sfx = C.createGain(); this.sfx.gain.value = 1.45; this.sfx.connect(this.master);
    this.mus = C.createGain(); this.mus.gain.value = .33; this.duck = C.createGain(); this.mus.connect(this.duck); this.duck.connect(this.master);
    // simple reverb send
    const len = C.sampleRate * 1.6, ir = C.createBuffer(2, len, C.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    this.rev = C.createConvolver(); this.rev.buffer = ir; const rg = C.createGain(); rg.gain.value = .22; this.rev.connect(rg); rg.connect(this.master);
    const nb = this.noiseBuf = C.createBuffer(1, C.sampleRate * 2, C.sampleRate); const nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const sh = this.shaper = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; sh[i] = Math.tanh(x * 3.2); }
  },
  setMute(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : .5, this.ctx.currentTime, .02); },
  ok(k, gap) { if (!this.ctx || this.ctx.state !== 'running') return false; const t = this.ctx.currentTime; if (t - (this.last[k] || -9) < gap) return false; this.last[k] = t; return true; },
  osc(type, f0, f1, d, v, o = {}) {
    const C = this.ctx, t = o.at || C.currentTime + (o.dl || 0), g = C.createGain(), s = C.createOscillator(); s.type = type; s.frequency.setValueAtTime(Math.max(20, f0), t); s.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + (o.sweep || d));
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + (o.a || .003)); g.gain.exponentialRampToValueAtTime(.0004, t + d);
    let n = s; if (o.dist) { const w = C.createWaveShaper(); w.curve = this.shaper; n.connect(w); n = w; } if (o.lp) { const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(o.lp, t); f.frequency.exponentialRampToValueAtTime(Math.max(60, o.lp2 || o.lp), t + d); f.Q.value = o.q || 1; n.connect(f); n = f; }
    n.connect(g); g.connect(o.out || this.sfx); if (o.rev) g.connect(this.rev); s.start(t); s.stop(t + d + .03);
  },
  noise(d, v, f0, f1, o = {}) {
    const C = this.ctx, t = o.at || C.currentTime + (o.dl || 0), s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain(); s.buffer = this.noiseBuf; s.playbackRate.value = o.rate || 1; f.type = o.type || 'lowpass'; f.Q.value = o.q || .7;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + d); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + (o.a || .002)); g.gain.exponentialRampToValueAtTime(.0004, t + d);
    s.connect(f); f.connect(g); g.connect(o.out || this.sfx); if (o.rev) g.connect(this.rev); s.start(t, Math.random() * 1.5 * (C.length ? 0 : 1)); s.stop(t + d + .03);
  },
  duckIt(a = .35, d = .35) { if (!this.ctx) return; const g = this.duck.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(a, t); g.linearRampToValueAtTime(1, t + d); },
  // size: 0 (small) .. 1 (colossal) lowers pitch so growth can be heard
  size: 0,
  play(n, k = 1) {
    if (!this.ok(n, { hit: .035, kill: .05, core: .03, shoot: .06, boom: .07, crash: .08, vul: .07 }[n] ?? .02)) return;
    const p = rnd(.93, 1.07) * (1 - this.size * .28);
    switch (n) {
      case 'swing': this.noise(.13, .16, 900 * p, 3200, { type: 'bandpass', q: 1.2 }); break;
      case 'hit': this.noise(.05, .5, 5200, 900, { type: 'highpass' }); this.osc('square', 190 * p, 48, .12, .42 * k, { dist: 1, lp: 1800, lp2: 200 }); this.osc('sine', 120 * p, 40, .16, .6 * k); break;
      case 'heavy': this.noise(.24, .75, 3600, 160, {}); this.osc('sine', 150 * p, 30, .42, 1); this.osc('sawtooth', 220 * p, 40, .22, .4, { dist: 1, lp: 2400, lp2: 150 }); this.noise(.5, .16, 700, 120, { rev: 1 }); break;
      case 'kill': this.noise(.28, .42, 2400 * p, 120); this.osc('triangle', 260 * p, 50, .2, .35); break;
      case 'boom': this.noise(.65, .7, 1700 * p, 60, { rev: 1 }); this.osc('sine', 95 * p, 26, .6, .8); break;
      case 'crash': this.noise(.5, .42, 900 * p, 90); for (let i = 0; i < 4; i++) this.noise(.06, .2, rnd(1400, 4200), 700, { type: 'bandpass', q: 3, dl: rnd(.04, .35) }); break;
      case 'shoot': this.osc('sawtooth', 1500 * p, 260, .16, .2, { lp: 5200, lp2: 900 }); this.osc('sine', 700 * p, 120, .14, .26); break;
      case 'vul': this.noise(.04, .1, 4200, 1500, { type: 'bandpass' }); break;
      case 'eshot': this.osc('triangle', 620 * p, 210, .16, .11); break;
      case 'charge': this.osc('sawtooth', 110, 760, 1.05, .1, { lp: 600, lp2: 4200, q: 6, a: .1 }); break;
      case 'ready': this.osc('square', 1320, 1320, .07, .11); this.osc('square', 1760, 1760, .14, .11, { dl: .07 }); break;
      case 'mega': this.noise(1.15, .5, 5200, 240, { rev: 1, a: .02 }); this.osc('sawtooth', 320 * p, 62, 1.1, .5, { dist: 1, lp: 3600, lp2: 300 }); this.osc('sine', 82, 32, 1.1, .9); break;
      case 'dash': this.noise(.24, .32, 500, 5200, { type: 'bandpass', q: .9 }); this.osc('sine', 240 * p, 90, .16, .2); break;
      case 'just': this.osc('sine', 1760, 1760, .55, .26, { rev: 1 }); this.osc('sine', 2637, 2637, .7, .2, { dl: .05, rev: 1 }); this.osc('sine', 80, 34, .5, .8); break;
      case 'jump': this.osc('square', 180 * p, 420, .12, .09, { lp: 1600 }); this.noise(.14, .13, 700, 2600, { type: 'bandpass' }); break;
      case 'land': this.osc('sine', 100 * p, 32, .22, .55); this.noise(.16, .26, 600, 90); break;
      case 'step': this.osc('sine', 72, 28, .4, .55); this.noise(.3, .22, 240, 50, { rev: 1 }); break;
      case 'core': { const s = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]; const i = Math.min(this.cN = (this.ctx.currentTime - (this.cT || 0) < .5 ? (this.cN || 0) + 1 : 0), 10); this.cT = this.ctx.currentTime; this.osc('sine', 660 * Math.pow(2, s[i] / 12), 660 * Math.pow(2, s[i] / 12), .14, .2); break; }
      case 'hurt': this.noise(.3, .6, 1400, 90); this.osc('sawtooth', 240, 52, .3, .5, { dist: 1, lp: 1400 }); break;
      case 'warn': for (let i = 0; i < 3; i++) { this.osc('sawtooth', 440, 415, .34, .17, { dl: i * .55, lp: 2400 }); this.osc('sawtooth', 311, 293, .34, .15, { dl: i * .55 + .24, lp: 2400 }); } break;
      case 'break': this.noise(.7, .6, 7000, 500, { type: 'highpass', rev: 1 }); [880, 1174, 1568, 2349].forEach((f, i) => this.osc('triangle', f, f * .97, .6, .16, { dl: i * .035, rev: 1 })); this.osc('sine', 130, 26, .8, 1); break;
      case 'level': [523, 659, 784, 1046, 1318].forEach((f, i) => this.osc('square', f, f, .24, .1, { dl: i * .06, lp: 4000, rev: 1 })); this.osc('sine', 60, 190, .7, .5); break;
      case 'grow': this.osc('sawtooth', 55, 440, 1.5, .28, { lp: 300, lp2: 6000, q: 5, a: .2, rev: 1 }); this.noise(1.6, .34, 200, 6000, { a: .9 }); break;
      case 'pick': this.osc('square', 880, 880, .06, .1); this.osc('square', 1318, 1318, .18, .12, { dl: .06, rev: 1 }); break;
      case 'evo': [392, 523, 659, 784, 1046, 1318, 1568].forEach((f, i) => { this.osc('sawtooth', f, f, .5, .08, { dl: i * .07, lp: 5000, rev: 1 }); this.osc('sine', f * 2, f * 2, .6, .07, { dl: i * .07, rev: 1 }); }); break;
      case 'hov': this.osc('sine', 700, 760, .05, .07); break;
      case 'roar': this.osc('sawtooth', 130 * p, 42, 1.3, .55, { dist: 1, lp: 900, lp2: 200, a: .08, rev: 1 }); this.noise(1.3, .45, 700, 120, { a: .08, rev: 1 }); break;
      case 'over': [392, 370, 330, 262, 196].forEach((f, i) => this.osc('triangle', f, f * .99, .6, .2, { dl: i * .24, rev: 1 })); break;
      case 'reflect': this.osc('triangle', 1900 * p, 900, .26, .6, { rev: 1 }); this.noise(.06, .3, 6000, 3000, { type: 'highpass' }); break;
      case 'od': this.osc('sawtooth', 50, 330, .9, .42, { dist: 1, lp: 400, lp2: 5000, rev: 1 }); this.noise(1, .5, 300, 5000, { a: .5 }); this.osc('sine', 110, 28, 1.3, 1, { dl: .8 }); break;
    }
  },
  /* ---- adaptive music ---- */
  songs: {
    title: { bpm: 96, root: 45, prog: [0, -4, 3, -2], mode: 'm', lead: [12, 0, 15, 0, 19, 0, 17, 15, 12, 0, 10, 0, 12, 0, 0, 0], kick: 0 },
    t0: { bpm: 148, root: 45, prog: [0, -4, 3, -2], mode: 'm', lead: [12, 0, 12, 15, 0, 17, 0, 19, 0, 17, 15, 0, 12, 0, 10, 0, 12, 0, 12, 15, 0, 19, 0, 22, 0, 24, 22, 19, 0, 17, 15, 0] },
    t1: { bpm: 142, root: 43, prog: [0, 0, 1, -2], mode: 'm', lead: [12, 12, 0, 13, 0, 12, 0, 10, 12, 0, 7, 0, 10, 0, 12, 0, 12, 12, 0, 13, 0, 15, 0, 17, 15, 0, 13, 0, 12, 0, 10, 0] },
    t2: { bpm: 138, root: 40, prog: [0, 1, 0, 3], mode: 'p', lead: [12, 0, 13, 16, 0, 13, 12, 0, 10, 0, 12, 13, 0, 0, 12, 0, 16, 0, 17, 19, 0, 17, 16, 13, 12, 0, 13, 0, 12, 0, 0, 0] },
    t3: { bpm: 152, root: 48, prog: [0, 5, -3, 7], mode: 'M', lead: [12, 0, 14, 16, 0, 19, 0, 16, 0, 14, 12, 0, 14, 0, 16, 0, 21, 0, 19, 16, 0, 19, 0, 24, 0, 23, 19, 0, 21, 0, 19, 0] },
    t4: { bpm: 146, root: 42, prog: [0, -4, -2, 1], mode: 'm', lead: [12, 0, 0, 19, 0, 18, 0, 15, 0, 0, 12, 0, 13, 0, 15, 0, 19, 0, 0, 24, 0, 22, 0, 19, 0, 18, 15, 0, 13, 0, 12, 0] },
    t5: { bpm: 158, root: 45, prog: [-4, -2, 0, 3], mode: 'm', lead: [12, 0, 15, 19, 0, 24, 0, 22, 19, 0, 22, 0, 24, 0, 26, 0, 27, 0, 26, 24, 0, 22, 0, 19, 0, 22, 24, 0, 19, 0, 17, 0] },
    boss: { bpm: 168, root: 40, prog: [0, 1, 0, -2], mode: 'm', lead: [12, 0, 12, 0, 13, 12, 0, 10, 12, 0, 15, 0, 13, 12, 10, 0, 12, 0, 12, 0, 18, 17, 0, 15, 13, 0, 12, 0, 10, 0, 7, 0], heavy: 1 },
    final: { bpm: 174, root: 45, prog: [0, -4, 3, -2, 5, -4, 7, 7], mode: 'm', lead: [24, 0, 22, 0, 19, 0, 22, 24, 0, 27, 0, 24, 0, 22, 19, 0, 20, 0, 19, 0, 15, 0, 19, 20, 0, 24, 0, 22, 0, 20, 19, 0], heavy: 1 },
    win: { bpm: 120, root: 48, prog: [0, 7, -3, 5], mode: 'M', lead: [12, 0, 16, 0, 19, 0, 24, 0, 23, 0, 19, 0, 16, 0, 19, 0], kick: 1 }
  },
  music(name) { if (this.song === name) return; this.song = name; this.step = 0; this.next = 0; },
  mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); },
  tick() { // call often; schedules ~0.15 s ahead
    if (!this.ctx || this.ctx.state !== 'running' || !this.song) return; const t = this.ctx.currentTime; if (!this.next || this.next < t - .3) this.next = t + .05;
    while (this.next < t + .16) { this.stepAt(this.songs[this.song], this.step, this.next); this.next += 60 / this.songs[this.song].bpm / 4; this.step++; }
  },
  stepAt(s, n, t) {
    const b = n % 16, bar = (n >> 4), ch = s.prog[bar % s.prog.length], I = s.heavy ? 3 : this.intensity, r = s.root + ch, sp = 60 / s.bpm / 4, M = this.mus, title = s.kick === 0;
    const minor = s.mode === 'm' ? (ch === -4 || ch === 3 || ch === -2 || ch === 5 && 0 ? 0 : 1) : s.mode === 'p' ? 0 : (ch === -3 ? 1 : 0), third = minor ? 3 : 4;
    // drums
    if (!title) {
      if (b % 4 === 0 || (I > 2 && (b === 14 || (s.heavy && b % 8 === 3)))) { this.osc('sine', 165, 42, .26, .95, { at: t, out: M, sweep: .1 }); this.noise(.02, .25, 4000, 1000, { at: t, out: M }); }
      if (b === 4 || b === 12) { this.noise(.17, .5, 5200, 1500, { at: t, out: M, type: 'bandpass', q: .5, rev: 1 }); this.osc('triangle', 230, 150, .1, .36, { at: t, out: M }); }
      if (I > 0) this.noise(b % 4 === 2 ? .1 : .035, b % 4 === 2 ? .19 : .1, 9500, 7500, { at: t, out: M, type: 'highpass' });
      if (bar % 8 === 7 && b > 11) this.noise(.12, .4, 1200 + b * 200, 500, { at: t, out: M, type: 'bandpass' });
      if (bar % 8 === 0 && b === 0) this.noise(1.6, .28, 9000, 3000, { at: t, out: M, type: 'highpass', rev: 1 });
    }
    // bass
    const bp = title ? [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0] : [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1];
    if (bp[b]) this.osc('sawtooth', this.mtof(r - 12 + (b === 13 || b === 6 ? 12 : 0)), this.mtof(r - 12 + (b === 13 || b === 6 ? 12 : 0)), title ? 1.1 : sp * 1.7, .4, { at: t, out: M, lp: s.heavy ? 1500 : 950, lp2: 180, q: 4 });
    // power chord stabs
    if (I > 1 && (b === 0 || b === 3 || b === 6 || b === 11)) for (const k of [0, 7, 12]) this.osc('sawtooth', this.mtof(r + k) * (k === 7 ? 1.004 : 1), this.mtof(r + k), sp * 2.4, .13, { at: t, out: M, dist: 1, lp: 2600, lp2: 700 });
    // pad
    if (b === 0) for (const k of [0, third, 7, 12]) this.osc('sawtooth', this.mtof(r + 12 + k) * rnd(.997, 1.003), this.mtof(r + 12 + k), sp * 17, title ? .07 : .045, { at: t, out: M, lp: title ? 900 : 1300, a: .15, rev: 1 });
    // arp
    if (I > 0 || title) { const a = [0, 7, 12, 12 + third, 19, 12 + third, 12, 7]; this.osc('square', this.mtof(r + 24 + a[n % 8]), this.mtof(r + 24 + a[n % 8]), sp * 1.2, title ? .035 : .05, { at: t, out: M, lp: 3000, rev: 1 }); }
    // lead (section on/off so it breathes)
    const L = s.lead, m = L[n % L.length]; if (m && (title || s.heavy || I > 1) && (bar % 16 < 12 || s.heavy)) { const f = this.mtof(s.root + 12 + m); this.osc('sawtooth', f * .998, f, sp * 2.5, .125, { at: t, out: M, lp: 4600, lp2: 1500, a: .008, rev: 1 }); this.osc('square', f * 1.004, f * 1.002, sp * 2.3, .075, { at: t, out: M, lp: 3800, rev: 1 }); }
  }
};
