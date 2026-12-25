/* ROBO BATTLE GIGA - "how to play": the real game plays itself, stops at key moments and explains */
'use strict';
const Demo = {
  i: 0, frozen: null, hold: {}, tap: {}, t: 0, wait: null, sv: null,
  k(touch, key) { return Input.touch ? `<kbd>${touch}</kbd>` : key.split(' ').map(x => `<kbd>${x}</kbd>`).join(''); },
  start() {
    this.sv = JSON.stringify(Save.d); G.demo = 1; Object.assign(Save.d, { up: {}, les: 1, runs: 1, tut: { done: 1 }, dg: 0 }); document.body.classList.add('demo');
    G.endShown = 0; Tut.on = false; startRun(0); $('#dkeys').innerHTML = [['left', '←'], ['right', '→'], ['jump', 'Space'], ['atk', 'Z'], ['beam', 'X'], ['dash', 'C'], ['od', 'V']].map(([a, n]) => `<kbd data-k="${a}">${n}</kbd>`).join(''); this.go(0);
  },
  leave() { G.demo = 0; Save.d = JSON.parse(this.sv); this.frozen = this.gen = null; document.body.classList.remove('demo'); this.mark(null); document.querySelectorAll('.pb.on').forEach(e => e.classList.remove('on')); Input.resetTouch(); Input.clear(); this.clean(); P.mods = {}; UI.mods(); },
  end() { this.leave(); UI.toTitle(); },
  play() { this.leave(); G.boss = null; startRun(0); Input.clear(); },
  clean() { for (const s of ['banner', 'tier', 'warn', 'mark', 'finish', 'scale', 'combo']) $('#' + s).classList.remove('on'); $('#pops').innerHTML = ''; UI.hint(null); UI.bT = 0; G.slowT = 0; G.slow = 1; G.freeze = 0; R.shocks.length = 0; },
  go(i) {
    this.i = clamp(i, 0, this.ch.length - 1); this.frozen = null; this.hold = {}; this.tap = {}; this.wait = null; G.boss = null; P = newPlayer(); P.need = 1e9; loadTier(0); G.stepF = 0; G.afterCard = null; G.mode = 'play'; Sound.size = 0; this.clean(); UI.show('hud'); UI.mods(); UI.last = {};
    G.cam.z = 1.45; this.live(''); this.gen = this.ch[this.i][1].call(this); $('#dno').textContent = `遊び方 ${this.i + 1} / ${this.ch.length}　${this.ch[this.i][0]}`;
  },
  live(h) { const e = $('#dbox'); e.className = h ? 'live' : ''; if (h) e.innerHTML = `<b>${h}</b>`; },
  // spotlight + pulsing button
  mark(o) { document.querySelectorAll('.dh').forEach(e => e.classList.remove('dh')); const s = $('#dspot'); s.className = ''; if (!o) return; for (const a of [].concat(o.btn || [])) document.querySelectorAll(Input.touch ? (a === 'right' ? '#stick' : `[data-act=${a}]`) : `[data-k=${a}]`).forEach(e => e.classList.add('dh')); if (o.at) { let x, y, w, h; if (typeof o.at === 'string') { const r = $(o.at).getBoundingClientRect(); x = r.x - 8; y = r.y - 6; w = r.width + 16; h = r.height + 12; } else { const q = innerWidth / R.VW, [a, b, r] = o.at(), p = w2s(a, b), z = r * G.cam.z * q; x = p[0] * q - z; y = p[1] * q - z; w = h = z * 2; s.classList.add('c'); } s.classList.add('on'); Object.assign(s.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); } },
  stop(o) {
    this.frozen = o; this.ft = 0; this.stops = (this.stops || 0) + 1; const e = $('#dbox'); e.className = 'stop ' + (o.cls || ''); e.innerHTML = `<b>${o.b}</b><p>${o.s}</p><div class="db">` + (o.end ? '<button class="sub" data-d="again">↻ もう一度見る</button><button class="sub" data-d="end">タイトルへ</button><button class="dn" data-d="play">▶ 出撃する</button>' : `${this.i ? '<button class="sub" data-d="prev">← 前へ</button>' : ''}<button class="dn" data-d="next">次へ ▶</button>`) + '</div>'; this.mark(o); Sound.play('hov');
  },
  act(d) { if (d === 'end') { Sound.play('pick'); this.end(); } else if (d === 'play') { Sound.play('pick'); this.play(); } else if (d === 'again') this.go(0); else if (d === 'prev') this.go(this.i - 1); else if (this.frozen && !this.frozen.end && this.ft > .3) { Sound.play('pick'); this.frozen = null; this.mark(null); this.live(''); } },
  tick(d) {
    const p = Input.pressed; if (p.pause) { this.end(); return; } if (this.frozen) { this.ft += d; if (p.left && this.i) { this.go(this.i - 1); } else if (p.ok || p.atk || p.jump || p.right) { if (this.frozen.end) { if (p.ok || p.atk) { this.play(); return; } } else this.act('next'); } }
    Input.stick.x = Input.stick.y = 0; if (this.frozen) { Input.held = {}; Input.pressed = {}; this.show({}); return; }
    this.t -= d; let g = 0; while (!this.frozen && this.gen && (this.wait === null || this.t <= 0 || (this.wait && this.wait())) && g++ < 20) { const r = this.gen.next(); if (r.done) { this.go(this.i + 1); continue; } const v = r.value; if (typeof v === 'number') { this.t = v; this.wait = 0; } else if (typeof v === 'function') { this.t = 7; this.wait = v; } else { this.stop(v); this.wait = null; } }
    P.hp = P.maxHp; if (this.frozen) { Input.held = {}; Input.pressed = {}; this.show({}); return; } Input.held = { ...this.hold, ...this.tap }; Input.pressed = { ...this.tap }; this.shown = { ...this.hold }; for (const k in this.tap) (this.lit ??= {})[k] = .3; this.tap = {}; for (const k in this.lit || {}) if ((this.lit[k] -= d) > 0) this.shown[k] = 1; this.show(this.shown);
  },
  show(h) { document.querySelectorAll('#pads [data-act]').forEach(e => e.classList.toggle('on', !!h[e.dataset.act])); document.querySelectorAll('#dkeys kbd').forEach(e => e.classList.toggle('on', !!h[e.dataset.k])); $('#knob').style.transform = h.right ? 'translate(40px,0)' : h.left ? 'translate(-40px,0)' : ''; },
  foe(kind, dx, o = {}) { return spawn(kind, P.x + dx, { cd: 99, ...o }); },
  ch: [
    ['ゲームの目的', function* () {
      this.hold = { right: 1 }; yield .9; this.hold = {}; yield .3;
      yield { b: '壊して、集めて、デカくなる', s: '敵や建物を壊すと、光るコアが出ます。集めると体が大きくなります。<br>身長18mから、最後は地球サイズまで育ちます。', at: '#tc' };
    }],
    ['移動とジャンプ', function* () {
      yield .3; yield { b: Input.touch ? '画面の左側をなぞって移動' : `${this.k('', '← →')} で移動`, s: Input.touch ? '左側なら、どこに触れても動かせます。' : 'A と D のキーでも動かせます。', btn: Input.touch ? 'right' : ['left', 'right'] };
      this.live('移動'); this.hold = { right: 1 }; yield 1.3; this.hold = { left: 1 }; yield .7; this.hold = {}; yield .25;
      yield { b: `${this.k('ジャンプ', 'Space')} で跳ぶ`, s: '空中でもう1回押すと、さらに高く跳べます。', btn: 'jump' };
      this.live('ジャンプ → もう1回'); this.hold = { right: 1 }; this.tap = { jump: 1 }; yield .4; this.tap = { jump: 1 }; yield 1.2; this.hold = {}; yield .3;
    }],
    ['攻撃', function* () {
      for (let i = 0; i < 4; i++) this.foe('grunt', 330 + i * 75); yield .6;
      yield { b: `${this.k('攻撃', 'Z')} ${Input.touch ? 'を押しっぱなし' : 'を連打（長押しでもOK）'}`, s: 'パンチ、パンチ、キックと、自動でつながります。', btn: 'atk' };
      this.live('攻撃'); this.hold = { right: 1 }; yield () => G.E.some(e => alive(e) && Math.abs(e.x - P.x) < 95); this.hold = { atk: 1 }; yield () => G.E.some(e => (e.rag || e.air) && Math.abs((e.rag || e.air).vx) > 300); yield .1;
      yield { b: '吹き飛ばした敵は、弾になる', s: '後ろの敵に当てると、まとめて倒せます。', at: () => { const e = G.E.find(e => e.rag || e.air) || P; return [e.x, e.y - 40, 95]; } };
      this.live('攻撃'); this.hold = { atk: 1, right: 1 }; yield 1.8; this.hold = {}; yield .4;
    }],
    ['コアと強化', function* () {
      dropCores(P.x + 520, -60, 9, 1); yield .7;
      yield { b: '光るコアに近づく', s: '触れなくても、近づくだけで吸い込みます。', at: () => { const c = G.C[0] || P; return [c.x, -40, 170]; } };
      this.live('近づくだけでOK'); P.need = 8; P.xp = 0; this.hold = { right: 1 }; yield () => G.mode === 'cards'; this.hold = {}; this.live(''); P.need = 1e9; P.xp = 0; P.pend = 0; yield .8;
      yield { b: '上のバーが満タンで、強化を1つ選ぶ', s: '迷ったら、好きなものでOK。選ぶたびに体も大きくなります。', cls: 'low' };
      UI.lockT = 0; UI.choose(1); UI.hudTick(); this.live('巨大化！'); yield 1.7;
      yield { b: 'これをくり返して、巨大化する', s: '選んだ強化は、画面の左上に並びます。', at: '#mods' };
    }],
    ['避け方（いちばん大事）', function* () {
      const e = this.foe('grunt', 78); yield .5; act(e, 'swing'); yield () => G.th && G.th.t < .3;
      yield { b: '赤い光と輪は、すべて敵の攻撃', s: '攻撃してくる敵は、赤く光って「！」が出ます。', at: () => [e.x, e.y - e.h * .55, e.h] };
      yield () => G.th && G.th.t < .13;
      yield { b: `赤い輪が閉じたら ${this.k('避ける', 'C')}`, s: 'この瞬間に押せば、どんな攻撃もすり抜けます。', at: () => [P.x, P.y - 50, 105], btn: 'dash' };
      this.live('避ける！'); P.dn = 2; this.tap = { dash: 1 }; yield .75;
      yield { b: '「見切り」成功！', s: '3秒間、攻撃力が1.5倍になります。避けたら、すぐ反撃しましょう。', at: () => [P.x, P.y - 50, 105] };
      this.live('反撃'); P.just = 3; for (let n = 0; n < 1; n++) { P.face = Math.sign(e.x - P.x) || 1; } this.hold = { [e.x > P.x ? 'right' : 'left']: 1 }; yield () => Math.abs(e.x - P.x) < 95 || !alive(e); this.hold = { atk: 1 }; yield 1.2; this.hold = {}; yield .3;
    }],
    ['ビーム', function* () {
      for (let i = 0; i < 5; i++) this.foe('grunt', 420 + i * 90); P.en = 100; yield .5;
      yield { b: `${this.k('ビーム', 'X')} で遠くを撃つ`, s: '長押しして、2回光ったら離すと、太いメガビームになります。', btn: 'beam' };
      this.live('長押し…'); this.tap = { beam: 1 }; this.hold = { beam: 1 }; yield 1.3; this.live('離す！'); this.hold = {}; yield 1.7;
      yield { b: 'ENを使うので、殴って回復', s: '撃つとENが減ります。敵を殴ると、また増えます。', at: '#en' };
    }],
    ['超巨大化', function* () {
      for (let i = 0; i < 9; i++) this.foe('grunt', (i % 2 ? -1 : 1) * (260 + i * 60)); P.od = 100; yield .6;
      yield { b: `${this.k('巨大化', 'V')} は、ピンチの切り札`, s: `敵を倒すとゲージがたまり、満タンで使えます。${Input.touch ? '<br>「巨大化」ボタンは、その時だけ出ます。' : ''}`, btn: 'od', at: '#od' };
      this.live('超巨大化！'); this.tap = { od: 1 }; yield 1.5; this.hold = { right: 1 }; yield 1.6; this.hold = { left: 1 }; yield 1.2; this.hold = {};
      yield { b: '約9秒間、ダメージを受けない', s: '走るだけで、小さい敵を踏みつぶせます。' };
    }],
    ['ボス', function* () {
      const T = TIERS[0]; G.phase = 'boss'; const e = G.boss = this.foe(T.boss, 430); e.ph = 0; UI.boss(T); UI.show('hud'); Sound.play('roar'); yield 1.1; e.brk = e.brkMax * .35; e.brkT = 99; UI.hudTick();
      yield { b: 'ボスは、黄色いゲージをねらう', s: '赤が体力です。攻撃や「見切り」で黄色が満タンになると、BREAK！', at: '#boss', cls: 'boss' };
      this.live('攻撃して、ゲージをためる'); this.hold = { right: 1 }; yield () => Math.abs(e.x - P.x) < e.h * e.w + 85; this.hold = { atk: 1 }; yield .9; e.brk = e.brkMax * .93; yield () => e.stun > 0; this.hold = {}; yield 1.1;
      yield { b: 'BREAK中は、ダメージ2.2倍', s: 'ボスの動きが止まります。一気に攻めましょう。', cls: 'boss' };
      this.live('チャンス！'); this.hold = { atk: 1 }; yield 1.6; this.hold = {}; yield .2;
    }],
    ['まとめ', function* () {
      yield .5; yield { b: '赤い輪で避けて、攻めまくる！', s: '倒れても、そのエリアか、ボスの前からやり直せます。', end: 1 };
    }]
  ],
  init() { $('#demo').addEventListener('click', e => { if (!G.demo) return; const b = e.target.closest('[data-d]'); this.act(b ? b.dataset.d : 'next'); }); }
};
