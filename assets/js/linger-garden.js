/* Linger garden: rest the cursor (or press and hold) on [data-linger] and grass grows,
   then a daisy or tulip, then a butterfly visits. Coloured dots on paper.
   The exploration with every style and the shape tuner lives at /advent-2026/day-11-linger.html. */
(() => {
  const host = document.querySelector("[data-linger]");
  if (!host) return;

  // ---------- shape values (tuned in /advent-2026/day-11-linger.html?tune) ----------
  const T = {
    dotCell: 1.5, dotSize: 0.38, outline: 0.8, light: 0, dark: 0.26, scale: 1,
    bladeCount: 29, bladeSpread: 43, bladeLength: 47, bladeVariety: 0.43, bladeWidth: 3, bladeTaper: 0.85, bladeLean: 0.38, bladeCurve: 1,
    stemHeight: 195, stemWidth: 1, daisyLeafLen: 26, daisyLeafWidth: 6, tulipLeafLen: 0.34, tulipLeafWidth: 0.22, tulipLeafSpread: 0.32,
    daisySize: 34, daisyPetals: 10, daisyPetalLen: 1, daisyPetalWidth: 0.17, daisyPinch: 0.8, daisyGap: 0.26, daisyEye: 0.32,
    tulipSize: 23, tulipWidth: 1.13, tulipFlare: 0.42, tulipPinch: 0.44, tulipFront: 0.91,
    bflySize: 1.15, foreLen: 0.71, foreWidth: 0.39, foreTilt: 9, hindLen: 0.48, hindWidth: 0.3, hindTilt: 36, wingSpread: 19, antenna: 0.34,
    perchFlap: 0.3, perchStay: 5, returnAfter: 3, joinDist: 300, joinHeight: 0.5,
  };
  const GROW = 1.25, R_DWELL = 12, PERSIST = 2.0, DEG = Math.PI / 180;

  // ---------- small math ----------
  const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const easeOutBack = t => { const c = 1.6; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const norm3 = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
  function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const bez = (a, c, b, t) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * b;
  const lerp = (a, b, t) => a + (b - a) * t;
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16 - 0.5);

  // ---------- materials: each has a light response and three flat dot colours (outline, colour, highlight) ----------
  const MATS = [];
  const P = {
    pink: [255, 133, 179], lime: [195, 218, 130], green: [58, 125, 68], lav: [214, 184, 240],
    yellow: [255, 184, 0], sky: [176, 205, 232], teal: [10, 171, 191], orange: [255, 107, 36],
    red: [232, 51, 28], stone: [217, 206, 197], white: [255, 251, 245], ink: [74, 60, 56],
    deepLav: [158, 120, 214], deepRed: [176, 34, 20], deepPink: [226, 76, 134],
  };
  const tint = c => mix3(c, [255, 255, 255], 0.35);
  function mat(o, edge, main, hi = tint(main)) {
    const m = { amb: 0.1, kd: 0.62, ks: 0.9, sp: 48, metal: 0.55, ...o };
    m.css = [edge, main, hi].map(c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`);
    m.id = MATS.length; MATS.push(m); return m.id;
  }
  const M = {
    g1: mat({ metal: 0.4, ks: 0.55, sp: 30 }, P.green, P.green, P.lime),
    g2: mat({ metal: 0.4, ks: 0.55, sp: 30 }, P.green, P.lime, P.lime),
    g3: mat({ metal: 0.5, ks: 0.7, sp: 36 }, P.green, P.green, P.green),
    stem: mat({ metal: 0.5 }, P.green, P.green, P.green),
    leaf: mat({ metal: 0.6 }, P.green, P.lime, P.lime),
    eye: mat({ metal: 0.85 }, P.orange, P.yellow, P.yellow),
    daisyWhite: mat({ metal: 0.45, kd: 0.55 }, P.sky, P.white, P.white),
    daisyLav: mat({ metal: 0.6 }, P.deepLav, P.lav, P.white),
    daisyPink: mat({ metal: 0.6 }, P.deepPink, P.pink),
    tulipPink: mat({ metal: 0.7 }, P.red, P.pink),
    tulipOrange: mat({ metal: 0.75 }, P.red, P.orange, P.yellow),
    tulipRed: mat({ metal: 0.75 }, P.deepRed, P.red, P.orange),
    tulipYellow: mat({ metal: 0.9, ks: 1.2, sp: 64 }, P.orange, P.yellow),
    tulipLav: mat({ metal: 0.7 }, P.deepLav, P.lav, P.white),
    tulipSky: mat({ metal: 0.8 }, P.teal, P.sky, P.white),
    wingDark: mat({ metal: 0.9, amb: 0.16, ks: 1.3 }, P.ink, P.ink, P.ink),
    wingWhite: mat({ metal: 0.4 }, P.stone, P.white, P.white),
  };
  const SPECIES = [
    { name: "swallowtail",   base: mat({ metal: 0.7 }, P.ink, P.yellow), edge: true, stripes: true, tails: true },
    { name: "cabbage white", base: mat({ metal: 0.45 }, P.stone, P.white, P.white), tipDots: "wingDark" },
    { name: "pink",          base: mat({ metal: 0.7 }, P.ink, P.pink), edge: true, rimSpots: true },
    { name: "lime",          base: mat({ metal: 0.95, ks: 1.3 }, P.green, P.lime), edge: true, tails: true },
  ];
  const GRASS = [M.g1, M.g2, M.g3, M.g1];
  const KINDS = {
    daisy: { mats: [M.daisyWhite, M.daisyWhite, M.daisyLav, M.daisyPink] },
    tulip: { mats: [M.tulipPink, M.tulipOrange, M.tulipRed, M.tulipYellow, M.tulipLav, M.tulipSky] },
  };
  const TYPES = ["daisy", "tulip", "tulip"];

  // ---------- lighting (decides which of the three dot colours a cell gets) ----------
  const Ld = norm3(-0.45, -0.75, 0.55), Hv = norm3(Ld[0], Ld[1], Ld[2] + 1), envX = -0.15, envY = -0.5;
  function shade(nx, ny, nz, m) {
    const il = 1 / Math.hypot(nx, ny, nz); nx *= il; ny *= il; nz *= il;
    const diff = Math.max(0, nx * Ld[0] + ny * Ld[1] + nz * Ld[2]);
    const nh = Math.max(0, nx * Hv[0] + ny * Hv[1] + nz * Hv[2]);
    const spec = Math.pow(nh, m.sp) * m.ks;
    const rx = 2 * nz * nx, ry = 2 * nz * ny;
    const by = (ry - envY) / 0.16, bx = (rx - envX) / 0.6;
    let env = Math.exp(-by * by) * Math.exp(-bx * bx * bx * bx) * 0.95;
    const sx = (rx - envX - 0.6) / 0.07;
    env += Math.exp(-sx * sx) * (ry < 0.3 ? 0.5 : 0.15);
    env += Math.max(0, -ry) * 0.12;
    const fres = Math.pow(1 - nz, 3) * 0.35;
    return m.amb + diff * m.kd * (1 - m.metal * 0.45) + (env + fres) * m.metal + spec;
  }

  // ---------- canvas + grid ----------
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0, dpr = 1, cw = 1.5, ch = 1.5, cols = 0, rows = 0;
  let Lb, Mb, Zb, Hb;   // light, material, depth, outline flag

  function layout() {
    const r = host.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    cw = ch = T.dotCell * (innerWidth < 600 ? 5 / 6 : 1);
    cols = Math.ceil(W / cw); rows = Math.ceil(H / ch);
    const N = cols * rows;
    Lb = new Float32Array(N); Mb = new Int16Array(N); Zb = new Float32Array(N); Hb = new Uint8Array(N);
    dirty = true;
  }

  function splatSeg(ax, ay, bx, by, hwa, hwb, z, m) {
    const vx = bx - ax, vy = by - ay, len = Math.hypot(vx, vy) || 1e-3;
    const ux = vx / len, uy = vy / len, px = uy, py = -ux;
    const minHw = cw * 0.5, hm = Math.max(hwa, hwb, minHw);
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - hm) / cw)), i1 = Math.min(cols - 1, Math.floor((Math.max(ax, bx) + hm) / cw));
    const j0 = Math.max(0, Math.floor((Math.min(ay, by) - hm) / ch)), j1 = Math.min(rows - 1, Math.floor((Math.max(ay, by) + hm) / ch));
    const mm = MATS[m];
    for (let j = j0; j <= j1; j++) {
      const cy = (j + 0.5) * ch;
      for (let i = i0; i <= i1; i++) {
        const cx = (i + 0.5) * cw, wx = cx - ax, wy = cy - ay;
        const t = clamp((wx * ux + wy * uy) / len);
        const dist = Math.hypot(cx - (ax + vx * t), cy - (ay + vy * t));
        const hw = Math.max(hwa + (hwb - hwa) * t, minHw);
        if (dist > hw) continue;
        const u = (wx * px + wy * py >= 0 ? 1 : -1) * dist / hw;
        const zz = z + (1 - Math.abs(u)) * 0.0004, k = j * cols + i;
        if (zz < Zb[k]) continue;
        Zb[k] = zz; Mb[k] = m; Hb[k] = 0;
        Lb[k] = shade(px * u * 0.85, py * u * 0.85, Math.sqrt(1 - 0.72 * u * u), mm);
      }
    }
  }

  function splatEll(cx0, cy0, a, b, rot, z, m, o = {}) {
    if (a < 0.5 || b < 0.5) return;
    const c = Math.cos(rot), s = Math.sin(rot), R = Math.max(a, b);
    const pinch = o.pinch ?? 1, dome = o.dome ?? 1, streak = o.streak || 0, occl = o.occl || 0, tex = o.tex || 0, zh = o.zh ?? 0.0006;
    const rimW = o.outline ? cw * T.outline : 0;
    const sy = o.sy ?? 1, oy = o.oy ?? 0;   // fold toward y = oy: a wing seen side-on mid-flap
    if (Math.abs(sy) <= 0.03) return;
    const ya = oy + (cy0 - R - oy) * sy, yb = oy + (cy0 + R - oy) * sy;
    const i0 = Math.max(0, Math.floor((cx0 - R) / cw)), i1 = Math.min(cols - 1, Math.floor((cx0 + R) / cw));
    const j0 = Math.max(0, Math.floor(Math.min(ya, yb) / ch)), j1 = Math.min(rows - 1, Math.floor(Math.max(ya, yb) / ch));
    const mm = MATS[m];
    for (let j = j0; j <= j1; j++) {
      const Y0 = (j + 0.5) * ch, Y = sy === 1 ? Y0 : oy + (Y0 - oy) / sy, dy = Y - cy0;
      for (let i = i0; i <= i1; i++) {
        const X = (i + 0.5) * cw, dx = X - cx0;
        const lx = dx * c + dy * s, ly = -dx * s + dy * c;
        const sa = (lx / a + 1) * 0.5;
        const ws = pinch < 1 ? pinch + (1 - pinch) * Math.sin(Math.min(1, sa / 0.7) * Math.PI / 2) : 1;
        const bb = b * ws, nx = lx / a, ny = ly / bb, r2 = nx * nx + ny * ny;
        if (r2 > 1) continue;
        const hz = Math.sqrt(1 - r2), zz = z + hz * zh, k = j * cols + i;
        if (zz < Zb[k]) continue;
        let gx = nx / a, gy = ny / bb;
        const gz = hz / (dome * Math.min(a, bb));
        if (streak) gy += Math.sin(ny * streak) * 0.3 / bb;
        if (tex) { gx += Math.sin(X * 0.95 + Y * 0.3) * tex / a; gy += Math.sin(Y * 0.95 - X * 0.3) * tex / a; }
        let L = shade(gx * c - gy * s, (gx * s + gy * c) / sy, gz, mm), h = 0;
        if (occl) L *= 1 - occl * (1 - clamp(sa / 0.45));
        if (rimW && (1 - Math.sqrt(r2)) * Math.min(a, bb) < rimW) h = 1;
        Zb[k] = zz; Mb[k] = m; Hb[k] = h; Lb[k] = L;
      }
    }
  }

  // ---------- plants ----------
  let plants = [], now = 0, nextId = 1;
  const plantScale = () => clamp(Math.min(W, H * 1.3) / 640, 1, 1.7) * 0.25 * T.scale;

  function makePlant(x, y) {
    const seed = (Math.random() * 2 ** 32) >>> 0, r = mulberry32(seed), rf = mulberry32(seed ^ 0x9E3779B9);
    const S = plantScale(), SG = S * 1.15;
    const p = { id: nextId++, seed, s: S, ax: x, ay: y, x, y: y + 16 * SG, g: 0, fade: 1, last: now, dying: false, blades: [] };
    const nB = Math.max(1, Math.round(T.bladeCount * (0.79 + r() * 0.43)));
    for (let k = 0; k < nB; k++) {
      const off = r() * 2 - 1, ao = Math.abs(off);
      p.blades.push({
        off: off * T.bladeSpread * SG,
        dy: (r() - 0.5) * 12 * SG,
        len: T.bladeLength * (1 + (r() * 2 - 1) * T.bladeVariety) * (1 - ao * 0.4) * SG,
        lean: off * T.bladeLean + (r() - 0.5) * 0.35,
        curve: (r() - 0.5) * T.bladeCurve,
        w: T.bladeWidth * (0.67 + r() * 0.67) * SG,
        mat: GRASS[r() * GRASS.length | 0],
        delay: k < 4 ? r() * 0.12 : ao * 1.3 + r() * 0.3,
      });
    }
    const type = TYPES[rf() * TYPES.length | 0], kind = KINDS[type];
    const size = (type === "daisy" ? T.daisySize : T.tulipSize) * (0.9 + rf() * 0.2) * 1.7 * S;
    const stemH = Math.max(40 * S, Math.min(T.stemHeight * (0.72 + rf() * 0.56) * S, p.y - size * 2.4 - 12));
    p.fl = {
      type, size, stemH,
      mat: kind.mats[rf() * kind.mats.length | 0],
      lean: (rf() - 0.5) * (type === "tulip" ? 0.2 : 0.5),
      curve: (rf() - 0.5) * (type === "tulip" ? 0.2 : 0.7),
      leafSide: rf() < 0.5 ? -1 : 1,
      leafAt: 0.22 + rf() * 0.2,
      rot: rf() * 6.28,
    };
    return p;
  }

  const PETAL = { outline: true, dome: 0.6, zh: 0.000001 };
  function leaf(x, y, ang, a, b, z) {
    splatEll(x + Math.cos(ang) * a * 0.9, y + Math.sin(ang) * a * 0.9, a, b, ang, z, M.leaf, { pinch: 0.35, streak: 9, dome: 0.8, outline: true });
  }

  function drawDaisy(F, h, z, bud, open, eye) {
    const R = F.size;
    if (bud > 0 && open < 0.8) {
      const sz = R * 0.32 * easeOutBack(bud) * (1 - open);
      splatEll(h[0], h[1] - sz * 0.7, sz, sz * 0.7, -Math.PI / 2, z + 0.0002, F.mat, PETAL);
    }
    if (open > 0) {
      const n = Math.max(2, Math.round(T.daisyPetals));
      for (let i = 0; i < n; i++) {
        const fin = F.rot + i * (Math.PI * 2 / n);
        const start = -Math.PI / 2 + (i / (n - 1) - 0.5) * 0.4;
        const d = ((fin - start) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
        const ang = start + d * open;
        const L = R * (0.35 + 0.65 * open) * T.daisyPetalLen, rr = L * 0.5 + R * T.daisyGap * open;
        splatEll(h[0] + Math.cos(ang) * rr, h[1] + Math.sin(ang) * rr, L * 0.5, R * T.daisyPetalWidth * (0.6 + 0.4 * open), ang, z + 0.0003 + i * 0.000004, F.mat, { ...PETAL, pinch: T.daisyPinch });
      }
    }
    if (eye > 0) {
      const cr = R * T.daisyEye * easeOutBack(eye);
      splatEll(h[0], h[1], cr, cr, 0, z + 0.0008, M.eye, { dome: 1.2, tex: 0.9 });
    }
  }

  function drawTulip(F, h, z, bud, open) {
    if (bud <= 0) return;
    const hh = F.size * (0.55 + 0.45 * easeOutBack(bud)), hw = F.size * T.tulipWidth * (0.6 + 0.4 * bud);
    const tilt = T.tulipFlare * (0.29 + 0.71 * open), m = F.mat;
    const o = { ...PETAL, pinch: T.tulipPinch, dome: 0.8 };
    splatEll(h[0], h[1] - hh, hh, hw * 0.55, Math.PI / 2, z + 0.0002, m, o);
    splatEll(h[0] - hw * 0.34, h[1] - hh * 0.95, hh * 0.98, hw * 0.5, Math.PI / 2 - tilt, z + 0.0004, m, o);
    splatEll(h[0] + hw * 0.34, h[1] - hh * 0.95, hh * 0.98, hw * 0.5, Math.PI / 2 + tilt, z + 0.0005, m, o);
    splatEll(h[0], h[1] - hh * (T.tulipFront - 0.02), hh * T.tulipFront, hw * 0.44, Math.PI / 2, z + 0.0007, m, o);
  }

  function drawPlant(p) {
    const ge = p.g * p.fade;
    p.perch = null;
    if (ge <= 0) return;
    const zp = p.y / Math.max(1, H), grown = 0.8 + 0.2 * clamp(ge / 3), F = p.fl;
    const sg = clamp((ge - 2.0) / 1.4);
    if (sg > 0) {
      const n = 10, Hs = F.stemH * easeOut(sg);
      let x = p.x, y = p.y;
      const pts = [[x, y]];
      for (let i = 1; i <= n; i++) {
        const s = i / n, a = F.lean * 0.4 + F.curve * (s - 0.3) * 0.6;
        x += Math.sin(a) * Hs / n; y -= Math.cos(a) * Hs / n;
        pts.push([x, y]);
      }
      const sw = F.type === "daisy" ? 2.6 : 3.4;
      for (let i = 0; i < n; i++) {
        const s = i / n;
        splatSeg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], (sw - s * 1.2) * p.s * T.stemWidth, (sw - (s + 0.1) * 1.2) * p.s * T.stemWidth, zp + 0.0004, M.stem);
      }
      const head = pts[n];
      const lg = easeOut(clamp((ge - 2.6) / 1.0));
      if (lg > 0) {
        if (F.type === "tulip") {
          for (const sd of [-1, 1]) {
            const a = F.stemH * T.tulipLeafLen * lg, ang = -Math.PI / 2 + sd * T.tulipLeafSpread + F.lean * 0.3;
            splatEll(p.x + Math.cos(ang) * a, p.y + Math.sin(ang) * a, a, a * T.tulipLeafWidth, ang + Math.PI, zp + 0.0003 + (sd > 0 ? 0.00001 : 0), M.leaf, { pinch: 0.3, streak: 7, dome: 0.8, outline: true });
          }
        } else {
          const li = Math.max(1, Math.round(F.leafAt * n));
          const along = Math.atan2(pts[li + 1][1] - pts[li][1], pts[li + 1][0] - pts[li][0]);
          leaf(pts[li][0], pts[li][1], along + F.leafSide * 0.95, T.daisyLeafLen * lg * p.s, T.daisyLeafWidth * lg * p.s, zp + 0.0003);
        }
      }
      const bud = clamp((ge - 3.2) / 1.0), open = easeInOut(clamp((ge - 4.2) / 1.8)), eye = clamp((ge - 5.0) / 1.2);
      const zh = zp + 0.0006;
      p.perch = open >= 1 && eye >= 1 ? [head[0], head[1] - F.size * (F.type === "daisy" ? 0.8 * T.daisyPetalLen : 1.9)] : null;
      if (F.type === "daisy") drawDaisy(F, head, zh, bud, open, eye);
      else drawTulip(F, head, zh, bud, open);
    }
    for (const b of p.blades) {
      const gr = easeOut(clamp((ge - b.delay) / 0.55));
      if (gr <= 0) continue;
      const len = b.len * gr * grown, n = 5;
      let x = p.x + b.off * (0.55 + 0.45 * clamp(ge / 1.6)), y = p.y + b.dy;
      const z = zp + 0.0012 + b.dy * 0.00002;
      for (let i = 0; i < n; i++) {
        const s = (i + 1) / n, a = b.lean + b.curve * s * s;
        const nx = x + Math.sin(a) * len / n, ny = y - Math.cos(a) * len / n;
        splatSeg(x, y, nx, ny, b.w * (1 - i / n * T.bladeTaper), b.w * (1 - s * T.bladeTaper), z, b.mat);
        x = nx; y = ny;
      }
    }
  }


  // ---------- two flowers close together share a lower run of grass, so they read as one patch ----------
  const bridges = new Map();
  function bridgeOf(a, b) {
    const key = a.id < b.id ? a.id + ":" + b.id : b.id + ":" + a.id;
    let br = bridges.get(key);
    if (br) return br;
    const r = mulberry32(((a.seed ^ Math.imul(b.seed, 31)) >>> 0) || 1);
    const SG = a.s * 1.15, dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    // a rounded patch around both stems: an oval along the line between them, fullest in the middle
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, ux = dx / len, uy = dy / len;
    const ha = len / 2 + T.bladeSpread * SG * 0.7, hb = Math.max(T.bladeSpread * SG * 0.45, len * 0.3);
    const n = Math.max(6, Math.round(T.bladeCount * 0.9 * ha / (T.bladeSpread * SG)));
    const blades = [];
    for (let k = 0; k < n; k++) {
      const th = r() * Math.PI * 2, rho = Math.sqrt(r()), ex = Math.cos(th) * rho, ey = Math.sin(th) * rho * 0.5;
      const mound = 1 - rho * rho;
      blades.push({
        x: cx + ux * ex * ha - uy * ey * hb * 2, y: cy + uy * ex * ha + ux * ey * hb * 2,
        len: T.bladeLength * T.joinHeight * (0.7 + r() * 0.6) * (0.35 + 0.65 * mound) * SG,
        lean: ex * T.bladeLean * 1.2 + (r() - 0.5) * 0.35, curve: (r() - 0.5) * T.bladeCurve,
        w: T.bladeWidth * (0.67 + r() * 0.67) * SG, mat: GRASS[r() * GRASS.length | 0], delay: rho * 0.5 + r() * 0.2,
      });
    }
    bridges.set(key, br = { a, b, blades });
    return br;
  }
  function drawBridges() {
    // each established plant joins its nearest established neighbour, if it's close enough
    const est = plants.filter(p => p.g * p.fade >= PERSIST), alive = new Set(plants), pairs = new Set();
    for (const a of est) {
      let best = null, bd = (T.joinDist * a.s) ** 2;
      for (const b of est) { if (b === a) continue; const d = (b.x - a.x) ** 2 + (b.y - a.y) ** 2; if (d < bd) { bd = d; best = b; } }
      if (best) pairs.add(bridgeOf(a, best));
    }
    for (const [k, br] of bridges) if (!alive.has(br.a) || !alive.has(br.b)) bridges.delete(k);
    for (const br of pairs) {
      const { a, b } = br, gb = clamp((Math.min(a.g * a.fade, b.g * b.fade) - PERSIST) / 1.2);
      if (gb <= 0) continue;
      for (const bl of br.blades) {
        const gr = easeOut(clamp((gb * 1.5 - bl.delay) / 0.6));
        if (gr <= 0) continue;
        const len = bl.len * gr, n = 4;
        let x = bl.x, y = bl.y;
        const z = y / Math.max(1, H) + 0.0012;
        for (let i = 0; i < n; i++) {
          const s = (i + 1) / n, ang = bl.lean + bl.curve * s * s;
          const nx = x + Math.sin(ang) * len / n, ny = y - Math.cos(ang) * len / n;
          splatSeg(x, y, nx, ny, bl.w * (1 - i / n * T.bladeTaper), bl.w * (1 - s * T.bladeTaper), z, bl.mat);
          x = nx; y = ny;
        }
      }
    }
  }

  // ---------- butterflies: linger ~2s past a full bloom and one flies in, sits a while, then leaves ----------
  const BFLY_AT = 6.2 + 2 * GROW;
  let butterflies = [];
  const bflyU = s => 22 * 1.7 * s * T.bflySize;
  const perchOf = b => [b.p.perch[0], b.p.perch[1] - b.u * 0.1];
  const flapAt = (t, ph = 0) => 0.55 + 0.45 * Math.cos(t * 12 + ph);

  function pickSpecies() {
    const taken = new Set(butterflies.filter(b => b.state !== "out").map(b => b.sp.name));
    const pick = a => a[Math.random() * a.length | 0];
    const free = SPECIES.filter(sp => !taken.has(sp.name));
    if (free.length) return pick(free);
    const mixes = [];   // all four are out: swap colours between wing patterns, so none repeat
    for (const tpl of SPECIES) for (const col of SPECIES) {
      const name = col.name + " / " + tpl.name;
      if (tpl !== col && !taken.has(name)) mixes.push({ ...tpl, name, base: col.base });
    }
    return mixes.length ? pick(mixes) : pick(SPECIES);
  }

  function spawnButterfly(p) {
    const u = bflyU(p.s), side = Math.random() < 0.5 ? -1 : 1;
    const b = {
      p, u, sp: pickSpecies(), t: 0, state: "in", dur: 2.6, ph: Math.random() * 6.28, flap: 1, pos: null,
      from: [side < 0 ? -u * 3 : W + u * 3, clamp(p.perch[1] - 40 - Math.random() * H * 0.3, 10, H)],
    };
    p.bfly = b; butterflies.push(b);
  }

  function updateButterflies(real) {
    for (let i = butterflies.length - 1; i >= 0; i--) {
      const b = butterflies[i];
      b.t += real;
      const leave = () => {
        b.from = b.pos || b.from;
        b.to = [b.from[0] < W / 2 ? -b.u * 4 : W + b.u * 4, b.from[1] - H * 0.4];
        b.state = "out"; b.t = 0; b.dur = 1.6;
        b.p.bflyWait = now + 1.6 + T.returnAfter;
      };
      if (b.state !== "out" && (b.p.dying || !b.p.perch || !plants.includes(b.p))) leave();
      if (b.state === "in") {
        const e = clamp(b.t / b.dur), k = easeInOut(e), Tp = perchOf(b);
        const cx = (b.from[0] + Tp[0]) / 2, cy = Math.min(b.from[1], Tp[1]) - 50;
        b.pos = [bez(b.from[0], cx, Tp[0], k), bez(b.from[1], cy, Tp[1], k) + Math.sin(b.t * 7 + b.ph) * b.u * 0.5 * (1 - k)];
        b.dir = Tp[0] >= b.from[0] ? 1 : -1;
        b.flap = lerp(flapAt(b.t, b.ph), 1, clamp((e - 0.8) / 0.2));
        if (e >= 1) { b.state = "perch"; b.pos = Tp; b.flap = 1; b.t = 0; }
      } else if (b.state === "perch") {
        b.pos = perchOf(b);
        b.flap = 1 - T.perchFlap * (0.5 - 0.5 * Math.cos(b.t * 4.2));
        if (b.t >= T.perchStay) leave();
      } else {
        const e = clamp(b.t / b.dur), k = e * e;
        b.pos = [lerp(b.from[0], b.to[0], k), lerp(b.from[1], b.to[1], k) + Math.sin(b.t * 7) * b.u * 0.4];
        b.flap = flapAt(b.t, b.ph);
        b.dir = b.to[0] >= b.from[0] ? 1 : -1;
        if (e >= 1) { butterflies.splice(i, 1); if (b.p.bfly === b) b.p.bfly = null; }
      }
    }
  }

  // seen from the side: body level, wings rising from the thorax, head and antennae leading
  function drawButterfly(b) {
    const [x, y] = b.pos, u = b.u, S = b.sp, f = b.flap, d = b.dir || 1, z = 3;
    const root = [x + d * 0.06 * u, y - 0.02 * u];
    const fold = { sy: f, oy: root[1], zh: 0.000001 };
    const O = { ...fold, outline: true, dome: 0.7 }, Pl = { ...fold, dome: 0.7 };
    const at = (w, lx, ly) => [w.cx + Math.cos(w.rot) * lx - Math.sin(w.rot) * ly, w.cy + Math.sin(w.rot) * lx + Math.cos(w.rot) * ly];
    const foldY = py => root[1] + (py - root[1]) * f;
    const wing = (ang, a, bw, back, zw) => {
      const rot = d > 0 ? ang : Math.PI - ang, bx = root[0] - d * back;
      return { a, b: bw, rot, z: zw, cx: bx + Math.cos(rot) * a * 0.92, cy: root[1] + Math.sin(rot) * a * 0.92 };
    };
    for (const far of [true, false]) {
      const zw = far ? z - 0.002 : z, spread = far ? T.wingSpread * DEG : 0;
      const wings = [
        { ...wing(-Math.PI / 2 - T.hindTilt * DEG - spread, T.hindLen * u, T.hindWidth * u, 0.12 * u, zw), fore: false },
        { ...wing(-Math.PI / 2 + T.foreTilt * DEG - spread, T.foreLen * u, T.foreWidth * u, 0, zw + 0.0005), fore: true },
      ];
      for (const w of wings) {
        if (S.tails && !w.fore) {
          const [tx, ty] = at(w, w.a * 0.85, 0), [ex, ey] = at(w, w.a * 1.35, w.b * 0.15 * d);
          splatSeg(tx, foldY(ty), ex, foldY(ey), 0.05 * u, 0.03 * u, w.z - 0.0001, M.wingDark);
        }
        if (S.edge) {
          splatEll(w.cx, w.cy, w.a, w.b, w.rot, w.z, M.wingDark, O);
          const [ix, iy] = at(w, -w.a * 0.08, 0);
          splatEll(ix, iy, w.a * 0.88, w.b * 0.8, w.rot, w.z + 0.0001, S.base, Pl);
        } else {
          splatEll(w.cx, w.cy, w.a, w.b, w.rot, w.z, S.base, O);
        }
        if (far) continue;
        const zz = w.z + 0.0002;
        if (w.fore) {
          if (S.stripes) for (const t of [-0.32, 0.22]) { const [qx, qy] = at(w, w.a * t, 0); splatEll(qx, qy, w.b * 0.7, w.a * 0.07, w.rot + Math.PI / 2, zz, M.wingDark, Pl); }
          if (S.tipDots) { const [qx, qy] = at(w, w.a * 0.66, 0); splatEll(qx, qy, w.a * 0.22, w.b * 0.32, w.rot, zz, M[S.tipDots], Pl); }
        }
        if (S.rimSpots) for (const th of [-0.7, 0, 0.7]) {
          const [qx, qy] = at(w, Math.cos(th) * w.a * 0.9, Math.sin(th) * w.b * 0.86), r = 0.06 * u;
          splatEll(qx, qy, r, r, 0, zz + 0.0001, M.wingWhite, Pl);
        }
      }
    }
    const zb = z + 0.003;
    splatSeg(x - d * 0.5 * u, y + 0.06 * u, x + d * 0.36 * u, y - 0.02 * u, 0.06 * u, 0.085 * u, zb, M.wingDark);
    splatEll(x + d * 0.44 * u, y - 0.05 * u, 0.09 * u, 0.09 * u, 0, zb + 0.0001, M.wingDark, { dome: 1 });
    const hx = x + d * 0.48 * u, hy = y - 0.1 * u, ak = T.antenna / 0.34;
    for (const k of [0, 1]) {
      const ex = hx + d * (0.3 + k * 0.08) * u * ak, ey = hy - (0.34 - k * 0.06) * u * ak;
      splatSeg(hx, hy, ex, ey, 0.012 * u, 0.012 * u, zb, M.wingDark);
      splatEll(ex, ey, 0.035 * u, 0.035 * u, 0, zb, M.wingDark, { dome: 1 });
    }
    if (b.state === "perch") for (const k of [-1, 0, 1]) {
      const lx = x + d * k * 0.14 * u;
      splatSeg(lx, y + 0.06 * u, lx + d * k * 0.06 * u, y + 0.2 * u, 0.012 * u, 0.012 * u, zb, M.wingDark);
    }
  }

  // ---------- pointer (mouse rests; touch presses and holds) ----------
  const ptr = { x: 0, y: 0, on: false };
  let active = null;
  const setPtr = e => { const r = canvas.getBoundingClientRect(); ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top; };
  canvas.addEventListener("pointermove", e => { setPtr(e); ptr.on = e.pointerType === "mouse" || e.pointerType === "pen" ? true : (e.buttons & 1) === 1; wake(); });
  canvas.addEventListener("pointerdown", e => { setPtr(e); ptr.on = true; wake(); });
  canvas.addEventListener("pointerup", e => { if (e.pointerType !== "mouse") ptr.on = false; });
  canvas.addEventListener("pointercancel", () => { ptr.on = false; });
  canvas.addEventListener("pointerleave", () => { ptr.on = false; });
  canvas.addEventListener("contextmenu", e => { if (ptr.on) e.preventDefault(); });   // long-press on phones
  window.addEventListener("blur", () => { ptr.on = false; });
  // the page scrolls under a resting mouse: keep the point under the cursor in step
  let lastClient = null;
  canvas.addEventListener("pointermove", e => { lastClient = [e.clientX, e.clientY]; });
  window.addEventListener("scroll", () => {
    if (!ptr.on || !lastClient) return;
    const r = canvas.getBoundingClientRect();
    ptr.x = lastClient[0] - r.left; ptr.y = lastClient[1] - r.top;
    if (ptr.x < 0 || ptr.y < 0 || ptr.x > W || ptr.y > H) ptr.on = false;
  }, { passive: true });

  function nearest(x, y, r) {
    let best = null, bd = r * r;
    for (const p of plants) {
      if (p.dying) continue;
      const d = (p.ax - x) ** 2 + (p.ay - y) ** 2;
      if (d <= bd) { bd = d; best = p; }
    }
    return best;
  }

  // ---------- loop: runs only while the garden is on screen and something is moving ----------
  let last = 0, running = false, visible = false, dirty = true;
  const hint = host.querySelector("[data-linger-hint]"), clearBtn = host.querySelector("[data-linger-clear]");

  function wake() { if (visible && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); } }

  function frame(ts) {
    const real = Math.min(0.5, (ts - last) / 1000); last = ts;
    now = ts / 1000;
    active = null;
    if (ptr.on) {
      active = nearest(ptr.x, ptr.y, R_DWELL);
      if (!active) { active = makePlant(ptr.x, ptr.y); plants.push(active); }
      active.g = Math.min(12, active.g + real * GROW);
      active.last = now;
      active.fade = Math.min(1, active.fade + real * 4);
    }
    let busy = ptr.on || butterflies.length > 0;
    for (let i = plants.length - 1; i >= 0; i--) {
      const p = plants[i];
      if (p !== active && !p.dying && p.g < 0.5) { p.g = Math.min(0.5, p.g + real * 2.5); busy = true; }
      if (p.dying) { p.fade -= real * 1.5; busy = true; }
      else if (p !== active && p.g < PERSIST && now - p.last > 0.3) { p.fade -= real / 0.4; busy = true; }
      if (p.fade <= 0) plants.splice(i, 1);
    }
    if (plants.length > 240) plants.splice(plants.findIndex(p => p.g < PERSIST), 1);
    if (active && !active.bfly && active.perch && active.g >= BFLY_AT && now >= (active.bflyWait || 0)) spawnButterfly(active);
    plants.sort((a, b) => a.y - b.y);

    const live = plants.some(p => p.g >= PERSIST && !p.dying);
    if (hint) hint.classList.toggle("is-gone", plants.length > 0);
    if (clearBtn) clearBtn.hidden = !live;

    if (busy || dirty) {
      dirty = false;
      Mb.fill(-1); Zb.fill(-1e9);
      for (const p of plants) drawPlant(p);
      drawBridges();
      updateButterflies(real);
      for (const b of butterflies) if (b.pos) drawButterfly(b);
      draw();
    }
    if (visible && (busy || butterflies.length)) requestAnimationFrame(frame);
    else running = false;
  }

  // every cell is one round dot in one of three flat colours: outline, colour or highlight
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const groups = new Map();
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i, m = Mb[k];
        if (m < 0) continue;
        const L = clamp(Lb[k]), bay = BAYER[(i & 3) | ((j & 3) << 2)];
        const s = Hb[k] || L < T.dark ? 0 : L * 1.05 + bay * 0.9 > 1.12 - T.light ? 2 : 1;
        const css = MATS[m].css[s];
        let g = groups.get(css);
        if (!g) groups.set(css, g = []);
        g.push(i, j);
      }
    }
    const r = cw * T.dotSize;
    for (const [css, g] of groups) {
      ctx.fillStyle = css;
      ctx.beginPath();
      for (let n = 0; n < g.length; n += 2) {
        const x = (g[n] + 0.5) * cw, y = (g[n + 1] + 0.5) * ch;
        ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }

  clearBtn?.addEventListener("click", () => { for (const p of plants) p.dying = true; wake(); });
  new ResizeObserver(() => { layout(); wake(); }).observe(host);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) wake(); }).observe(host);
  layout();
})();
