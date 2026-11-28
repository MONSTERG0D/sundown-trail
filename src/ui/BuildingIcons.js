/**
 * Map stamps for buildings (Part 21). Once you zoom in on a town you've been to, the map shows every building as a
 * small inked stamp: a parchment disc with a glyph for what the place is (a mug for the saloon, a star for the
 * sheriff, a coffin for the undertaker...). Pure canvas drawing, shared by the map and its legend.
 *
 * BUILDING_KINDS: kind → the name the legend uses (and the map, for buildings without a sign).
 * drawBuildingIcon(ctx, kind, x, y, size, ink, paper): one stamp centred on (x, y), `size` px across.
 */
export const BUILDING_KINDS = Object.freeze({
  saloon: 'Saloon', general: 'General store', gunsmith: 'Gunsmith', butcher: 'Butcher', hotel: 'Hotel', sheriff: 'Sheriff',
  post: 'Post & telegraph', bank: 'Bank', doctor: 'Doctor', stable: 'Stable', blacksmith: 'Blacksmith', courthouse: 'Courthouse',
  church: 'Church', tailor: 'Tailor', barber: 'Barber', newspaper: 'Newspaper', opera: 'Opera house', undertaker: 'Undertaker',
  school: 'School', photographer: 'Photographer', carriage: 'Carriage works', engine: 'Engine works', trading: 'Trading post',
  cantina: 'Cantina', office: 'Office', bunkhouse: 'Bunkhouse', cook: 'Cookhouse', sawmill: 'Mill', house: 'Home',
});

const TAU = Math.PI * 2;
/** Fills (or strokes) a polygon given as [x, y] pairs in glyph units. */
function poly(c, u, pts, fill = true) {
  c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x * u, y * u) : c.moveTo(x * u, y * u))); c.closePath();
  if (fill) c.fill(); else c.stroke();
}
function rect(c, u, x, y, w, h, fill = true) { if (fill) c.fillRect(x * u, y * u, w * u, h * u); else c.strokeRect(x * u, y * u, w * u, h * u); }
function ring(c, u, x, y, r, fill = false) { c.beginPath(); c.arc(x * u, y * u, r * u, 0, TAU); if (fill) c.fill(); else c.stroke(); }
function line(c, u, ...pts) { c.beginPath(); for (let i = 0; i < pts.length; i += 2) (i ? c.lineTo(pts[i] * u, pts[i + 1] * u) : c.moveTo(pts[i] * u, pts[i + 1] * u)); c.stroke(); }
/** A star-like ring of `n` points alternating between radii a and b. */
function starPts(n, a, b, rot = -Math.PI / 2) { const p = []; for (let i = 0; i < n * 2; i++) { const r = i % 2 ? b : a, t = rot + (i * Math.PI) / n; p.push([Math.cos(t) * r, Math.sin(t) * r]); } return p; }

// Each glyph draws in a box of ±1 glyph unit (u px) around the stamp's centre; `paper` cuts holes.
const GLYPHS = {
  saloon(c, u) { // a beer mug with a head of foam
    rect(c, u, -0.62, -0.42, 0.9, 1.2); rect(c, u, -0.7, -0.75, 1.06, 0.36);
    c.lineWidth = u * 0.22; c.beginPath(); c.arc(0.3 * u, 0.15 * u, 0.36 * u, -Math.PI / 2, Math.PI / 2); c.stroke();
  },
  general(c, u) { // a nailed crate
    rect(c, u, -0.72, -0.62, 1.44, 1.24, false); line(c, u, -0.72, -0.62, 0.72, 0.62); line(c, u, 0.72, -0.62, -0.72, 0.62);
  },
  gunsmith(c, u) { // a revolver, muzzle left
    rect(c, u, -0.9, -0.45, 1.05, 0.26); rect(c, u, 0.05, -0.58, 0.5, 0.5);
    poly(c, u, [[0.28, -0.12], [0.62, -0.16], [0.86, 0.72], [0.46, 0.78]]);
    c.lineWidth = u * 0.12; c.beginPath(); c.arc(0.12 * u, -0.06 * u, 0.22 * u, 0, Math.PI); c.stroke();
  },
  butcher(c, u, paper) { // a cleaver
    poly(c, u, [[-0.82, -0.62], [0.32, -0.62], [0.32, 0.25], [-0.82, 0.38]]); rect(c, u, 0.3, -0.4, 0.62, 0.24);
    c.fillStyle = paper; ring(c, u, -0.6, -0.4, 0.1, true);
  },
  stable(c, u, paper) { // a horseshoe, open at the bottom, with its nail holes
    c.lineWidth = u * 0.34; c.lineCap = 'butt'; c.beginPath(); c.arc(0, -0.05 * u, 0.58 * u, Math.PI / 2 + 0.62, Math.PI / 2 - 0.62); c.stroke();
    c.fillStyle = paper; for (const t of [2.65, 3.35, 4.05, 5.37, 6.07, 6.77]) ring(c, u, Math.cos(t) * 0.58, -0.05 + Math.sin(t) * 0.58, 0.07, true);
  },
  hotel(c, u) { // a bed with a pillow
    rect(c, u, -0.86, -0.62, 0.2, 1.2); rect(c, u, -0.66, -0.02, 1.52, 0.36); rect(c, u, 0.72, 0.3, 0.14, 0.28); rect(c, u, -0.56, -0.3, 0.46, 0.24);
  },
  sheriff(c, u, paper) { // a six-pointed star with balls on its points
    poly(c, u, starPts(6, 0.82, 0.44)); for (const [x, y] of starPts(6, 0.82, 0.44).filter((_, i) => i % 2 === 0)) ring(c, u, x, y, 0.13, true);
    c.fillStyle = paper; ring(c, u, 0, 0, 0.17, true);
  },
  post(c, u) { // an envelope
    rect(c, u, -0.82, -0.52, 1.64, 1.04, false); line(c, u, -0.82, -0.52, 0, 0.12, 0.82, -0.52);
  },
  bank(c, u) { // a dollar sign
    c.font = `bold ${Math.round(u * 1.9)}px Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('$', 0, u * 0.1);
  },
  doctor(c, u) { rect(c, u, -0.26, -0.82, 0.52, 1.64); rect(c, u, -0.82, -0.26, 1.64, 0.52); }, // a cross
  blacksmith(c, u) { // an anvil
    poly(c, u, [[-0.95, -0.46], [0.78, -0.46], [0.78, -0.14], [0.36, -0.08], [0.24, 0.26], [0.56, 0.52], [-0.46, 0.52], [-0.14, 0.26], [-0.26, -0.08], [-0.58, -0.16]]);
  },
  courthouse(c, u) { // a pediment on four columns
    poly(c, u, [[-0.9, -0.36], [0, -0.86], [0.9, -0.36]]); for (const x of [-0.7, -0.28, 0.14, 0.56]) rect(c, u, x, -0.28, 0.14, 0.82); rect(c, u, -0.9, 0.56, 1.8, 0.16);
  },
  church(c, u) { rect(c, u, -0.12, -0.88, 0.24, 1.76); rect(c, u, -0.52, -0.46, 1.04, 0.24); }, // a Latin cross
  tailor(c, u) { // open scissors
    c.lineWidth = u * 0.16; ring(c, u, -0.36, 0.52, 0.24); ring(c, u, 0.36, 0.52, 0.24);
    c.lineWidth = u * 0.18; line(c, u, -0.22, 0.32, 0.48, -0.86); line(c, u, 0.22, 0.32, -0.48, -0.86);
  },
  barber(c, u, paper) { // the striped pole with its caps
    rect(c, u, -0.26, -0.66, 0.52, 1.32, false);
    c.save(); c.beginPath(); c.rect(-0.26 * u, -0.66 * u, 0.52 * u, 1.32 * u); c.clip(); c.lineWidth = u * 0.16;
    for (let k = -3; k <= 3; k++) line(c, u, -0.3, k * 0.4 + 0.15, 0.3, k * 0.4 - 0.15); c.restore();
    rect(c, u, -0.36, -0.86, 0.72, 0.2); rect(c, u, -0.36, 0.66, 0.72, 0.2); void paper;
  },
  newspaper(c, u) { // a front page: masthead and two columns
    rect(c, u, -0.78, -0.66, 1.56, 1.32, false); rect(c, u, -0.62, -0.5, 1.24, 0.24);
    c.lineWidth = u * 0.1; for (let i = 0; i < 4; i++) { const y = -0.08 + i * 0.2; line(c, u, -0.62, y, -0.08, y); line(c, u, 0.08, y, 0.62, y); }
  },
  opera(c, u, paper) { // a smiling theatre mask
    c.beginPath(); c.moveTo(-0.74 * u, -0.52 * u); c.quadraticCurveTo(0, -0.86 * u, 0.74 * u, -0.52 * u); c.quadraticCurveTo(0.78 * u, 0.42 * u, 0, 0.84 * u); c.quadraticCurveTo(-0.78 * u, 0.42 * u, -0.74 * u, -0.52 * u); c.fill();
    c.fillStyle = paper; c.strokeStyle = paper;
    for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 0.3 * u, -0.22 * u, 0.18 * u, 0.1 * u, s * 0.35, 0, TAU); c.fill(); }
    c.lineWidth = u * 0.12; c.beginPath(); c.arc(0, 0.12 * u, 0.34 * u, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
  },
  undertaker(c, u) { // a coffin with its cross
    poly(c, u, [[-0.3, -0.88], [0.3, -0.88], [0.52, -0.36], [0.32, 0.88], [-0.32, 0.88], [-0.52, -0.36]], false);
    c.lineWidth = u * 0.12; line(c, u, 0, -0.5, 0, 0.36); line(c, u, -0.2, -0.24, 0.2, -0.24);
  },
  school(c, u) { // the school bell
    c.beginPath(); c.moveTo(-0.62 * u, 0.42 * u); c.quadraticCurveTo(-0.56 * u, -0.78 * u, 0, -0.78 * u); c.quadraticCurveTo(0.56 * u, -0.78 * u, 0.62 * u, 0.42 * u); c.closePath(); c.fill();
    rect(c, u, -0.76, 0.38, 1.52, 0.16); ring(c, u, 0, 0.7, 0.15, true); rect(c, u, -0.08, -0.94, 0.16, 0.2);
  },
  photographer(c, u, paper) { // a box camera with its lens
    rect(c, u, -0.84, -0.42, 1.68, 1.04); rect(c, u, -0.3, -0.64, 0.6, 0.24);
    c.fillStyle = paper; ring(c, u, 0, 0.1, 0.36, true); c.fillStyle = c.strokeStyle; ring(c, u, 0, 0.1, 0.18, true);
  },
  carriage(c, u) { // a spoked wheel
    c.lineWidth = u * 0.16; ring(c, u, 0, 0, 0.76); ring(c, u, 0, 0, 0.16, true);
    c.lineWidth = u * 0.1; for (let i = 0; i < 8; i++) { const t = (i * Math.PI) / 4; line(c, u, Math.cos(t) * 0.16, Math.sin(t) * 0.16, Math.cos(t) * 0.72, Math.sin(t) * 0.72); }
  },
  engine(c, u, paper) { // a gear
    const p = []; for (let i = 0; i < 10; i++) { const t0 = (i / 10) * TAU, t1 = t0 + TAU / 20; for (const [t, r] of [[t0, 0.6], [t0 + 0.05, 0.88], [t1 - 0.05, 0.88], [t1, 0.6]]) p.push([Math.cos(t) * r, Math.sin(t) * r]); }
    poly(c, u, p); c.fillStyle = paper; ring(c, u, 0, 0, 0.24, true);
  },
  sawmill(c, u, paper) { // a saw blade
    poly(c, u, starPts(14, 0.88, 0.66, 0)); c.fillStyle = paper; ring(c, u, 0, 0, 0.18, true);
  },
  trading(c, u) { // a striped trade blanket
    rect(c, u, -0.78, -0.56, 1.56, 1.12, false); c.lineWidth = u * 0.12;
    line(c, u, -0.78, -0.2, 0.78, -0.2); line(c, u, -0.78, 0.2, 0.78, 0.2); line(c, u, -0.6, 0.0, -0.3, -0.2, 0, 0, 0.3, -0.2, 0.6, 0);
  },
  cantina(c, u) { // a bottle
    rect(c, u, -0.12, -0.9, 0.24, 0.4); c.beginPath(); c.moveTo(-0.12 * u, -0.52 * u); c.quadraticCurveTo(-0.36 * u, -0.44 * u, -0.36 * u, -0.2 * u);
    c.lineTo(-0.36 * u, 0.84 * u); c.lineTo(0.36 * u, 0.84 * u); c.lineTo(0.36 * u, -0.2 * u); c.quadraticCurveTo(0.36 * u, -0.44 * u, 0.12 * u, -0.52 * u); c.closePath(); c.fill();
  },
  office(c, u) { // a ledger page with a folded corner
    poly(c, u, [[-0.58, -0.8], [0.3, -0.8], [0.58, -0.52], [0.58, 0.8], [-0.58, 0.8]], false);
    c.lineWidth = u * 0.1; for (let i = 0; i < 4; i++) line(c, u, -0.38, -0.36 + i * 0.3, 0.38, -0.36 + i * 0.3);
  },
  bunkhouse(c, u) { // bunk beds
    rect(c, u, -0.82, -0.86, 0.14, 1.72); rect(c, u, 0.68, -0.86, 0.14, 1.72); rect(c, u, -0.82, -0.46, 1.64, 0.22); rect(c, u, -0.82, 0.3, 1.64, 0.22);
  },
  cook(c, u) { // a pot on the boil
    rect(c, u, -0.78, -0.12, 1.56, 0.16); c.beginPath(); c.moveTo(-0.62 * u, 0.04 * u); c.lineTo(-0.56 * u, 0.62 * u); c.quadraticCurveTo(0, 0.84 * u, 0.56 * u, 0.62 * u); c.lineTo(0.62 * u, 0.04 * u); c.closePath(); c.fill();
    c.lineWidth = u * 0.1; for (const x of [-0.26, 0.2]) { c.beginPath(); c.moveTo(x * u, -0.3 * u); c.quadraticCurveTo((x - 0.18) * u, -0.52 * u, x * u, -0.68 * u); c.quadraticCurveTo((x + 0.18) * u, -0.84 * u, x * u, -0.98 * u); c.stroke(); }
  },
  house(c, u) { // a cabin with its door
    poly(c, u, [[-0.66, 0.7], [-0.66, -0.08], [0, -0.74], [0.66, -0.08], [0.66, 0.7]], false); rect(c, u, -0.16, 0.22, 0.32, 0.48);
  },
  default(c, u) { ring(c, u, 0, 0, 0.3, true); },
};

/** Draws one building stamp centred on (x, y), `s` px across. */
export function drawBuildingIcon(c, kind, x, y, s, ink = 'rgba(46,30,16,0.95)', paper = 'rgba(240,229,200,0.96)') {
  const r = s / 2, u = r * 0.6;
  c.save(); c.translate(x, y);
  c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fillStyle = paper; c.fill(); c.lineWidth = Math.max(1, s * 0.07); c.strokeStyle = ink; c.stroke();
  c.fillStyle = ink; c.strokeStyle = ink; c.lineWidth = Math.max(1, s * 0.075); c.lineCap = 'round'; c.lineJoin = 'round';
  (GLYPHS[kind] || GLYPHS.default)(c, u, paper);
  c.restore();
}
/** Every kind that has its own glyph (the tests check each named kind has one). */
export const hasGlyph = (kind) => kind in GLYPHS;
