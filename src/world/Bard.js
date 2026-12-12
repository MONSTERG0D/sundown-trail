import * as THREE from 'three';
import System from '../core/System.js';
import { WORLD } from '../data/world.js';
import { BARD, TUNES, bardTree } from '../data/bard.js';
import { armIK } from '../combat/HandIK.js';
import { applyBaked } from '../render/BakedMaps.js';

/**
 * The bard of the Singing Stone (Part 26d). Sigrun Vik, a timber feller's daughter from the Greywind Lumber Camp, sits
 * on a rock on a snowy ledge above the camp in a fur mantle and plays her farmor's tagelharpa (a bowed lyre with
 * horsehair strings) from morning until the small hours. The Spawner brings her (src/ai/Spawner.js); this system gives
 * her the lyre, the bow and the mantle, poses her hands on them (the left through the lyre's window, the right drawing
 * the bow, in time with the notes), plays her tunes (src/data/bard.js) on the music bank's tagelharpa from where she
 * sits, with the mountain's echo, and lets you talk to her: ask about the lyre, ask for a tune, or hear the old song
 * of the mare, the night visitor (the first word of Somna). While you can hear her the score is silent.
 * API: npc, playing, audible, tune (the id playing), request(id), stats.
 */
export const TUNING = {
  enabled: true, level: 0.62, droneLevel: 0.26, refDistance: 7, rolloff: 0.85, lookahead: 0.35,
  echo: 0.3, echoDelay: 0.43, echoFeedback: 0.32, echoTone: 2200, pause: [5, 12],
  lyreLength: 0.56, bowReach: [0.1, 0.4], ik: true,
};

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4();
const _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3(), _t = new THREE.Vector3(), _pole = new THREE.Vector3();

/** Fur painted once: strands falling down the cape, darker roots, a ragged lower edge (alpha). */
function furTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#6f604f'; x.fillRect(0, 0, 256, 232);
  let s = 7; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 2600; i++) {
    const px = R() * 256, py = R() * 236, len = 8 + R() * 22, l = 30 + R() * 38, w = 0.8 + R() * 1.4;
    x.strokeStyle = `hsla(${28 + R() * 12},${12 + R() * 14}%,${l}%,${0.35 + R() * 0.4})`; x.lineWidth = w;
    x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + (R() - 0.5) * 6, py + len * 0.5, px + (R() - 0.5) * 8, py + len); x.stroke();
  }
  for (let i = 0; i < 90; i++) { // ragged tips hanging below the edge
    const px = R() * 256, len = 10 + R() * 22; x.strokeStyle = `hsla(30,14%,${45 + R() * 25}%,0.95)`; x.lineWidth = 2 + R() * 3;
    x.beginPath(); x.moveTo(px, 220); x.lineTo(px + (R() - 0.5) * 6, 222 + len); x.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}

/** The lyre in its own frame: +Y from the foot (0) to the head, +Z the front (strings), the window in the upper half. */
function lyreGroup(L, wood, string, dark) {
  const g = new THREE.Group(); g.name = 'Tagelharpa';
  const k = L / 0.64, rr = (sh, x0, y0, x1, y1, r) => { sh.moveTo(x0 + r, y0); sh.lineTo(x1 - r, y0); sh.quadraticCurveTo(x1, y0, x1, y0 + r); sh.lineTo(x1, y1 - r); sh.quadraticCurveTo(x1, y1, x1 - r, y1); sh.lineTo(x0 + r, y1); sh.quadraticCurveTo(x0, y1, x0, y1 - r); sh.lineTo(x0, y0 + r); sh.quadraticCurveTo(x0, y0, x0 + r, y0); };
  const body = new THREE.Shape(); rr(body, -0.08 * k, 0, 0.08 * k, L, 0.045 * k);
  const hole = new THREE.Path(); rr(hole, -0.055 * k, 0.4 * k, 0.035 * k, 0.55 * k, 0.02 * k); body.holes.push(hole);
  const depth = 0.045 * k, geo = new THREE.ExtrudeGeometry(body, { depth, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1, curveSegments: 6 });
  geo.translate(0, 0, -depth / 2);
  const front = depth / 2 + 0.004;
  g.add(new THREE.Mesh(geo, wood));
  const box = (w, h, d, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m; };
  box(0.06 * k, 0.04 * k, 0.008, 0, 0.06 * k, front + 0.004, dark);            // tailpiece
  box(0.075 * k, 0.006, 0.016, 0, 0.2 * k, front + 0.008, dark);             // bridge
  for (const sx of [-0.022, 0, 0.022]) {
    box(0.0016, 0.54 * k, 0.0016, sx * k, (0.08 + 0.27) * k, front + 0.016, string); // horsehair over the window
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.035, 6), dark); peg.rotation.x = Math.PI / 2; peg.position.set(sx * 1.35 * k, 0.615 * k, front + 0.01); g.add(peg);
  }
  g.userData = { length: L, front, window: new THREE.Vector3(-0.01 * k, 0.475 * k, 0), contact: new THREE.Vector3(0, 0.29 * k, front + 0.017) };
  return g;
}

/** The bow in its own frame: the hand at the origin, the stick arching toward −X, the hair underneath (−Y). */
function bowGroup(stickMat, hairMat) {
  const g = new THREE.Group(); g.name = 'Lyre bow';
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0.02, 0, 0), new THREE.Vector3(-0.27, 0.035, 0), new THREE.Vector3(-0.56, 0.002, 0)]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.0055, 5, false), stickMat));
  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.002, 0.008), hairMat); hair.position.set(-0.27, -0.012, 0); g.add(hair);
  const frog = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.02, 0.016), stickMat); frog.position.set(-0.005, -0.006, 0); g.add(frog);
  return g;
}

/** A fur mantle round the shoulders, open at the front (+Z), in a frame at the base of the neck (+Y up, +X right). */
function mantleMesh(mat) {
  const rings = 8, segs = 22, gap = 0.62, drop = 0.34, pos = [], uv = [], idx = [];
  for (let i = 0; i <= rings; i++) {
    const h = (i / rings) * drop, r = 0.115 + 0.165 * Math.pow(h / drop, 0.55);
    for (let j = 0; j <= segs; j++) {
      const a = gap + (j / segs) * (Math.PI * 2 - 2 * gap); // from the front-left round the back to the front-right
      pos.push(Math.sin(a) * r * 1.12, -h + 0.05 * Math.cos(a) * (h / drop), Math.cos(a) * r * 0.82 - 0.02); uv.push((j / segs) * 3, 1 - i / rings * 0.9);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) { const a = i * (segs + 1) + j, b = a + segs + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const g = new THREE.Group(); g.name = 'Fur mantle';
  const cape = new THREE.Mesh(geo, mat); cape.castShadow = true; g.add(cape);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.045, 6, 18, Math.PI * 2 - 2 * gap), mat); // a thick roll of fur at the neck
  collar.rotation.set(Math.PI / 2, 0, Math.PI / 2 + gap); collar.position.y = -0.02; collar.scale.set(1, 0.86, 1); g.add(collar);
  return g;
}

export default class Bard extends System {
  constructor(game) {
    super(game);
    this.npc = null; this.playing = false; this.audible = false; this.tune = null; this._request = null;
    this.stats = { notes: 0, tunes: 0 }; this.strokes = []; this._resumeAt = 0;
  }

  async init() {
    const g = this.game, T = g.get('terrain');
    if (!TUNING.enabled || !T?.getHeightAt || !WORLD.locations.singingStone) { this.skipped = !TUNING.enabled ? 'disabled' : 'no terrain'; return; }
    this.terrain = T;
    const wood = new THREE.MeshStandardMaterial({ color: 0x9a6a40, roughness: 0.7 }); applyBaked(wood, 'wood'); wood.color.set(0x9a6a40);
    const dark = new THREE.MeshStandardMaterial({ color: 0x3a2416, roughness: 0.6 }), string = new THREE.MeshStandardMaterial({ color: 0xe6dfcc, roughness: 0.9 });
    const fur = new THREE.MeshStandardMaterial({ map: furTexture(), roughness: 1, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xffffff });
    this.mats = { wood, dark, string, fur };
    this.lyre = lyreGroup(TUNING.lyreLength, wood, string, dark);
    this.bow = bowGroup(dark, string);
    this.mantle = mantleMesh(fur);
    for (const o of [this.lyre, this.bow, this.mantle]) { o.visible = false; o.matrixAutoUpdate = false; o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); g.scene.add(o); }
    this._seat();
    g.get('dialogue')?.register?.(bardTree((id) => this.request(id)));
    g.debug?.addTuning('Bard', TUNING);
    this.ready = true;
  }

  /** Asks for a tune (from the dialogue): she plays it next. */
  request(id) { if (TUNES[id]) this._request = id; }

  /** Her rock and her lantern on the ledge. */
  _seat() {
    const g = this.game, T = this.terrain, y = T.getHeightAt(BARD.x, BARD.z);
    const fx = -Math.sin(BARD.yaw), fz = -Math.cos(BARD.yaw), rx = -fz, rz = fx; // her front and her right (she faces −Z turned by yaw)
    const stone = new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: 0.95 }); applyBaked(stone, 'stone_ashlar'); stone.color.set(0x8d8a84);
    const rockGeo = new THREE.DodecahedronGeometry(0.5, 0); rockGeo.scale(1.15, 0.86, 1.0);
    const rock = new THREE.Mesh(rockGeo, stone); rock.position.set(BARD.x - fx * 0.06, y + 0.47 - 0.43, BARD.z - fz * 0.06); rock.rotation.y = 0.7; rock.castShadow = rock.receiveShadow = true; rock.name = 'Singing Stone seat';
    g.scene.add(rock);
    // a storm lantern in the snow at her right hand, lit from dusk
    const lx = BARD.x + rx * 0.8 + fx * 0.25, lz = BARD.z + rz * 0.8 + fz * 0.25, ly = T.getHeightAt(lx, lz);
    const iron = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.6, metalness: 0.6 });
    this.glass = new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffa04a, emissiveIntensity: 0, roughness: 0.2, transparent: true, opacity: 0.85 });
    const lamp = new THREE.Group(); lamp.name = 'Storm lantern';
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.04, 10), iron); base.position.y = 0.02; lamp.add(base);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.16, 10), this.glass); glass.position.y = 0.12; lamp.add(glass);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.07, 10), iron); cap.position.y = 0.235; lamp.add(cap);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.006, 4, 12, Math.PI), iron); ring.position.y = 0.3; lamp.add(ring);
    lamp.position.set(lx, ly - 0.01, lz); g.scene.add(lamp);
    const towns = g.get('towns'); if (towns?.lamps) towns.lamps.push({ pos: new THREE.Vector3(lx, ly + 0.14, lz), town: null, interior: false, post: true, scale: 0.6 });
    this.home = new THREE.Vector3(BARD.x, y, BARD.z);
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    if (!this.ready) return;
    const g = this.game, npcs = g.get('npcs'), n = npcs?.byId?.get?.(BARD.id) || null;
    if (n !== this.npc) this._bind(n);
    const sky = g.get('sky'), night = sky ? Math.max(sky.night || 0, 1 - Math.min(1, (sky.daylight ?? 1) * 1.6)) : 0;
    this.glass.emissiveIntensity = night * 1.6;
    const dlg = g.get('dialogue'), talking = !!(dlg?.active && dlg.npc === n);
    const sitting = !!n && !n.dead && n.posing === 'sit' && !n.horse;
    this.playing = sitting && !talking && n.brain?.state === 'schedule';
    this.audible = this.playing && g.player.position.distanceTo(n.position) < BARD.hearing;
    if (n?.human && sitting) {
      if (this.playing && n.human.upperState !== 'playLyre') n.human.setState('playLyre');
      else if (!this.playing && n.human.upperState === 'playLyre') n.human.stopUpper(0.4);
      if (n.groundSpeed < 0.05 && Math.hypot(n.position.x - this.home.x, n.position.z - this.home.z) < 1.2) { n.position.x = this.home.x; n.position.z = this.home.z; } // on her rock
    }
    this._music(dt);
  }

  lateUpdate() {
    if (!this.ready) return;
    const n = this.npc, h = n?.human, sitting = !!n && !n.dead && n.posing === 'sit' && !!h && h.object3d.visible !== false;
    this.lyre.visible = this.bow.visible = sitting;
    this.mantle.visible = !!h && !n.dead;
    if (!h || n.dead) return;
    const bone = (name, out) => { const b = h.getBone(name); return b ? b.getWorldPosition(out) : null; };
    const sl = bone('upperArmL', new THREE.Vector3()), sr = bone('upperArmR', new THREE.Vector3()), neck = bone('neck', _d);
    if (!sl || !sr || !neck) return;
    // her frame: right along the shoulders, front from up × right
    _right.subVectors(sr, sl).setY(0); if (_right.lengthSq() < 1e-6) _right.set(1, 0, 0); _right.normalize();
    _fwd.crossVectors(_up, _right).normalize();
    const sw = sr.distanceTo(sl);
    _m.makeBasis(_X.copy(_right).negate(), _up, _fwd); _m.setPosition(neck.x, neck.y - 0.03, neck.z); // (left, up, front) is right-handed
    this.mantle.matrix.copy(_m).scale(_v.setScalar(Math.min(1.15, Math.max(0.9, sw / 0.32)))); this.mantle.matrixWorldNeedsUpdate = true;
    if (!sitting) return;
    // the lyre stands on her left thigh and leans back against her left shoulder
    const hip = bone('thighL', _a), knee = bone('shinL', _b), chest = bone('chest', _c);
    if (!hip || !knee || !chest) return;
    const B = hip.clone().lerp(knee, 0.62).addScaledVector(_up, 0.085).addScaledVector(_right, -0.02);
    const Tp = sl.clone().addScaledVector(_fwd, 0.13).addScaledVector(_right, -0.06).addScaledVector(_up, -0.06); void chest;
    _Y.subVectors(Tp, B).normalize();
    _Z.copy(_fwd).addScaledVector(_Y, -_fwd.dot(_Y)).normalize();
    _X.crossVectors(_Y, _Z).normalize();
    _m.makeBasis(_X, _Y, _Z); _m.setPosition(B);
    this.lyre.matrix.copy(_m); this.lyre.matrixWorldNeedsUpdate = true;
    const U = this.lyre.userData, toWorld = (p, out) => out.copy(p).applyMatrix4(this.lyre.matrix);
    // the bow: across the strings, the hand moving with the note being bowed
    const s = this._stroke(), [r0, r1] = TUNING.bowReach;
    const bowDir = _v.copy(_right).addScaledVector(_Y, -_right.dot(_Y)).addScaledVector(_Z, -_right.dot(_Z)).normalize();
    const C = toWorld(U.contact, new THREE.Vector3()), H = C.clone().addScaledVector(bowDir, r0 + (r1 - r0) * s).addScaledVector(_Z, 0.012);
    const bx = bowDir.clone(), bz = new THREE.Vector3().crossVectors(bx, _Z).normalize(); // the stick runs along −X from the hand: back across the strings
    _m.makeBasis(bx, _Z, bz); _m.setPosition(H);
    this.bow.matrix.copy(_m); this.bow.matrixWorldNeedsUpdate = true;
    this.bow.visible = this.playing;
    if (!TUNING.ik) return;
    // hands: the left through the window from behind, the right on the bow's frog
    const W = toWorld(U.window, new THREE.Vector3()).addScaledVector(_Z, -0.06).addScaledVector(_Y, -0.03);
    _pole.copy(sl).addScaledVector(_right, -0.45).addScaledVector(_up, -0.35);
    armIK([h.getBone('upperArmL'), h.getBone('lowerArmL'), h.getBone('handL')], W, _pole, 1);
    if (this.playing) {
      _t.copy(H).addScaledVector(bowDir, 0.07).addScaledVector(_Z, 0.035).addScaledVector(_Y, -0.03);
      _pole.copy(sr).addScaledVector(_right, 0.5).addScaledVector(_up, -0.3).addScaledVector(_fwd, -0.1);
      armIK([h.getBone('upperArmR'), h.getBone('lowerArmR'), h.getBone('handR')], _t, _pole, 1);
      if (this.debug) { const hr = h.getBone('handR').getWorldPosition(new THREE.Vector3()), hl = h.getBone('handL').getWorldPosition(new THREE.Vector3()); this.debug = { targetR: _t.toArray().map((v) => +v.toFixed(3)), handR: hr.toArray().map((v) => +v.toFixed(3)), targetL: W.toArray().map((v) => +v.toFixed(3)), handL: hl.toArray().map((v) => +v.toFixed(3)), errR: +hr.distanceTo(_t).toFixed(3), errL: +hl.distanceTo(W).toFixed(3) }; }
    }
  }

  /** Where the bow is in its stroke (0 = at the frog … 1 = at the tip), from the notes the music scheduled. */
  _stroke() {
    const ctx = this.game.audio?.ctx, now = ctx?.state === 'running' ? ctx.currentTime : null;
    if (now !== null && this.strokes.length) {
      for (const k of this.strokes) if (now >= k.t0 && now < k.t1) { const u = (now - k.t0) / (k.t1 - k.t0); return k.dir > 0 ? u : 1 - u; }
      const last = this.strokes[this.strokes.length - 1]; if (now >= last.t1 && now < last.t1 + 1) return last.dir > 0 ? 1 : 0;
    }
    if (!this.playing) return 0.5;
    const t = this.game.now || 0; return 0.5 + 0.5 * Math.sin(t * 2.2); // no sound to follow: an easy bowing
  }

  _bind(n) {
    const g = this.game;
    if (this._talk) { g.interact?.unregister?.(this._talk); this._talk = null; }
    this.npc = n; this._stopMusic();
    if (!n) return;
    this._talk = g.interact?.register?.({ object: n.object3d, radius: 2.4, priority: 0.3, label: 'Talk to Sigrun',
      condition: () => !n.dead && g.player.state === 'onFoot' && !g.get('dialogue')?.active && n.brain?.calm !== false,
      onInteract: () => this.talk() });
  }
  talk() {
    const g = this.game, n = this.npc, dlg = g.get('dialogue'); if (!n || !dlg) return false;
    this._stopMusic();
    return dlg.start('sigrun', { speaker: n, keepPose: true, onEnd: () => { this._resumeAt = (g.audio?.ctx?.currentTime || 0) + 1.6; } });
  }

  // ---------------------------------------------------------------- the music
  _graph(ctx, out) {
    if (this.input) return;
    this.input = ctx.createGain(); this.input.gain.value = 0;
    this.panner = Object.assign(ctx.createPanner(), { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: TUNING.refDistance, rolloffFactor: TUNING.rolloff });
    const delay = ctx.createDelay(1.5), fb = ctx.createGain(), tone = ctx.createBiquadFilter(), wet = ctx.createGain();
    delay.delayTime.value = TUNING.echoDelay; fb.gain.value = TUNING.echoFeedback; tone.type = 'lowpass'; tone.frequency.value = TUNING.echoTone; wet.gain.value = TUNING.echo;
    this.input.connect(this.panner); this.input.connect(delay); delay.connect(tone); tone.connect(fb); fb.connect(delay); tone.connect(wet); wet.connect(this.panner);
    this.panner.connect(out);
  }
  _music() {
    const g = this.game, ctx = g.audio?.ctx, music = g.get('music');
    if (!ctx || ctx.state !== 'running' || !music?.ready || !music.bank?.has?.('tagelharpa') || !music._graph?.()) return; // every lyre sample rendered
    this._graph(ctx, music.master);
    const now = ctx.currentTime;
    this.input.gain.setTargetAtTime(this.audible ? TUNING.level : 0, now, this.audible ? 0.6 : 0.25);
    if (this.npc) { const p = this.lyre.visible ? _v.setFromMatrixPosition(this.lyre.matrix) : this.npc.position; const P = this.panner; if (P.positionX) { P.positionX.value = p.x; P.positionY.value = p.y + 0.3; P.positionZ.value = p.z; } }
    if (!this.audible) { if (this.tune) this._stopMusic(); return; }
    if (!this.tune) {
      if (now < this._resumeAt) return;
      const ids = Object.keys(TUNES), id = this._request || ids[(this.stats.tunes + Math.floor(Math.random() * 2)) % ids.length];
      this._request = null; this._start(id, now + 0.15);
    }
    const S = this.tune, spb = 60 / TUNES[S.id].bpm, D = TUNES[S.id];
    while (S.drone < S.end && S.drone < now + TUNING.lookahead) { // the open strings, bowed bar by bar
      const bar = D.beats * spb;
      for (const m of BARD.drone) this._note(m, S.drone, bar + 0.06, TUNING.droneLevel * (m === BARD.drone[0] ? 1 : 0.7));
      S.drone += bar;
    }
    while (S.i < D.notes.length && S.t < now + TUNING.lookahead) {
      const [m, beats] = D.notes[S.i], dur = beats * spb;
      if (m > 0) { this._note(m, S.t, dur * 0.97, 0.9); this.strokes.push({ t0: S.t, t1: S.t + dur * 0.97, dir: (S.dir = -S.dir) }); if (this.strokes.length > 8) this.strokes.shift(); }
      S.t += dur; S.i++;
    }
    if (S.i >= D.notes.length && now > S.end) {
      if (S.id === 'mare' && g.get('missions')?.flags) g.get('missions').flags.heardMaresSong = true;
      this.tune = null; this.stats.tunes++;
      this._resumeAt = now + TUNING.pause[0] + Math.random() * (TUNING.pause[1] - TUNING.pause[0]);
    }
  }
  _start(id, at) {
    const D = TUNES[id], spb = 60 / D.bpm, total = D.notes.reduce((s, [, b]) => s + b, 0) * spb;
    this.tune = { id, i: 0, t: at, drone: at, end: at + total, dir: 1 };
  }
  _note(midi, when, dur, level) {
    const g = this.game, ctx = g.audio.ctx, p = g.get('music').bank.pick('tagelharpa', midi); if (!p) return;
    const src = ctx.createBufferSource(), s = p.sample; src.buffer = s.buffer; src.playbackRate.value = p.rate;
    if (s.loopStart) { src.loop = true; src.loopStart = s.loopStart; src.loopEnd = s.loopEnd; }
    const v = ctx.createGain(); v.gain.setValueAtTime(0, when); v.gain.linearRampToValueAtTime(level, when + 0.07); // the bow bites
    v.gain.setTargetAtTime(0, when + Math.max(0.08, dur - 0.05), 0.06);
    src.connect(v); v.connect(this.input); src.start(when); src.stop(when + dur + 0.5);
    src.onended = () => { try { v.disconnect(); } catch { /* gone */ } };
    this.stats.notes++;
  }
  _stopMusic() {
    this.tune = null; this.strokes.length = 0;
    const ctx = this.game.audio?.ctx; if (this.input && ctx) this.input.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
  }

  dispose() {
    for (const o of [this.lyre, this.bow, this.mantle]) o?.removeFromParent();
    if (this._talk) this.game.interact?.unregister?.(this._talk);
  }
}
