import * as THREE from 'three';
import System from '../core/System.js';
import { EVENTS } from '../core/Events.js';
import { PropBuilder } from '../world/props/Kit.js';
import { LAYOUT } from './RanchBuilder.js';
import { furnish } from '../town/Interiors.js';
import { DESIGNS, HOUSE_OPTIONS, PLOT_NAMES, optionsFor, defaultOptions, sanitizeOptions, houseCost, repaintCost, REPAINT, stageOf } from '../data/homestead.js';
import { siteLevels, buildFinished, buildSite, ensureLogMaterial } from './HouseBuilder.js';
import { workshopPanel, chipRow, costLine, orbitCamera, el } from '../ui/Workshop.js';

/**
 * The 'homestead' system (Part 22): Eli builds houses on his own land. Four building plots lie round the Rourke
 * Ranch, staked out with a flag. Pick a design (log cabin, farmhouse, two-storey house, Queen Anne villa, adobe house
 * or a carriage shed), choose the siding, trim, shutters, roof, porch, chimney, inside walls and a yard, and see it as
 * a blueprint standing on the plot before you pay. A crew raises it over a few mornings — the site shows each stage
 * (staked out, framed, closed in) with men at work by day and the sound of hammers — and Eli can lend a hand once a
 * day. A finished house has a working door, a furnished inside (a bed to sleep in, a wardrobe, a table to sit at),
 * lamps and chimney smoke; the carriage shed keeps the garage's vehicles. Houses can be repainted later.
 * API: open(plotId?) · start(plotId, design, options) · help(plotId) · repaint(plotId, options) · plots
 */
export const TUNING = {
  plots: 4, ringMin: 31, ringMax: 50, footprint: 8.5, ranchRadius: 58, roadClear: 9, roadEdge: 5, maxRise: 2.6, separation: 21,
  workHours: [7, 18], helpHours: 3, helpShare: 0.5, morningHour: 6, workerRange: 160, noiseRange: 70, revealSeconds: 3.2, enabled: true,
};
const _p = new THREE.Vector3();
const money = (x) => `$${x.toFixed(2)}`;
let GHOST = null, GHOST_LINES = null;

export default class Homestead extends System {
  constructor(game) { super(game); this.plots = []; this.lastDay = null; this.ws = null; this.stats = { built: 0, plots: 0 }; this._noiseT = 2; }

  async init() {
    const g = this.game, ranch = g.get('ranch');
    if (!ranch || ranch.isFallback || !ranch.R) { console.info('[homestead] needs the ranch; skipped'); return; }
    this.ranch = ranch; this.T = g.sys('terrain'); this.R = ranch.R; this.kit = ranch.kit; this.signs = ranch.signs;
    this.group = new THREE.Group(); this.group.name = 'Homestead'; g.scene.add(this.group);
    ensureLogMaterial(this.kit);
    this._findPlots();
    for (const p of this.plots) this._build(p);
    this._registerScreen();
    g.events.on(EVENTS.GAME_START, ({ newGame } = {}) => { if (newGame) this._reset(); });
    g.debug?.addTuning?.('Homestead', TUNING);
    this.stats.plots = this.plots.length;
    console.info(`[homestead] ${this.plots.length} building plots: ${this.plots.map((p) => `${p.name} (${p.x.toFixed(0)}, ${p.z.toFixed(0)})`).join(', ')}`);
  }

  // ---------------------------------------------------------------- the plots
  /** Level, dry ground round the ranch, clear of its buildings, the roads and each other; the house faces the yard. */
  _findPlots() {
    const R = this.R, T = this.T, F = TUNING.footprint, cands = [];
    const structs = Object.values(LAYOUT).filter((p) => p.w).map((p) => ({ x: p.x, z: p.z, hw: p.w / 2 + 4, hd: p.d / 2 + 4 }));
    for (let r = TUNING.ringMin; r <= TUNING.ringMax; r += 3) for (let a = 0; a < 48; a++) {
      if (r + F > TUNING.ranchRadius) continue;
      const ang = (a / 48) * Math.PI * 2, lx = Math.cos(ang) * r, lz = Math.sin(ang) * r;
      if (structs.some((s) => Math.abs(lx - s.x) < s.hw + F && Math.abs(lz - s.z) < s.hd + F)) continue;
      let ok = true, hi = -Infinity, lo = Infinity;
      for (const dx of [-F, 0, F]) for (const dz of [-F, 0, F]) {
        const q = R.world(lx + dx, lz + dz, _p);
        if (T.isWater?.(q.x, q.z) || (T.getRoadInfo?.(q.x, q.z)?.distance ?? 99) < TUNING.roadEdge) { ok = false; break; }
        hi = Math.max(hi, q.y); lo = Math.min(lo, q.y);
      }
      if (!ok || hi - lo > TUNING.maxRise) continue;
      const c = R.world(lx, lz, _p);
      if ((T.getRoadInfo?.(c.x, c.z)?.distance ?? 99) < TUNING.roadClear) continue;
      cands.push({ lx, lz, score: -(hi - lo) * 2 - r * 0.03 + Math.sin(a * 2.1) * 0.05 });
    }
    cands.sort((a, b) => b.score - a.score);
    const picked = [];
    for (const c of cands) { if (picked.length >= TUNING.plots) break; if (picked.every((p) => Math.hypot(p.lx - c.lx, p.lz - c.lz) > TUNING.separation)) picked.push(c); }
    const used = new Set();
    this.plots = picked.map((c, i) => {
      const w = R.world(c.lx, c.lz), ctr = R.center, dx = ctr.x - w.x, dz = ctr.z - w.z;
      const bearing = (Math.atan2(w.x - ctr.x, -(w.z - ctr.z)) * 180 / Math.PI + 360) % 360, sector = Math.round(bearing / 90) % 4;
      let name = PLOT_NAMES[sector]; if (used.has(name)) name = PLOT_NAMES[4 + (i % 2)]; used.add(name);
      return { id: `plot${i + 1}`, name, lx: c.lx, lz: c.lz, x: w.x, z: w.z, yaw: Math.atan2(dx, dz), design: null, opts: null, progress: 0, state: 'empty', helped: -1, day: 0 };
    });
  }
  _site(p, design) {
    const D = DESIGNS[design], front = D.builder === 'shed' ? 0 : 2.6, lv = siteLevels(this.T, p.x, p.z, p.yaw, D.w + 0.4, D.d + 0.4, front);
    return { id: `home_${p.id}`, x: p.x, y: lv.hi, z: p.z, yaw: p.yaw, drop: lv.hi - lv.lo };
  }
  /** (Re)builds a plot: the stake and flag, the site at its stage, or the finished house with its door and rooms. */
  _build(p) {
    const g = this.game, towns = g.get('towns'), place = this.ranch.place;
    this._clear(p);
    const B = new PropBuilder(this.kit), grp = new THREE.Group(); grp.name = `Homestead ${p.id}`;
    const built = p.built = { group: grp, colliders: [], handles: [], info: null, workers: [], lamps: [] };
    const reg = (pos, label, fn, cond = null, radius = 1.6, priority = 0.5) => pos && built.handles.push(g.interact.register({ position: pos, radius, priority, label, onInteract: fn, condition: cond }));
    if (p.state === 'empty') {
      const c = this.R.world(p.lx, p.lz), yaw = p.yaw;
      B.box('wood', 0.09, 1.5, 0.09, { x: c.x, y: c.y + 0.75, z: c.z }); B.box('trimRed', 0.5, 0.3, 0.02, { x: c.x + Math.cos(yaw) * 0.26, y: c.y + 1.35, z: c.z - Math.sin(yaw) * 0.26, ry: yaw + Math.PI / 2 });
      B.box('paintWhite', 0.7, 0.4, 0.03, { x: c.x, y: c.y + 0.95, z: c.z, ry: yaw });
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = this.R.world(p.lx, p.lz); const s = Math.sin(yaw), co = Math.cos(yaw); const x = q.x + (a * co + b * s) * 5, z = q.z + (-a * s + b * co) * 4.5; B.box('wood', 0.05, 0.5, 0.05, { x, y: this.T.getHeightAt(x, z) + 0.25, z }); }
      reg(c.clone().setY(c.y + 0.3), `Plans for the ${p.name} plot`, () => this.open(p.id), () => g.player.state === 'onFoot', 2.2);
    } else if (p.state === 'building') {
      const site = this._site(p, p.design), out = buildSite(B, site, p.design, p.opts, stageOf(p.progress), { signs: this.signs });
      built.workerSpots = out.workers; built.noise = out.noise;
      reg(out.noise.clone().setY(out.noise.y - 0.9), () => (this._helpedToday(p) ? 'The crew has it in hand' : 'Lend the crew a hand'), () => this.help(p.id), () => g.player.state === 'onFoot', 2.6);
      reg(this.R.world(p.lx, p.lz).add(new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw)).multiplyScalar(DESIGNS[p.design].d / 2 + 5)), `Look at the plans (${p.name})`, () => this.open(p.id), () => g.player.state === 'onFoot', 1.8, 0.3);
    } else {
      const site = this._site(p, p.design), info = buildFinished(B, site, p.design, p.opts, { signs: this.signs });
      built.info = info;
      if (info.inside) {
        const a = furnish(B, info, 'house'); built.anchors = a; // Part 23: a wife's seat at the table, her bed
        for (const l of a.lamps) built.lamps.push({ pos: l, town: place, interior: true, building: info.id });
        for (const ac of a.activities) {
          if (ac.kind === 'sit') reg(ac.pos, () => g.get('activities')?.label?.('sit', ac) || 'Sit', () => g.get('activities')?.run?.('sit', { ...ac, town: 'ranch', home: false }), null, 1.3, 0.3);
          else if (ac.kind === 'rest') reg(ac.pos, 'Sleep', () => g.ui.openScreen('ranch_sleep'), null, 1.6, 0.5);
          else if (ac.kind === 'search' && ac.what === 'drawers') reg(ac.pos, 'Wardrobe', () => g.ui.openScreen('wardrobe'), null, 1.3, 0.5);
        }
      }
      for (const l of info.lamps) built.lamps.push({ pos: l, town: place, interior: false });
      if (info.garage) for (const id of ['buggy', 'runabout']) reg(info.garage.pos.clone().add(new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw)).multiplyScalar(id === 'buggy' ? 3.2 : 4.2)),
        () => `Bring the ${id === 'buggy' ? 'buggy' : 'steam runabout'} round to the shed`, () => { if (g.get('garage')?.fetch?.(id, { x: info.garage.pos.x, z: info.garage.pos.z, yaw: info.garage.yaw })) g.ui.notify('A hand brings it round to the shed.'); },
        () => g.player.state === 'onFoot' && !!g.get('garage')?.owned?.get?.(id), 1.4, 0.4);
      if (place) { info.inv = info.local.M.clone().invert(); info.at = p.id; place.buildings.push(info); }
      reg(info.local.world(DESIGNS[p.design].w / 2 + 1.4, 0.2, DESIGNS[p.design].d / 2 + (DESIGNS[p.design].builder === 'shed' ? 1 : 3.4)), `Repaint (${p.name})`, () => this.open(p.id), () => g.player.state === 'onFoot', 1.3, 0.2);
    }
    B.build(grp, `homestead ${p.id}`);
    this.group.add(grp);
    built.colliders = B.colliders.map((c) => g.physics.addCollider(c));
    if (towns) { towns.lamps.push(...built.lamps); if (built.info && place) towns.addDoors('ranch'); }
  }
  _clear(p) {
    const b = p.built; if (!b) return;
    const g = this.game, towns = g.get('towns'), place = this.ranch.place;
    b.group.removeFromParent(); b.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    for (const c of b.colliders) g.physics.removeCollider(c);
    for (const h of b.handles) g.interact.unregister(h);
    for (const w of b.workers) w.dispose?.();
    if (towns) towns.lamps = towns.lamps.filter((l) => !b.lamps.includes(l));
    if (b.info) { towns?.removeDoors?.(b.info); if (place) { const i = place.buildings.indexOf(b.info); if (i >= 0) place.buildings.splice(i, 1); } }
    if (b.smoke) for (const f of b.smoke) f.stop?.();
    p.built = null;
  }

  // ---------------------------------------------------------------- API
  open(plotId = null) { if (!this.plots.length) return false; this.game.ui.openScreen('homestead', { plot: plotId }); return true; }
  plot(id) { return this.plots.find((p) => p.id === id) || null; }
  designName(k) { return DESIGNS[k]?.name || k; }
  /** Pays for a house on an empty plot; the crew starts in the morning. */
  start(plotId, design, opts = {}) {
    const g = this.game, p = this.plot(plotId), D = DESIGNS[design];
    if (!p || !D || p.state !== 'empty') return false;
    const o = sanitizeOptions(design, opts), cost = houseCost(design, o);
    if (!g.sys('wallet').spend(cost, `homestead:${design}`)) { g.ui.notify(`That house costs ${money(cost)}.`); return false; }
    Object.assign(p, { design, opts: o, progress: 0, state: 'building', helped: -1, day: g.sys('sky')?.day || 1 });
    this._build(p);
    g.audio.play('cash_register', { volume: 0.6 });
    g.events.emit('homestead:started', { plot: p.id, design });
    return true;
  }
  _helpedToday(p) { return p.helped === (this.game.sys('sky')?.day || 1); }
  /** Eli works on the site for a few hours: half a day's progress (once a day, in daylight). */
  async help(plotId) {
    const g = this.game, p = this.plot(plotId), sky = g.sys('sky');
    if (!p || p.state !== 'building') return false;
    const h = sky?.timeOfDay ?? 12, day = sky?.day || 1;
    if (this._helpedToday(p)) { g.ui.notify('You put in a day already. The crew will carry on.'); return false; }
    if (h < TUNING.workHours[0] || h > TUNING.workHours[1] - TUNING.helpHours + 0.5) { g.ui.notify('Too dark to work. The crew starts at seven.'); return false; }
    p.helped = day;
    await g.ui.fade(true, 0.8);
    g.audio.play('hammer_nail', { volume: 0.8 }); g.audio.play('saw_wood', { volume: 0.6, delay: 0.9 });
    sky?.setTime?.(h + TUNING.helpHours);
    const before = stageOf(p.progress);
    p.progress = Math.min(1, p.progress + TUNING.helpShare / DESIGNS[p.design].days);
    g.player.stamina = Math.max(0, (g.player.stamina ?? 100) - 40);
    if (p.progress >= 1) this._finish(p, false); else if (stageOf(p.progress) !== before) this._build(p);
    await g.ui.fade(false, 0.8);
    g.ui.notify(p.state === 'done' ? `The ${DESIGNS[p.design].name.toLowerCase()} is finished.` : `Three hours' work. The ${DESIGNS[p.design].name.toLowerCase()} is ${Math.round(p.progress * 100)}% done.`, { duration: 3.5 });
    return true;
  }
  /** Paints a finished house again (siding, trim, shutters). */
  repaint(plotId, opts) {
    const g = this.game, p = this.plot(plotId); if (!p || p.state !== 'done') return false;
    this._dirty = null;
    const to = sanitizeOptions(p.design, { ...p.opts, ...Object.fromEntries(REPAINT.keys.filter((k) => opts?.[k]).map((k) => [k, opts[k]])) }), cost = repaintCost(p.design, p.opts, to);
    if (!cost) return false;
    if (!g.sys('wallet').spend(cost, 'homestead:paint')) { g.ui.notify(`The painters want ${money(cost)}.`); return false; }
    p.opts = to; this._build(p);
    return true;
  }
  _finish(p, reveal = true) {
    const g = this.game;
    p.state = 'done'; p.progress = 1; this.stats.built++;
    this._build(p);
    g.events.emit('homestead:built', { plot: p.id, design: p.design });
    if (reveal && g.player.position.distanceTo(p.built.info?.front || this.R.center) < 220 && !g.ui.isScreenOpen()) this._reveal(p);
    else g.ui.notify(`Back at the ranch: your ${DESIGNS[p.design].name.toLowerCase()} on the ${p.name} plot is finished.`, { duration: 4 });
  }
  _reveal(p) {
    const g = this.game, cam = g.cameraRig, target = p.built?.info?.front?.clone() || this.R.world(p.lx, p.lz);
    if (!cam) return;
    g.sys('vfx').spawn?.('impact_dirt', { position: target, scale: 4 });
    const r = 16, t0 = performance.now(), base = p.yaw + 0.6;
    g.ui.notify(`${DESIGNS[p.design].name} — finished.`, { duration: TUNING.revealSeconds });
    g.ui.letterbox?.(true);
    cam.override = (c) => {
      const k = Math.min(1, (performance.now() - t0) / (TUNING.revealSeconds * 1000)), a = base + k * 0.8;
      c.position.set(target.x + Math.sin(a) * r, target.y + 5 + k * 2, target.z + Math.cos(a) * r); c.lookAt(target.x, target.y + 3, target.z);
      if (k >= 1) { cam.override = null; g.ui.letterbox?.(false); }
    };
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    if (!TUNING.enabled || !this.plots.length) return;
    const g = this.game, sky = g.sys('sky'); if (g.state !== 'playing') return;
    const day = sky?.day || 1, h = sky?.timeOfDay ?? 12;
    if (this.lastDay === null) this.lastDay = h >= TUNING.morningHour ? day : day - 1;
    const today = h >= TUNING.morningHour ? day : day - 1;
    if (today > this.lastDay) { const n = Math.min(10, today - this.lastDay); this.lastDay = today; this._mornings(n); }
    // the crew at work by day, hammers you can hear
    const working = h >= TUNING.workHours[0] && h < TUNING.workHours[1];
    for (const p of this.plots) {
      if (p.state !== 'building' || !p.built) continue;
      const d = g.player.position.distanceTo(p.built.noise || _p.set(p.x, 0, p.z));
      const want = working && d < TUNING.workerRange;
      if (want && !p.built.workers.length) this._workers(p);
      else if (!want && p.built.workers.length) { for (const w of p.built.workers) w.dispose?.(); p.built.workers = []; }
      if (working && d < TUNING.noiseRange && (this._noiseT -= dt) < 0) { this._noiseT = 1.2 + Math.random() * 2.2; g.audio.play(Math.random() < 0.75 ? 'hammer_nail' : 'saw_wood', { position: p.built.noise, volume: 0.8 }); }
    }
    // chimney smoke in the evening and the early morning
    const smoke = h >= 17 || h < 8;
    for (const p of this.plots) {
      const b = p.built; if (!b?.info?.chimneys?.length) continue;
      if (smoke && !b.smoke) b.smoke = b.info.chimneys.map((c) => g.sys('vfx').spawn?.('chimney_smoke', { position: c })).filter(Boolean);
      else if (!smoke && b.smoke) { for (const f of b.smoke) f.stop?.(); b.smoke = null; }
    }
  }
  _mornings(n) {
    for (const p of this.plots) {
      if (p.state !== 'building') continue;
      const before = stageOf(p.progress);
      p.progress = Math.min(1, p.progress + n / DESIGNS[p.design].days);
      if (p.progress >= 1) this._finish(p, true); else if (stageOf(p.progress) !== before) this._build(p);
    }
  }
  _workers(p) {
    const chars = this.game.get('characters'); if (!chars?.createHuman || chars.isFallback) return;
    p.built.workers = (p.built.workerSpots || []).slice(0, 3).map((s, i) => {
      const h = chars.createHuman({ seed: `crew:${p.id}:${i}`, role: i % 2 ? 'farmer' : 'worker' });
      if (!h) return null;
      h.object3d.position.copy(s.pos); h.object3d.rotation.y = s.yaw; h.object3d.scale.setScalar(h.look.height || 1); h.teleported?.();
      h.setState?.(s.pose === 'skin' ? 'skin' : 'idle', { fade: 0.01 });
      return h;
    }).filter(Boolean);
  }

  // ---------------------------------------------------------------- the plans screen
  _registerScreen() {
    this.game.ui.registerScreen('homestead', { build: (u, data) => this._screen(data), onClose: () => this._close() });
  }
  _screen({ plot = null } = {}) {
    const ui = this.game.ui, P = workshopPanel(ui, 'Building on your land', 'Pick a plot and a design. The crew starts in the morning.');
    const p = this.plot(plot) || this.plots.find((q) => q.state !== 'done') || this.plots[0];
    this.ws = { P, plot: p.id, design: p.design || 'farmhouse', opts: null, ghost: null, cam: null };
    this._choose(p.id);
    P.render((b) => this._body(b));
    return P.root;
  }
  _choose(plotId) {
    const ws = this.ws, p = this.plot(plotId); ws.plot = plotId;
    ws.design = p.design || ws.design || 'farmhouse';
    ws.opts = p.opts ? { ...p.opts } : defaultOptions(ws.design);
    this._ghost();
    ws.cam?.stop();
    const c = this.R.world(p.lx, p.lz);
    ws.cam = orbitCamera(this.game, { target: (o) => o.copy(c), radius: 24, height: 11, lookY: 2.5, yaw: p.yaw + 0.7, spin: 0.06, fov: 45, collide: true, minRadius: 8, shift: 0.22 });
  }
  /** The blueprint: the chosen house drawn in pale blue lines on the empty plot. */
  _ghost() {
    const ws = this.ws, p = this.plot(ws.plot);
    if (ws.ghost) { ws.ghost.removeFromParent(); ws.ghost.traverse((o) => { if (o.isMesh || o.isLineSegments) o.geometry.dispose(); }); ws.ghost = null; }
    if (p.state !== 'empty') return;
    GHOST = GHOST || new THREE.MeshBasicMaterial({ color: 0x8fc4ff, transparent: true, opacity: 0.22, depthWrite: false });
    GHOST_LINES = GHOST_LINES || new THREE.LineBasicMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.85 });
    const B = new PropBuilder(this.kit), grp = new THREE.Group(); grp.name = 'blueprint';
    buildFinished(B, this._site(p, ws.design), ws.design, ws.opts, { signs: this.signs });
    B.build(grp, 'blueprint'); B.colliders.length = 0;
    const lines = [];
    grp.traverse((o) => {
      if (!o.isMesh) return;
      o.material = GHOST; o.castShadow = false; o.receiveShadow = false;
      if (o.geometry.index && o.geometry.index.count < 120000) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 35), GHOST_LINES); e.position.copy(o.position); e.quaternion.copy(o.quaternion); e.scale.copy(o.scale); lines.push([o.parent, e]); }
    });
    for (const [parent, e] of lines) parent.add(e);
    this.group.add(grp); ws.ghost = grp;
  }
  _close() {
    const ws = this.ws; if (!ws) return;
    if (ws.ghost) { ws.ghost.removeFromParent(); ws.ghost.traverse((o) => { if (o.isMesh || o.isLineSegments) o.geometry.dispose(); }); }
    if (this._dirty) { const p = this.plot(this._dirty); this._dirty = null; if (p?.state === 'done') this._build(p); } // put back the paint that wasn't paid for
    ws.cam?.stop(); this.ws = null;
  }
  _body(b) {
    const g = this.game, ui = g.ui, ws = this.ws, p = this.plot(ws.plot), wallet = g.sys('wallet');
    const tabs = el('div', 'sd-shop-tabs');
    for (const q of this.plots) { const t = ui.button(q.name, () => { this._choose(q.id); ws.P.render(); }); t.dataset.key = `plot:${q.id}`; if (q.id === p.id) t.classList.add('on'); tabs.append(t); }
    b.append(tabs);
    const foot = el('div', 'sd-work-foot');
    const turn = () => { const l = ui.button('◀', () => ws.cam?.turn(-0.6)); l.dataset.key = 'turnL'; const r = ui.button('▶', () => ws.cam?.turn(0.6)); r.dataset.key = 'turnR'; foot.append(l, r, ui.button('Done', () => ui.closeScreen())); };
    if (p.state === 'building') {
      const D = DESIGNS[p.design], left = Math.max(0, Math.ceil((1 - p.progress) * D.days - 1e-6));
      b.append(el('div', 'sd-work-note', `A ${D.name.toLowerCase()} is going up on the ${p.name} plot.`));
      const bar = el('div', 'sd-progress'), fill = el('span'); fill.style.width = `${Math.round(p.progress * 100)}%`; bar.append(fill); b.append(bar);
      b.append(el('div', 'sd-work-note', `${Math.round(p.progress * 100)}% done — ${stageOf(p.progress) === 'staked' ? 'staked out' : stageOf(p.progress) === 'frame' ? 'framed' : 'closed in'}. ${left <= 1 ? 'The crew means to finish by morning.' : `About ${left} more mornings.`}`));
      const help = ui.button(this._helpedToday(p) ? 'You worked on it today' : `Lend a hand (${TUNING.helpHours} hours)`, () => { ui.closeScreen(); this.help(p.id); }, { primary: true, disabled: this._helpedToday(p) });
      help.dataset.key = 'help'; foot.append(help); turn(); b.append(foot); return;
    }
    if (p.state === 'done') {
      const D = DESIGNS[p.design];
      b.append(el('div', 'sd-work-note', `Your ${D.name.toLowerCase()} on the ${p.name} plot. ${D.garage ? 'Your vehicles can be brought round to it.' : 'The door is never locked to you.'}`));
      const keys = REPAINT.keys.filter((k) => k in (ws.opts || {}));
      if (keys.length) {
        b.append(el('div', 'sd-work-note', 'The painters can do it over in a day.'));
        for (const k of keys) {
          const o = HOUSE_OPTIONS[k], opts = Object.entries(o.options).map(([key, v]) => ({ key, name: v.name, price: v.price || 0, swatch: v.swatch }));
          b.append(chipRow(ui, o.label, opts, ws.opts[k], (key) => { ws.opts[k] = key; this._preview(p); ws.P.render(); }, { fitted: p.opts[k] }));
        }
        const cost = repaintCost(p.design, p.opts, ws.opts);
        b.append(costLine('Painting', cost, cost ? `You have ${money(wallet.money)}` : 'Pick new colours'));
        const go = ui.button(cost ? `Repaint it — ${money(cost)}` : 'Repaint it', () => { if (this.repaint(p.id, ws.opts)) { ui.notify('Fresh paint, still tacky.', { duration: 3 }); ws.P.render(); } }, { primary: true, disabled: !cost || wallet.money < cost });
        go.dataset.key = 'repaint'; foot.append(go);
      }
      turn(); b.append(foot); return;
    }
    // an empty plot: designs, then the choices for the one picked
    const cards = el('div', 'sd-cards');
    for (const [k, D] of Object.entries(DESIGNS)) {
      const c = el('button', `sd-card${k === ws.design ? ' on' : ''}`); c.type = 'button'; c.dataset.key = `design:${k}`;
      c.append(el('b', null, D.name), el('span', null, `${D.w} × ${D.d} m${D.stories > 1 ? ', two storeys' : ''} · from ${money(D.cost)} · ${D.days} ${D.days > 1 ? 'mornings' : 'morning'}`));
      c.addEventListener('click', () => { g.audio.play('ui_click'); ws.design = k; ws.opts = defaultOptions(k); this._ghost(); ws.P.render(); });
      cards.append(c);
    }
    b.append(cards, el('div', 'sd-work-note', DESIGNS[ws.design].blurb));
    for (const [k, o] of optionsFor(ws.design)) {
      const opts = Object.entries(o.options).map(([key, v]) => ({ key, name: v.name, price: v.price || 0, swatch: v.swatch }));
      b.append(chipRow(ui, o.label, opts, ws.opts[k], (key) => { ws.opts[k] = key; this._ghost(); ws.P.render(); }));
    }
    const cost = houseCost(ws.design, ws.opts);
    b.append(costLine('The house', cost, `You have ${money(wallet.money)}`));
    const go = ui.button(`Build it — ${money(cost)}`, () => { if (this.start(p.id, ws.design, ws.opts)) { ui.notify(`The crew will start on your ${DESIGNS[ws.design].name.toLowerCase()} in the morning.`, { duration: 4 }); this._ghost(); ws.P.render(); } }, { primary: true, disabled: wallet.money < cost });
    go.dataset.key = 'build'; foot.append(go); turn(); b.append(foot);
  }
  /** A finished house shows the new paint while you choose (put back if you don't pay). */
  _preview(p) {
    const keep = p.opts; p.opts = this.ws.opts; this._build(p); p.opts = keep;
    this._dirty = p.id;
  }

  // ---------------------------------------------------------------- save
  _reset() {
    for (const p of this.plots) { Object.assign(p, { design: null, opts: null, progress: 0, state: 'empty', helped: -1, day: 0 }); this._build(p); }
    this.lastDay = null; this.stats.built = 0;
  }
  serialize() { return { plots: this.plots.map((p) => ({ id: p.id, design: p.design, opts: p.opts, progress: +p.progress.toFixed(3), state: p.state, helped: p.helped })), lastDay: this.lastDay }; }
  deserialize(d) {
    if (!this.plots.length) return;
    for (const p of this.plots) {
      const s = d?.plots?.find((q) => q.id === p.id);
      if (s && DESIGNS[s.design] && (s.state === 'building' || s.state === 'done')) Object.assign(p, { design: s.design, opts: sanitizeOptions(s.design, s.opts), progress: Math.max(0, Math.min(1, s.progress || 0)), state: s.state, helped: s.helped ?? -1 });
      else Object.assign(p, { design: null, opts: null, progress: 0, state: 'empty', helped: -1 });
      if (p.state === 'done') p.progress = 1;
      this._build(p);
    }
    this.lastDay = d?.lastDay ?? null;
    this.stats.built = this.plots.filter((p) => p.state === 'done').length;
  }
  dispose() { if (this.ws) this._close(); for (const p of this.plots) this._clear(p); this.group?.removeFromParent(); }
}
