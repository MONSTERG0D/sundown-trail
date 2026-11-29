import * as THREE from 'three';
import System from '../core/System.js';
import { EVENTS } from '../core/Events.js';
import { WEAPONS } from '../data/weapons.js';
import { BENCH_FRAMES, FRAMES, GUN_SLOTS, slotsFor, optionsFor, factoryParts, sanitizeParts, gunStats, gunLook, workCost, buildCost } from '../data/gunsmith.js';
import { buildWeapon } from './WeaponModels.js';
import { workshopPanel, chipRow, statBars, costLine, el } from '../ui/Workshop.js';

/**
 * The 'gunsmith' system (Part 22): Otto Bramwell's workbench in Copperbell. Eli's guns can be reworked part by part
 * (barrel length, bore, action, loading, sights and a telescope, grips, finish, engraving; limbs, string and wrap
 * for the bow) and named, and the frames he doesn't own can be built from gun parts for less than a new one. The
 * gun lies on the counter on a turntable while you work; the stats show what each part does. The reworked stats
 * ride on the arsenal (Arsenal.custom) and the model is rebuilt with the new look; NPCs keep factory guns.
 * API: open() · fit(id, parts, name) · build(id, parts, name) · lookOf(id) · statsOf(id) · builds
 */
export const TUNING = { spin: 0.35, benchHeight: 1.13, enabled: true };
const TAB_NAMES = { revolver: 'Revolver', repeater: 'Repeater', shotgun: 'Shotgun', rifle: 'Rifle', bow: 'Bow' };
const money = (x) => `$${x.toFixed(2)}`;
const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _box = new THREE.Box3();

export default class Gunsmith extends System {
  constructor(game) { super(game); this.builds = {}; this.ws = null; this.stats = { reworked: 0, built: 0 }; }

  async init() {
    const g = this.game;
    this._registerScreen();
    g.events.on(EVENTS.GAME_START, ({ newGame } = {}) => { if (newGame) { this.builds = {}; this._applyAll(); } });
  }

  // ---------------------------------------------------------------- API
  open() { if (!this.game.ui) return false; this.game.ui.openScreen('gunbench'); return true; }
  get arsenal() { return this.game.get('combat')?.arsenal || null; }
  /** The look the model builder uses for Eli's gun (null for a factory gun). */
  lookOf(id) { const b = this.builds[id]; return b ? gunLook(id, b.parts) : null; }
  /** Eli's stats for a gun (the bench's work, or the factory numbers). */
  statsOf(id) { const b = this.builds[id]; return b ? gunStats(id, b.parts, b.name) : WEAPONS[id] || null; }
  /** Fits parts (and a name) to a gun Eli owns, paying for the changed parts. */
  fit(id, parts, name = null) {
    const g = this.game, A = this.arsenal;
    if (!A?.owned.has(id) || !BENCH_FRAMES.includes(id)) return false;
    const from = this.builds[id]?.parts || factoryParts(id), to = sanitizeParts(id, parts), cost = workCost(id, from, to);
    if (cost > 0 && !g.sys('wallet').spend(cost, `gunsmith:${id}`)) { g.ui.notify(`The work comes to ${money(cost)}.`); return false; }
    this._set(id, to, name);
    g.audio.play('file_rasp', { volume: 0.7 });
    g.events.emit('gunsmith:fitted', { id, parts: { ...to }, cost });
    this.stats.reworked++;
    return true;
  }
  /** Builds a frame Eli doesn't own from gun parts and money. */
  build(id, parts, name = null) {
    const g = this.game, A = this.arsenal, c = buildCost(id, parts), inv = g.sys('inventory'), wallet = g.sys('wallet');
    if (!A || !c || A.owned.has(id)) return false;
    if ((inv.count?.('gun_parts') ?? 0) < c.parts) { g.ui.notify(`That needs ${c.parts} gun parts.`); return false; }
    if (!wallet.spend(c.dollars, `gunsmith:build:${id}`)) { g.ui.notify(`That comes to ${money(c.dollars)}.`); return false; }
    if (c.parts) inv.remove('gun_parts', c.parts);
    this._set(id, sanitizeParts(id, parts), name, false);
    g.get('combat')?.give?.(id);
    this._apply(id);
    g.audio.play('hammer_nail', { volume: 0.6 }); g.audio.play('file_rasp', { volume: 0.6, delay: 0.5 });
    g.events.emit('gunsmith:built', { id, parts: { ...this.builds[id].parts } });
    this.stats.built++;
    return true;
  }
  _set(id, parts, name, apply = true) {
    const clean = name && String(name).trim() && String(name).trim() !== WEAPONS[id].name ? String(name).trim().slice(0, 32) : null;
    const factory = JSON.stringify(parts) === JSON.stringify(factoryParts(id));
    if (factory && !clean) delete this.builds[id]; else this.builds[id] = { parts: { ...parts }, name: clean };
    if (apply) this._apply(id);
  }
  /** Puts a gun's stats on the arsenal and rebuilds its model. */
  _apply(id) {
    const A = this.arsenal; if (!A) return;
    A.custom = A.custom || {};
    if (this.builds[id]) A.custom[id] = this.statsOf(id); else delete A.custom[id];
    if (A.owned.has(id) && A.mags[id] > (A.custom[id] || WEAPONS[id]).mag) A.mags[id] = (A.custom[id] || WEAPONS[id]).mag;
    this.game.get('combat')?.refreshModel?.(id);
  }
  _applyAll() { for (const id of BENCH_FRAMES) this._apply(id); }

  // ---------------------------------------------------------------- the bench: a turntable on the counter
  _bench() {
    const g = this.game;
    for (const t of g.get('towns')?.towns?.values?.() || []) for (const b of t.buildings || []) {
      if (b.spec?.shop !== 'cb_gunsmith' || !b.anchors?.counter || !b.anchors?.keeper) continue;
      const c = b.anchors.counter, k = b.anchors.keeper;
      const pos = new THREE.Vector3((c.x + k.x) / 2, Math.max(c.y, k.y) + TUNING.benchHeight, (c.z + k.z) / 2);
      const toward = new THREE.Vector3(c.x - k.x, 0, c.z - k.z).normalize();
      return { pos, toward };
    }
    // no shop (a test ground): in front of Eli at waist height
    const pl = g.player, f = new THREE.Vector3(-Math.sin(pl.yaw || 0), 0, -Math.cos(pl.yaw || 0));
    return { pos: pl.position.clone().addScaledVector(f, 0.8).setY(pl.position.y + 1.1), toward: f.clone().negate() };
  }
  /** Shows a gun with a set of parts on the turntable (built fresh, so the arsenal's own model is untouched). */
  _showGun(id, parts) {
    const ws = this.ws, C = this.game.get('combat'); if (!ws || !C?.material) return;
    this._clearGun();
    const look = gunLook(id, parts), w = buildWeapon(id, C.material, C.lineMaterial, look); if (!w) return;
    const holder = new THREE.Group(), turn = new THREE.Group(); holder.add(turn); turn.add(w.root);
    w.root.rotation.set(0, 0, id === 'bow' ? 0 : Math.PI / 2); // on its side (the bow stands)
    w.root.updateMatrixWorld(true); _box.setFromObject(w.root); _box.getCenter(_p);
    w.root.position.sub(_p); if (id !== 'bow') w.root.position.y += (_box.max.y - _box.min.y) / 2;
    holder.position.copy(ws.bench.pos); turn.rotation.y = ws.spin;
    this.game.scene.add(holder);
    _box.getSize(_q); ws.gun = { holder, turn, w, len: Math.max(_q.x, _q.y, _q.z) };
  }
  _clearGun() {
    const g = this.ws?.gun; if (!g) return;
    g.holder.removeFromParent(); g.w.root.traverse((o) => { if ((o.isMesh || o.isLine) && !o.geometry.userData.shared) o.geometry.dispose(); });
    this.ws.gun = null;
  }
  _camera() {
    const ws = this.ws, rig = this.game.cameraRig; if (!ws || !rig) return;
    const fn = (c, rawDt) => {
      if (!this.ws) return;
      const gun = ws.gun, len = gun?.len || 0.5, d = Math.max(0.62, len * 1.75), b = ws.bench;
      if (gun) { ws.spin += (rawDt || 0.016) * TUNING.spin * (ws.paused ? 0 : 1); gun.turn.rotation.y = ws.spin; }
      const right = _q.set(b.toward.z, 0, -b.toward.x);
      const wide = (typeof innerWidth === 'undefined' ? 1280 : innerWidth) > 640;
      c.position.copy(b.pos).addScaledVector(b.toward, d * 0.85); c.position.y += d * 0.6;
      _p.copy(b.pos); if (wide) _p.addScaledVector(right, d * 0.3); else _p.y -= d * 0.28; // the gun sits left of the panel (above it on a phone)
      c.lookAt(_p);
      if (c.fov !== 40) { c.fov = 40; c.updateProjectionMatrix(); }
    };
    fn.ownsFov = true; rig.override = fn; ws.camFn = fn;
    this._near = this.game.camera.near; this.game.camera.near = 0.03; this.game.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- the screen
  _registerScreen() {
    const ui = this.game.ui; if (!ui) return;
    ui.registerScreen('gunbench', { build: () => this._screen(), onClose: () => this._close() });
  }
  _owned() { const A = this.arsenal; return BENCH_FRAMES.filter((id) => A?.owned.has(id)); }
  _screen() {
    const ui = this.game.ui, P = workshopPanel(ui, "Bramwell's workbench", 'Otto Bramwell works on any gun you bring him. He builds them, too.');
    const own = this._owned();
    this.ws = { P, tab: own[0] || 'build', frame: null, pick: null, name: '', bench: this._bench(), spin: 0.6, gun: null };
    this._tab(this.ws.tab);
    this._camera();
    P.render((b) => this._body(b));
    return P.root;
  }
  _tab(tab) {
    const ws = this.ws, A = this.arsenal; ws.tab = tab;
    if (tab === 'build') {
      const can = BENCH_FRAMES.filter((id) => FRAMES[id] && !A?.owned.has(id));
      ws.frame = can.includes(ws.frame) ? ws.frame : can[0] || null;
      ws.pick = ws.frame ? factoryParts(ws.frame) : null; ws.name = '';
    } else { ws.frame = tab; ws.pick = { ...(this.builds[tab]?.parts || factoryParts(tab)) }; ws.name = this.builds[tab]?.name || ''; }
    if (ws.frame) this._showGun(ws.frame, ws.pick); else this._clearGun();
  }
  _close() {
    const ws = this.ws; if (!ws) return;
    this._clearGun();
    if (this.game.cameraRig?.override === ws.camFn) this.game.cameraRig.override = null;
    if (this._near) { this.game.camera.near = this._near; this.game.camera.updateProjectionMatrix(); }
    this.game.cameraRig?.snap?.();
    this.ws = null;
  }
  _body(b) {
    const g = this.game, ui = g.ui, ws = this.ws, A = this.arsenal, inv = g.sys('inventory'), wallet = g.sys('wallet');
    const tabs = el('div', 'sd-shop-tabs'), own = this._owned();
    for (const id of [...own, 'build']) {
      const t = ui.button(id === 'build' ? 'Build a gun' : this.builds[id]?.name || TAB_NAMES[id], () => { this._tab(id); ws.P.render(); });
      t.dataset.key = `tab:${id}`; if (id === ws.tab) t.classList.add('on'); tabs.append(t);
    }
    b.append(tabs);
    const id = ws.frame;
    if (ws.tab === 'build') {
      const can = BENCH_FRAMES.filter((f) => FRAMES[f] && !A?.owned.has(f));
      if (!can.length) { b.append(el('div', 'sd-work-note', 'You carry one of everything Otto builds. Bring one to the bench to rework it.')); const f = el('div', 'sd-work-foot'); f.append(ui.button('Done', () => ui.closeScreen())); b.append(f); return; }
      b.append(chipRow(ui, 'Frame', can.map((f) => ({ key: f, name: WEAPONS[f].name, price: FRAMES[f].cost, note: FRAMES[f].note || `${FRAMES[f].parts} gun parts and Otto's time` })), id, (k) => { ws.frame = k; ws.pick = factoryParts(k); this._showGun(k, ws.pick); ws.P.render(); g.audio.play('wrench_clank', { volume: 0.3 }); }));
      b.append(el('div', 'sd-work-note', `A new ${WEAPONS[id].name} costs ${money(WEAPONS[id].price)} at the counter.`));
    }
    // parts, slot by slot
    const fitted = ws.tab === 'build' ? factoryParts(id) : this.builds[id]?.parts || factoryParts(id);
    for (const slot of slotsFor(id)) {
      const opts = optionsFor(id, slot).map(([k, o]) => ({ key: k, name: o.name, price: o.price || 0, swatch: o.swatch, note: o.note }));
      b.append(chipRow(ui, GUN_SLOTS[slot].label, opts, ws.pick[slot], (k) => { ws.pick[slot] = k; this._showGun(id, ws.pick); ws.P.render(); g.audio.play('file_rasp', { volume: 0.25 }); }, { fitted: ws.tab === 'build' ? null : fitted[slot] }));
    }
    // a name for it
    const nm = el('div', 'sd-work-slot'); nm.append(el('b', null, 'Name'));
    const input = el('input'); input.type = 'text'; input.maxLength = 32; input.placeholder = WEAPONS[id].name; input.value = ws.name; input.dataset.key = 'name';
    input.addEventListener('input', () => { ws.name = input.value; }); input.addEventListener('keydown', (e) => e.stopPropagation());
    nm.append(input); b.append(nm);
    // what it does
    const now = gunStats(id, ws.pick), was = ws.tab === 'build' ? gunStats(id, factoryParts(id)) : gunStats(id, fitted), base = WEAPONS[id];
    const rows = [
      { label: 'Damage', now: now.damage, was: was.damage, max: base.damage * 1.45, fmt: (x) => (base.pellets ? `${Math.round(x)}×${base.pellets}` : String(Math.round(x))) },
      { label: 'Range', now: now.range, was: was.range, max: base.range * 1.6, fmt: (x) => `${Math.round(x)} m` },
      { label: 'Spread', now: now.spread, was: was.spread, max: base.spread * 1.35, lowerIsBetter: true, fmt: (x) => `${x.toFixed(2)}°` },
      { label: 'Rate', now: now.rate, was: was.rate, max: base.rate * 1.5, fmt: (x) => `${x.toFixed(2)}/s` },
    ];
    if (base.mag > 1) rows.push({ label: 'Reload', now: now.reload, was: was.reload, max: base.reload * 1.2, lowerIsBetter: true, fmt: (x) => `${x.toFixed(1)} s` }, { label: 'Capacity', now: now.mag, was: was.mag, max: base.mag + 6, fmt: (x) => String(x) });
    rows.push({ label: 'Handling', now: now.handling, was: was.handling, max: 1.4, fmt: (x) => String(Math.round(x * 100)) });
    b.append(statBars(rows));
    const foot = el('div', 'sd-work-foot');
    if (ws.tab === 'build') {
      const c = buildCost(id, ws.pick), have = inv.count?.('gun_parts') ?? 0;
      b.append(costLine('Build', c.dollars, c.parts ? `needs ${c.parts} gun parts — you have ${have}` : `You have ${money(wallet.money)}`));
      const go = ui.button(`Build it — ${money(c.dollars)}`, () => {
        if (this.build(id, ws.pick, ws.name)) { ui.notify(`Otto hands you the ${(this.statsOf(id)?.name || WEAPONS[id].name)}. Still warm from the bluing tank.`, { duration: 4 }); this._tab(id); ws.P.render(); }
      }, { primary: true, disabled: have < c.parts || wallet.money < c.dollars });
      go.dataset.key = 'build'; foot.append(go);
    } else {
      const cost = workCost(id, fitted, ws.pick), nameChanged = (ws.name || '').trim() !== (this.builds[id]?.name || ''), changed = cost > 0 || nameChanged || JSON.stringify(ws.pick) !== JSON.stringify(fitted);
      b.append(costLine('Work', cost, changed ? `You have ${money(wallet.money)}` : 'Pick what to change'));
      const go = ui.button(cost > 0 ? `Do the work — ${money(cost)}` : 'Do the work', () => { if (this.fit(id, ws.pick, ws.name)) { ui.notify('Otto works it over and hands it back.', { duration: 3 }); ws.P.render(); } }, { primary: true, disabled: !changed || wallet.money < cost });
      go.dataset.key = 'fit'; foot.append(go);
      const undo = ui.button('Undo changes', () => { ws.pick = { ...fitted }; ws.name = this.builds[id]?.name || ''; this._showGun(id, ws.pick); ws.P.render(); }, { disabled: !changed }); undo.dataset.key = 'undo'; foot.append(undo);
      if (this.builds[id]) { const back = ui.button('Factory parts', () => { ws.pick = factoryParts(id); this._showGun(id, ws.pick); ws.P.render(); }); back.dataset.key = 'factory'; foot.append(back); }
    }
    const pause = ui.button(ws.paused ? 'Turn it' : 'Hold it still', () => { ws.paused = !ws.paused; ws.P.render(); }); pause.dataset.key = 'pause';
    foot.append(pause, ui.button('Done', () => ui.closeScreen()));
    b.append(foot);
  }

  // ---------------------------------------------------------------- save
  serialize() { return { builds: JSON.parse(JSON.stringify(this.builds)) }; }
  deserialize(d) {
    this.builds = {};
    for (const [id, b] of Object.entries(d?.builds || {})) if (BENCH_FRAMES.includes(id)) this.builds[id] = { parts: sanitizeParts(id, b.parts), name: b.name ? String(b.name).slice(0, 32) : null };
    this._applyAll();
  }
  dispose() { if (this.ws) this._close(); }
}
