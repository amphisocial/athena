/*
 * learn-viz.js — the live pictures on /learn: a handwritten equation over a
 * clean graph with big colour-coded sliders (blue, green, orange), or a
 * pendulum you can lengthen and put on another planet. Dependency-free canvas,
 * no eval: each family is defined in code.
 *
 *   window.LearnViz.mount(el, kind) -> { demo(), dispose() }
 *   kind: 'parabola' | 'line' | 'wave' | 'pendulum'
 */
(function () {
  'use strict';

  const COLORS = ['#2563eb', '#16a34a', '#f97316'];
  const num = (v) => { const r = Math.round(v * 10) / 10; return (Object.is(r, -0) ? 0 : r).toString().replace('-', '−'); };
  const term = (v, s) => (v === 0 ? '' : `${v < 0 ? ' − ' : ' + '}${num(Math.abs(v))}${s}`);

  const FAMILIES = {
    parabola: {
      eq: 'y = ax² + bx + c',
      params: [
        { key: 'a', label: 'a', min: -3, max: 3, step: 0.1, value: 1 },
        { key: 'b', label: 'b', min: -6, max: 6, step: 0.1, value: 0 },
        { key: 'c', label: 'c', min: -6, max: 6, step: 0.1, value: -2 }
      ],
      fn: (x, p) => p.a * x * x + p.b * x + p.c,
      live: (p) => `y = ${num(p.a)}x²${term(p.b, 'x')}${term(p.c, '')}`,
      note: (p) => (p.a > 0 ? 'opens up' : p.a < 0 ? 'flipped: opens down' : 'a = 0: just a line!')
    },
    line: {
      eq: 'y = mx + b',
      params: [
        { key: 'm', label: 'm', min: -4, max: 4, step: 0.1, value: 1 },
        { key: 'b', label: 'b', min: -6, max: 6, step: 0.1, value: 0 }
      ],
      fn: (x, p) => p.m * x + p.b,
      live: (p) => `y = ${num(p.m)}x${term(p.b, '')}`,
      note: (p) => (p.m > 0 ? 'goes up to the right' : p.m < 0 ? 'goes down to the right' : 'flat: slope 0')
    },
    wave: {
      eq: 'y = A·sin(Bx)',
      params: [
        { key: 'A', label: 'A', min: 0, max: 5, step: 0.1, value: 2 },
        { key: 'B', label: 'B', min: 0.2, max: 3, step: 0.1, value: 1 }
      ],
      fn: (x, p) => p.A * Math.sin(p.B * x),
      live: (p) => `y = ${num(p.A)}·sin(${num(p.B)}x)`,
      note: (p) => `height ${num(p.A)}, one wave every ${num(2 * Math.PI / p.B)} units`
    }
  };

  function sliderRow(def, color, onInput) {
    const row = document.createElement('label');
    row.className = 'vz-slider';
    row.style.setProperty('--c', color);
    row.innerHTML = `<span class="vz-key">${def.label}</span><input type="range" min="${def.min}" max="${def.max}" step="${def.step}" value="${def.value}" aria-label="${def.aria || def.label}"><span class="vz-val"></span>`;
    const input = row.querySelector('input');
    const val = row.querySelector('.vz-val');
    const paint = () => {
      const pct = ((input.value - def.min) / (def.max - def.min)) * 100;
      input.style.setProperty('--pct', `${pct}%`);
      val.textContent = num(parseFloat(input.value)) + (def.unit || '');
    };
    input.addEventListener('input', () => { paint(); onInput(parseFloat(input.value)); });
    paint();
    return { row, input, paint };
  }

  function setupCanvas(canvas, draw) {
    const ctx = canvas.getContext('2d');
    const size = { W: 1, H: 1 };
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      size.W = Math.max(1, Math.round(r.width)); size.H = Math.max(1, Math.round(r.height));
      canvas.width = size.W * dpr; canvas.height = size.H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    };
    const ro = 'ResizeObserver' in window ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(canvas); else window.addEventListener('resize', resize);
    requestAnimationFrame(resize);
    return { ctx, size, dispose: () => { if (ro) ro.disconnect(); else window.removeEventListener('resize', resize); } };
  }

  // ---- graphs ---------------------------------------------------------------
  function mountGraph(el, fam) {
    const p = {};
    fam.params.forEach((d) => { p[d.key] = d.value; });
    el.innerHTML = `<div class="vz-eq"><span class="vz-eq-hand">${fam.eq}</span><span class="vz-eq-live"></span></div><canvas class="vz-canvas"></canvas><div class="vz-note"></div><div class="vz-sliders"></div>`;
    const live = el.querySelector('.vz-eq-live');
    const note = el.querySelector('.vz-note');
    const canvas = el.querySelector('canvas');
    const V = { xMin: -6, xMax: 6, yMin: -6, yMax: 6 };
    let c;
    const draw = () => {
      if (!c) return;
      const { ctx, size: { W, H } } = c;
      const sx = (x) => ((x - V.xMin) / (V.xMax - V.xMin)) * W;
      const sy = (y) => H - ((y - V.yMin) / (V.yMax - V.yMin)) * H;
      ctx.clearRect(0, 0, W, H);
      // light grid
      ctx.strokeStyle = '#eef1f6'; ctx.lineWidth = 1;
      for (let i = Math.ceil(V.xMin); i <= V.xMax; i++) { ctx.beginPath(); ctx.moveTo(sx(i), 0); ctx.lineTo(sx(i), H); ctx.stroke(); }
      for (let j = Math.ceil(V.yMin); j <= V.yMax; j++) { ctx.beginPath(); ctx.moveTo(0, sy(j)); ctx.lineTo(W, sy(j)); ctx.stroke(); }
      // axes with arrows, like a hand-drawn board
      ctx.strokeStyle = '#1f2937'; ctx.fillStyle = '#1f2937'; ctx.lineWidth = 1.6;
      const ax = (x1, y1, x2, y2) => {
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        const a = Math.atan2(y2 - y1, x2 - x1);
        ctx.beginPath(); ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - 9 * Math.cos(a - 0.4), y2 - 9 * Math.sin(a - 0.4));
        ctx.lineTo(x2 - 9 * Math.cos(a + 0.4), y2 - 9 * Math.sin(a + 0.4));
        ctx.closePath(); ctx.fill();
      };
      ax(4, sy(0), W - 4, sy(0)); ax(sx(0), H - 4, sx(0), 4);
      ctx.font = '600 16px Caveat, "Chalkboard SE", cursive';
      ctx.fillText('x', W - 14, sy(0) - 8); ctx.fillText('y', sx(0) + 8, 16);
      for (let i = Math.ceil(V.xMin) + 1; i < V.xMax; i++) {
        if (!i) continue;
        ctx.beginPath(); ctx.moveTo(sx(i), sy(0) - 3); ctx.lineTo(sx(i), sy(0) + 3); ctx.stroke();
      }
      // the curve
      ctx.strokeStyle = COLORS[0]; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      let pen = false;
      for (let px = 0; px <= W; px += 2) {
        const x = V.xMin + (px / W) * (V.xMax - V.xMin);
        const y = fam.fn(x, p);
        const py = sy(y);
        if (!Number.isFinite(py) || py < -H || py > 2 * H) { pen = false; continue; }
        if (!pen) { ctx.moveTo(px, py); pen = true; } else ctx.lineTo(px, py);
      }
      ctx.stroke();
      live.textContent = fam.live(p);
      note.textContent = fam.note(p);
    };
    c = setupCanvas(canvas, draw);
    const sliders = fam.params.map((d, i) => sliderRow(d, COLORS[i], (v) => { p[d.key] = v; draw(); }));
    const holder = el.querySelector('.vz-sliders');
    sliders.forEach((s) => holder.appendChild(s.row));

    let anim = null;
    // A short self-playing sweep of the first slider ("the number is the shape").
    function demo() {
      cancelAnimationFrame(anim);
      const d = fam.params[0];
      const s = sliders[0];
      const start = p[d.key];
      const lo = d.min < 0 ? -Math.abs(d.value || 1) : d.min + (d.max - d.min) * 0.2;
      const path = [start, lo, d.value];
      const t0 = performance.now();
      const dur = 2600;
      const step = (now) => {
        const t = Math.min(1, (now - t0) / dur);
        const seg = t < 0.5 ? 0 : 1;
        const local = t < 0.5 ? t / 0.5 : (t - 0.5) / 0.5;
        const e = local < 0.5 ? 2 * local * local : 1 - Math.pow(-2 * local + 2, 2) / 2;
        const v = path[seg] + (path[seg + 1] - path[seg]) * e;
        p[d.key] = Math.round(v / d.step) * d.step;
        s.input.value = p[d.key]; s.paint(); draw();
        s.row.classList.add('is-demo');
        if (t < 1) anim = requestAnimationFrame(step); else s.row.classList.remove('is-demo');
      };
      anim = requestAnimationFrame(step);
    }
    return { demo, dispose: () => { cancelAnimationFrame(anim); c.dispose(); } };
  }

  // ---- pendulum -------------------------------------------------------------
  function mountPendulum(el) {
    const p = { L: 1.5, g: 9.8 };
    el.innerHTML = `<div class="vz-eq"><span class="vz-eq-hand">T = 2π√(L/g)</span><span class="vz-eq-live"></span></div><canvas class="vz-canvas"></canvas><div class="vz-note"></div><div class="vz-sliders"></div>`;
    const live = el.querySelector('.vz-eq-live');
    const note = el.querySelector('.vz-note');
    const canvas = el.querySelector('canvas');
    const planets = [[1.6, 'the Moon'], [3.7, 'Mars'], [9.8, 'Earth'], [24.8, 'Jupiter']];
    const where = (g) => planets.reduce((b, x) => (Math.abs(x[0] - g) < Math.abs(b[0] - g) ? x : b))[1];
    let c; let raf = null; const t0 = performance.now();
    const draw = () => {
      if (!c) return;
      const { ctx, size: { W, H } } = c;
      const T = 2 * Math.PI * Math.sqrt(p.L / p.g);
      const t = (performance.now() - t0) / 1000;
      const theta = 0.5 * Math.cos((2 * Math.PI * t) / T);
      const px = W / 2; const py = 18;
      const len = (Math.min(H - 60, W * 0.9) * p.L) / 2.6;
      const bx = px + len * Math.sin(theta); const by = py + len * Math.cos(theta);
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = '#1f2937'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(px - 50, py); ctx.lineTo(px + 50, py); ctx.stroke();
      ctx.setLineDash([4, 6]); ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(px, py, len, Math.PI / 2 - 0.5, Math.PI / 2 + 0.5); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = '#334155'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(bx, by); ctx.stroke();
      const r = 16;
      const grad = ctx.createRadialGradient(bx - 5, by - 6, 2, bx, by, r);
      grad.addColorStop(0, '#93b4ff'); grad.addColorStop(1, COLORS[0]);
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill();
      live.textContent = `one swing: ${num(T)} s`;
      note.textContent = `gravity like ${where(p.g)}`;
      raf = requestAnimationFrame(draw);
    };
    c = setupCanvas(canvas, () => {});
    raf = requestAnimationFrame(draw);
    const defs = [
      { key: 'L', label: 'Length', aria: 'String length in metres', min: 0.3, max: 2.5, step: 0.1, value: p.L, unit: ' m' },
      { key: 'g', label: 'Gravity', aria: 'Gravity in metres per second squared', min: 1.6, max: 24.8, step: 0.1, value: p.g }
    ];
    const sliders = defs.map((d, i) => sliderRow(d, COLORS[i], (v) => { p[d.key] = v; }));
    const holder = el.querySelector('.vz-sliders');
    sliders.forEach((s) => { s.row.classList.add('vz-slider-wide'); holder.appendChild(s.row); });
    function demo() {
      const s = sliders[0];
      s.row.classList.add('is-demo');
      setTimeout(() => s.row.classList.remove('is-demo'), 2200);
    }
    return { demo, dispose: () => { cancelAnimationFrame(raf); c.dispose(); } };
  }

  function mount(el, kind) {
    if (kind === 'pendulum') return mountPendulum(el);
    const fam = FAMILIES[kind];
    if (!fam) { el.innerHTML = ''; return { demo() {}, dispose() {} }; }
    return mountGraph(el, fam);
  }

  window.LearnViz = { mount, kinds: ['parabola', 'line', 'wave', 'pendulum'] };
})();
