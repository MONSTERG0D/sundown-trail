/**
 * Part 23c: nods to Devil May Cry (Capcom, 2001–2019). They are textual and mechanical only, with no look-alikes.
 *
 * - The style meter. Hit and kill without getting hurt, change guns, shoot from the saddle or in Focus, drop two men
 *   at once, and a rank climbs D → C → B → A → S → SS → SSS. The ranks have western names: Dusty, Crack Shot,
 *   Bushwhacker, Ace High, Smokin', Sure Shot, Sundown Stylish. Getting hurt knocks it down a rank. The same gun
 *   kill after kill earns less, and the meter drains once the shooting stops.
 * - Can juggling. Toss a tin can (Kettle & Sons, five cents) and keep it in the air with bullets: every hit knocks
 *   it higher, and Focus helps. Your best run is kept.
 * - "Jackpot." Eli says it after ten hits on one can, or when a fight ends at SSS.
 * (The strawberry sundae is at the Ashwater Hotel: town/Activities.js.)
 */
import * as THREE from 'three';
import { System } from '../core/System.js';
import { EVENTS } from '../core/Events.js';
import { propPiece } from '../world/PropKit.js';

export const TUNING = {
  enabled: true,
  ranks: [['D', 'Dusty', 40], ['C', 'Crack Shot', 130], ['B', 'Bushwhacker', 250], ['A', 'Ace High', 410], ['S', "Smokin'", 610], ['SS', 'Sure Shot', 860], ['SSS', 'Sundown Stylish', 1150]],
  cap: 1450,
  hit: 14, head: 10, kill: 34, headKill: 26, far: 16, farAt: 40, mounted: 14, focus: 10, multi: 22, multiWindow: 2.2,
  fresh: 1.3, stale: 0.6, staleAfter: 4, // a gun that isn't one of the last two used scores more; the same gun four kills running, less
  hold: 2.5, drain: [8, 12, 18, 26, 36, 48, 62], // points a second at each rank once nothing has scored for `hold` seconds
  hurtAt: 3, // damage below this doesn't cost a rank
  can: { up: 6.2, out: 0.7, bump: 4.8, keep: 0.35, push: 0.8, gravity: 9.8, box: 0.3, ahead: 1.2, height: 1.5, linger: 25, jackpot: 10, points: 18, perHit: 4 },
};

export const rankOf = (points) => { let r = -1; TUNING.ranks.forEach(([, , at], i) => { if (points >= at) r = i; }); return r; };
/** Points for one hit or kill (pure, for tests). ctx: { kill, head, far, mounted, focus, multi, fresh, stale } */
export function scoreOf(ctx) {
  const T = TUNING;
  let p = ctx.kill ? T.kill + (ctx.head ? T.headKill : 0) : T.hit + (ctx.head ? T.head : 0);
  if (ctx.far) p += T.far; if (ctx.mounted) p += T.mounted; if (ctx.focus) p += T.focus; if (ctx.kill && ctx.multi) p += T.multi;
  return Math.round(p * (ctx.stale ? T.stale : ctx.fresh ? T.fresh : 1));
}

const CSS = `
.sd-style{position:absolute;right:calc(18px + var(--safe-right,0px));top:30%;text-align:right;pointer-events:none;opacity:0;transition:opacity .35s;font-family:Rye,Georgia,serif;color:#f3e3c3;text-shadow:0 2px 6px rgba(0,0,0,.7)}
.sd-style.on{opacity:1}
.sd-style b{display:block;font-size:56px;line-height:1;color:#e0b04a;letter-spacing:2px}
.sd-style b.pop{animation:sdpop .35s ease-out}
.sd-style i{display:block;font-style:normal;font-size:15px;margin-top:2px}
.sd-style u{display:block;margin:6px 0 0 auto;width:120px;height:4px;background:rgba(0,0,0,.45);text-decoration:none}
.sd-style u span{display:block;height:100%;background:#c8463a}
.sd-style em{display:block;font-style:normal;font-size:14px;margin-top:6px;color:#fff}
.sd-style.r4 b,.sd-style.r5 b,.sd-style.r6 b{color:#ff6a3d}
@keyframes sdpop{0%{transform:scale(1.6)}100%{transform:scale(1)}}
`;

export default class Style extends System {
  constructor(game) {
    super(game);
    this.points = 0; this.rank = -1; this.best = -1; this.since = 99; this.recent = []; this.guns = []; this.sameGun = 0;
    this.can = null; this.cans = []; this.bestJuggle = 0; this.stats = { kills: 0, sss: 0, tossed: 0, jackpots: 0 };
  }
  async init() {
    const g = this.game;
    if (!document.getElementById('sd-style-css')) { const s = document.createElement('style'); s.id = 'sd-style-css'; s.textContent = CSS; document.head.append(s); }
    this.el = document.createElement('div'); this.el.className = 'sd-style';
    this.el.innerHTML = '<b></b><i></i><u><span></span></u><em></em>';
    (g.ui.hud || g.ui.root).append(this.el);
    [this.$letter, this.$name, this.$bar, this.$juggle] = [this.el.querySelector('b'), this.el.querySelector('i'), this.el.querySelector('u span'), this.el.querySelector('em')];
    const pl = () => g.player?.entity;
    g.events.on(EVENTS.COMBAT_HIT, (e) => { if (e?.source && e.source === pl() && this._foe(e.target) && !e.killed) this._hit(e, false); });
    g.events.on(EVENTS.COMBAT_KILL, (e) => { if (e?.source && e.source === pl() && this._foe(e.target)) this._hit(e, true); });
    g.events.on(EVENTS.PLAYER_DAMAGED, (e) => { if ((e?.amount ?? 0) >= TUNING.hurtAt) this._hurt(); });
    g.debug?.addTuning('Style', TUNING);
  }

  // ---------------------------------------------------------------- the meter
  _foe(t) { return !!t && t.type === 'npc' && (t.hostile || t.faction === 'outlaw'); }
  _hit(e, kill) {
    if (!TUNING.enabled) return;
    const g = this.game, now = g.now ?? performance.now() / 1000, w = e.weaponId || 'fists';
    const fresh = this.guns.length >= 2 && !this.guns.slice(-2).includes(w);
    if (kill) { this.sameGun = this.guns.at(-1) === w ? this.sameGun + 1 : 1; this.guns.push(w); if (this.guns.length > 6) this.guns.shift(); }
    else if (!this.guns.length) this.guns.push(w);
    this.recent = this.recent.filter((t) => now - t < TUNING.multiWindow);
    const multi = kill && this.recent.length > 0; if (kill) this.recent.push(now);
    const dist = e.distance ?? (e.target?.position && g.player?.position ? e.target.position.distanceTo(g.player.position) : 0);
    this.add(scoreOf({ kill, head: e.zone === 'head' || e.headshot, far: dist >= TUNING.farAt, mounted: g.player?.state === 'mounted', focus: !!g.sys('focus')?.active, multi, fresh, stale: kill && this.sameGun >= TUNING.staleAfter }));
    if (kill) this.stats.kills++;
  }
  /** Adds style points (a hit, a kill, a juggled can). */
  add(p) {
    if (!TUNING.enabled || !(p > 0)) return;
    this.points = Math.min(TUNING.cap, this.points + p); this.since = 0;
    this._rank();
  }
  _hurt() { if (this.rank < 0) return; const r = Math.max(-1, this.rank - 1); this.points = r < 0 ? 0 : TUNING.ranks[r][2]; this._rank(true); }
  _rank(quiet = false) {
    const r = rankOf(this.points);
    if (r !== this.rank) {
      const up = r > this.rank; this.rank = r;
      if (r > this.best) this.best = r;
      if (r === TUNING.ranks.length - 1) this.stats.sss++;
      if (up && !quiet && this.$letter) { this.$letter.classList.remove('pop'); void this.$letter.offsetWidth; this.$letter.classList.add('pop'); this.game.audio?.play?.('ui_click', { volume: 0.5 }); }
    }
  }
  get rankLetter() { return this.rank >= 0 ? TUNING.ranks[this.rank][0] : ''; }

  // ---------------------------------------------------------------- the can
  /** Tosses a tin can from the satchel up in front of Eli, to be kept in the air with bullets. */
  toss(itemId = 'tin_can') {
    const g = this.game, pl = g.player, inv = g.sys('inventory');
    if (this.can || !pl?.position || pl.state === 'dead') return false;
    if (inv?.count && inv.count(itemId) <= 0) { g.ui.notify('No tin cans. Kettle & Sons sells them.'); return false; }
    inv?.remove?.(itemId, 1);
    const C = TUNING.can, f = new THREE.Vector3(-Math.sin(pl.yaw), 0, -Math.cos(pl.yaw));
    const mesh = propPiece('tin_can') || fallbackCan();
    mesh.position.copy(pl.position).addScaledVector(f, C.ahead); mesh.position.y += C.height;
    mesh.userData.noDecal = true;
    g.scene.add(mesh);
    const col = g.physics.addCollider({ type: 'box', position: mesh.position, size: new THREE.Vector3(C.box, C.box, C.box), surface: 'metal', tag: 'target', object: mesh });
    const can = { mesh, col, v: new THREE.Vector3(f.x * C.out, C.up, f.z * C.out), spin: new THREE.Vector3(2 + Math.random() * 3, Math.random() * 2, 1 + Math.random() * 2), hits: 0, t: 0, jackpot: false };
    mesh.userData.onHit = (hit) => this._bump(can, hit);
    this.can = can; this.stats.tossed++;
    g.audio?.play?.('item_pickup', { volume: 0.5 });
    if (!this._hinted) { this._hinted = true; g.ui.notify('Shoot the can. Every hit knocks it higher. Focus (V) helps.', { duration: 3.5 }); }
    return true;
  }
  _bump(can, hit) {
    if (can !== this.can) return;
    const C = TUNING.can, d = hit?.direction;
    can.hits++; can.v.y = Math.max(can.v.y, 0) * C.keep + C.bump; // quick hits don't stack: it hops, it doesn't fly
    if (d) { can.v.x = can.v.x * 0.5 + d.x * C.push; can.v.z = can.v.z * 0.5 + d.z * C.push; }
    can.spin.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 18);
    this.add(C.points + can.hits * C.perHit);
    if (can.hits >= C.jackpot && !can.jackpot) { can.jackpot = true; this.jackpot(); }
  }
  /** Eli's line for something done in style. */
  jackpot() {
    const g = this.game; this.stats.jackpots++;
    const social = g.get('social'); if (social?.eliSay) social.eliSay('Jackpot.'); else g.ui.subtitle?.('Eli', 'Jackpot.', 2);
  }
  _land(can) {
    const g = this.game;
    g.physics.removeCollider(can.col); can.col = null; can.mesh.userData.onHit = null;
    g.audio?.play?.('impact_metal', { position: can.mesh.position, volume: 0.6 });
    const best = can.hits > this.bestJuggle; if (best) this.bestJuggle = can.hits;
    g.ui.notify(can.hits ? `Kept it up ${can.hits} time${can.hits > 1 ? 's' : ''}${best && can.hits > 1 ? ' (your best)' : ''}.` : 'The can lands in the dirt.', { duration: 2.5 });
    this.cans.push({ mesh: can.mesh, t: TUNING.can.linger }); this.can = null;
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    const g = this.game;
    // the meter
    this.since += dt;
    if (this.points > 0 && this.since > TUNING.hold) { this.points = Math.max(0, this.points - TUNING.drain[Math.max(0, this.rank)] * dt); this._rank(true); }
    if (this.points <= 0 && this.best >= 0 && !this.can) { if (this.best === TUNING.ranks.length - 1) this.jackpot(); this.best = -1; }
    // the can in the air (dt is scaled, so Focus slows it too)
    const can = this.can;
    if (can) {
      const C = TUNING.can; can.t += dt;
      can.v.y -= C.gravity * dt; can.mesh.position.addScaledVector(can.v, dt);
      can.mesh.rotation.x += can.spin.x * dt; can.mesh.rotation.y += can.spin.y * dt; can.mesh.rotation.z += can.spin.z * dt;
      if (can.col) g.physics.moveCollider?.(can.col, can.mesh.position);
      const p = can.mesh.position, ground = g.sys('terrain')?.getHeightAt?.(p.x, p.z) ?? -1e9;
      if ((can.v.y < 0 && p.y <= ground + 0.05) || can.t > 30) { p.y = Math.max(p.y, ground + 0.05); can.mesh.rotation.set(Math.PI / 2, can.mesh.rotation.y, 0); this._land(can); }
    }
    for (let i = this.cans.length - 1; i >= 0; i--) { const c = this.cans[i]; if ((c.t -= dt) <= 0) { c.mesh.removeFromParent(); this.cans.splice(i, 1); } }
    // the widget
    if (!this.el) return;
    const show = TUNING.enabled && (this.rank >= 0 || !!this.can) && g.state === 'playing';
    this.el.classList.toggle('on', show);
    if (show) {
      const r = this.rank, R = TUNING.ranks;
      this.$letter.textContent = r >= 0 ? R[r][0] : ''; this.$name.textContent = r >= 0 ? R[r][1] : '';
      const lo = r >= 0 ? R[r][2] : 0, hi = r + 1 < R.length ? R[r + 1][2] : TUNING.cap;
      this.$bar.style.width = `${Math.round(100 * Math.min(1, Math.max(0, (this.points - lo) / Math.max(1, hi - lo))))}%`;
      this.$juggle.textContent = this.can ? `Can ×${this.can.hits}` : '';
      this.el.className = `sd-style on r${Math.max(0, r)}`;
    }
  }
  serialize() { return { bestJuggle: this.bestJuggle, stats: this.stats }; }
  deserialize(d) { if (!d) return; this.bestJuggle = d.bestJuggle || 0; if (d.stats) Object.assign(this.stats, d.stats); }
  dispose() { this.el?.remove(); if (this.can?.col) this.game.physics.removeCollider(this.can.col); }
}

/** A tin can when the prop kit isn't loaded. */
function fallbackCan() {
  const g = new THREE.Group();
  const tin = new THREE.MeshStandardMaterial({ color: 0xb9b6ad, metalness: 0.85, roughness: 0.35 }), label = new THREE.MeshStandardMaterial({ color: 0xa8321f, roughness: 0.7 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.11, 14), tin); g.add(body);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0385, 0.0385, 0.07, 14, 1, true), label); g.add(band);
  g.name = 'tin can'; return g;
}
