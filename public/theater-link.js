/* theater-link.js: a "3D mode" button on Boardsy's pages.
 *
 * It opens the 3D theater (/theater), where Athena explains on a big stage.
 * When the page is on a topic (?t=ID, or the first of several on /practice),
 * the theater opens on that topic; otherwise it opens its topic picker.
 * A page can put its own [data-theater-link] element where it wants the
 * button; otherwise a small button floats at the bottom left.
 */
(function () {
  'use strict';
  function target() {
    const q = new URLSearchParams(location.search);
    const t = String(q.get('t') || '').split(',')[0].trim();
    return t ? `/theater?t=${encodeURIComponent(t)}` : '/theater';
  }

  function wire(a) {
    a.href = target();
    // Pages like /learn change topic without reloading, so look again on click.
    a.addEventListener('click', () => { a.href = target(); });
    a.addEventListener('focus', () => { a.href = target(); });
    a.addEventListener('pointerenter', () => { a.href = target(); });
  }

  function init() {
    const own = document.querySelectorAll('[data-theater-link]');
    if (own.length) { Array.prototype.forEach.call(own, wire); return; }
    const css = document.createElement('style');
    css.textContent = [
      '.bx-3d{position:fixed;left:14px;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);z-index:40;display:inline-flex;align-items:center;gap:6px;',
      'background:#7c3aed;color:#fff;border-radius:999px;padding:10px 14px;font:700 14px/1 Inter,system-ui,sans-serif;text-decoration:none;',
      'box-shadow:0 6px 18px rgba(76,29,149,.35)}',
      '.bx-3d:hover{background:#6d28d9}',
      'body:has(#multiView:not([hidden])) .bx-3d,body:has(dialog[open]) .bx-3d{display:none}',
      '@media print{.bx-3d{display:none}}'
    ].join('');
    document.head.appendChild(css);
    const a = document.createElement('a');
    a.className = 'bx-3d';
    a.setAttribute('aria-label', '3D mode: watch Athena explain in a theater');
    a.innerHTML = '<span aria-hidden="true">🎭</span> 3D mode';
    wire(a);
    document.body.appendChild(a);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
