/*
 * BrainField: a dependency-free 3D point-cloud brain drawn on one fixed,
 * full-viewport canvas. Where it is drawn (centre, size, clip rectangle) comes
 * from a layout() callback every frame, so the same brain can fly from the hero
 * into the result panel as the page scrolls.
 *
 * Colour follows a CT-perfusion scale (blue = normal flow, red = deficit).
 *  - drag to rotate (mouse/pen), hover to probe the area under the cursor
 *  - an MRI-like scan plane sweeps through the volume; scan() runs a fast pass
 *  - setRisk(0..1) grows a red territory in the left MCA region
 */
(function () {
  const STOPS = [
    [0.0, [40, 78, 255]],
    [0.28, [24, 196, 214]],
    [0.52, [150, 236, 90]],
    [0.74, [255, 186, 40]],
    [1.0, [255, 46, 72]],
  ];
  const LUT = (() => {
    const out = [];
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      let k = 0;
      while (k < STOPS.length - 2 && t > STOPS[k + 1][0]) k++;
      const [t0, c0] = STOPS[k], [t1, c1] = STOPS[k + 1];
      const f = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
      out.push(`rgb(${c0.map((c, j) => Math.round(c + (c1[j] - c) * f)).join(",")})`);
    }
    return out;
  })();

  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const smooth = (e0, e1, x) => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const INTERACTIVE = "a,button,input,select,textarea,label,summary,dialog";

  class BrainField {
    constructor(canvas, layout, opts = {}) {
      this.c = canvas;
      this.ctx = canvas.getContext("2d");
      this.layout = layout;
      this.o = Object.assign({ count: 4600, spin: 0.0022, probe: 100, seed: 11, base: 0.17 }, opts);
      this.rotY = 0.9; this.rotX = -0.18; this.tiltX = -0.18;
      this.vel = 0; this.drag = null;
      this.risk = 0; this.riskT = 0;
      this.scanAt = -1;
      this.mouse = { x: -1e4, y: -1e4 };
      this.t0 = performance.now();
      this.build();
      this.bind();
      this.resize();
      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
    }

    build() {
      const R = rng(this.o.seed), N = this.o.count, P = [];
      const gyri = (x, y, z) =>
        Math.sin(x * 10 + Math.sin(y * 6) * 2) * Math.cos(y * 9 + z * 7) * 0.55 +
        Math.sin(z * 12 + x * 4) * Math.cos(x * 8 - y * 5) * 0.45;
      for (let i = 0; i < N; i++) {
        const part = R();
        const u = R() * 2 - 1, th = R() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        const dx = s * Math.cos(th), dy = u, dz = s * Math.sin(th);
        let x, y, z;
        if (part < 0.82) {
          // cerebrum: ellipsoid, narrower frontal pole, fissure, temporal lobes hanging low
          const g = 1 + 0.05 * gyri(dx, dy, dz);
          x = dx * 0.74 * g; y = dy * 0.62 * g + 0.1; z = dz * 1.0 * g;
          x *= 1 - 0.14 * Math.max(0, z);
          const ax = Math.abs(x);
          if (ax < 0.09) x = Math.sign(x || 1) * (0.05 + ax * 0.55);
          const floor = -0.14 - 0.3 * smooth(0.22, 0.55, Math.abs(x)) * smooth(-0.45, -0.05, z) * smooth(0.7, 0.35, z);
          if (y < floor) y = floor + (y - floor) * 0.25;
        } else if (part < 0.95) {
          // cerebellum tucked under the occipital lobe, with folia
          x = dx * 0.44; z = dz * 0.28 - 0.56;
          y = dy * 0.2 - 0.36 + Math.sin(dy * 22) * 0.012;
        } else {
          // brainstem, tapering downward
          const hh = R(), rad = 0.1 - hh * 0.03;
          x = Math.cos(th) * rad; z = Math.sin(th) * rad - 0.2;
          y = -0.15 - hh * 0.6;
        }
        P.push({
          x, y, z,
          sx: (R() - 0.5) * 6, sy: (R() - 0.5) * 6, sz: (R() - 0.5) * 6,
          d: R() * 0.55, j: this.o.base + R() * 0.2, s: 0.7 + R() * 0.8, h: 0,
        });
      }
      this.P = P;
    }

    inRegion(x, y) {
      const r = this.L && this.L.region;
      return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    }

    bind() {
      addEventListener("pointermove", (e) => {
        this.mouse.x = e.clientX * this.dpr;
        this.mouse.y = e.clientY * this.dpr;
        if (this.L) this.tiltX = -0.18 + Math.max(-0.5, Math.min(0.5, (e.clientY - this.L.cy) / (this.L.size * 2.5))) * 0.9;
        if (this.drag !== null) {
          this.vel = (e.clientX - this.drag) * 0.006;
          this.rotY += this.vel;
          this.drag = e.clientX;
        }
      }, { passive: true });
      addEventListener("pointerdown", (e) => {
        if (e.pointerType === "touch" || e.button !== 0) return;
        if (!this.inRegion(e.clientX, e.clientY) || e.target.closest(INTERACTIVE)) return;
        this.drag = e.clientX;
        document.body.classList.add("brain-grabbing");
        e.preventDefault();
      });
      const up = () => { this.drag = null; document.body.classList.remove("brain-grabbing"); };
      addEventListener("pointerup", up);
      addEventListener("pointercancel", up);
      document.addEventListener("pointerleave", () => { this.mouse.x = this.mouse.y = -1e4; });
      addEventListener("resize", () => this.resize());
    }

    resize() {
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.w = this.c.width = Math.max(1, innerWidth * this.dpr);
      this.h = this.c.height = Math.max(1, innerHeight * this.dpr);
    }

    setRisk(v) { this.riskT = Math.min(1, Math.max(0, v)); }

    /* fast scan pass; resolves when it finishes */
    scan(ms = 950) {
      this.scanAt = performance.now();
      this.scanDur = ms;
      return new Promise((res) => setTimeout(res, reduced ? 0 : ms));
    }

    loop(now) {
      requestAnimationFrame(this.loop);
      if (document.hidden) { this.last = 0; return; }
      // adaptive quality: thin the cloud if frames are consistently slow
      if (this.last) {
        const dt = now - this.last;
        if (dt < 250) this.avg = (this.avg || 16) * 0.95 + dt * 0.05;
        if (this.avg > 34 && this.P.length > 1200 && now - (this.cut || 0) > 2000) {
          this.P = this.P.filter((_, i) => i % 3 !== 0);
          this.cut = now; this.avg = 16;
        }
      }
      this.last = now;
      if (this.drag === null) {
        this.vel *= 0.95;
        this.rotY += this.vel + (reduced ? 0 : this.o.spin);
      }
      this.rotX += (this.tiltX - this.rotX) * 0.06;
      this.risk += (this.riskT - this.risk) * 0.035;
      this.L = this.layout();
      this.draw((now - this.t0) / 1000, now);
    }

    draw(t, now) {
      const { ctx, w, h, P, o, L, dpr } = this;
      ctx.clearRect(0, 0, w, h);
      if (!L || L.alpha <= 0.01) return;
      const clip = L.clip;
      if (clip && (clip.y + clip.h < 0 || clip.y > innerHeight || clip.w < 2 || clip.h < 2)) return;

      ctx.save();
      if (clip) {
        ctx.beginPath();
        const r = (clip.r || 0) * dpr;
        if (ctx.roundRect) ctx.roundRect(clip.x * dpr, clip.y * dpr, clip.w * dpr, clip.h * dpr, r);
        else ctx.rect(clip.x * dpr, clip.y * dpr, clip.w * dpr, clip.h * dpr);
        ctx.clip();
      }
      ctx.globalCompositeOperation = "lighter";
      const cx = L.cx * dpr, cy = L.cy * dpr, S = L.size * dpr, D = 3.4;
      const cyR = Math.cos(this.rotY), syR = Math.sin(this.rotY);
      const cxR = Math.cos(this.rotX), sxR = Math.sin(this.rotX);
      const asm = !reduced ? Math.min(1, t / 2.4) : 1;

      // ambient scan plane, plus a fast top-to-bottom pass while analysing
      let scanY = Math.sin(t * 0.7) * 0.85, scanAmp = 0.55, scanW = 14;
      if (this.scanAt > 0) {
        const k = (now - this.scanAt) / this.scanDur;
        if (k < 1) { scanY = 0.85 - k * 1.85; scanAmp = 1.3; scanW = 9; }
        else this.scanAt = -1;
      }
      const pr = o.probe * dpr * Math.max(0.6, L.size / 360), mx = this.mouse.x, my = this.mouse.y;
      const risk = this.risk, rr = 0.18 + 0.85 * risk;
      const dot = 2.1 * dpr * Math.max(0.55, Math.min(1.25, L.size / 360));
      const fade = L.alpha * (0.4 + 0.6 * asm);

      for (let i = 0; i < P.length; i++) {
        const p = P[i];
        let x = p.x, y = p.y, z = p.z;
        if (asm < 1) {
          const k = smooth(0, 1, (asm - p.d * 0.6) / 0.45);
          x = p.sx + (x - p.sx) * k; y = p.sy + (y - p.sy) * k; z = p.sz + (z - p.sz) * k;
        }
        const x1 = x * cyR + z * syR, z1 = -x * syR + z * cyR;
        const y1 = y * cxR - z1 * sxR, z2 = y * sxR + z1 * cxR;
        const f = D / (D - z2);
        const px = cx + x1 * S * f, py = cy - y1 * S * f;

        let target = p.j;
        if (risk > 0.002) {
          const ddx = p.x + 0.5, ddy = p.y - 0.12, ddz = p.z - 0.05;
          const dist = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
          target += smooth(rr, rr * 0.25, dist) * (0.35 + 0.65 * risk) + risk * 0.18;
        }
        const mdx = px - mx, mdy = py - my, md = Math.sqrt(mdx * mdx + mdy * mdy);
        if (md < pr && z2 > -0.2) {
          const k = 1 - md / pr;
          target += k * k * 0.95;
        }
        p.h += (Math.min(1, target) - p.h) * 0.09;

        const depth = (z2 + 1.1) / 2.2;
        const scan = Math.max(0, 1 - Math.abs(p.y - scanY) * scanW) * scanAmp;
        ctx.globalAlpha = Math.min(1, 0.22 + depth * 0.78 + scan) * fade;
        ctx.fillStyle = LUT[Math.min(255, Math.max(0, (p.h * 255) | 0))];
        const sz = dot * p.s * f * f * (1 + scan * 0.8);
        ctx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
      }
      ctx.restore();
    }
  }

  window.BrainField = BrainField;
})();
