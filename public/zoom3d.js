// Zoom for the 3D pages: pinch with two fingers, the mouse wheel or a trackpad,
// and the + and − buttons. Each page decides what a zoom does (move the camera in,
// or narrow the lens); this file only turns gestures into a zoom factor.
// Usage: const z = BoardsyZoom.attach(canvas, (factor) => { ... });
//   factor > 1 means "closer". z.pinching is true while two fingers are down.
(function () {
  function attach(el, onZoom, opts) {
    const o = opts || {};
    const pts = new Map();
    let base = 0;
    const api = { pinching: false };
    const gap = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };

    el.addEventListener('pointerdown', (e) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) { base = gap(); api.pinching = true; if (o.onPinchStart) o.onPinchStart(); }
    });
    el.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2 && base) {
        const d = gap(); const f = d / base;
        if (Math.abs(f - 1) > 0.004) { onZoom(f); base = d; }
      }
    });
    const lift = (e) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) { base = 0; if (api.pinching) setTimeout(() => { api.pinching = pts.size >= 2; }, 0); }
    };
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => el.addEventListener(ev, lift));

    // Mouse wheel and trackpad (a trackpad pinch arrives as a wheel with ctrlKey).
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      onZoom(Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)));
    }, { passive: false });
    // Safari's own pinch events: keep the page from zooming instead of the scene.
    ['gesturestart', 'gesturechange'].forEach((ev) => el.addEventListener(ev, (e) => e.preventDefault()));

    api.buttons = (inBtn, outBtn) => {
      const hold = (btn, f) => {
        if (!btn) return;
        let timer = null;
        const stop = () => { clearInterval(timer); timer = null; };
        btn.addEventListener('pointerdown', (e) => { e.preventDefault(); onZoom(f); stop(); timer = setInterval(() => onZoom(Math.pow(f, 0.35)), 60); });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => btn.addEventListener(ev, stop));
        btn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onZoom(f); } });
      };
      hold(inBtn, 1.25); hold(outBtn, 0.8);
    };
    return api;
  }
  window.BoardsyZoom = { attach };
}());
