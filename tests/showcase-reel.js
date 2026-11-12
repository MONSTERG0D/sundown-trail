/**
 * Showcase reel for the website (developer tool, not loaded by the game).
 * Runs on tests/test-horse.html?world=1 together with tests/showcase-tools.js:
 *   const S = await import('/tests/showcase-tools.js'); const R = await import('/tests/showcase-reel.js');
 *   R.install(S, 1920, 1080);  then for each frame f: const text = R.frame(f / 30); S.step(1, 30); S.still('image/jpeg', 0.95, text)
 * Six shots, 30 s: golden-hour gallop toward Greywind (title), river gallop, walking orbit, townsfolk,
 * storm canter with lightning, moonlit night (end title, fade to black). Everything is stepped with a fixed time
 * step, so any machine renders the same frames.
 */
import * as THREE from 'three';
import { TUNING as POSTFX } from '../src/render/PostFX.js';
import { TUNING as WEATHER } from '../src/world/Weather.js';
import { TUNING as SKY } from '../src/world/Sky.js';
import { WORLD } from '../src/data/world.js';

export const TUNING = {
  fps: 30,
  fade: 0.3,            // seconds of dip-to-black at each cut
  quality: 'high',
  motionBlur: 0,        // offline frames: keep the image crisp
  title: 'Sundown Trail',
  tagline: 'An open-world western, built entirely in code',
  endLine: 'Three.js · procedural world, characters and horses · built with Claude',
};

const lerp = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t));
const sm = (t) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

let g, S, H, T, sky, Wx, pl, hs, ranch, shots, cur = -1, path = null, pathGait = 3, noDust = false, npcs = [];

/** Densifies a polyline so the path follower gets a point every `step` metres. */
function dens(pts, step = 8) {
  const o = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
    for (let k = 0; k < n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  o.push(pts[pts.length - 1]);
  return o;
}
const near = (pts, x, z) => { let bi = 0, bd = Infinity; pts.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; bi = i; } }); return bi; };
const setCam = (p, t, fov) => { window.__cam = { p, t, fov }; };

// ---------- camera moves (all relative to the horse; model forward is −Z)
function chase(back = 8, side = -1.5, up = 1.2, fov = 40, ty = 1.4, ahead = 12) {
  const p = H.position, c = Math.cos(H.yaw), sn = Math.sin(H.yaw);
  const x = p.x + sn * back + side * c, z = p.z + c * back - side * sn, gy = T.getHeightAt(x, z);
  setCam([x, Math.max(gy + 0.7, p.y + up), z], [p.x - sn * ahead, p.y + ty, p.z - c * ahead], fov);
}
function track(side = 6, up = 1.8, ahead = 3, fov = 40, ty = 1.3, look = 1.5) {
  const p = H.position, c = Math.cos(H.yaw), sn = Math.sin(H.yaw);
  const x = p.x + side * c - ahead * sn, z = p.z - side * sn - ahead * c, gy = T.getHeightAt(x, z);
  setCam([x, Math.max(gy + 0.6, p.y + up), z], [p.x - sn * look, p.y + ty, p.z - c * look], fov);
}

// ---------- staging
function clearNpcs() { for (const h of npcs) h.dispose?.(); npcs = []; }
function dismountAt(x, z) { if (pl.state === 'mounted') hs._finishDismount(H, new THREE.Vector3(x, T.getHeightAt(x, z), z)); }
/** Puts Eli on Juniper at path index `i`, riding along the path at `gait`, then warms the gaits up for `warm` frames. */
function mountAt(pts, i, gait, warm = 8, hour) {
  const s = pts[i], n = pts[Math.min(pts.length - 1, i + 1)];
  dismountAt(s[0], s[1]);
  pl.teleport(s[0], s[1]);
  H.position.set(s[0], T.getHeightAt(s[0], s[1]), s[1]);
  H.yaw = Math.atan2(-(n[0] - s[0]), -(n[1] - s[1])); H.animator.teleported(); pl.yaw = H.yaw;
  hs.mountPlayer(H, { instant: true });
  path = { pts, i: Math.min(pts.length - 1, i + 1) }; pathGait = gait;
  H.controller.speed = H.controller.gaitSpeed(gait);
  if (hour !== undefined) sky.setTime(hour);
  for (let k = 0; k < warm; k++) S.step(1, TUNING.fps);
}

function buildShots() {
  const rev = ranch.slice().reverse();
  return [
    { dur: 5.5, // golden-hour gallop toward the Greywind peaks, title card
      setup() { noDust = true; Wx.set('clear', 0.01); mountAt(ranch, near(ranch, -79, -66), 3, 12, 17.9); },
      cam(t) { chase(7.5, lerp(-1.0, -2.6, t / 5.5), lerp(1.3, 0.95, t / 5.5), 42, 1.6, 14); },
      text(t) { const a = sm((t - 0.8) / 1.2) * (1 - sm((t - 4.6) / 0.8)); return { title: TUNING.title, sub: TUNING.tagline, alpha: a, vignette: a }; } },
    { dur: 5, // side-tracking gallop near the river
      setup() { noDust = false; mountAt(ranch, near(ranch, 34, 49), 3, 12, 17.25); },
      cam(t) { track(lerp(9.5, 8.5, t / 5), 1.6, lerp(7, 4, t / 5), 34, 1.25, 0); } },
    { dur: 4.5, // walking orbit: horse and rider up close, Greywind behind
      setup() { mountAt(ranch, 28, 0, 20, 18.1); },
      cam(t) {
        const e = sm(t / 4.5), p = H.position, a = H.yaw + 0.55 + e * 1.0, d = 6.2 - e * 0.8;
        const x = p.x - Math.sin(a) * d, z = p.z - Math.cos(a) * d, gy = T.getHeightAt(x, z);
        setCam([x, Math.max(gy + 0.5, p.y + 1.0), z], [p.x, p.y + 1.45, p.z], 34);
      } },
    { dur: 4.5, // townsfolk gathered by the ranch road, Juniper waiting
      setup() {
        sky.setTime(17.4); const b = [-60, 20];
        dismountAt(b[0], b[1]); path = null; H.controller.speed = 0;
        pl.teleport(b[0], b[1]); pl.human.object3d.position.copy(pl.position); pl.human.teleported(); pl.human.setState('idle', { fade: 0.01 });
        pl.yaw = -2.4; pl.object3d.rotation.y = -2.4;
        const x = b[0] + 1.8, z = b[1] - 4.6; H.position.set(x, T.getHeightAt(x, z), z); H.yaw = -1.75; H.animator.teleported();
        const C = g.get('characters'); clearNpcs();
        const roles = [['rancher', -2.2, 0.6, 'talk'], ['lawman', -3.6, -1.4, 'idle'], ['townswoman', -1.0, -2.6, 'talk'], ['outlaw', 1.6, -3.8, 'idle'], ['worker', -4.8, 0.9, 'idle']];
        npcs = roles.map(([r, dx, dz, st], i) => {
          const h = C.createHuman({ seed: `show-${r}-${i}`, role: r }), x2 = b[0] + dx, z2 = b[1] + dz;
          h.object3d.position.set(x2, T.getHeightAt(x2, z2), z2); h.object3d.rotation.y = Math.atan2(-(b[0] - x2), -(b[1] - z2));
          h.setState(st); h.lookAt(new THREE.Vector3(b[0], T.getHeightAt(b[0], b[1]) + 1.6, b[1]));
          return h;
        });
        for (let k = 0; k < 20; k++) S.step(1, TUNING.fps);
      },
      cam(t) { const b = [-60, 20], gy = T.getHeightAt(b[0], b[1]), k = t / 4.5; setCam([b[0] + lerp(4.6, 3.4, k), gy + 1.6, b[1] + lerp(6.2, 4.6, k)], [b[0] - 1.4, gy + 1.25, b[1] - 1.2], 44); } },
    { dur: 5, // storm canter with a lightning strike on the horizon
      setup() {
        clearNpcs(); Wx.set('storm', 0.01); mountAt(rev, near(rev, -330, -150), 2, 0, 16.5);
        for (let k = 0; k < 30; k++) { track(8, 1.0, 2, 36, 1.3, 1); S.step(1, TUNING.fps); }
        this.struck = false;
      },
      cam(t) {
        track(8, 1.0, lerp(2, 0, t / 5), 36, 1.3, 1);
        if (t > 2.2 && !this.struck) { this.struck = true; const p = H.position, y = H.yaw; Wx.strike(new THREE.Vector3(p.x - Math.sin(y) * 110 - Math.cos(y) * 50, 0, p.z - Math.cos(y) * 110 + Math.sin(y) * 50)); }
      } },
    { dur: 5.5, // moonlit night: tilt up from horse and rider to the stars, end title
      setup() { Wx.set('clear', 0.01); Wx.afterStorm = 0; Wx._rainbowDue = false; sky.setTime(22.8); path = null; H.controller.speed = 0; for (let k = 0; k < 20; k++) S.step(1, TUNING.fps); },
      cam(t) { const p = H.position, c = Math.cos(H.yaw), sn = Math.sin(H.yaw), k = sm(t / 5.5); setCam([p.x + c * 4.5 + sn * 2, p.y + 0.7, p.z - sn * 4.5 + c * 2], [p.x, p.y + lerp(1.4, 3.6, k), p.z], 55); },
      text(t) { const a = sm((t - 1.6) / 1.2); return { title: TUNING.title, sub: TUNING.endLine, alpha: a, vignette: a * 0.6, black: sm((t - 4.9) / 0.6) }; } },
  ];
}

/** Prepares the test page: fixed render size, quality, no motion blur, path-following horse, dust switch. */
export function install(tools, width = 1920, height = 1080) {
  S = tools; g = window.__game; H = window.__horse;
  g.setState('playing');
  g.settings?.set?.('quality', TUNING.quality); g.applyQuality();
  S.setup(g, width, height);
  POSTFX.motionBlur = TUNING.motionBlur; WEATHER.rainbows = false; WEATHER.auto = false; SKY.freezeTime = true;
  T = g.sys('terrain'); sky = g.sys('sky'); Wx = g.sys('weather'); pl = g.player; hs = g.get('horses');
  ranch = dens(WORLD.roads.find((r) => r.id === 'ranchRoad').points);
  const vfx = g.sys('vfx'), spawn0 = vfx.spawn.bind(vfx);
  vfx.spawn = (n, o) => (noDust && n === 'hoof_dust') ? { stop() {}, setPosition() {} } : spawn0(n, o);
  const ctrl = H.controller;
  ctrl.update = (dt) => { // follow the scripted road at the scripted gait
    if (!path) { ctrl.speed += Math.max(-5 * dt, Math.min(5 * dt, -ctrl.speed)); ctrl._move(dt, ctrl.speed); return; }
    const p = H.position; let tgt = path.pts[path.i];
    if (Math.hypot(tgt[0] - p.x, tgt[1] - p.z) < 6 && path.i < path.pts.length - 1) { path.i++; tgt = path.pts[path.i]; }
    const des = Math.atan2(-(tgt[0] - p.x), -(tgt[1] - p.z)); let d = des - H.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    H.yaw += Math.max(-0.9 * dt, Math.min(0.9 * dt, d * 1.5));
    const want = ctrl.gaitSpeed(pathGait); ctrl.speed += Math.max(-5 * dt, Math.min(3 * dt, want - ctrl.speed)); ctrl._move(dt, ctrl.speed);
  };
  return reset();
}

/** Rebuilds the shot list; returns the reel length in seconds. */
export function reset() {
  cur = -1; shots = buildShots();
  let t = 0; for (const s of shots) { s.start = t; t += s.dur; }
  return t;
}

/** Stages and frames time `t` (seconds); returns the overlay text for S.still / S.record. */
export function frame(t) {
  let i = shots.findIndex((s) => t >= s.start && t < s.start + s.dur); if (i < 0) i = shots.length - 1;
  const s = shots[i];
  if (i !== cur) { cur = i; s.setup.call(s); }
  const lt = t - s.start; s.cam.call(s, lt);
  const txt = s.text ? s.text.call(s, lt) : {};
  const F = TUNING.fade, edge = Math.min(lt, s.dur - lt);
  const black = i === 0 && lt < F ? 1 - lt / F : (edge < F ? (1 - edge / F) * 0.9 : 0);
  return { ...txt, black: Math.max(black, txt.black || 0) };
}
