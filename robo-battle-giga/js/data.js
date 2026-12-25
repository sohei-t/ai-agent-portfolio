/* ROBO BATTLE GIGA - content tables & procedural scenery */
'use strict';
// height range in metres, growth steps before the boss arrives
const TIERS = [
  { id: 'city', name: 'NEO CITY', jp: '市街地', bg: 'bg_neo_city', h0: 18, h1: 60, steps: 3, rival: 700, fog: [.10, .16, .22], tint: [1, 1, 1.02], acc: 0x35e0ff, gnd: ['#1a2733', '#0a0f16', '#2fd8ff'], song: 't0', boss: 'claw', bossName: '鉄腕クロウ', bossSub: '市街地の支配者', hp: 1, mix: { grunt: 5, drone: 2, round: 1.2, tank: 1 }, elite: 'scoutE' },
  { id: 'factory', name: 'MEGA FACTORY', jp: '超溶鉱炉', bg: 'bg_factory', h0: 60, h1: 250, steps: 3, rival: 610, fog: [.24, .09, .04], tint: [1.05, 1, .95], acc: 0xff8a30, gnd: ['#33221a', '#120a08', '#ff7a20'], song: 't1', boss: 'quad', bossName: '紫蜘蛛アラクネ', bossSub: '炉心に巣食う八本脚', hp: 1.55, mix: { grunt: 4, drone: 2, round: 2, tank: 1.5, dasher: 1.5 }, elite: 'clawE' },
  { id: 'desert', name: 'GIGA PYRAMID', jp: '巨石砂漠', bg: 'bg_pyramid', h0: 250, h1: 1500, steps: 4, rival: 520, fog: [.36, .19, .06], tint: [1.04, 1, .94], acc: 0x50ff90, gnd: ['#7a4a18', '#2c1606', '#ffc060'], song: 't2', boss: 'amphib', bossName: '砂鯨アンフィブ', bossSub: '砂の海を泳ぐ要塞', hp: 2.3, mix: { grunt: 4, claws: 2, spider: 2, drone: 2, tank: 1.4, round: 1.4, ship: .35 }, elite: 'quadE' },
  { id: 'temple', name: 'SKY TEMPLE', jp: '天空神殿', bg: 'bg_parthenon', h0: 1500, h1: 12000, steps: 4, rival: 430, fog: [.25, .24, .27], tint: [1.03, 1.01, .98], acc: 0x40ffe0, gnd: ['#6d6a68', '#1f1f26', '#b8fff0'], song: 't3', boss: 'winged', bossName: '白翼セラフ', bossSub: '神殿を護る閃光', hp: 3.3, mix: { dasher: 3, claws: 2.5, spider: 2, drone: 2, round: 1.5, amphs: 1.5, ship: .5 }, elite: 'heavyE' },
  { id: 'cave', name: 'EARTH CORE', jp: '地球内部', bg: 'bg_cave', h0: 12000, h1: 900000, steps: 4, rival: 0, fog: [.03, .10, .15], tint: [.98, 1.02, 1.06], acc: 0x30ffe8, gnd: ['#12333c', '#040c12', '#50fff0'], song: 't4', boss: 'crab', bossName: '星殻リヴァイア', bossSub: '地核を喰らう甲殻獣', hp: 4.6, mix: { spider: 3, wings: 2.2, amphs: 2, claws: 2, drone: 2, round: 2, ship: .7 }, elite: 'wingedE' },
  { id: 'space', name: 'FINAL ARENA', jp: '宇宙闘技場', bg: 'bg_final_arena', h0: 900000, h1: 12742000, steps: 3, rival: 0, fog: [.04, .06, .13], tint: [1, 1, 1.06], acc: 0x60a8ff, gnd: ['#1b2c50', '#050816', '#6cc4ff'], song: 't5', boss: 'rival', bossName: '蒼き巨神ギガブルー', bossSub: 'ずっと空の向こうにいた宿敵', hp: 6.2, mix: { crabs: 2.2, wings: 2.4, amphs: 2, spider: 2, claws: 1.6, drone: 1.6, round: 1.6, ship: .8 }, elite: 'dreadE' }
];
const MARKS = [[33, '10階建てビル'], [56, 'ピサの斜塔'], [93, '自由の女神'], [147, '大ピラミッド'], [333, '東京タワー'], [634, 'スカイツリー'], [828, '世界一高いビル'], [1500, '雲の上'], [3776, '富士山'], [8849, 'エベレスト'], [11000, '旅客機の高度'], [35000, '成層圏'], [100000, '宇宙の入口'], [400000, '東京〜大阪'], [890000, '東京〜福岡'], [3474000, '月'], [6779000, '火星'], [12742000, '地球']];
const DMGMUL = [10, 40, 220, 1600, 24000, 900000];

/* sprite, h:height (player base=100), w: half width ratio */
const FOES = {
  grunt: { sp: 'brawler', h: 66, w: .3, hp: 18, v: 135, ai: 'walk', dmg: 7, xp: 1 },
  drone: { sp: 'drone', h: 44, w: .7, hp: 10, v: 170, ai: 'fly', dmg: 6, xp: 1, fly: 1 },
  round: { sp: 'round', h: 46, w: .32, hp: 8, v: 215, ai: 'bomb', dmg: 13, xp: 1 },
  tank: { sp: 'tank', h: 78, w: .36, hp: 32, v: 60, ai: 'mortar', dmg: 11, xp: 2 },
  dasher: { sp: 'scout', h: 84, w: .3, hp: 30, v: 200, ai: 'dash', dmg: 11, xp: 2 },
  claws: { sp: 'claw', h: 78, w: .36, hp: 34, v: 120, ai: 'walk', dmg: 10, xp: 2 },
  spider: { sp: 'quad', h: 62, w: .7, hp: 28, v: 170, ai: 'leap', dmg: 10, xp: 2 },
  amphs: { sp: 'amphib', h: 86, w: .36, hp: 38, v: 95, ai: 'gun', dmg: 8, xp: 2 },
  wings: { sp: 'winged', h: 84, w: .32, hp: 34, v: 240, ai: 'dash', dmg: 12, xp: 2 },
  crabs: { sp: 'crab', h: 60, w: .75, hp: 46, v: 150, ai: 'leap', dmg: 12, xp: 3 },
  ship: { sp: 'ship', h: 96, w: 1.0, hp: 80, v: 140, ai: 'ship', dmg: 9, xp: 7, fly: 1 },
  scoutE: { sp: 'scout', h: 205, w: .3, hp: 150, v: 190, ai: 'elite', dmg: 13, xp: 12, elite: 1, brk: 70, pats: ['charge', 'swipe', 'slam'] },
  clawE: { sp: 'claw', h: 225, w: .36, hp: 185, v: 130, ai: 'elite', dmg: 14, xp: 16, elite: 1, brk: 85, pats: ['swipe', 'slam', 'fan'] },
  quadE: { sp: 'quad', h: 185, w: .7, hp: 185, v: 170, ai: 'elite', dmg: 14, xp: 18, elite: 1, brk: 85, pats: ['slam', 'missile', 'swipe'] },
  heavyE: { sp: 'heavy', h: 250, w: .34, hp: 220, v: 110, ai: 'elite', dmg: 16, xp: 20, elite: 1, brk: 100, pats: ['laser', 'swipe', 'rain'] },
  wingedE: { sp: 'winged', h: 240, w: .32, hp: 220, v: 230, ai: 'elite', dmg: 16, xp: 22, elite: 1, brk: 95, pats: ['charge', 'fan', 'charge'] },
  dreadE: { sp: 'dread', h: 290, w: .34, hp: 260, v: 150, ai: 'elite', dmg: 17, xp: 26, elite: 1, brk: 110, pats: ['laser', 'slam', 'ring', 'swipe'] },
  claw: { sp: 'claw', h: 540, w: .34, hp: 1000, v: 190, ai: 'boss', dmg: 15, xp: 0, boss: 1, brk: 260, pats: [['swipe', 'slam', 'fan'], ['swipe', 'slam', 'charge', 'fan', 'summon']] },
  quad: { sp: 'quad', h: 470, w: .72, hp: 1250, v: 230, ai: 'boss', dmg: 16, xp: 0, boss: 1, brk: 290, pats: [['slam', 'missile', 'swipe'], ['slam', 'slam', 'ring', 'missile', 'rain']] },
  amphib: { sp: 'amphib', h: 600, w: .36, hp: 1500, v: 200, ai: 'boss', dmg: 17, xp: 0, boss: 1, brk: 320, pats: [['laser', 'swipe', 'rain'], ['laser', 'charge', 'slam', 'rain', 'summon']] },
  winged: { sp: 'winged', h: 580, w: .32, hp: 1650, v: 330, ai: 'boss', dmg: 17, xp: 0, boss: 1, brk: 320, pats: [['charge', 'fan', 'swipe'], ['charge', 'charge', 'ring', 'laser', 'missile']] },
  crab: { sp: 'crab', h: 560, w: .8, hp: 2000, v: 240, ai: 'boss', dmg: 19, xp: 0, boss: 1, brk: 360, pats: [['slam', 'ring', 'swipe', 'rain'], ['slam', 'charge', 'laser', 'ring', 'summon']] },
  rival: { sp: 'rival', h: 680, w: .32, hp: 2900, v: 330, ai: 'boss', dmg: 20, xp: 0, boss: 1, brk: 400, pats: [['swipe', 'laser', 'charge', 'fan'], ['moon', 'slam', 'charge', 'missile', 'laser', 'swipe'], ['moon', 'charge', 'charge', 'ring', 'laser', 'slam', 'rain']] }
};

/* Weapons keep the 11 arms of V5 and add one. ev = passive needed to evolve */
const MODS = {
  vulcan: { k: '連', n: 'マシンガン', c: 0xffe14a, ev: 'speed', en: '爆熱ガトリング', d: ['肩の機銃が近くの敵を自動で撃つ', '連射が速くなる', '弾が2列になる', '弾が敵を貫く'], ed: '弾幕が3倍。撃ちっぱなし' },
  homing: { k: '追', n: '誘導ミサイル', c: 0xff5a4a, ev: 'magnet', en: 'ミサイルの豪雨', d: ['追尾ミサイルを3発、定期発射', '5発になる', '威力アップ', '7発、間隔短縮'], ed: '常に降り注ぐ14連ミサイル' },
  bazooka: { k: '砲', n: 'バズーカ', c: 0xff8a2a, ev: 'power', en: 'ギガインパクト', d: ['キックが当たると大爆発', '爆風が広がる', '威力アップ', 'さらに広く強く'], ed: 'パンチも含めて全部爆発' },
  sword: { k: '刃', n: '光刃', c: 0xff5af0, ev: 'crit', en: '次元斬', d: ['格闘のたびに光の刃が飛ぶ', '刃が大きくなる', '威力アップ', '刃が2枚になる'], ed: '画面を断ち切る巨大な刃' },
  spread: { k: '散', n: 'スプレッド', c: 0x4affb0, ev: 'energy', en: '全方位砲', d: ['ビーム弾が3方向に', '威力アップ', '5方向に', 'メガビームも3本に'], ed: '撃つたび全方位へ12発' },
  clone: { k: '影', n: '残像分身', c: 0xa070ff, ev: 'speed', en: '百鬼夜行', d: ['分身が格闘をまねて追撃', '分身の威力アップ', '分身が2体', '分身の威力アップ'], ed: '分身が4体に増える' },
  tiger: { k: '虎', n: '虎召喚', c: 0xffa53a, ev: 'breaker', en: '双頭の虎', d: ['ダッシュで炎の虎が突進', '虎が大きくなる', '威力アップ', 'さらに巨大化'], ed: '前後に2頭、止まらない' },
  aerial: { k: '爆', n: '空中爆撃', c: 0x5adfff, ev: 'armor', en: '絨毯爆撃', d: ['ジャンプすると爆弾をばらまく', '爆弾が増える', '威力アップ', '爆風が広がる'], ed: '空にいる間ずっと爆撃' },
  dragon: { k: '龍', n: '龍召喚', c: 0x4aff7a, ev: 'odgain', en: '天龍乱舞', d: ['緑の龍が定期的に戦場を貫く', '間隔が短くなる', '威力アップ', 'さらに短く'], ed: '3匹の龍が同時に暴れる' },
  meteor: { k: '隕', n: 'メテオ', c: 0xff6a3a, ev: 'power', en: '流星群', d: ['12体倒すごとに隕石が落ちる', '9体ごとになる', '隕石が大きくなる', '6体ごとになる'], ed: '一度に5つ落ちてくる' },
  beast: { k: '獣', n: '魔獣召喚', c: 0xff4a6a, ev: 'leech', en: '紅蓮の双竜', d: ['子竜が一緒に戦い、炎を吐く', '炎が長くなる', '威力アップ', '子竜が大きくなる'], ed: '2匹に増え、炎が2倍' },
  thunder: { k: '雷', n: '連鎖雷', c: 0x8ac8ff, ev: 'energy', en: '雷神', d: ['格闘が当たると周りに雷が走る', '4体まで連鎖', '威力アップ', '6体まで連鎖'], ed: '10体連鎖、発動率100%' }
};
const PASS = {
  power: { k: '力', n: 'パワー', c: 0xff5a5a, d: 'すべての攻撃力 +18%' },
  armor: { k: '甲', n: '装甲', c: 0x9ab0c8, d: '最大HP +30、HPを40回復' },
  speed: { k: '速', n: 'スピード', c: 0x5affff, d: '移動と攻撃の速さ +9%' },
  energy: { k: '電', n: 'エネルギー', c: 0x5a9aff, d: 'EN回復 +40%、ビーム威力 +12%' },
  magnet: { k: '磁', n: '磁力', c: 0xd06aff, d: '吸収範囲 +50%、成長が8%速い' },
  crit: { k: '眼', n: '急所', c: 0xffe05a, d: '会心率 +9%（会心は2倍）' },
  breaker: { k: '砕', n: '破砕', c: 0xffa05a, d: 'ブレイク力 +28%、吹き飛ばし強化' },
  leech: { k: '吸', n: '吸収', c: 0x6aff8a, d: '倒すたびにHP回復 +0.7' },
  odgain: { k: '極', n: '覚醒', c: 0xffd24a, d: '超巨大化ゲージ +28%' }
};
const HANGAR = [
  { id: 'hp', n: '初期HP', d: '+12', max: 5, cost: 60 }, { id: 'pw', n: '攻撃力', d: '+6%', max: 5, cost: 80 }, { id: 'mg', n: '吸収範囲', d: '+15%', max: 3, cost: 50 },
  { id: 'rr', n: '引き直し', d: '+1回', max: 3, cost: 90 }, { id: 'st', n: '最初から武器', d: '武器を1つ持って開始', max: 1, cost: 200 }, { id: 'rv', n: '復活', d: '一度だけ復活', max: 1, cost: 300 }
];

const fmtH = m => m < 1000 ? (m < 100 ? m.toFixed(1) : Math.round(m)) + 'm' : m < 1e5 ? (m / 1000).toFixed(m < 1e4 ? 2 : 1) + 'km' : Math.round(m / 1000).toLocaleString() + 'km';
const fmtN = n => n >= 1e12 ? (n / 1e12).toFixed(1) + '兆' : n >= 1e8 ? (n / 1e8).toFixed(n < 1e9 ? 1 : 0) + '億' : n >= 1e4 ? (n / 1e4).toFixed(n < 1e5 ? 1 : 0) + '万' : String(Math.round(n));

/* ---------- procedural scenery ---------- */
const Scenery = {
  W: 256, H: 512,
  make(tier) { // 8 variants in a 2048x512 atlas -> {canvas, vars:[{u0,v0,u1,v1,asp}]}
    const c = document.createElement('canvas'); c.width = 2048; c.height = 512; const x = c.getContext('2d'), vars = [];
    for (let i = 0; i < 8; i++) {
      const S = tier * 40 + i * 7 + 3; let seed = S; const h = () => hash(seed++); x.save(); x.translate(i * 256, 0);
      const box = this[TIERS[tier].id](x, i, h); x.restore(); // returns [w,h] of used area anchored bottom-centre
      vars.push({ u0: (i * 256 + 128 - box[0] / 2) / 2048, u1: (i * 256 + 128 + box[0] / 2) / 2048, v0: (512 - box[1]) / 512, v1: 1, asp: box[0] / box[1], tall: box[2] || 1, fl: box[3] || 0 });
    }
    return { canvas: c, vars };
  },
  city(x, i, h) {
    const W = [150, 120, 190, 110, 170, 210, 130, 160][i], H = [500, 470, 400, 505, 440, 330, 420, 490][i], x0 = 128 - W / 2, y0 = 512 - H, top = i % 3 === 0 ? 46 : 16;
    const base = [[34, 48, 66], [44, 40, 62], [28, 52, 60], [50, 50, 60]][i % 4]; const g = x.createLinearGradient(x0, 0, x0 + W, 0); g.addColorStop(0, `rgb(${base.map(v => v * 1.75 | 0)})`); g.addColorStop(.22, `rgb(${base.map(v => v * 1.15 | 0)})`); g.addColorStop(1, `rgb(${base.map(v => v * .42 | 0)})`);
    x.fillStyle = g; x.fillRect(x0, y0 + top, W, H - top); if (i % 3 === 0) { x.fillRect(x0 + W * .25, y0 + 22, W * .5, 30); x.fillStyle = '#8aa'; x.fillRect(127, y0, 3, 26); x.fillStyle = '#f33'; x.beginPath(); x.arc(128, y0 + 4, 4, 0, TAU); x.fill(); } else { x.fillStyle = `rgb(${base.map(v => v * .8 | 0)})`; x.fillRect(x0 + 12, y0, W * .3, top); x.fillRect(x0 + W * .6, y0 + 5, W * .22, top); }
    const cw = i % 2 ? 11 : 15, ch = i % 2 ? 15 : 11; for (let yy = y0 + top + 12; yy < 494; yy += ch + 6) { const fl = h() < .07; for (let xx = x0 + 9; xx < x0 + W - cw; xx += cw + 5) { const r = h(); x.fillStyle = r < .24 || fl ? (h() < .7 ? `rgba(255,${200 + h() * 50 | 0},${120 + h() * 70 | 0},${.65 + h() * .35})` : 'rgba(120,235,255,.9)') : 'rgba(8,14,24,.75)'; x.fillRect(xx, yy, cw, ch); } }
    if (i % 2 === 0) { const nc = ['#ff3a5a', '#2fe6ff', '#ffb52a', '#c65aff'][i / 2 % 4]; x.fillStyle = 'rgba(8,8,16,.92)'; const nx = x0 + W - 34, ny = y0 + top + 34; x.fillRect(nx, ny, 26, 128); x.shadowColor = nc; x.shadowBlur = 14; x.strokeStyle = nc; x.lineWidth = 3; x.strokeRect(nx + 2, ny + 2, 22, 124); x.fillStyle = nc; x.font = '900 19px "Hiragino Sans",sans-serif'; x.textAlign = 'center'; [...['超合金', '巨神街', '電脳城', '機械屋'][i / 2 % 4]].forEach((t, k) => x.fillText(t, nx + 13, ny + 34 + k * 34)); x.shadowBlur = 0; }
    x.fillStyle = 'rgba(160,225,255,.4)'; x.fillRect(x0, y0 + top, 3, H - top); return [W, H, 1];
  },
  factory(x, i, h) {
    const met = (x0, w, a = '#8a7466', b = '#2a1d18') => { const g = x.createLinearGradient(x0, 0, x0 + w, 0); g.addColorStop(0, b); g.addColorStop(.25, a); g.addColorStop(.45, '#5a463c'); g.addColorStop(1, '#150e0c'); return g; };
    if (i % 4 === 0) { for (const [cx, w, H] of [[78, 54, 470], [168, 64, 500]]) { x.fillStyle = met(cx - w / 2, w); x.beginPath(); x.moveTo(cx - w * .36, 512 - H); x.lineTo(cx + w * .36, 512 - H); x.lineTo(cx + w / 2, 512); x.lineTo(cx - w / 2, 512); x.fill(); for (let k = 0; k < 5; k++) { x.fillStyle = k % 2 ? 'rgba(230,220,210,.5)' : 'rgba(210,50,30,.75)'; x.fillRect(cx - w * .39, 512 - H + 14 + k * 20, w * .78, 13); } x.fillStyle = '#ffb060'; x.fillRect(cx - w * .36, 512 - H, w * .72, 6); } return [170, 500, 1]; }
    if (i % 4 === 1) { x.fillStyle = met(28, 200); x.beginPath(); x.ellipse(128, 232, 100, 44, 0, Math.PI, TAU); x.fill(); x.fillRect(28, 230, 200, 282); x.strokeStyle = 'rgba(0,0,0,.45)'; x.lineWidth = 4; for (let k = 0; k < 5; k++) { x.beginPath(); x.moveTo(28, 260 + k * 52); x.lineTo(228, 260 + k * 52); x.stroke(); } x.fillStyle = '#ff9030'; x.shadowColor = '#ff6000'; x.shadowBlur = 20; for (let k = 0; k < 4; k++) x.fillRect(52 + k * 42, 390, 22, 60); x.shadowBlur = 0; return [200, 326, .72]; }
    if (i % 4 === 2) { const cols = ['#a8432c', '#3f6a78', '#b0812c', '#5a6a4a']; for (let r = 0; r < 6; r++) for (let k = 0; k < 2; k++) { if (r === 5 && k) continue; const bx = 24 + k * 106, by = 512 - (r + 1) * 58; x.fillStyle = cols[h() * 4 | 0]; x.fillRect(bx, by, 102, 55); for (let q = 0; q < 9; q++) { x.fillStyle = q % 2 ? 'rgba(0,0,0,.28)' : 'rgba(255,255,255,.1)'; x.fillRect(bx + 4 + q * 11, by + 5, 6, 45); } x.fillStyle = 'rgba(255,190,120,.35)'; x.fillRect(bx, by, 102, 3); } return [212, 348, .68]; }
    x.strokeStyle = '#6a5448'; x.lineWidth = 13; x.beginPath(); x.moveTo(46, 512); x.lineTo(78, 30); x.lineTo(178, 30); x.lineTo(210, 512); x.stroke(); x.lineWidth = 6; for (let k = 0; k < 7; k++) { const a = 60 + k * 64; x.beginPath(); x.moveTo(74 - k * 4, a); x.lineTo(184 + k * 4, a + 58); x.moveTo(184 + k * 4, a); x.lineTo(74 - k * 4, a + 58); x.stroke(); } x.fillStyle = '#ffa040'; x.shadowColor = '#ff5000'; x.shadowBlur = 24; x.fillRect(82, 34, 92, 40); x.shadowBlur = 0; return [186, 490, .95];
  },
  desert(x, i, h) {
    const sand = (x0, w) => { const g = x.createLinearGradient(x0, 0, x0 + w, 0); g.addColorStop(0, '#f2c27a'); g.addColorStop(.5, '#b9803a'); g.addColorStop(1, '#4d2a10'); return g; };
    const glyph = (cx, y, n) => { x.strokeStyle = '#62ffa0'; x.shadowColor = '#3f8'; x.shadowBlur = 10; x.lineWidth = 3; for (let k = 0; k < n; k++) { x.beginPath(); if (h() < .5) x.arc(cx, y + k * 34, 8, 0, TAU); else x.rect(cx - 8, y + k * 34 - 7, 16, 14); x.stroke(); } x.shadowBlur = 0; };
    if (i % 4 === 0) { x.fillStyle = sand(92, 72); x.beginPath(); x.moveTo(98, 70); x.lineTo(128, 12); x.lineTo(158, 70); x.lineTo(170, 512); x.lineTo(86, 512); x.fill(); glyph(126, 120, 10); return [86, 500, 1]; }
    if (i % 4 === 1) { x.fillStyle = '#c98c40'; x.beginPath(); x.moveTo(110, 262); x.lineTo(4, 512); x.lineTo(150, 512); x.fill(); x.fillStyle = '#6b3d16'; x.beginPath(); x.moveTo(110, 262); x.lineTo(150, 512); x.lineTo(252, 512); x.fill(); x.strokeStyle = 'rgba(50,25,8,.4)'; x.lineWidth = 2; for (let k = 1; k < 13; k++) { const y = 262 + k * 19, t = k * 19 / 250; x.beginPath(); x.moveTo(110 - 106 * t, y); x.lineTo(110 + 40 * t, y); x.lineTo(110 + 142 * t, y); x.stroke(); } x.fillStyle = '#eaffd0'; x.shadowColor = '#5f8'; x.shadowBlur = 24; x.beginPath(); x.arc(104, 372, 11, 0, TAU); x.fill(); x.shadowBlur = 0; return [248, 252, .6]; }
    if (i % 4 === 2) { x.fillStyle = sand(40, 176); x.fillRect(40, 130, 46, 382); x.fillRect(170, 130, 46, 382); x.fillRect(24, 92, 208, 52); x.fillStyle = 'rgba(60,30,10,.35)'; for (let k = 0; k < 7; k++) { x.fillRect(40, 170 + k * 50, 46, 3); x.fillRect(170, 170 + k * 50, 46, 3); } glyph(128, 118, 1); return [208, 422, .85]; }
    for (let r = 0; r < 7; r++) { const w = 190 - r * 20; x.fillStyle = sand(128 - w / 2, w); x.fillRect(128 - w / 2, 512 - (r + 1) * 46, w, 46); x.fillStyle = 'rgba(40,20,6,.4)'; x.fillRect(128 - w / 2, 512 - (r + 1) * 46 + 42, w, 4); for (let k = 0; k < 4; k++) x.fillRect(128 - w / 2 + h() * w, 512 - (r + 1) * 46, 3, 44); } x.fillStyle = '#60ff9c'; x.shadowColor = '#3f8'; x.shadowBlur = 18; x.fillRect(120, 206, 16, 60); x.shadowBlur = 0; return [190, 322, .72];
  },
  temple(x, i, h) {
    const mar = (x0, w) => { const g = x.createLinearGradient(x0, 0, x0 + w, 0); g.addColorStop(0, '#fff2da'); g.addColorStop(.4, '#cdb9a0'); g.addColorStop(1, '#57504e'); return g; };
    const col = (cx, y, w) => { x.fillStyle = mar(cx - w / 2, w); x.fillRect(cx - w / 2, y + 16, w, 496 - y); x.fillRect(cx - w * .72, y, w * 1.44, 18); x.fillRect(cx - w * .72, 494, w * 1.44, 18); x.fillStyle = 'rgba(60,50,50,.35)'; for (let k = 1; k < 5; k++) x.fillRect(cx - w / 2 + k * w / 5, y + 18, 2.5, 476 - y); };
    if (i % 4 === 0) { for (let k = 0; k < 4; k++) col(38 + k * 60, 210, 32); x.fillStyle = mar(8, 240); x.fillRect(6, 176, 244, 36); x.beginPath(); x.moveTo(2, 176); x.lineTo(128, 104); x.lineTo(254, 176); x.fill(); x.strokeStyle = '#54ffe6'; x.shadowColor = '#4fe'; x.shadowBlur = 16; x.lineWidth = 4; x.beginPath(); x.arc(128, 150, 14, 0, TAU); x.stroke(); x.shadowBlur = 0; return [252, 408, .85]; }
    if (i % 4 === 1) { col(128, 30, 72); return [106, 482, 1]; }
    if (i % 4 === 2) { x.fillStyle = mar(50, 156); x.fillRect(74, 330, 108, 182); x.fillRect(60, 316, 136, 18); x.strokeStyle = '#6affee'; x.shadowColor = '#2fe'; x.shadowBlur = 22; x.lineWidth = 9; x.beginPath(); x.arc(128, 196, 84, 0, TAU); x.stroke(); x.lineWidth = 4; x.beginPath(); x.arc(128, 196, 56, 0, TAU); x.stroke(); for (let k = 0; k < 8; k++) { x.beginPath(); x.moveTo(128 + Math.cos(k * TAU / 8) * 56, 196 + Math.sin(k * TAU / 8) * 56); x.lineTo(128 + Math.cos(k * TAU / 8) * 84, 196 + Math.sin(k * TAU / 8) * 84); x.stroke(); } x.shadowBlur = 0; return [196, 410, .85]; }
    x.fillStyle = mar(60, 136); x.fillRect(64, 160, 128, 352); x.beginPath(); x.arc(128, 160, 64, Math.PI, TAU); x.fill(); x.fillStyle = '#1b2a30'; x.beginPath(); x.arc(128, 290, 30, Math.PI, TAU); x.fill(); x.fillRect(98, 290, 60, 130); x.fillStyle = 'rgba(90,255,230,.6)'; x.shadowColor = '#4fe'; x.shadowBlur = 20; x.fillRect(122, 290, 12, 130); x.shadowBlur = 0; return [136, 420, .9];
  },
  cave(x, i, h) {
    const pal = [['#c8fffa', '#2fd8d8', '#0b4c5c'], ['#ecc8ff', '#a050ff', '#33106a']][i % 2], n = 3 + i % 4; let mw = 60, mh = 0;
    for (let k = 0; k < n; k++) { const L = (k === 0 ? 480 : 160 + h() * 220) * (i > 5 ? .8 : 1), a = k === 0 ? (h() - .5) * .15 : (k % 2 ? -1 : 1) * (.18 + h() * .4), w = 24 + L * .085; x.save(); x.translate(128 + (k % 2 ? -1 : 1) * k * 7, 516); x.rotate(a); x.shadowColor = pal[1]; x.shadowBlur = 14; let g = x.createLinearGradient(0, -L, 0, 0); g.addColorStop(0, pal[0]); g.addColorStop(.5, pal[1]); g.addColorStop(1, pal[2]); x.fillStyle = g; x.beginPath(); x.moveTo(-w * .7, 0); x.lineTo(-w, -L * .7); x.lineTo(-w * .1, -L); x.lineTo(w * .9, -L * .74); x.lineTo(w * .7, 0); x.fill(); x.shadowBlur = 0; x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.moveTo(-w * .7, 0); x.lineTo(-w, -L * .7); x.lineTo(-w * .1, -L); x.lineTo(-w * .25, -L * .66); x.lineTo(-w * .15, 0); x.fill(); x.fillStyle = 'rgba(0,10,30,.3)'; x.beginPath(); x.moveTo(w * .4, 0); x.lineTo(w * .45, -L * .68); x.lineTo(w * .9, -L * .74); x.lineTo(w * .7, 0); x.fill(); x.restore(); mw = Math.max(mw, Math.abs(Math.sin(a) * L) * 2 + w * 2); mh = Math.max(mh, L); }
    return [Math.min(250, mw), Math.min(505, mh), 1];
  },
  space(x, i, h) {
    const pal = [['#7fc4ff', '#1f5ec8', '#fff'], ['#ffb070', '#a8431c', '#ffd9a0'], ['#e6d8b0', '#a8875a', '#fff2cc'], ['#9affd8', '#1f8a78', '#e0fff4'], ['#ff8a8a', '#7a1a2a', '#ffc0a0'], ['#c8c8d4', '#55586a', '#ffffff'], ['#d8a8ff', '#5a2a9a', '#ffe0ff'], ['#fff0a0', '#d0861c', '#ffffff']][i], r = [92, 70, 78, 60, 74, 52, 66, 84][i], cy = 512 - r - 20;
    x.save(); x.beginPath(); x.arc(128, cy, r, 0, TAU); x.clip(); x.fillStyle = pal[0]; x.fillRect(0, 0, 256, 512); for (let k = 0; k < 16; k++) { x.globalAlpha = .5; x.fillStyle = k % 3 ? pal[1] : pal[2]; if (i % 3 === 2) x.fillRect(20, cy - r + k * r / 8, 216, 4 + h() * 9); else { x.beginPath(); x.ellipse(128 + (h() - .5) * r * 2, cy + (h() - .5) * r * 2, 8 + h() * r * .45, 5 + h() * r * .22, h() * 3, 0, TAU); x.fill(); } } x.globalAlpha = 1; const g = x.createRadialGradient(128 - r * .45, cy - r * .5, r * .1, 128, cy, r * 1.15); g.addColorStop(0, 'rgba(255,255,255,.4)'); g.addColorStop(.4, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,14,.88)'); x.fillStyle = g; x.fillRect(0, 0, 256, 512); x.restore();
    if (i % 3 === 2 || i === 7) { x.save(); x.translate(128, cy); x.rotate(-.3); x.scale(1, .24); x.strokeStyle = pal[2]; x.globalAlpha = .75; x.lineWidth = 13; x.beginPath(); x.arc(0, 0, Math.min(116, r * 1.5), -.15, Math.PI + .15); x.stroke(); x.restore(); return [246, r * 2 + 30, .42, 1]; } return [r * 2 + 8, r * 2 + 30, .42, 1];
  },
  ground(tier) {
    const T = TIERS[tier], c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, T.gnd[0]); g.addColorStop(1, T.gnd[1]); x.fillStyle = g; x.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${hash(i) < .5 ? '0,0,0' : '255,255,255'},${.02 + hash(i + 9) * .06})`; x.fillRect(hash(i * 3) * 512, hash(i * 7) * 256, 2 + hash(i) * 14, 1 + hash(i * 5) * 3); }
    x.strokeStyle = T.gnd[2]; if (tier === 0 || tier === 1 || tier === 5) { x.globalAlpha = .28; x.lineWidth = 3; for (const yy of [44, 210]) { x.beginPath(); x.moveTo(0, yy); x.lineTo(512, yy); x.stroke(); } if (tier === 0) { x.fillStyle = '#e8e2b0'; x.globalAlpha = .55; x.fillRect(60, 132, 150, 12); x.fillRect(316, 132, 150, 12); } if (tier === 1) { x.fillStyle = '#ffb020'; x.globalAlpha = .4; for (let k = 0; k < 16; k++) { x.beginPath(); x.moveTo(k * 32, 0); x.lineTo(k * 32 + 16, 0); x.lineTo(k * 32 + 4, 22); x.lineTo(k * 32 - 12, 22); x.fill(); } } } else { x.globalAlpha = .13; x.lineWidth = 3; for (let k = 0; k < 7; k++) { x.beginPath(); for (let q = 0; q <= 16; q++) x.lineTo(q * 32, 24 + k * 34 + Math.sin(q / 16 * TAU * 2 + k) * 8); x.stroke(); } }
    x.globalAlpha = 1; return c;
  }
};
