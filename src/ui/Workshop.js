import * as THREE from 'three';

/**
 * Workshop screens (Part 22): the garage at the carriage and engine works, the gunsmith's workbench and the
 * homestead plans all use one layout: a parchment panel docked to the right (to the bottom on a phone) so the thing
 * being worked on stays in view, option chips grouped by slot, stat bars that show what a change does, a cost line
 * and the buttons. While one is open the camera orbits the work (a turntable for a gun on the counter).
 *
 * workshopPanel(ui, title, sub) → { root, body, render(fn) } · chipRow(ui, label, options, current, onPick) ·
 * statBars(rows) · orbitCamera(game, opts) → { turn(d), zoom(f), stop() }
 */
const STYLE = `
.sd-screen.sd-work-screen{justify-content:flex-end;align-items:center;background:linear-gradient(90deg,rgba(29,22,16,0) 30%,rgba(29,22,16,.55) 100%)}
.sd-work{width:min(430px,94vw);max-height:92vh;display:flex;flex-direction:column;gap:6px;overflow:hidden}
.sd-work-body{overflow:auto;padding-right:6px;display:flex;flex-direction:column;gap:4px}
.sd-work-slot{margin:6px 0 0}
.sd-work-slot>b{font:15px var(--font-display);color:var(--rust);display:block;margin-bottom:3px}
.sd-chips{display:flex;flex-wrap:wrap;gap:5px}
.sd-chip{flex:0 0 auto;width:auto;min-height:36px;padding:4px 9px;border:1px solid rgba(43,29,18,.35);border-radius:4px;background:rgba(255,250,238,.35);font:13px var(--font-body,Georgia,serif);display:inline-flex;align-items:center;gap:6px;cursor:pointer;color:inherit}
.sd-chip small{opacity:.7}
.sd-chip.on{background:var(--rust);color:#f4ead6;border-color:var(--rust)}
.sd-chip.fitted:not(.on){box-shadow:inset 0 0 0 2px rgba(138,59,30,.45)}
.sd-chip:disabled{opacity:.4;cursor:default}
.sd-chip i{display:inline-block;width:16px;height:16px;border-radius:3px;border:1px solid rgba(43,29,18,.5)}
.sd-stats{display:grid;grid-template-columns:88px 1fr 46px;gap:3px 8px;align-items:center;font-size:13px;margin:4px 0}
.sd-stat-bar{position:relative;height:9px;background:rgba(43,29,18,.15);border-radius:5px;overflow:hidden}
.sd-stat-bar span{position:absolute;left:0;top:0;bottom:0;background:rgba(62,48,38,.75);border-radius:5px}
.sd-stat-bar em{position:absolute;top:0;bottom:0;background:#5a8a4a;border-radius:5px}
.sd-stat-bar em.worse{background:#a8432a}
.sd-stats .up{color:#3e6e30}.sd-stats .down{color:#963820}
.sd-work-cost{display:flex;justify-content:space-between;align-items:baseline;font:17px var(--font-display);border-top:1px solid rgba(43,29,18,.25);padding-top:6px}
.sd-work-cost small{font:13px var(--font-body,Georgia,serif);font-style:italic;color:var(--ink-soft)}
.sd-work-foot{display:flex;flex-wrap:wrap;gap:6px}
.sd-work-foot .sd-button{flex:1 1 auto;width:auto;min-width:96px}
.sd-work-note{font-style:italic;color:var(--ink-soft);font-size:13px;margin:2px 0}
.sd-work input[type=text]{font:15px var(--font-body,Georgia,serif);padding:6px 8px;border:1px solid rgba(43,29,18,.35);border-radius:4px;background:rgba(255,250,238,.6);width:100%;box-sizing:border-box}
.sd-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:6px}
.sd-card{border:1px solid rgba(43,29,18,.3);border-radius:5px;padding:6px 8px;background:rgba(255,250,238,.3);cursor:pointer;text-align:left;font:13px var(--font-body,Georgia,serif);color:inherit;width:auto;min-height:0}
.sd-card b{font:15px var(--font-display);display:block}
.sd-card.on{background:rgba(138,59,30,.16);border-color:var(--rust)}
.sd-card:disabled{opacity:.45}
.sd-progress{height:12px;border-radius:6px;background:rgba(43,29,18,.15);overflow:hidden}
.sd-progress span{display:block;height:100%;background:var(--rust)}
@media (max-width:640px){.sd-screen.sd-work-screen{justify-content:center;align-items:flex-end;background:linear-gradient(180deg,rgba(29,22,16,0) 30%,rgba(29,22,16,.55))}.sd-work{width:100%;max-height:58vh}}
`;
let _css = false;
function injectCss() {
  if (_css || typeof document === 'undefined') return;
  _css = true;
  const s = document.createElement('style'); s.id = 'sd-workshop-css'; s.textContent = STYLE; document.head.append(s);
}
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
export { el };

/**
 * A docked panel. `render(fn)` empties the body and calls fn(body) again (after a choice), keeping focus on the
 * control with the same data-key so a gamepad doesn't lose its place.
 */
export function workshopPanel(ui, title, sub = '') {
  injectCss();
  const root = el('div', 'sd-panel sd-work'), head = el('div', 'sd-shop-head');
  const h = el('h2', 'sd-title', title), s = el('small', null, sub);
  head.append(h, s);
  const body = el('div', 'sd-work-body');
  root.append(head, body);
  let last = null;
  const api = {
    root, body, head,
    setTitle(t, st) { h.textContent = t; if (st != null) s.textContent = st; },
    render(fn = last) {
      last = fn;
      const key = document.activeElement?.dataset?.key, scroll = body.scrollTop;
      body.replaceChildren(); fn?.(body);
      body.scrollTop = scroll;
      const again = key && body.querySelector(`[data-key="${globalThis.CSS?.escape ? globalThis.CSS.escape(key) : key}"]`);
      (again || body.querySelector('button:not([disabled])'))?.focus?.({ preventScroll: true });
    },
  };
  queueMicrotask(() => root.closest('.sd-screen')?.classList.add('sd-work-screen'));
  return api;
}

/**
 * A slot's options as chips. options: [{ key, name, price?, swatch?, note?, disabled? }]; current: the chosen key;
 * fitted: the key already on the thing (marked). onPick(key).
 */
export function chipRow(ui, label, options, current, onPick, { fitted = null, keyPrefix = '' } = {}) {
  const wrap = el('div', 'sd-work-slot'); wrap.append(el('b', null, label));
  const row = el('div', 'sd-chips');
  for (const o of options) {
    const b = el('button', `sd-chip${o.key === current ? ' on' : ''}${o.key === fitted ? ' fitted' : ''}`);
    b.type = 'button'; b.dataset.key = `${keyPrefix}${label}:${o.key}`; b.disabled = !!o.disabled;
    if (o.swatch) { const i = el('i'); i.style.background = o.swatch; b.append(i); }
    b.append(document.createTextNode(o.name));
    if (o.price) b.append(el('small', null, `$${o.price.toFixed(o.price % 1 ? 2 : 0)}`));
    if (o.note || o.title) b.title = o.note || o.title;
    b.addEventListener('click', () => { ui.game?.audio?.play?.('ui_click'); onPick(o.key); });
    row.append(b);
  }
  wrap.append(row);
  const pick = options.find((o) => o.key === current);
  if (pick?.note) wrap.append(el('div', 'sd-work-note', pick.note));
  return wrap;
}

/**
 * Stat bars: rows [{ label, now, was, max, fmt?, lowerIsBetter? }]. The dark bar is what's fitted, the green (better)
 * or red (worse) part is the change.
 */
export function statBars(rows) {
  const g = el('div', 'sd-stats');
  for (const r of rows) {
    const max = r.max || 1, a = Math.max(0, Math.min(1, r.was / max)), b = Math.max(0, Math.min(1, r.now / max));
    const better = r.lowerIsBetter ? r.now < r.was - 1e-6 : r.now > r.was + 1e-6, worse = r.lowerIsBetter ? r.now > r.was + 1e-6 : r.now < r.was - 1e-6;
    const bar = el('div', 'sd-stat-bar'), base = el('span'); base.style.width = `${Math.min(a, b) * 100}%`; bar.append(base);
    if (Math.abs(a - b) > 1e-4) { const d = el('em', worse ? 'worse' : ''); d.style.left = `${Math.min(a, b) * 100}%`; d.style.width = `${Math.abs(b - a) * 100}%`; bar.append(d); }
    const fmt = r.fmt || ((x) => (Math.round(x * 10) / 10).toString());
    g.append(el('span', null, r.label), bar, el('span', better ? 'up' : worse ? 'down' : '', fmt(r.now)));
  }
  return g;
}

/** A cost line: "Total $12.00" with a note (what you have). */
export function costLine(label, dollars, note = '') {
  const c = el('div', 'sd-work-cost'); c.append(el('span', null, `${label} $${dollars.toFixed(2)}`), el('small', null, note));
  return c;
}

const _t = new THREE.Vector3(), _o = new THREE.Vector3(), _d = new THREE.Vector3();
/**
 * Turns the camera slowly round a target while a workshop is open (the gun on the counter, the buggy in the yard).
 * opts: { target: Vector3 | () => Vector3, radius, height, lookY, yaw, spin (rad/s), fov, near } · returns
 * { turn(dYaw), zoom(factor), stop() } — stop() hands the camera back.
 */
export function orbitCamera(game, opts = {}) {
  const rig = game.cameraRig; if (!rig) return { turn() {}, zoom() {}, stop() {} };
  let yaw = opts.yaw ?? 0.6, r = opts.radius ?? 6, spin = opts.spin ?? 0.12, nudge = 0, alive = true;
  const fov = opts.fov ?? 40, cam = game.camera, near0 = cam.near;
  const fn = (c, rawDt) => {
    if (!alive) return;
    const dt = Math.min(0.1, rawDt || 0.016);
    const k = Math.min(1, dt * 6), step = nudge * k; nudge -= step;
    yaw += spin * dt + step;
    const p = typeof opts.target === 'function' ? opts.target(_t) : _t.copy(opts.target || new THREE.Vector3());
    const h = opts.height ?? 1.6;
    let rr = r;
    if (opts.collide && game.physics?.raycast) { // keep the camera on this side of walls
      _o.set(p.x, p.y + (opts.lookY ?? 0.6), p.z); _d.set(Math.sin(yaw) * r, h - (opts.lookY ?? 0.6), Math.cos(yaw) * r); const L = _d.length(); _d.normalize();
      const hit = game.physics.raycast(_o, _d, L, { ignoreEntities: true, ignoreTag: 'vehicle' });
      if (hit) rr = Math.max(opts.minRadius ?? 1, r * (hit.distance - 0.35) / L);
    }
    c.position.set(p.x + Math.sin(yaw) * rr, p.y + (opts.lookY ?? 0.6) + (h - (opts.lookY ?? 0.6)) * rr / r, p.z + Math.cos(yaw) * rr);
    // the panel covers the right of the screen (the bottom on a phone): aim past the work so it sits in the open part
    const wide = (typeof innerWidth === 'undefined' ? 1280 : innerWidth) > 640, sh = (opts.shift ?? 0.3) * rr;
    if (wide) c.lookAt(p.x + Math.cos(yaw) * sh, p.y + (opts.lookY ?? 0.6), p.z - Math.sin(yaw) * sh);
    else c.lookAt(p.x, p.y + (opts.lookY ?? 0.6) - sh * 0.7, p.z);
    if (c.fov !== fov) { c.fov += (fov - c.fov) * Math.min(1, dt * 5); c.updateProjectionMatrix(); }
  };
  fn.ownsFov = true;
  if (opts.near) { cam.near = opts.near; cam.updateProjectionMatrix(); }
  rig.override = fn;
  return {
    turn(d) { nudge += d; },
    zoom(f) { r = Math.max(opts.minRadius ?? 0.4, Math.min(opts.maxRadius ?? 30, r * f)); },
    set(o) { Object.assign(opts, o); if (o.radius) r = o.radius; if (o.yaw != null) yaw = o.yaw; },
    stop() {
      alive = false;
      if (rig.override === fn) rig.override = null;
      if (opts.near) { cam.near = near0; cam.updateProjectionMatrix(); }
      rig.snap?.();
    },
  };
}
