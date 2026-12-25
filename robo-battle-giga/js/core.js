/* ROBO BATTLE GIGA - core: math, input, WebGL2 renderer, post FX */
'use strict';
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const irnd = (a, b) => Math.floor(rnd(a, b + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const ease = t => t * t * (3 - 2 * t);
const easeOut = t => 1 - Math.pow(1 - t, 3);
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const hex = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/* ---------- Input ---------- */
const Input = {
  held: {}, pressed: {}, touch: false, stick: { x: 0, y: 0 }, lastDevice: 'key', any: false,
  map: {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    Space: 'jump', KeyZ: 'atk', KeyJ: 'atk', KeyX: 'beam', KeyK: 'beam', KeyC: 'dash', KeyL: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash',
    KeyV: 'od', KeyI: 'od', Enter: 'ok', Escape: 'pause', KeyP: 'pause', KeyM: 'mute', KeyR: 'reroll', Digit1: 'c1', Digit2: 'c2', Digit3: 'c3'
  },
  down(a) { if (!this.held[a]) this.pressed[a] = true; this.held[a] = true; this.any = true; },
  up(a) { this.held[a] = false; },
  clear() { this.held = {}; this.pressed = {}; this.stick.x = this.stick.y = 0; },
  endFrame() { this.pressed = {}; this.any = false; },
  init(canvas) {
    if (matchMedia('(hover:none) and (pointer:coarse)').matches) { this.touch = true; document.body.classList.add('touch'); }
    addEventListener('keydown', e => {
      const a = this.map[e.code]; if (a) { e.preventDefault(); if (!e.repeat) this.down(a); } else if (!e.repeat && !e.metaKey && !e.ctrlKey) this.any = true;
      this.lastDevice = 'key'; Sound.unlock();
    });
    addEventListener('keyup', e => { const a = this.map[e.code]; if (a) this.up(a); });
    addEventListener('blur', () => { this.clear(); this.onBlur && this.onBlur(); });
    canvas.addEventListener('mousedown', e => { if (this.lastDevice === 'touch') return; Sound.unlock(); this.down(e.button === 2 ? 'beam' : 'atk'); });
    addEventListener('mouseup', e => this.up(e.button === 2 ? 'beam' : 'atk'));
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('touchstart', () => { this.lastDevice = 'touch'; if (!this.touch) { this.touch = true; document.body.classList.add('touch'); } this.lastDevice = 'touch'; Sound.unlock(); }, { passive: true });
    this.initTouch();
  },
  /* thumbs only: left half = floating stick, right half = nearest big button (slide between them freely) */
  initTouch() {
    const pads = document.getElementById('pads'), st = document.getElementById('stick'), kn = document.getElementById('knob'), M = 46; let sid = null, ox = 0, oy = 0; const on = new Map();
    const btns = [...document.querySelectorAll('[data-act]')], hit = (x, y) => { let b = null, bd = 1e9; for (const e of btns) { if (e.id === 'padOd' && !e.classList.contains('rdy')) continue; const r = e.getBoundingClientRect(), d = Math.hypot(x - r.x - r.width / 2, y - r.y - r.height / 2) - r.width / 2; if (d < bd) { bd = d; b = e; } } return bd < 26 ? b : null; };
    const set = (id, b) => { const o = on.get(id); if (o === b) return; if (o) { on.delete(id); if (![...on.values()].includes(o)) { this.up(o.dataset.act); o.classList.remove('on'); } } if (b) { on.set(id, b); this.down(b.dataset.act); b.classList.add('on'); } };
    const mv = t => { let dx = t.clientX - ox, dy = t.clientY - oy; const l = Math.hypot(dx, dy); if (l > M * 1.5) { ox += dx * (1 - M * 1.5 / l); oy += dy * (1 - M * 1.5 / l); dx = t.clientX - ox; dy = t.clientY - oy; st.style.left = ox - 66 + 'px'; st.style.top = oy - 66 + 'px'; } const k = l > M ? M / Math.hypot(dx, dy) : 1; this.stick.x = clamp(dx * k / M, -1, 1); this.stick.y = clamp(dy * k / M, -1, 1); kn.style.transform = `translate(${dx * k}px,${dy * k}px)`; };
    pads.addEventListener('touchstart', e => { e.preventDefault(); this.lastDevice = 'touch'; for (const t of e.changedTouches) { const b = hit(t.clientX, t.clientY); if (b) set(t.identifier, b); else if (sid === null && t.clientX < innerWidth * .5) { sid = t.identifier; ox = t.clientX; oy = t.clientY; st.style.left = ox - 66 + 'px'; st.style.top = oy - 66 + 'px'; st.style.bottom = 'auto'; st.classList.add('on'); mv(t); } else if (t.clientX >= innerWidth * .5) on.set(t.identifier, null); } }, { passive: false });
    pads.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === sid) mv(t); else if (on.has(t.identifier)) { const b = hit(t.clientX, t.clientY); if (b) set(t.identifier, b); } }, { passive: false });
    const end = e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === sid) { sid = null; this.stick.x = this.stick.y = 0; kn.style.transform = ''; st.classList.remove('on'); st.style.left = st.style.top = st.style.bottom = ''; } else { set(t.identifier, null); on.delete(t.identifier); } };
    pads.addEventListener('touchend', end, { passive: false }); pads.addEventListener('touchcancel', end, { passive: false }); this.resetTouch = () => { sid = null; on.clear(); btns.forEach(b => b.classList.remove('on')); kn.style.transform = ''; st.classList.remove('on'); st.style.left = st.style.top = st.style.bottom = ''; };
    for (const n of ['touchend', 'pointerup', 'click']) addEventListener(n, () => Sound.unlock(), { capture: true, passive: true }); // iOS only unlocks audio on release
    for (const n of ['gesturestart', 'dblclick']) addEventListener(n, e => e.preventDefault(), { passive: false });
  },
  pad: {},
  poll() {
    const g = navigator.getGamepads ? [...navigator.getGamepads()].find(p => p) : null; if (!g) return;
    const b = i => g.buttons[i] && g.buttons[i].pressed;
    const now = { jump: b(0), dash: b(1) || b(5), atk: b(2), beam: b(3) || b(7), od: b(4) || b(6), pause: b(9), ok: b(0), left: b(14) || g.axes[0] < -.4, right: b(15) || g.axes[0] > .4, up: b(12) || g.axes[1] < -.5, down: b(13) || g.axes[1] > .5 };
    for (const k in now) { if (now[k] && !this.pad[k]) { this.down(k); this.lastDevice = 'pad'; Sound.unlock(); } else if (!now[k] && this.pad[k]) this.up(k); }
    this.pad = now;
  },
  ax() { const k = (this.held.right ? 1 : 0) - (this.held.left ? 1 : 0); return k || (Math.abs(this.stick.x) > .22 ? clamp(this.stick.x * 1.25, -1, 1) : 0); },
  ay() { const k = (this.held.down ? 1 : 0) - (this.held.up ? 1 : 0); return k || (Math.abs(this.stick.y) > .45 ? Math.sign(this.stick.y) : 0); }
};

/* ---------- Renderer ---------- */
const R = {
  VH: 720, VW: 1280, tex: {}, fx: {}, shocks: [], post: { ca: 0, desat: 0, white: 0, dark: 0, radial: 0, tint: [1, 1, 1] },
  init(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) return false; this.canvas = canvas; this.quality = Input.touch ? .85 : 1;
    const MAX = this.MAX = 8192, F = this.F = 10; this.buf = new Float32Array(MAX * 4 * F); this.n = 0; this.cur = null;
    this.vbo = gl.createBuffer(); this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferData(gl.ARRAY_BUFFER, this.buf.byteLength, gl.DYNAMIC_DRAW);
    const ib = new Uint16Array(MAX * 6); for (let i = 0, j = 0; i < MAX; i++, j += 4) ib.set([j, j + 1, j + 2, j, j + 2, j + 3], i * 6);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ib, gl.STATIC_DRAW);
    [[0, 2, 0], [1, 2, 2], [2, 4, 4], [3, 2, 8]].forEach(([l, s, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, F * 4, o * 4); });
    this.ps = this.prog(`#version 300 es
      layout(location=0) in vec2 p;layout(location=1) in vec2 t;layout(location=2) in vec4 c;layout(location=3) in vec2 f;uniform vec2 V;out vec2 u;out vec4 k;out vec2 g;
      void main(){u=t;k=c;g=f;gl_Position=vec4(p.x/V.x*2.-1.,1.-p.y/V.y*2.,0,1);}`,
      `#version 300 es
      precision highp float;in vec2 u;in vec4 k;in vec2 g;uniform sampler2D T;out vec4 o;
      void main(){vec4 s=texture(T,u);vec3 c=s.rgb*k.rgb;if(g.x>1.5)c=k.rgb*s.a;else c=mix(c,vec3(s.a)*(1.+g.x*.25),clamp(g.x,0.,1.));o=vec4(c*k.a,s.a*k.a*(1.-g.y));}`);
    const FV = `#version 300 es
      out vec2 u;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);u=p;gl_Position=vec4(p*2.-1.,0,1);}`;
    this.pd = this.prog(FV, `#version 300 es
      precision highp float;in vec2 u;uniform sampler2D T;uniform vec2 px;uniform float th;out vec4 o;
      void main(){vec3 c=vec3(0);for(int i=0;i<4;i++){vec2 d=vec2(float(i&1)*2.-1.,float(i>>1)*2.-1.);c+=texture(T,u+d*px).rgb;}c*=.25;
      if(th>0.){float l=max(c.r,max(c.g,c.b));c*=smoothstep(th,th+.45,l);c=min(c,vec3(3.));}o=vec4(c,1);}`);
    this.pu = this.prog(FV, `#version 300 es
      precision highp float;in vec2 u;uniform sampler2D T;uniform vec2 px;out vec4 o;
      void main(){vec3 c=texture(T,u).rgb*4.;c+=(texture(T,u+vec2(px.x,0)).rgb+texture(T,u-vec2(px.x,0)).rgb+texture(T,u+vec2(0,px.y)).rgb+texture(T,u-vec2(0,px.y)).rgb)*2.;
      c+=texture(T,u+px).rgb+texture(T,u-px).rgb+texture(T,u+vec2(px.x,-px.y)).rgb+texture(T,u+vec2(-px.x,px.y)).rgb;o=vec4(c/16.,1);}`);
    this.pc = this.prog(FV, `#version 300 es
      precision highp float;in vec2 u;uniform sampler2D T,B;uniform vec4 S[6];uniform float as,ca,desat,white,dark,radial,time;uniform vec3 tint;uniform vec2 rc;out vec4 o;
      vec3 smp(vec2 p){return texture(T,p).rgb;}
      void main(){vec2 p=u;
      for(int i=0;i<6;i++){vec4 s=S[i];if(s.w<=0.)continue;vec2 d=p-s.xy;d.x*=as;float l=length(d),w=.05+s.z*.09;float k=(l-s.z)/w;if(abs(k)<1.){vec2 n=d/max(l,1e-4);n.x/=as;p-=n*sin(k*3.14159)*s.w*(1.-abs(k));}}
      vec2 q=(u-.5);float c=ca*(.3+dot(q,q)*2.);vec3 col;
      if(radial>.001){vec3 a=vec3(0);for(int i=0;i<8;i++){float t=float(i)/7.*radial;a+=smp(mix(p,rc,t));}col=a/8.;}
      else col=vec3(smp(p+q*c).r,smp(p).g,smp(p-q*c).b);
      col+=texture(B,p).rgb*.62;
      col*=tint;float g=dot(col,vec3(.3,.59,.11));col=mix(col,vec3(g),desat);
      float mx=max(col.r,max(col.g,col.b));if(mx>.75){float t=.75+.25*(1.-exp(-(mx-.75)*4.));col*=t/mx;float w=smoothstep(2.,8.,mx);col=mix(col,vec3(t),w*.62);}
      col*=1.-dot(q,q)*.62;col+=vec3(-.012,0.,.018)*(1.-g);
      col=mix(col,vec3(1),white);col*=1.-dark;
      col+=(fract(sin(dot(u*917.+time,vec2(12.99,78.23)))*43758.5)-.5)*.018;
      o=vec4(col,1);}`);
    this.evao = gl.createVertexArray();
    this.hf = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear');
    this.white = this.texFrom((() => { const c = document.createElement('canvas'); c.width = c.height = 4; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 4, 4); return c; })());
    this.buildFx(); this.resize(); addEventListener('resize', () => this.resize());
    return true;
  },
  prog(v, f) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s.trim()); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a.replace('[0]', '')] = gl.getUniformLocation(p, a); } return { p, u };
  },
  texFrom(src, rep) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const w = rep === 'mirror' ? gl.MIRRORED_REPEAT : rep ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, rep === 'both' ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    return { t, w: src.width, h: src.height };
  },
  freeTex(t) { if (t) this.gl.deleteTexture(t.t); },
  fbo(w, h, f) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    if (f) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const b = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, b); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, b, w, h };
  },
  resize() {
    const gl = this.gl, W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2) * this.quality; let w = W * dpr, h = H * dpr; const k = Math.min(1, 1080 * this.quality / h, 2300 * this.quality / w); w = Math.max(64, Math.round(w * k)); h = Math.max(64, Math.round(h * k));
    this.canvas.width = w; this.canvas.height = h; this.VW = clamp(this.VH * W / H, 560, 1900); this.VHx = this.VW * H / W; // VHx: true virtual height
    const kill = f => { if (f) { gl.deleteTexture(f.t); gl.deleteFramebuffer(f.b); } }; kill(this.scene); (this.bl || []).forEach(kill);
    this.scene = this.fbo(w, h, this.hf); this.bl = []; let bw = w, bh = h; for (let i = 0; i < 6; i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); this.bl.push(this.fbo(bw, bh, this.hf)); }
  },
  begin(cr, cg, cb) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, this.scene.b); gl.viewport(0, 0, this.scene.w, this.scene.h); gl.clearColor(cr, cg, cb, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); this.cur = null; this.n = 0; this.draws = 0; },
  flush() {
    if (!this.n) return; const gl = this.gl; gl.useProgram(this.ps.p); gl.uniform2f(this.ps.u.V, this.VW, this.VHx); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.cur.t);
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buf.subarray(0, this.n * 4 * this.F)); gl.drawElements(gl.TRIANGLES, this.n * 6, gl.UNSIGNED_SHORT, 0); this.n = 0; this.draws++;
  },
  // free quad: 4 corners in virtual px
  quad4(tex, x0, y0, x1, y1, x2, y2, x3, y3, u0, v0, u1, v1, r, g, b, a, fl, add) {
    if (this.cur !== tex || this.n >= this.MAX) { this.flush(); this.cur = tex; }
    const B = this.buf; let i = this.n * 4 * this.F;
    B[i++] = x0; B[i++] = y0; B[i++] = u0; B[i++] = v0; B[i++] = r; B[i++] = g; B[i++] = b; B[i++] = a; B[i++] = fl; B[i++] = add;
    B[i++] = x1; B[i++] = y1; B[i++] = u1; B[i++] = v0; B[i++] = r; B[i++] = g; B[i++] = b; B[i++] = a; B[i++] = fl; B[i++] = add;
    B[i++] = x2; B[i++] = y2; B[i++] = u1; B[i++] = v1; B[i++] = r; B[i++] = g; B[i++] = b; B[i++] = a; B[i++] = fl; B[i++] = add;
    B[i++] = x3; B[i++] = y3; B[i++] = u0; B[i++] = v1; B[i++] = r; B[i++] = g; B[i++] = b; B[i++] = a; B[i++] = fl; B[i++] = add; this.n++;
  },
  q(tex, cx, cy, w, h, rot, u0, v0, u1, v1, r, g, b, a, fl = 0, add = 0) {
    const c = Math.cos(rot), s = Math.sin(rot), hx = w / 2, hy = h / 2, ax = c * hx, ay = s * hx, bx = -s * hy, by = c * hy;
    this.quad4(tex, cx - ax - bx, cy - ay - by, cx + ax - bx, cy + ay - by, cx + ax + bx, cy + ay + by, cx - ax + bx, cy - ay + by, u0, v0, u1, v1, r, g, b, a, fl, add);
  },
  fxq(name, x, y, w, h, rot, col, a, add = 1) { const f = this.fx[name]; this.q(this.fxT, x, y, w, h, rot, f[0], f[1], f[2], f[3], col[0], col[1], col[2], a, 0, add); },
  rect(x, y, w, h, col, a = 1, add = 0) { this.quad4(this.white, x, y, x + w, y, x + w, y + h, x, y + h, 0, 0, 1, 1, col[0], col[1], col[2], a, 0, add); },
  shock(sx, sy, size = 1, pow = 1, dur = .6) { if (this.shocks.length > 5) this.shocks.shift(); this.shocks.push({ x: sx / this.VW, y: 1 - sy / this.VHx, t: 0, d: dur, s: size, p: pow }); },
  end(dt, time) {
    this.flush(); const gl = this.gl; gl.disable(gl.BLEND); gl.bindVertexArray(this.evao); gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(this.pd.p); let src = this.scene;
    this.bl.forEach((f, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f.b); gl.viewport(0, 0, f.w, f.h); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.uniform2f(this.pd.u.px, .5 / f.w, .5 / f.h); gl.uniform1f(this.pd.u.th, i ? 0 : .86); gl.drawArrays(gl.TRIANGLES, 0, 3); src = f; });
    gl.useProgram(this.pu.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.bl.length - 1; i > 0; i--) { const f = this.bl[i], d = this.bl[i - 1]; gl.bindFramebuffer(gl.FRAMEBUFFER, d.b); gl.viewport(0, 0, d.w, d.h); gl.bindTexture(gl.TEXTURE_2D, f.t); gl.uniform2f(this.pu.u.px, 1 / f.w, 1 / f.h); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.useProgram(this.pc.p); const u = this.pc.u, P = this.post;
    gl.bindTexture(gl.TEXTURE_2D, this.scene.t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.bl[0].t); gl.uniform1i(u.T, 0); gl.uniform1i(u.B, 1);
    const S = new Float32Array(24); this.shocks = this.shocks.filter(s => (s.t += dt) < s.d); this.shocks.forEach((s, i) => { const k = s.t / s.d; S.set([s.x, s.y, easeOut(k) * .55 * s.s, (1 - k) * .035 * s.p], i * 4); });
    gl.uniform4fv(u.S, S); gl.uniform1f(u.as, this.VW / this.VHx); gl.uniform1f(u.ca, P.ca); gl.uniform1f(u.desat, P.desat); gl.uniform1f(u.white, clamp(P.white, 0, 1)); gl.uniform1f(u.dark, clamp(P.dark, 0, 1)); gl.uniform1f(u.radial, P.radial); gl.uniform2f(u.rc, P.rx ?? .5, P.ry ?? .5); gl.uniform1f(u.time, time % 10); gl.uniform3fv(u.tint, P.tint);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE0);
  },
  /* procedural FX atlas */
  buildFx() {
    const S = 2048, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); let px = 0, py = 0, rowH = 0; const fx = this.fx;
    const cell = (n, w, h, draw) => { if (px + w > S) { px = 0; py += rowH; rowH = 0; } x.save(); x.beginPath(); x.rect(px, py, w, h); x.clip(); x.translate(px, py); draw(w, h); x.restore(); const p = 2; fx[n] = [(px + p) / S, (py + p) / S, (px + w - p) / S, (py + h - p) / S]; px += w; rowH = Math.max(rowH, h); };
    const rad = (w, h, st) => { const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2 - 3); st.forEach(([o, a]) => g.addColorStop(o, `rgba(255,255,255,${a})`)); x.fillStyle = g; x.fillRect(0, 0, w, h); };
    cell('glow', 256, 256, (w, h) => rad(w, h, [[0, 1], [.12, .75], [.35, .26], [.7, .05], [1, 0]]));
    cell('orb', 128, 128, (w, h) => rad(w, h, [[0, 1], [.45, 1], [.62, .5], [.8, .15], [1, 0]]));
    cell('ring', 256, 256, (w, h) => rad(w, h, [[0, 0], [.68, 0], [.84, .35], [.92, 1], [.96, .5], [1, 0]]));
    cell('thin', 256, 256, (w, h) => rad(w, h, [[0, 0], [.9, 0], [.95, 1], [1, 0]]));
    for (let k = 0; k < 4; k++) cell('smoke' + k, 192, 192, (w, h) => { for (let i = 0; i < 26; i++) { const a = hash(i + k * 50) * TAU, d = hash(i * 3 + k * 9) * w * .27, r = w * (.1 + hash(i * 7 + k) * .14), gx = w / 2 + Math.cos(a) * d, gy = h / 2 + Math.sin(a) * d, v = 150 + hash(i * 11 + k) * 105 | 0; const g = x.createRadialGradient(gx - r * .2, gy - r * .25, 0, gx, gy, r); g.addColorStop(0, `rgba(${v},${v},${v},.55)`); g.addColorStop(1, `rgba(${v * .6 | 0},${v * .6 | 0},${v * .6 | 0},0)`); x.fillStyle = g; x.fillRect(0, 0, w, h); } });
    for (let k = 0; k < 2; k++) cell('fire' + k, 192, 192, (w, h) => { for (let i = 0; i < 30; i++) { const a = hash(i + k * 70) * TAU, d = Math.pow(hash(i * 5 + k), .7) * w * .3, r = w * (.05 + hash(i * 7 + k) * .13), gx = w / 2 + Math.cos(a) * d, gy = h / 2 + Math.sin(a) * d, g = x.createRadialGradient(gx, gy, 0, gx, gy, r); g.addColorStop(0, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); } });
    cell('streak', 256, 64, (w, h) => { const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.8, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(4, h / 2); x.quadraticCurveTo(w * .8, 4, w - 5, h / 2); x.quadraticCurveTo(w * .8, h - 4, 4, h / 2); x.fill(); });
    cell('beam', 64, 128, (w, h) => { const g = x.createLinearGradient(0, 0, 0, h); [[0, 0], [.12, .06], [.28, .5], [.4, 1], [.6, 1], [.72, .5], [.88, .06], [1, 0]].forEach(([o, a]) => g.addColorStop(o, `rgba(255,255,255,${a})`)); x.fillStyle = g; x.fillRect(0, 0, w, h); });
    cell('slash', 320, 320, (w, h) => { for (let i = 0; i < 26; i++) { const k = i / 25; x.strokeStyle = `rgba(255,255,255,${.02 + k * k * .16})`; x.lineWidth = 3 + (1 - k) * 34; x.beginPath(); x.arc(w * .4, h / 2, w * .38 + k * 26, -1.25 + (1 - k) * .3, 1.25 - (1 - k) * .3); x.stroke(); } });
    cell('star', 256, 256, (w, h) => { x.translate(w / 2, h / 2); for (let i = 0; i < 14; i++) { const l = (i % 2 ? .28 : .47) * w * (.75 + hash(i) * .25); x.rotate(TAU / 14); const g = x.createLinearGradient(0, 0, l, 0); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(0, -9); x.lineTo(l, 0); x.lineTo(0, 9); x.fill(); } });
    cell('shard', 64, 64, (w, h) => { x.fillStyle = '#fff'; x.beginPath(); x.moveTo(8, 40); x.lineTo(30, 6); x.lineTo(56, 24); x.lineTo(40, 58); x.fill(); });
    cell('core', 96, 96, (w, h) => { rad(w, h, [[0, .9], [.4, .25], [1, 0]]); x.translate(w / 2, h / 2); x.fillStyle = '#fff'; x.beginPath(); for (let i = 0; i < 6; i++) x.lineTo(Math.cos(i * TAU / 6) * 22, Math.sin(i * TAU / 6) * 26); x.fill(); x.fillStyle = 'rgba(120,120,120,.5)'; x.beginPath(); x.moveTo(0, 0); x.lineTo(22, 0); x.lineTo(11, 22); x.lineTo(-11, 22); x.fill(); });
    cell('mark', 256, 96, (w, h) => { x.translate(w / 2, h / 2); x.scale(1, .34); x.strokeStyle = '#fff'; x.lineWidth = 9; x.beginPath(); x.arc(0, 0, 118, 0, TAU); x.stroke(); x.lineWidth = 4; x.beginPath(); x.arc(0, 0, 92, 0, TAU); x.stroke(); x.fillStyle = 'rgba(255,255,255,.28)'; x.beginPath(); x.arc(0, 0, 118, 0, TAU); x.fill(); });
    cell('missile', 128, 48, (w, h) => { x.fillStyle = '#ddd'; x.beginPath(); x.moveTo(20, 14); x.lineTo(86, 14); x.quadraticCurveTo(116, 18, 122, 24); x.quadraticCurveTo(116, 30, 86, 34); x.lineTo(20, 34); x.fill(); x.fillStyle = '#e33'; x.fillRect(78, 14, 14, 20); x.fillStyle = '#999'; x.beginPath(); x.moveTo(6, 3); x.lineTo(34, 14); x.lineTo(34, 34); x.lineTo(6, 45); x.lineTo(16, 24); x.fill(); });
    // spirit heads (tiger / dragon)
    cell('tiger', 384, 256, (w, h) => { x.strokeStyle = '#fff'; x.fillStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 6; x.lineJoin = 'round'; x.beginPath(); [[10, 120], [70, 86], [150, 70], [222, 52], [238, 14], [264, 44], [304, 50], [344, 78], [372, 108], [352, 126], [318, 128], [372, 146], [344, 176], [296, 178], [246, 170], [214, 206], [190, 246], [158, 240], [172, 196], [110, 196], [66, 236], [38, 228], [56, 180], [20, 160]].forEach(p => x.lineTo(...p)); x.closePath(); x.fill(); x.stroke(); x.lineWidth = 9; [[96, 88, 112, 150], [134, 80, 148, 146], [172, 70, 184, 136], [212, 62, 220, 110]].forEach(l => { x.beginPath(); x.moveTo(l[0], l[1]); x.lineTo(l[2], l[3]); x.stroke(); }); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(286, 84); x.lineTo(316, 92); x.lineTo(290, 100); x.fill(); x.beginPath(); x.moveTo(328, 128); x.lineTo(336, 144); x.lineTo(344, 134); x.moveTo(350, 126); x.lineTo(356, 142); x.lineTo(362, 132); x.fill(); });
    cell('dhead', 256, 192, (w, h) => { x.strokeStyle = '#fff'; x.fillStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 5; x.lineJoin = 'round'; x.beginPath(); [[4, 100], [40, 62], [20, 14], [84, 48], [70, 4], [122, 46], [176, 58], [244, 84], [250, 102], [180, 108], [232, 132], [214, 152], [140, 144], [92, 160], [40, 150]].forEach(p => x.lineTo(...p)); x.closePath(); x.fill(); x.stroke(); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(124, 72); x.lineTo(156, 84); x.lineTo(126, 90); x.fill(); });
    cell('scale', 96, 96, (w, h) => { x.strokeStyle = '#fff'; x.fillStyle = 'rgba(255,255,255,.4)'; x.lineWidth = 5; x.beginPath(); x.moveTo(8, 48); x.quadraticCurveTo(30, 6, 88, 24); x.quadraticCurveTo(70, 48, 88, 72); x.quadraticCurveTo(30, 90, 8, 48); x.fill(); x.stroke(); });
    // rock / meteor
    cell('rock', 160, 160, (w, h) => { x.beginPath(); for (let i = 0; i < 11; i++) { const a = i / 11 * TAU, r = 56 + hash(i + 3) * 18; x.lineTo(80 + Math.cos(a) * r, 80 + Math.sin(a) * r); } x.closePath(); const g = x.createRadialGradient(55, 50, 5, 80, 80, 80); g.addColorStop(0, '#c9b9a8'); g.addColorStop(1, '#3a2e2a'); x.fillStyle = g; x.fill(); x.clip(); for (let i = 0; i < 9; i++) { x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.arc(hash(i) * 160, hash(i + 20) * 160, 5 + hash(i + 9) * 14, 0, TAU); x.fill(); } });
    // glyphs for damage numbers
    x.font = '900 84px "Hiragino Sans","Arial Black",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; this.gw = {};
    for (const ch of '0123456789.!万億兆') { const w = Math.ceil(x.measureText(ch).width) + 18; this.gw[ch] = w / 100; cell('g' + ch, w, 104, (W, H) => { x.lineJoin = 'round'; x.lineWidth = 15; x.strokeStyle = 'rgba(12,8,20,1)'; x.strokeText(ch, W / 2, H / 2 + 3); x.fillStyle = '#fff'; x.fillText(ch, W / 2, H / 2 + 3); }); }
    this.fxT = this.texFrom(c);
  },
  num(str, x, y, size, col, a) { let w = 0; for (const c of str) w += (this.gw[c] || .5) * size * .84; let cx = x - w / 2; for (const c of str) { const g = this.gw[c]; if (!g) continue; const gw = g * size; this.fxq('g' + c, cx + gw * .42, y, gw, size * 1.04, 0, col, a, 0); cx += gw * .84; } }
};
