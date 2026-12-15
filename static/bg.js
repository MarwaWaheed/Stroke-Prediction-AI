/* Animated page background: a slow neural network drawn on one fixed canvas
   behind everything. Neurons drift, nearby ones link up, and now and then a
   signal runs along a link. Off when the visitor prefers reduced motion. */
(function () {
  "use strict";
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const canvas = document.createElement("canvas");
  canvas.className = "bg-canvas";
  canvas.setAttribute("aria-hidden", "true");
  document.body.prepend(canvas);
  const ctx = canvas.getContext("2d");

  const CYAN = [24, 196, 214], RED = [255, 46, 72];
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const LINK = 170;
  let W = 0, H = 0, small = false, nodes = [], pulses = [];

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight; small = W < 700;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = small ? 38 : Math.round(Math.min(90, (W * H) / 16000));
    nodes = Array.from({ length: n }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.18, vy: (Math.random() - 0.5) * 0.18,
      r: 1 + Math.random() * 1.6,
    }));
    pulses = [];
  }

  function draw(dt) {
    ctx.clearRect(0, 0, W, H);
    for (const p of nodes) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.x < -20) p.x = W + 20; if (p.x > W + 20) p.x = -20;
      if (p.y < -20) p.y = H + 20; if (p.y > H + 20) p.y = -20;
    }
    const links = [];
    ctx.lineWidth = 1;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < LINK) {
          links.push([a, b]);
          ctx.strokeStyle = rgba(CYAN, 0.12 * (1 - d / LINK));
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
    }
    ctx.fillStyle = rgba(CYAN, 0.45);
    for (const p of nodes) { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); }

    // a signal fires along a random link now and then; one in four is red
    if (links.length && pulses.length < (small ? 4 : 9) && Math.random() < 0.06) {
      const [a, b] = links[(Math.random() * links.length) | 0];
      pulses.push({ a, b, t: 0, red: Math.random() < 0.25 });
    }
    pulses = pulses.filter((s) => (s.t += 0.012 * dt) < 1);
    for (const s of pulses) {
      const x = s.a.x + (s.b.x - s.a.x) * s.t, y = s.a.y + (s.b.y - s.a.y) * s.t;
      const c = s.red ? RED : CYAN;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 10);
      g.addColorStop(0, rgba(c, 0.9)); g.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 10, 0, 7); ctx.fill();
    }
  }

  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) { last = 0; return; }
    const dt = last ? Math.min(3, (now - last) / 16.67) : 1;
    last = now;
    draw(dt);
  }

  addEventListener("resize", resize);
  resize();
  requestAnimationFrame(frame);
})();
