/* nocturne-bg v2 — un solo motor de partículas que morphea entre 4 ambientes.
   0 espacio profundo (campo estelar + estrellas fugaces)
   1 mapa estelar (constelaciones reales con nombre al pasar el mouse + retícula en perspectiva)
   2 ADN (doble hélice con puentes de bases)
   3 vida / señal (autómata celular + pulsos)
   Uso (React): <x-import component-from-global-scope="NocturneBG" from="./bg-engine.js" ...>
   Uso (HTML plano): mountNocturneBG(document.getElementById('bg'), {intensity:4})
   Secciones marcadas con data-amb="0..3" definen el recorrido del scroll.
   Bloques con data-bg-dim atenúan el fondo localmente. */
(function () {
  if (window.mountNocturneBG) return;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  function parseColor(str, fb) {
    const s = (str || '').trim();
    if (s.startsWith('#')) {
      let h = s.slice(1);
      if (h.length === 3) h = h.split('').map(c => c + c).join('');
      const n = parseInt(h, 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    const m = s.match(/-?[\d.]+/g);
    if (m && m.length >= 3) return [+m[0], +m[1], +m[2]];
    return fb;
  }
  const rgba = (c, a) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
  function mix(list, W) {
    const o = [0, 0, 0];
    for (let i = 0; i < 4; i++) { o[0] += list[i][0] * W[i]; o[1] += list[i][1] * W[i]; o[2] += list[i][2] * W[i]; }
    return o;
  }

  const AMB = [
    { name: 'ESPACIO PROFUNDO', size: 1.00, cohesion: 0.00, link: 0.00, linkR: 0,   grid: 0.00, cells: 0,    drift: 0.115, twinkle: 1.00, net: 0, cons: 0 },
    { name: 'MAPA ESTELAR',     size: 1.28, cohesion: 0.16, link: 0.40, linkR: 128, grid: 1.00, cells: 0,    drift: 0.070, twinkle: 0.50, net: 0, cons: 1 },
    { name: 'RED NEURONAL',     size: 1.55, cohesion: 1.00, link: 0.00, linkR: 60,  grid: 0.22, cells: 0,    drift: 0.020, twinkle: 0.18, net: 1, cons: 0 },
    { name: 'VIDA · SEÑAL',     size: 1.40, cohesion: 0.88, link: 0.22, linkR: 58,  grid: 0.00, cells: 1.15, drift: 0.030, twinkle: 0.34, net: 0, cons: 0 }
  ];

  /* Constelaciones reales — coordenadas relativas al recuadro de cada figura */
  const CONS = [
    { name: 'ORIÓN', at: [0.13, 0.20], k: 1.0,
      s: [[0.20, 0.08], [0.76, 0.13], [0.34, 0.46], [0.50, 0.49], [0.66, 0.52], [0.30, 0.92], [0.82, 0.88]],
      e: [[0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6]] },
    { name: 'OSA MAYOR', at: [0.63, 0.13], k: 1.15,
      s: [[0.04, 0.58], [0.22, 0.66], [0.42, 0.62], [0.58, 0.50], [0.74, 0.33], [0.92, 0.18], [0.72, 0.10]],
      e: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]] },
    { name: 'CASIOPEA', at: [0.36, 0.58], k: 0.95,
      s: [[0.04, 0.22], [0.28, 0.78], [0.52, 0.30], [0.74, 0.82], [0.96, 0.26]],
      e: [[0, 1], [1, 2], [2, 3], [3, 4]] },
    { name: 'CRUZ DEL SUR', at: [0.80, 0.60], k: 0.8,
      s: [[0.50, 0.04], [0.50, 0.96], [0.10, 0.52], [0.90, 0.44], [0.56, 0.66]],
      e: [[0, 4], [4, 1], [2, 4], [4, 3]] },
    { name: 'LIRA', at: [0.07, 0.74], k: 0.8,
      s: [[0.50, 0.04], [0.32, 0.36], [0.68, 0.40], [0.28, 0.78], [0.72, 0.82]],
      e: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 4], [3, 4]] }
  ];

  class Engine {
    constructor(host, opts) {
      this.host = host;
      this.opts = Object.assign({ intensity: 4, mode: 'both', sound: false, ambient: null }, opts || {});
      this.canvas = document.createElement('canvas');
      this.canvas.style.cssText = 'display:block;width:100%;height:100%';
      host.appendChild(this.canvas);
      this.ctx = this.canvas.getContext('2d');
      this.t = 0; this.tTarget = 0;
      this.mx = -9999; this.my = -9999;
      this.heat = 0; this.flash = 0;
      this.ripples = []; this.seeds = []; this.meteors = [];
      this.particles = []; this.sites = []; this.pairs = []; this.owner = [];
      this.lifeStep = 0; this.soundOn = false; this.manual = null;
      this.lastAmbName = ''; this.dimRects = []; this.hoverCons = -1; this.focus = -1;
      this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this._onResize = () => this.layout();
      this._onScroll = () => { this.readScroll(); this._dimDirty = true; };
      this._onMove = e => { this.mx = e.clientX; this.my = e.clientY; this.heat = Math.min(1, this.heat + 0.012); };
      this._onLeave = () => { this.mx = -9999; this.my = -9999; };
      this._onClick = e => {
        if (e.target && e.target.closest && e.target.closest('a,button,input,textarea,select,label,[role="button"]')) return;
        this.pulse(e.clientX, e.clientY);
      };
    }

    setParams(o) {
      Object.assign(this.opts, o || {});
      const p = this.opts;
      this.intensity = clamp(parseFloat(p.intensity) || 4, 1, 10) / 10;
      this.clickMode = p.mode || 'both';
      const on = p.sound === true || p.sound === 'on';
      if (on !== this.soundOn) this.setSound(on);
      const a = p.ambient;
      this.manual = (a === null || a === undefined || a === '') ? null : parseFloat(a);
      if (this.manual !== null) this.tTarget = clamp(this.manual, 0, 3);
    }

    start() {
      this.setParams({});
      const cs = getComputedStyle(document.documentElement);
      const g = (n, f) => cs.getPropertyValue(n).trim() || f;
      this.colors = {
        bg: parseColor(g('--color-bg', '#161826'), [22, 24, 38]),
        accent: parseColor(g('--color-accent', '#9184d9'), [145, 132, 217]),
        a1: parseColor(g('--color-accent-100', '#e7e3f7'), [231, 227, 247]),
        a3: parseColor(g('--color-accent-300', '#c9c1ec'), [201, 193, 236]),
        a7: parseColor(g('--color-accent-700', '#4a4275'), [74, 66, 117]),
        n1: parseColor(g('--color-neutral-100', '#e9e9ed'), [233, 233, 237]),
        n3: parseColor(g('--color-neutral-300', '#c3c3cb'), [195, 195, 203]),
        n5: parseColor(g('--color-neutral-500', '#9397ab'), [147, 151, 171]),
        n7: parseColor(g('--color-neutral-700', '#595d6c'), [89, 93, 108]),
        n8: parseColor(g('--color-neutral-800', '#3f424d'), [63, 66, 77]),
        sec: parseColor(g('--color-section-glow', '#353b80'), [53, 59, 128]),
        ghost: parseColor(g('--color-section-ghost', '#4c5397'), [76, 83, 151])
      };
      const C = this.colors;
      /* una paleta distinta por ambiente, siempre dentro de los tokens del sistema */
      this.pal = {
        star: [C.n1, C.a1, C.n1, C.a3],
        glow: [C.n5, C.accent, C.sec, C.ghost],
        line: [C.n7, C.accent, C.sec, C.ghost],
        fill: [C.n8, C.a7, C.sec, C.ghost]
      };
      this.layout();
      window.addEventListener('resize', this._onResize);
      window.addEventListener('scroll', this._onScroll, { passive: true });
      window.addEventListener('pointermove', this._onMove, { passive: true });
      window.addEventListener('pointerleave', this._onLeave);
      window.addEventListener('click', this._onClick);
      this.readScroll();
      if (this.reduced) { this.t = this.tTarget; this.frame(performance.now(), true); }
      else this._raf = requestAnimationFrame(ts => this.frame(ts));
    }

    stop() {
      cancelAnimationFrame(this._raf);
      window.removeEventListener('resize', this._onResize);
      window.removeEventListener('scroll', this._onScroll);
      window.removeEventListener('pointermove', this._onMove);
      window.removeEventListener('pointerleave', this._onLeave);
      window.removeEventListener('click', this._onClick);
    }

    /* ---------- geometría ---------- */
    layout() {
      const w = this.host.clientWidth || window.innerWidth;
      const h = this.host.clientHeight || window.innerHeight;
      this.w = w; this.h = h;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(w * this.dpr);
      this.canvas.height = Math.round(h * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      this.buildNet();
      this.buildCons();

      this.cs = 26;
      this.cols = Math.ceil(w / this.cs) + 1;
      this.rows = Math.ceil(h / this.cs) + 1;
      const n = this.cols * this.rows;
      const prev = this.life;
      this.life = new Uint8Array(n);
      this.lifeNext = new Uint8Array(n);
      for (let i = 0; i < n; i++) this.life[i] = prev && i < prev.length ? prev[i] : (Math.random() < 0.11 ? 1 : 0);

      const target = clamp(Math.round((w * h) / 8600), 110, 260);
      const P = this.particles;
      while (P.length > target + this.seeds.length) P.pop();
      while (P.length < target) P.push(this.makeParticle(w, h));
      this.assignOwners();
      this._dimDirty = true;
    }

    buildHelixLegacy() {
      const w = this.w, h = this.h;
      const count = Math.max(2, Math.round(w / 460));
      const step = 22, amp = Math.min(74, w / (count * 3.6)), period = 280;
      const sites = [], pairs = [];
      for (let c = 0; c < count; c++) {
        const cx = w * ((c + 0.5) / count);
        const ph = c * 1.7;
        const strandA = [], strandB = [];
        let stepIdx = 0;
        for (let y = -40; y < h + 40; y += step, stepIdx++) {
          const a = (y / period) * Math.PI * 2 + ph;
          const ia = sites.length; sites.push({ x: cx + Math.sin(a) * amp, y: y, z: Math.cos(a) });
          const ib = sites.length; sites.push({ x: cx + Math.sin(a + Math.PI) * amp, y: y, z: Math.cos(a + Math.PI) });
          strandA.push(ia); strandB.push(ib);
          if (stepIdx % 2 === 0) pairs.push([ia, ib]);
        }
        for (let k = 1; k < strandA.length; k++) {
          pairs.push([strandA[k - 1], strandA[k], 1]);
          pairs.push([strandB[k - 1], strandB[k], 1]);
        }
      }
      this.sites = sites; this.pairs = pairs;
    }

    buildNet() {
      const w = this.w, h = this.h;
      const counts = w < 760 ? [5, 8, 6, 3] : [5, 11, 9, 4];
      const xs = [0.13, 0.38, 0.63, 0.87];
      const sites = [], layers = [];
      for (let L = 0; L < counts.length; L++) {
        const n = counts[L], row = [];
        for (let i = 0; i < n; i++) {
          const y = h * ((i + 1) / (n + 1));
          row.push(sites.length);
          sites.push({ x: w * xs[L] + (Math.random() - 0.5) * 14, y: y + (Math.random() - 0.5) * 18, z: 0, L: L, k: (L === 0 || L === counts.length - 1) ? 1.5 : 1 });
        }
        layers.push(row);
      }
      const pairs = [], out = {};
      for (let L = 0; L < layers.length - 1; L++) {
        for (const a of layers[L]) {
          const near = layers[L + 1].slice().sort((p, q) =>
            Math.abs(sites[p].y - sites[a].y) - Math.abs(sites[q].y - sites[a].y)).slice(0, 3);
          for (const b of near) {
            const pi = pairs.length;
            pairs.push([a, b, 0]);
            (out[a] = out[a] || []).push(pi);
          }
        }
      }
      this.sites = sites; this.pairs = pairs; this.netOut = out; this.layers = layers;
      this.nSig = [];
    }

    /* enciende la neurona de entrada i y propaga la señal hacia adelante */
    setFocus(i) {
      this.focus = i;
      if (!this.layers || !this.layers[0]) return;
      this.fire(this.layers[0][i % this.layers[0].length], 0);
    }
    clearFocus() { this.focus = -1; }
    fire(node, depth) {
      if (depth > 3 || !this.netOut || !this.netOut[node]) return;
      this.nSig = this.nSig || [];
      for (const pi of this.netOut[node]) {
        if (this.nSig.length > 60) break;
        this.nSig.push({ i: pi, p: 0, sp: 0.016 + Math.random() * 0.012, depth: depth });
      }
    }

    buildCons() {
      const w = this.w, h = this.h;
      /* las figuras y sus coordenadas "at" están pensadas para un lienzo ancho;
         en un celular en vertical (alto > ancho) se agrupan arriba y dejan un
         hueco abajo, así que ahí las repartimos a mano por toda la altura */
      const portrait = h > w * 1.15;
      const box = portrait ? clamp(w * 0.6, 130, 260) : Math.min(360, Math.max(180, w * 0.27));
      this.cons = CONS.map((c, i) => {
        const bw = box * c.k, bh = box * c.k * 0.82;
        const atX = portrait ? (i % 2 === 0 ? 0.16 : 0.5) : c.at[0];
        const atY = portrait ? (i + 0.5) / CONS.length : c.at[1];
        const ox = clamp(w * atX, 12, Math.max(12, w - bw - 12));
        const oy = clamp(h * atY, 12, Math.max(12, h - bh - 12));
        const ang = Math.random() * 6.2832, sp = 0.10 + Math.random() * 0.14;
        return {
          name: c.name, e: c.e, ox, oy, bw, bh,
          vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp * 0.5,
          sig: [],
          base: c.s.map(p => ({ nx: p[0], ny: p[1], r: 1.1 + Math.random() * 1.1, ph: Math.random() * 6.28 })),
          pts: c.s.map(p => ({ x: ox + p[0] * bw, y: oy + p[1] * bh, r: 1.1, ph: 0 }))
        };
      });
    }

    makeParticle(w, h, x, y, seeded) {
      const p = {
        fx: x !== undefined ? x : Math.random() * w,
        fy: y !== undefined ? y : Math.random() * h,
        depth: 0.35 + Math.random() * 0.65,
        r: 0.55 + Math.random() * 1.25,
        ph: Math.random() * 6.2832,
        seeded: !!seeded, si: -1, ci: 0
      };
      p.x = p.fx; p.y = p.fy;
      const a = Math.random() * 6.2832, sp = 0.12 + Math.random() * 0.28;
      p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp;
      return p;
    }

    /* reparte partículas entre los sitios de la hélice; las sobrantes quedan libres */
    assignOwners() {
      const P = this.particles, S = this.sites;
      this.owner = new Array(S.length).fill(-1);
      P.forEach(p => { p.si = -1; });
      const order = S.map((s, i) => i).sort((a, b) => {
        return (S[a].y - S[b].y) || (S[a].x - S[b].x);
      });
      const free = P.map((p, i) => i);
      let k = 0;
      for (let oi = 0; oi < order.length && k < free.length; oi++) {
        const si = order[oi];
        // elige la partícula libre más cercana para que el morph sea corto
        let best = k, bd = Infinity;
        for (let j = k; j < Math.min(free.length, k + 24); j++) {
          const p = P[free[j]];
          const d = (p.fx - S[si].x) ** 2 + (p.fy - S[si].y) ** 2;
          if (d < bd) { bd = d; best = j; }
        }
        const tmp = free[k]; free[k] = free[best]; free[best] = tmp;
        const p = P[free[k]];
        p.si = si; this.owner[si] = free[k]; k++;
      }
      P.forEach(p => {
        const base = p.si >= 0 ? S[p.si] : { x: p.fx, y: p.fy };
        const cx = clamp(Math.round(base.x / this.cs), 0, this.cols - 1);
        const cy = clamp(Math.round(base.y / this.cs), 0, this.rows - 1);
        p.ci = cy * this.cols + cx;
      });
    }

    /* ---------- scroll → ambiente continuo ---------- */
    readScroll() {
      if (this.manual !== null) return;
      const anchors = Array.from(document.querySelectorAll('[data-amb]'))
        .map(el => ({ i: parseFloat(el.getAttribute('data-amb')), el }))
        .filter(o => !isNaN(o.i))
        .sort((a, b) => a.i - b.i)
        .map(o => { const r = o.el.getBoundingClientRect(); return { i: o.i, c: r.top + r.height * 0.5 }; });
      if (!anchors.length) return;
      const vc = window.innerHeight * 0.5;
      if (vc <= anchors[0].c) { this.tTarget = anchors[0].i; return; }
      const last = anchors[anchors.length - 1];
      if (vc >= last.c) { this.tTarget = last.i; return; }
      for (let k = 0; k < anchors.length - 1; k++) {
        const a = anchors[k], b = anchors[k + 1];
        if (vc >= a.c && vc <= b.c) { this.tTarget = lerp(a.i, b.i, (vc - a.c) / Math.max(1, b.c - a.c)); return; }
      }
    }

    weights(t) {
      const w = [0, 0, 0, 0];
      for (let i = 0; i < 4; i++) w[i] = Math.max(0, 1 - Math.abs(t - i));
      const s = w[0] + w[1] + w[2] + w[3] || 1;
      return w.map(v => v / s);
    }
    param(key, W) { return AMB.reduce((acc, a, i) => acc + a[key] * W[i], 0); }

    /* ---------- interacción ---------- */
    pulse(cx, cy) {
      const r = this.host.getBoundingClientRect();
      const px = cx - r.left, py = cy - r.top;
      const mode = this.clickMode;
      this.heat = Math.min(1.4, this.heat + 0.55);
      if (mode !== 'seed') this.ripples.push({ x: px, y: py, born: performance.now() });
      if (mode === 'seed' || mode === 'both') {
        const perClick = clamp(parseInt(this.opts.seedsPerClick, 10) || 1, 1, 6);
        for (let n = 0; n < perClick && this.seeds.length < 90; n++) {
          const ang = Math.random() * 6.2832;
          const p = this.makeParticle(this.w, this.h, px, py, true);
          const burst = 0.4 + Math.random() * 0.9;
          p.vx = Math.cos(ang) * burst; p.vy = Math.sin(ang) * burst;
          p.r = 1.1 + Math.random() * 1.4; p.depth = 0.95; p.born = performance.now();
          this.particles.push(p); this.seeds.push(p);
        }
        const W = this.weights(this.t);
        if (W[3] > 0.15 && this.life) {
          const gx = Math.round(px / this.cs), gy = Math.round(py / this.cs);
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
            if (Math.random() < 0.45) continue;
            const ix = clamp(gx + dx, 0, this.cols - 1), iy = clamp(gy + dy, 0, this.rows - 1);
            this.life[iy * this.cols + ix] = 1;
          }
        }
      }
      if (mode === 'flash') this.flash = 1;
      else if (mode === 'both' && this.weights(this.t)[3] > 0.45) this.flash = 0.7;
      this.blip();
      if (this.reduced) this.frame(performance.now(), true);
    }

    blip() {
      if (!this.soundOn) return;
      try {
        this.actx = this.actx || new (window.AudioContext || window.webkitAudioContext)();
        if (this.actx.state === 'suspended') this.actx.resume();
        const idx = clamp(Math.round(this.t), 0, 3);
        const base = [261.63, 392.00, 523.25, 659.25][idx];
        const now = this.actx.currentTime;
        const o = this.actx.createOscillator(), g = this.actx.createGain();
        o.type = idx === 3 ? 'square' : 'triangle';
        o.frequency.setValueAtTime(base, now);
        o.frequency.exponentialRampToValueAtTime(base * (idx === 0 ? 1.5 : 2), now + 0.09);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.055, now + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
        o.connect(g).connect(this.actx.destination);
        o.start(now); o.stop(now + 0.21);
      } catch (e) { /* sin audio */ }
    }

    setSound(on) {
      this.soundOn = !!on;
      if (on) { try { this.actx = this.actx || new (window.AudioContext || window.webkitAudioContext)(); this.actx.resume(); } catch (e) {} }
    }

    collectDim() {
      this.dimRects = Array.from(document.querySelectorAll('[data-bg-dim]')).map(el => {
        const r = el.getBoundingClientRect();
        return { x: r.left, y: r.top, w: r.width, h: r.height };
      }).filter(r => r.h > 0 && r.y < this.h + 80 && r.y + r.h > -80);
      this._dimDirty = false;
    }

    /* ---------- render ---------- */
    frame(ts, once) {
      if (!once) this._raf = requestAnimationFrame(t => this.frame(t));
      const dt = Math.min(40, ts - (this._last || ts - 16)); this._last = ts;
      const k = dt / 16.67;
      const C = this.colors, ctx = this.ctx, w = this.w, h = this.h;

      this.t += (this.tTarget - this.t) * Math.min(1, 0.055 * k);
      this.heat *= Math.pow(0.972, k);
      this.flash *= Math.pow(0.90, k);
      if (this._dimDirty) this.collectDim();

      const W = this.weights(this.t);
      const inten = this.intensity + this.heat * 0.30;
      const size = this.param('size', W), coh = this.param('cohesion', W);
      const linkA = this.param('link', W), linkR = this.param('linkR', W);
      const gridA = this.param('grid', W), cellA = this.param('cells', W);
      const drift = this.param('drift', W), twk = this.param('twinkle', W);
      const netA = this.param('net', W), consA = this.param('cons', W);

      const cStar = mix(this.pal.star, W), cGlow = mix(this.pal.glow, W);
      const cLine = mix(this.pal.line, W), cFill = mix(this.pal.fill, W);

      const idx = clamp(Math.round(this.t), 0, 3);
      if (AMB[idx].name !== this.lastAmbName) {
        this.lastAmbName = AMB[idx].name;
        this.host.dispatchEvent(new CustomEvent('ambient-change', { bubbles: true, detail: { index: idx, name: AMB[idx].name, t: this.t } }));
      }

      ctx.fillStyle = rgba(C.bg, 1); ctx.fillRect(0, 0, w, h);

      /* retícula en perspectiva */
      if (gridA > 0.02) {
        const a = gridA * inten, hz = h * 0.52, vpx = w * 0.5;
        ctx.lineWidth = 1;
        for (let i = -14; i <= 14; i++) {
          const xb = vpx + i * (w / 9);
          const g = ctx.createLinearGradient(vpx, hz, xb, h + 40);
          g.addColorStop(0, rgba(cLine, 0));
          g.addColorStop(1, rgba(cLine, a * 0.46));
          ctx.strokeStyle = g;
          ctx.beginPath(); ctx.moveTo(vpx, hz); ctx.lineTo(xb, h + 40); ctx.stroke();
        }
        const off = (ts * 0.00006 * (this.reduced ? 0 : 1)) % 1;
        for (let j = 0; j < 12; j++) {
          const f = Math.pow((j + off) / 12, 2.4);
          const y = hz + f * (h - hz + 60);
          if (y > h + 40) continue;
          const g = ctx.createLinearGradient(0, y, w, y);
          const al = a * 0.38 * (0.25 + f);
          g.addColorStop(0, rgba(cLine, 0));
          g.addColorStop(0.5, rgba(cLine, al));
          g.addColorStop(1, rgba(cLine, 0));
          ctx.strokeStyle = g;
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        }
      }

      /* autómata celular */
      if (cellA > 0.02) {
        if (!this.reduced && ts - this.lifeStep > 230) { this.stepLife(); this.lifeStep = ts; }
        ctx.fillStyle = rgba(cFill, cellA * inten * 0.55);
        const cs = this.cs;
        for (let y = 0; y < this.rows; y++) for (let x = 0; x < this.cols; x++) {
          if (!this.life[y * this.cols + x]) continue;
          ctx.fillRect(x * cs + 3, y * cs + 3, cs - 6, cs - 6);
        }
      }

      /* ---- posiciones de las partículas ---- */
      const P = this.particles, S = this.sites;
      for (let i = 0; i < P.length; i++) {
        const p = P[i];
        if (!this.reduced) {
          const dmul = p.seeded ? 1 : drift;
          p.fx += p.vx * dmul * 6 * k * p.depth;
          p.fy += p.vy * dmul * 6 * k * p.depth;
          if (p.seeded) { const decay = Math.pow(0.9, k); p.vx *= decay; p.vy *= decay; }
          if (p.fx < -40) p.fx = w + 40; if (p.fx > w + 40) p.fx = -40;
          if (p.fy < -40) p.fy = h + 40; if (p.fy > h + 40) p.fy = -40;
        }
        const site = p.si >= 0 ? S[p.si] : null;
        const spin = this.reduced ? 0 : ts * 0.00035;
        let sx = p.fx, sy = p.fy, sz = 0;
        if (site) {
          const a = Math.atan2(site.z, (site.x - w * 0.5) === 0 ? 1 : 1);
          sz = site.z;
          sx = site.x; sy = site.y;
          // giro lento de la hélice
          const cxh = site.cx !== undefined ? site.cx : site.x;
          sx = site.x + Math.sin(spin + site.y * 0.02) * 6;
        }
        const cellX = (p.ci % this.cols) * this.cs + this.cs / 2;
        const cellY = Math.floor(p.ci / this.cols) * this.cs + this.cs / 2;
        let tx = p.fx * (W[0] + W[1]) + sx * W[2] + cellX * W[3];
        let ty = p.fy * (W[0] + W[1]) + sy * W[2] + cellY * W[3];
        if (this.mx > -9000) {
          const dx = tx - this.mx, dy = ty - this.my, d = Math.hypot(dx, dy);
          if (d < 190) {
            const f = (1 - d / 190) * 26 * p.depth * (1 - coh * 0.55);
            tx += (dx / (d || 1)) * f; ty += (dy / (d || 1)) * f;
          }
          tx += (this.mx - w / 2) * -0.012 * p.depth * (1 - coh);
          ty += (this.my - h / 2) * -0.012 * p.depth * (1 - coh);
        }
        for (let r = 0; r < this.ripples.length; r++) {
          const rp = this.ripples[r], age = ts - rp.born, rad = age * 0.52;
          const dx = tx - rp.x, dy = ty - rp.y, d = Math.hypot(dx, dy) || 1;
          const band = Math.abs(d - rad);
          if (band < 110) {
            const f = (1 - band / 110) * 46 * Math.max(0, 1 - age / 1400);
            tx += (dx / d) * f; ty += (dy / d) * f;
          }
        }
        const ease = this.reduced ? 1 : Math.min(1, (0.06 + coh * 0.10) * k);
        p.x += (tx - p.x) * ease; p.y += (ty - p.y) * ease;
        p.sz = sz;
      }
      this.ripples = this.ripples.filter(r => ts - r.born < 1500);

      /* enlaces por proximidad (mapa estelar / vida) */
      if (linkA > 0.02 && linkR > 4) {
        const R2 = linkR * linkR;
        ctx.lineWidth = 0.85;
        for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
          const dx = P[i].x - P[j].x, dy = P[i].y - P[j].y, d2 = dx * dx + dy * dy;
          if (d2 > R2) continue;
          ctx.strokeStyle = rgba(cLine, (1 - Math.sqrt(d2) / linkR) * linkA * inten * 0.8);
          ctx.beginPath(); ctx.moveTo(P[i].x, P[i].y); ctx.lineTo(P[j].x, P[j].y); ctx.stroke();
        }
      }

      /* red neuronal: sinapsis entre capas */
      if (netA > 0.02) {
        const a = netA * inten;
        const focusNode = (this.focus >= 0 && this.layers && this.layers[0]) ? this.layers[0][this.focus % this.layers[0].length] : -1;
        for (let i = 0; i < this.pairs.length; i++) {
          const pr = this.pairs[i];
          const o1 = this.owner[pr[0]], o2 = this.owner[pr[1]];
          if (o1 < 0 || o2 < 0) continue;
          const A = P[o1], B = P[o2];
          if (!A || !B) continue;
          const lit = pr[0] === focusNode;
          ctx.lineWidth = lit ? 1.5 : 0.9;
          ctx.strokeStyle = rgba(lit ? C.a1 : cLine, clamp(a * (lit ? 1.4 : 0.75) + netA * 0.16, 0, 1));
          ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
        }
      }

      /* impulsos propagándose por la red */
      if (netA > 0.05 && !this.reduced) {
        this.nSig = this.nSig || [];
        if (this.nSig.length < 26 && Math.random() < 0.09 * k && this.layers) {
          const row = this.layers[0];
          this.fire(row[Math.floor(Math.random() * row.length)], 2);
        }
        for (let si = this.nSig.length - 1; si >= 0; si--) {
          const sg = this.nSig[si];
          sg.p += sg.sp * k;
          const pr = this.pairs[sg.i];
          if (!pr) { this.nSig.splice(si, 1); continue; }
          const A = P[this.owner[pr[0]]], B = P[this.owner[pr[1]]];
          if (!A || !B) { this.nSig.splice(si, 1); continue; }
          if (sg.p > 1) {
            this.nSig.splice(si, 1);
            if (sg.depth < 3 && Math.random() < 0.75) this.fire(pr[1], sg.depth + 1);
            continue;
          }
          const x = lerp(A.x, B.x, sg.p), y = lerp(A.y, B.y, sg.p);
          const sa = clamp(netA * inten * 3.0 * Math.sin(sg.p * Math.PI), 0, 1);
          ctx.fillStyle = rgba(C.a1, sa);
          ctx.beginPath(); ctx.arc(x, y, 2.1, 0, 6.2832); ctx.fill();
          ctx.fillStyle = rgba(cGlow, sa * 0.28);
          ctx.beginPath(); ctx.arc(x, y, 9, 0, 6.2832); ctx.fill();
        }
        if (this.focus >= 0 && this.layers && this.layers[0]) {
          const N = P[this.owner[this.layers[0][this.focus % this.layers[0].length]]];
          if (N) {
            const pulse = 1 + Math.sin(ts * 0.006) * 0.25;
            ctx.strokeStyle = rgba(C.a1, netA * 0.8); ctx.lineWidth = 1.4;
            ctx.beginPath(); ctx.arc(N.x, N.y, 13 * pulse, 0, 6.2832); ctx.stroke();
            ctx.fillStyle = rgba(cGlow, netA * 0.30);
            ctx.beginPath(); ctx.arc(N.x, N.y, 26 * pulse, 0, 6.2832); ctx.fill();
          }
        }
      }

      /* partículas */
      for (let i = 0; i < P.length; i++) {
        const p = P[i];
        const tw = this.reduced ? 1 : 0.62 + 0.38 * Math.sin(ts * 0.0016 + p.ph);
        const site0 = p.si >= 0 ? S[p.si] : null;
        const depthBoost = 1 + ((site0 && site0.k ? site0.k - 1 : 0) * 0.9 + (p.sz || 0) * 0.25) * netA;
        const loose = (p.si < 0 && !p.seeded) ? (1 - netA * 0.72) : (1 + netA * 0.55);
        const a = clamp((0.34 + 0.55 * inten) * (1 - twk * 0.4 * (1 - tw)) * (p.seeded ? 1.3 : 1) * depthBoost * loose, 0, 1);
        const r = p.r * size * (p.seeded ? 1.15 : 1) * depthBoost;
        ctx.fillStyle = rgba(p.seeded ? C.a1 : cStar, a);
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fill();
        if (r > 1.5 && a > 0.4) {
          ctx.fillStyle = rgba(cGlow, a * 0.13);
          ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.4, 0, 6.2832); ctx.fill();
        }
      }

      /* nodos sembrados: anillo de nodo + sinapsis a los vecinos */
      const fade = this.opts.seedsFade !== false && this.opts.seedsFade !== 'false';
      for (let i = this.seeds.length - 1; i >= 0; i--) {
        const sd = this.seeds[i];
        let life = 1;
        if (fade && sd.born) {
          life = 1 - (ts - sd.born) / 3200;
          if (life <= 0) {
            const pi = this.particles.indexOf(sd);
            if (pi >= 0) this.particles.splice(pi, 1);
            this.seeds.splice(i, 1);
            continue;
          }
        }
        const a = clamp(0.5 * inten * 2 * life, 0, 0.95);
        ctx.strokeStyle = rgba(C.a1, a * 0.55); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(sd.x, sd.y, 6 + Math.sin(ts * 0.003 + sd.ph) * 1.2, 0, 6.2832); ctx.stroke();
        let found = 0;
        for (let j = 0; j < P.length && found < 3; j++) {
          const q = P[j];
          if (q === sd) continue;
          const d = Math.hypot(q.x - sd.x, q.y - sd.y);
          if (d > 150) continue;
          ctx.strokeStyle = rgba(cGlow, a * 0.30 * (1 - d / 150));
          ctx.beginPath(); ctx.moveTo(sd.x, sd.y); ctx.lineTo(q.x, q.y); ctx.stroke();
          found++;
        }
      }

      /* constelaciones reales + nombre al pasar el mouse */
      if (consA > 0.02 && this.cons) {
        const a = consA * inten;
        this.hoverCons = -1;
        for (let ci = 0; ci < this.cons.length; ci++) {
          const c = this.cons[ci];
          if (this.mx > c.ox - 14 && this.mx < c.ox + c.bw + 14 && this.my > c.oy - 14 && this.my < c.oy + c.bh + 14) this.hoverCons = ci;
        }
        for (let ci = 0; ci < this.cons.length; ci++) {
          const c = this.cons[ci];
          if (!this.reduced) {
            c.ox += c.vx * k; c.oy += c.vy * k;
            if (c.ox > w + 40) c.ox = -c.bw - 40; if (c.ox + c.bw < -40) c.ox = w + 40;
            if (c.oy > h + 40) c.oy = -c.bh - 40; if (c.oy + c.bh < -40) c.oy = h + 40;
          }
          const breathe = this.reduced ? 1 : 1 + Math.sin(ts * 0.00035 + ci * 1.7) * 0.035;
          for (let pi = 0; pi < c.base.length; pi++) {
            const b = c.base[pi], p = c.pts[pi];
            p.x = c.ox + (b.nx - 0.5) * c.bw * breathe + c.bw * 0.5;
            p.y = c.oy + (b.ny - 0.5) * c.bh * breathe + c.bh * 0.5;
            p.r = b.r; p.ph = b.ph;
          }
          const hov = this.hoverCons === ci;
          const boost = hov ? 2.4 : 1;
          const bob = 0;
          /* señales que viajan por los enlaces — lectura de red neuronal */
          if (!this.reduced && c.sig.length < 3 && Math.random() < 0.012 * k * (hov ? 3 : 1)) {
            c.sig.push({ e: Math.floor(Math.random() * c.e.length), p: 0, sp: 0.006 + Math.random() * 0.008 });
          }
          for (let si = c.sig.length - 1; si >= 0; si--) {
            const sg = c.sig[si];
            sg.p += sg.sp * k;
            if (sg.p > 1) { c.sig.splice(si, 1); continue; }
            const ed = c.e[sg.e];
            const p1 = c.pts[ed[0]], p2 = c.pts[ed[1]];
            const sxp = lerp(p1.x, p2.x, sg.p), syp = lerp(p1.y, p2.y, sg.p);
            const sa = clamp(a * 2.2 * Math.sin(sg.p * Math.PI), 0, 1);
            ctx.fillStyle = rgba(C.a1, sa);
            ctx.beginPath(); ctx.arc(sxp, syp, 1.9, 0, 6.2832); ctx.fill();
            ctx.fillStyle = rgba(cGlow, sa * 0.22);
            ctx.beginPath(); ctx.arc(sxp, syp, 7, 0, 6.2832); ctx.fill();
          }
          ctx.lineWidth = hov ? 1.4 : 1;
          ctx.strokeStyle = rgba(hov ? C.a1 : cLine, clamp(a * 0.55 * boost, 0, 0.95));
          for (let ei = 0; ei < c.e.length; ei++) {
            const p1 = c.pts[c.e[ei][0]], p2 = c.pts[c.e[ei][1]];
            ctx.beginPath(); ctx.moveTo(p1.x, p1.y + bob); ctx.lineTo(p2.x, p2.y + bob); ctx.stroke();
          }
          for (let pi = 0; pi < c.pts.length; pi++) {
            const p = c.pts[pi];
            const tw = this.reduced ? 1 : 0.7 + 0.3 * Math.sin(ts * 0.0019 + p.ph);
            const al = clamp(a * (0.75 + 0.5 * boost) * tw, 0, 1);
            ctx.fillStyle = rgba(hov ? C.a1 : cStar, al);
            ctx.beginPath(); ctx.arc(p.x, p.y + bob, p.r * (hov ? 1.9 : 1.4), 0, 6.2832); ctx.fill();
            ctx.fillStyle = rgba(cGlow, al * (hov ? 0.3 : 0.14));
            ctx.beginPath(); ctx.arc(p.x, p.y + bob, p.r * (hov ? 9 : 6), 0, 6.2832); ctx.fill();
          }
          if (hov) {
            const label = c.name;
            ctx.font = '600 12px "JetBrains Mono", ui-monospace, monospace';
            const tw2 = ctx.measureText(label).width;
            const lx = clamp(c.ox, 8, w - tw2 - 30), ly = clamp(c.oy - 16, 22, h - 10);
            ctx.fillStyle = rgba(C.bg, 0.82);
            ctx.fillRect(lx - 8, ly - 15, tw2 + 26, 22);
            ctx.strokeStyle = rgba(C.accent, 0.55); ctx.lineWidth = 1;
            ctx.strokeRect(lx - 8, ly - 15, tw2 + 26, 22);
            ctx.fillStyle = rgba(C.a1, 0.96);
            ctx.fillText(label, lx, ly);
            ctx.fillStyle = rgba(C.accent, 0.9);
            ctx.beginPath(); ctx.arc(lx + tw2 + 10, ly - 4, 2.4, 0, 6.2832); ctx.fill();
          }
        }
      }

      /* estrellas fugaces (solo en el espacio profundo) */
      if (!this.reduced && W[0] > 0.3 && Math.random() < 0.007 * k * W[0]) {
        const fromLeft = Math.random() < 0.6;
        this.meteors.push({
          x: fromLeft ? Math.random() * w * 0.5 : w * (0.5 + Math.random() * 0.5),
          y: -20 + Math.random() * h * 0.45,
          vx: (fromLeft ? 1 : -1) * (5.5 + Math.random() * 4),
          vy: 2.4 + Math.random() * 2.2,
          len: 90 + Math.random() * 130, life: 1
        });
      }
      for (let i = this.meteors.length - 1; i >= 0; i--) {
        const m = this.meteors[i];
        m.x += m.vx * k; m.y += m.vy * k; m.life -= 0.010 * k;
        if (m.life <= 0 || m.y > h + 60 || m.x < -120 || m.x > w + 120) { this.meteors.splice(i, 1); continue; }
        const n = Math.hypot(m.vx, m.vy) || 1;
        const tx = m.x - (m.vx / n) * m.len, ty = m.y - (m.vy / n) * m.len;
        const g = ctx.createLinearGradient(m.x, m.y, tx, ty);
        const a = clamp(m.life, 0, 1) * (0.55 + inten * 0.45) * W[0];
        g.addColorStop(0, rgba(C.n1, a));
        g.addColorStop(0.35, rgba(cGlow, a * 0.45));
        g.addColorStop(1, rgba(cGlow, 0));
        ctx.strokeStyle = g; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.fillStyle = rgba(C.n1, a);
        ctx.beginPath(); ctx.arc(m.x, m.y, 1.6, 0, 6.2832); ctx.fill();
      }

      /* anillos del click */
      for (let r = 0; r < this.ripples.length; r++) {
        const rp = this.ripples[r], age = ts - rp.born;
        const rad = age * 0.52, a = Math.max(0, 1 - age / 1200) * 0.42 * inten;
        if (a <= 0) continue;
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = rgba(cGlow, a);
        ctx.beginPath(); ctx.arc(rp.x, rp.y, rad, 0, 6.2832); ctx.stroke();
        ctx.strokeStyle = rgba(cStar, a * 0.35);
        ctx.beginPath(); ctx.arc(rp.x, rp.y, rad * 0.62, 0, 6.2832); ctx.stroke();
      }

      /* atenuación local bajo el texto */
      for (let i = 0; i < this.dimRects.length; i++) {
        const r = this.dimRects[i];
        const g = ctx.createLinearGradient(r.x, r.y - 26, r.x, r.y + r.h + 26);
        g.addColorStop(0, rgba(C.bg, 0));
        g.addColorStop(0.22, rgba(C.bg, 0.66));
        g.addColorStop(0.78, rgba(C.bg, 0.66));
        g.addColorStop(1, rgba(C.bg, 0));
        ctx.fillStyle = g;
        ctx.fillRect(r.x - 20, r.y - 26, r.w + 40, r.h + 52);
      }

      if (this.flash > 0.01) {
        ctx.fillStyle = rgba(cGlow, this.flash * 0.10);
        ctx.fillRect(0, 0, w, h);
      }
    }

    stepLife() {
      const { cols, rows, life, lifeNext } = this;
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          n += life[((y + dy + rows) % rows) * cols + ((x + dx + cols) % cols)];
        }
        const i = y * cols + x;
        lifeNext[i] = life[i] ? (n === 2 || n === 3 ? 1 : 0) : (n === 3 ? 1 : 0);
      }
      this.life.set(lifeNext);
      if (Math.random() < 0.55) {
        const i = Math.floor(Math.random() * cols * rows);
        this.life[i] = 1;
        this.life[Math.min(cols * rows - 1, i + 1)] = 1;
        this.life[Math.min(cols * rows - 1, i + cols)] = 1;
      }
    }
  }

  function mountNocturneBG(host, opts) {
    const e = new Engine(host, opts);
    e.start();
    host.__bgEngine = e;
    window.__nocturneBG = e;
    return e;
  }
  window.mountNocturneBG = mountNocturneBG;
  window.NocturneBGEngine = Engine;

  if (window.React) {
    const React = window.React;
    window.NocturneBG = function NocturneBG(props) {
      const ref = React.useRef(null);
      const eng = React.useRef(null);
      React.useEffect(function () {
        eng.current = mountNocturneBG(ref.current, {
          intensity: props.intensity, mode: props.mode, sound: props.sound, ambient: props.ambient,
          seedsPerClick: props.seedsPerClick, seedsFade: props.seedsFade
        });
        return function () { eng.current && eng.current.stop(); };
      }, []);
      React.useEffect(function () {
        if (eng.current) eng.current.setParams({
          intensity: props.intensity, mode: props.mode, sound: props.sound, ambient: props.ambient,
          seedsPerClick: props.seedsPerClick, seedsFade: props.seedsFade
        });
      }, [props.intensity, props.mode, props.sound, props.ambient, props.seedsPerClick, props.seedsFade]);
      return React.createElement('div', {
        ref: ref,
        style: Object.assign({ position: 'fixed', inset: 0, overflow: 'hidden', zIndex: 0 }, props.style || {})
      });
    };
  }
})();
