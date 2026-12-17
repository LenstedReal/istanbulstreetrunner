import * as THREE from "three";

/**
 * 3.0.0: realistic procedural textures (no asset files, nothing downloaded). Every texture is
 * generated once at start-up, tiles seamlessly, is mipmapped and stays small enough for phones
 * (512 px for the big surfaces, about 14 MB for the whole set with mipmaps).
 *
 * Real photo textures in 4K would need hundreds of MB of GPU memory and a much bigger download;
 * these are drawn to real-world scale instead (the world UVs in merge.ts give every facade,
 * pavement and road the same texel density), which is what makes them read as real material.
 *
 * `size` lets low quality profiles halve the work.
 */

// ------------------------------------------------------------------ helpers
type Fill = (x: number, y: number, o: Float32Array) => void;

function build(w: number, h: number, fill: Fill, srgb = true): THREE.DataTexture {
  const data = new Uint8Array(w * h * 4);
  const o = new Float32Array(4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      o[3] = 255;
      fill(x, y, o);
      const i = (y * w + x) * 4;
      data[i] = o[0] < 0 ? 0 : o[0] > 255 ? 255 : o[0];
      data[i + 1] = o[1] < 0 ? 0 : o[1] > 255 ? 255 : o[1];
      data[i + 2] = o[2] < 0 ? 0 : o[2] > 255 ? 255 : o[2];
      data[i + 3] = o[3] < 0 ? 0 : o[3] > 255 ? 255 : o[3];
    }
  }
  const tex = new THREE.DataTexture(data, w, h);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Deterministic hash in [0, 1). */
function hash(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Tileable value noise on a `p` x `p` lattice. */
class Lattice {
  private v: Float32Array;
  constructor(readonly p: number, seed: number) {
    this.v = new Float32Array(p * p);
    for (let j = 0; j < p; j++) for (let i = 0; i < p; i++) this.v[j * p + i] = hash(i, j, seed);
  }
  /** u, v in [0, 1). */
  at(u: number, v: number): number {
    const p = this.p;
    const gx = u * p;
    const gy = v * p;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    let fx = gx - x0;
    let fy = gy - y0;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const i0 = ((x0 % p) + p) % p;
    const j0 = ((y0 % p) + p) % p;
    const i1 = (i0 + 1) % p;
    const j1 = (j0 + 1) % p;
    const a = this.v[j0 * p + i0];
    const b = this.v[j0 * p + i1];
    const c = this.v[j1 * p + i0];
    const d = this.v[j1 * p + i1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
}

/** Fractal noise in [0, 1], tileable; `base` lattice cells across the texture. */
function fbm(base: number, octaves: number, seed: number, gain = 0.5): (u: number, v: number) => number {
  const lats: Lattice[] = [];
  for (let i = 0; i < octaves; i++) lats.push(new Lattice(base << i, seed * 31 + i));
  let norm = 0;
  for (let i = 0, a = 1; i < octaves; i++, a *= gain) norm += a;
  return (u, v) => {
    let s = 0;
    let a = 1;
    for (let i = 0; i < octaves; i++, a *= gain) s += lats[i].at(u, v) * a;
    return s / norm;
  };
}

interface Cell {
  f1: number;
  f2: number;
  id: number;
  /** Offset of the pixel from its cell's feature point (cell units). */
  dx: number;
  dy: number;
}

/** Tileable jittered-grid Voronoi; `square` blends towards a square (Chebyshev) metric. */
function voronoi(nx: number, ny: number, seed: number, jitter = 0.8, square = 0.4) {
  const px = new Float32Array(nx * ny);
  const py = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      px[j * nx + i] = 0.5 + (hash(i, j, seed) - 0.5) * jitter;
      py[j * nx + i] = 0.5 + (hash(i, j, seed + 7) - 0.5) * jitter;
    }
  }
  const out: Cell = { f1: 0, f2: 0, id: 0, dx: 0, dy: 0 };
  return (u: number, v: number): Cell => {
    const gx = u * nx;
    const gy = v * ny;
    const cx = Math.floor(gx);
    const cy = Math.floor(gy);
    let f1 = 9;
    let f2 = 9;
    let id = 0;
    let bx = 0;
    let by = 0;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const ix = cx + ox;
        const iy = cy + oy;
        const wi = ((ix % nx) + nx) % nx;
        const wj = ((iy % ny) + ny) % ny;
        const k = wj * nx + wi;
        const dx = gx - (ix + px[k]);
        const dy = gy - (iy + py[k]);
        const ax = Math.abs(dx);
        const ay = Math.abs(dy);
        const d = Math.sqrt(dx * dx + dy * dy) * (1 - square) + Math.max(ax, ay) * square;
        if (d < f1) {
          f2 = f1;
          f1 = d;
          id = k;
          bx = dx;
          by = dy;
        } else if (d < f2) f2 = d;
      }
    }
    out.f1 = f1;
    out.f2 = f2;
    out.id = id;
    out.dx = bx;
    out.dy = by;
    return out;
  };
}

const smooth = (a: number, b: number, x: number) => {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const frac = (x: number) => x - Math.floor(x);

function rgb(o: Float32Array, r: number, g: number, b: number) {
  o[0] = r;
  o[1] = g;
  o[2] = b;
}

/**
 * Relief baked into the colour: light from the top-left over a height field, so the stone
 * still reads as stone on devices where the bump map is switched off.
 */
function emboss(h: Float32Array, w: number, hh: number, x: number, y: number, k: number): number {
  const xa = (x + w - 1) % w;
  const ya = (y + 1) % hh;
  const xb = (x + 1) % w;
  const yb = (y + hh - 1) % hh;
  return (h[ya * w + xa] - h[yb * w + xb]) * k;
}

// ------------------------------------------------------------------ road and ground
/**
 * Asphalt, 5 m tile: dark binder with exposed aggregate, worn lighter wheel paths, two repair
 * patches with sealed edges and a few hairline cracks. Neutral grey; tinted by material.color.
 */
export function asphaltTexture(size = 512) {
  const big = fbm(4, 3, 101);
  const mid = fbm(16, 3, 102);
  const crackCells = voronoi(5, 5, 103, 0.9, 0);
  const crackGate = fbm(3, 2, 104);
  const patches: [number, number, number, number, number][] = [
    [0.12, 0.18, 0.3, 0.16, -16],
    [0.58, 0.62, 0.22, 0.24, 12],
  ];
  return build(size, size, (x, y, o) => {
    const u = x / size;
    const v = y / size;
    let g = 92 + (big(u, v) - 0.5) * 26 + (mid(u, v) - 0.5) * 14;
    const r = hash(x, y, 105);
    if (r > 0.9) g += (r - 0.9) * 420; // light aggregate stones
    else if (r < 0.08) g -= (0.08 - r) * 300; // pits
    g += (hash(x >> 1, y >> 1, 106) - 0.5) * 12;
    // Worn wheel paths run along the street (v direction).
    const lane = frac(u * 2);
    g += (Math.exp(-Math.pow((lane - 0.3) / 0.07, 2)) + Math.exp(-Math.pow((lane - 0.7) / 0.07, 2))) * 7;
    for (const [px, py, pw, ph, dg] of patches) {
      const inX = u > px && u < px + pw;
      const inY = v > py && v < py + ph;
      if (inX && inY) {
        g += dg;
        const edge = Math.min(u - px, px + pw - u, v - py, py + ph - v);
        if (edge < 0.003) g -= 12; // tar seal around the patch
      }
    }
    const wob = (mid(u * 0.7, v * 0.7) - 0.5) * 0.06;
    const c = crackCells(u + wob, v - wob);
    const cw = c.f2 - c.f1;
    if (cw < 0.022 && crackGate(u, v) > 0.66) g -= (1 - cw / 0.022) * 26;
    rgb(o, g * 1.0, g * 0.985, g * 0.96);
  });
}

/**
 * Granite setts (Arnavut kaldırımı), 1.2 m tile: irregular hand-cut stones in grey, warm and
 * blue-grey granite, polished tops, sand and grime in the joints.
 */
export function cobbleTexture(size = 512) {
  const cells = voronoi(8, 8, 201, 0.75, 0.55);
  const grain = fbm(32, 3, 202);
  const dirt = fbm(6, 3, 203);
  const H = new Float32Array(size * size);
  const tone = new Float32Array(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const c = cells(u, v);
      const e = c.f2 - c.f1;
      const stone = smooth(0.03, 0.16, e);
      const dome = stone * (0.75 + 0.25 * (1 - Math.min(1, Math.hypot(c.dx, c.dy) * 1.4)));
      const i = y * size + x;
      H[i] = dome * 1.0 + (grain(u, v) - 0.5) * 0.15;
      const kind = hash(c.id, 0, 204);
      const shade = 0.82 + hash(c.id, 1, 205) * 0.32;
      let r: number, g: number, b: number;
      if (kind < 0.45) [r, g, b] = [150, 146, 140]; // grey granite
      else if (kind < 0.72) [r, g, b] = [154, 142, 128]; // warm / pinkish granite
      else if (kind < 0.9) [r, g, b] = [130, 132, 134]; // blue-grey basalt
      else [r, g, b] = [116, 104, 92]; // dark, oily stone
      const gr = (grain(u, v) - 0.5) * 34 + (hash(x, y, 206) - 0.5) * 22;
      const joint = 1 - stone;
      const jr = 88 + dirt(u, v) * 30;
      tone[i * 3] = mix(r * shade + gr, jr, joint);
      tone[i * 3 + 1] = mix(g * shade + gr, jr * 0.93, joint);
      tone[i * 3 + 2] = mix(b * shade + gr, jr * 0.82, joint);
    }
  }
  return build(size, size, (x, y, o) => {
    const i = y * size + x;
    const k = emboss(H, size, size, x, y, 70);
    const top = H[i] > 0.85 ? (H[i] - 0.85) * 60 : 0; // polished by feet and wheels
    rgb(o, tone[i * 3] + k + top, tone[i * 3 + 1] + k + top, tone[i * 3 + 2] + k + top);
  });
}

/**
 * Pavement, 2 m tile: 20 x 10 cm concrete pavers in running bond (Istanbul's grey kilit taşı),
 * each a little different, with bevelled edges, sand joints, chewing-gum spots and grime.
 */
export function sidewalkTexture(size = 512) {
  const grain = fbm(24, 3, 301);
  const grime = fbm(4, 4, 302);
  const rows = 20;
  const cols = 10;
  const H = new Float32Array(size * size);
  const T = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = Math.floor(v * rows);
    const fy = frac(v * rows);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const shift = row % 2 ? 0.5 : 0;
      const cu = u * cols + shift;
      const col = Math.floor(cu);
      const fx = frac(cu);
      const ex = Math.min(fx, 1 - fx) * 2; // 0 at the joint, 1 in the middle (x, 20 cm)
      const ey = Math.min(fy, 1 - fy) * 2;
      const edge = Math.min(ex * 2.0, ey);
      const i = y * size + x;
      H[i] = smooth(0.02, 0.16, edge);
      const pid = (row * 31 + (col % cols)) | 0;
      T[i] = (hash(pid, 0, 303) - 0.5) * 26 + (hash(pid, 2, 304) < 0.06 ? -18 : 0);
    }
  }
  return build(size, size, (x, y, o) => {
    const u = x / size;
    const v = y / size;
    const i = y * size + x;
    const k = emboss(H, size, size, x, y, 40);
    let g = 168 + T[i] + (grain(u, v) - 0.5) * 26 + (hash(x, y, 305) - 0.5) * 16 + k;
    g -= (grime(u, v) - 0.4) * 40;
    if (H[i] < 0.5) g = mix(96, g, H[i] * 2);
    if (hash(x >> 2, y >> 2, 306) > 0.9985) g -= 50; // gum spots
    rgb(o, g * 1.0, g * 0.985, g * 0.955);
  });
}

// ------------------------------------------------------------------ buildings
/** Height of one storey; windows sit every 2.5 m (world.ts), the string courses between them. */
const STOREY = 2.5;
/** World height (mod one storey) of the moulded band between floors. */
const BAND_Y = 0.85;

/**
 * Lime plaster facade, 5 m x 10 m tile in world units (v = height / 10 m), almost white so the
 * building colour tints it: trowel texture, large damp blotches, moulded string courses between
 * the floors with rain streaks under each one, hairline cracks and a few places where the
 * plaster has fallen off and shows the brick underneath.
 */
export function facadeTexture(size = 512) {
  const w = size;
  const h = size * 2;
  const blot = fbm(3, 4, 401);
  const fine = fbm(48, 2, 402);
  const streak = new Lattice(40, 403);
  const spall = fbm(5, 4, 404);
  const crack = voronoi(4, 8, 405, 0.9, 0);
  const crackGate = fbm(4, 2, 406);
  const tileH = 10;
  return build(w, h, (x, y, o) => {
    const u = x / w;
    const v = y / h;
    const wy = v * tileH;
    const inStorey = ((wy - BAND_Y) % STOREY + STOREY) % STOREY; // 0 at the band top
    let g = 222 + (blot(u, v) - 0.5) * 34 + (fine(u, v) - 0.5) * 16 + (hash(x, y, 407) - 0.5) * 9;
    // String course: 18 cm moulding, light top, shadow line under it.
    const below = STOREY - inStorey; // distance down from the next band
    if (inStorey < 0.04 || below < 0.14) {
      const t = inStorey < 0.04 ? 1 - inStorey / 0.04 : below / 0.14;
      g = 236 + t * 10 + (fine(u, v) - 0.5) * 8;
    } else if (inStorey < 0.1) g -= (0.1 - inStorey) * 520; // shadow under the moulding
    // Rain streaks running down from each band.
    if (inStorey < 1.6) {
      const s = streak.at(u, 0.5) * 0.6 + blot(u * 3, 0.3) * 0.4;
      const run = smooth(0.45, 0.8, s) * (0.6 + 0.4 * fine(u, v));
      g -= run * Math.pow(1 - inStorey / 1.6, 1.5) * 26;
    }
    // Hairline cracks.
    const c = crack(u, v);
    if (c.f2 - c.f1 < 0.012 && crackGate(u, v) > 0.66) g -= 50;
    let r = g;
    let gg = g;
    let b = g * 0.97;
    // Fallen plaster: brick courses showing through.
    const sp = spall(u, v);
    if (sp > 0.76) {
      const by = wy / 0.075;
      const bx = (u * 5) / 0.24 + (Math.floor(by) % 2) * 0.5;
      const mortar = frac(by) < 0.16 || frac(bx) < 0.05;
      const tint = hash(Math.floor(bx), Math.floor(by), 408) * 30;
      if (sp < 0.772) [r, gg, b] = [g * 0.72, g * 0.7, g * 0.66]; // broken plaster edge
      else if (mortar) [r, gg, b] = [175, 165, 150];
      else [r, gg, b] = [140 + tint, 92 + tint * 0.4, 76];
    }
    rgb(o, r, gg, b);
  });
}

/**
 * Cut limestone (küfeki taşı), 2.5 m tile: 50 cm courses of blocks of different lengths,
 * thin joints, chisel grain and weathering. Used for ledges, balconies, plinths and monuments.
 */
export function stoneTexture(size = 512) {
  const grain = fbm(40, 3, 501);
  const weather = fbm(4, 4, 502);
  const courses = 5;
  const H = new Float32Array(size * size);
  const T = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = Math.floor(v * courses);
    const fy = frac(v * courses);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Block lengths vary per course: 3 or 4 blocks over the 2.5 m tile.
      const n = 3 + (hash(row, 0, 503) > 0.5 ? 1 : 0);
      const cu = u * n + hash(row, 1, 504);
      const col = Math.floor(cu);
      const fx = frac(cu);
      const edge = Math.min(Math.min(fx, 1 - fx) * n * 0.6, Math.min(fy, 1 - fy) * 2);
      const i = y * size + x;
      H[i] = smooth(0.0, 0.05, edge);
      T[i] = (hash(row * 17 + (col % n), 2, 505) - 0.5) * 22;
    }
  }
  return build(size, size, (x, y, o) => {
    const u = x / size;
    const v = y / size;
    const i = y * size + x;
    let g = 212 + T[i] + (grain(u, v) - 0.5) * 30 + (hash(x, y, 506) - 0.5) * 12 + emboss(H, size, size, x, y, 30);
    g -= Math.max(0, weather(u, v) - 0.5) * 70;
    if (H[i] < 0.5) g = mix(150, g, H[i] * 2);
    rgb(o, g * 1.0, g * 0.965, g * 0.9);
  });
}

/** Old Istanbul brick (Balat, Fener), 2 m tile: 4 cm thick bricks in thick lime mortar. */
export function brickTexture(size = 512) {
  const grain = fbm(32, 3, 601);
  const soot = fbm(4, 4, 602);
  const rows = 25;
  return build(size, size, (x, y, o) => {
    const u = x / size;
    const v = y / size;
    const row = Math.floor(v * rows);
    const fy = frac(v * rows);
    const cu = u * 7 + (row % 2) * 0.5;
    const col = Math.floor(cu);
    const fx = frac(cu);
    const mortar = fy < 0.28 || fx < 0.035;
    const s = soot(u, v);
    if (mortar) {
      const g = 190 + (grain(u, v) - 0.5) * 30 - s * 40;
      rgb(o, g, g * 0.95, g * 0.86);
      return;
    }
    const id = row * 13 + (col % 7);
    const t = hash(id, 0, 603);
    const dark = t < 0.15 ? 0.7 : 1;
    const base = 0.85 + hash(id, 1, 604) * 0.25;
    const gr = (grain(u, v) - 0.5) * 30 + (hash(x, y, 605) - 0.5) * 14;
    rgb(o, (168 * base + gr) * dark - s * 30, (86 * base + gr * 0.6) * dark - s * 18, (64 * base + gr * 0.5) * dark - s * 12);
  });
}

/**
 * Turkish over-and-under roof tiles (alaturka kiremit): rows of curved channels with lapped
 * courses, faded terracotta, dark gaps and patches of lichen.
 */
export function roofTexture(size = 256) {
  const grain = fbm(16, 3, 701);
  const lichen = fbm(5, 4, 702);
  const across = 8;
  const rows = 10;
  return build(size, size, (x, y, o) => {
    const u = x / size;
    const v = y / size;
    const cu = u * across;
    const col = Math.floor(cu);
    const fx = frac(cu);
    const row = Math.floor(v * rows + (col % 2) * 0.15);
    const fy = frac(v * rows + (col % 2) * 0.15);
    const curve = Math.sin(fx * Math.PI); // round channel profile
    const lap = fy > 0.82 ? 1 - (fy - 0.82) * 4 : 1; // shadow where the next course laps over
    const id = row * 41 + col;
    const t = 0.85 + hash(id, 0, 703) * 0.3;
    let r = (104 + curve * 58) * t * lap;
    let g = (62 + curve * 32) * t * lap;
    let b = (48 + curve * 22) * t * lap;
    const gr = (grain(u, v) - 0.5) * 20;
    r += gr;
    g += gr * 0.7;
    b += gr * 0.5;
    if (fx < 0.05 || fx > 0.95) [r, g, b] = [r * 0.45, g * 0.45, b * 0.45];
    const l = lichen(u, v);
    if (l > 0.64) {
      const k = Math.min(1, (l - 0.64) * 6);
      r = mix(r, 120, k * 0.6);
      g = mix(g, 118, k * 0.6);
      b = mix(b, 92, k * 0.6);
    }
    rgb(o, r, g, b);
  });
}

/** Brushed and scuffed painted metal (poles, railings, roof boxes). */
export function metalTexture(size = 128) {
  const brush = fbm(8, 3, 801);
  return build(size, size, (x, y, o) => {
    const g = 200 + (brush(x / size, (y / size) * 0.05) - 0.5) * 40 + (hash(x, y, 802) - 0.5) * 16;
    rgb(o, g, g, g * 0.98);
  });
}

/**
 * Sash window as seen from the street, mapped onto each window box face (u along the wall,
 * v up): painted wooden frame, a central mullion and transom, glass that reflects the sky at
 * the top and darkens toward the room, a lace curtain on one side. Tinted per window.
 */
export function windowTexture() {
  const w = 128;
  const h = 256;
  const lace = fbm(16, 2, 901);
  return build(w, h, (x, y, o) => {
    const u = x / w;
    const v = y / h;
    const frame = u < 0.08 || u > 0.92 || v < 0.05 || v > 0.95 || Math.abs(u - 0.5) < 0.025 || Math.abs(v - 0.72) < 0.02;
    if (frame) {
      const g = 222 + (hash(x, y, 902) - 0.5) * 14;
      rgb(o, g, g * 0.98, g * 0.94);
      return;
    }
    // Glass: sky reflection up top, the dark room below, a soft diagonal sheen.
    const sky = smooth(0.35, 0.95, v);
    let r = mix(34, 150, sky);
    let g = mix(40, 168, sky);
    let b = mix(48, 186, sky);
    const sheen = Math.exp(-Math.pow((u - v * 0.6 - 0.05) / 0.06, 2)) * 40;
    r += sheen;
    g += sheen;
    b += sheen;
    // Lace curtain on the left pane, half drawn.
    if (u < 0.5 && v < 0.72 && u < 0.32 + Math.sin(v * 30) * 0.015) {
      const l = 150 + lace(u, v) * 70;
      r = mix(r, l, 0.75);
      g = mix(g, l * 0.97, 0.75);
      b = mix(b, l * 0.9, 0.75);
    }
    rgb(o, r, g, b);
  });
}

/** Louvred wooden shutter: frame and slanted slats, worn paint (tinted per window). */
export function shutterTexture() {
  const w = 64;
  const h = 128;
  const wear = fbm(10, 3, 951);
  return build(w, h, (x, y, o) => {
    const u = x / w;
    const v = y / h;
    let g: number;
    if (u < 0.12 || u > 0.88 || v < 0.06 || v > 0.94) g = 210;
    else {
      const s = frac(v * 14);
      g = s < 0.2 ? 120 : 170 + s * 60;
    }
    const wr = wear(u, v);
    if (wr > 0.74) g = mix(g, 160, 0.5); // paint worn to grey wood
    g += (hash(x, y, 952) - 0.5) * 14;
    rgb(o, g, g * 0.98, g * 0.95);
  });
}

/** Weathered wood planks (bay windows, benches, carts). */
export function woodTexture(size = 256) {
  const grain = fbm(4, 4, 1001);
  return build(size, size, (x, y, o) => {
    const u = x / size;
    const v = y / size;
    const plank = Math.floor(u * 6);
    const fx = frac(u * 6);
    const ring = Math.sin((v * 22 + grain(u * 0.3 + plank * 0.17, v) * 6) * Math.PI * 2) * 0.5 + 0.5;
    let g = 170 + ring * 34 + (hash(plank, 0, 1002) - 0.5) * 40 + (hash(x, y, 1003) - 0.5) * 10;
    if (fx < 0.03) g *= 0.45;
    rgb(o, g, g * 0.97, g * 0.92);
  });
}

/**
 * Light grime and ambient occlusion for the obstacle models (box UVs run 0–1 on each face, so
 * every panel darkens a little toward its lower edge and gets faint dirt and scratches).
 */
export function grimeTexture(size = 256) {
  const n = fbm(4, 4, 1101);
  const fine = fbm(32, 2, 1102);
  return build(size, size, (x, y, o) => {
    const u = x / size;
    const v = y / size;
    const edge = Math.min(u, 1 - u, 1 - v) * 2;
    let g = 246 - (1 - smooth(0, 0.35, v)) * 34 - (1 - smooth(0, 0.08, edge)) * 18;
    g -= Math.max(0, n(u, v) - 0.55) * 60 + (fine(u, v) - 0.5) * 12;
    if (hash(x, y >> 3, 1103) > 0.997) g -= 40; // scratches
    rgb(o, g, g, g);
  });
}

/** Dappled leaves for tree crowns: light and dark clusters, never a flat colour. */
export function leafTexture(size = 128) {
  const n = fbm(6, 4, 1202);
  const fine = fbm(24, 2, 1201);
  return build(size, size, (x, y, o) => {
    const u = x / size;
    const v = y / size;
    const clump = n(u, v);
    const leaves = fine(u, v);
    const spot = hash(x >> 1, y >> 1, 1203);
    let g = 60 + clump * 120 + (leaves - 0.5) * 70 + (spot > 0.8 ? 40 : spot < 0.15 ? -35 : 0);
    if (clump < 0.36) g *= 0.55; // gaps and shade inside the crown
    rgb(o, g * 0.78, g, g * 0.62);
  });
}

/** Soft cumulus cloud with alpha, for camera-facing sky planes. */
export function cloudTexture() {
  const w = 256;
  const h = 128;
  const n = fbm(4, 5, 1301);
  return build(w, h, (x, y, o) => {
    const u = x / w;
    const v = y / h;
    const dx = (u - 0.5) / 0.48;
    const dy = (v - 0.38) / 0.36;
    const shape = 1 - dx * dx - Math.max(0, dy) * dy * 1.6 - Math.max(0, -dy) * -dy * 4;
    const d = n(u, v);
    const a = smooth(0.05, 0.55, shape + (d - 0.5) * 1.1);
    const shade = 0.78 + v * 0.3 + (d - 0.5) * 0.2;
    const g = 255 * Math.min(1, shade);
    rgb(o, g * 0.98, g * 0.99, g);
    o[3] = a * 235;
  });
}

// ------------------------------------------------------------------ water
function waveHeight(u: number, v: number, n: (u: number, v: number) => number): number {
  // Integer wave numbers keep it tileable; long swells plus short chop.
  return (
    Math.sin((v * 6 + u * 1) * Math.PI * 2 + n(u, v) * 3) * 0.45 +
    Math.sin((v * 11 - u * 4) * Math.PI * 2 + n(u * 1, v) * 4) * 0.25 +
    Math.sin((u * 13 + v * 17) * Math.PI * 2) * 0.12 +
    (n(u, v) - 0.5) * 0.6
  );
}

/** Sea surface colour: deep blue troughs, lighter crests and a little foam (tinted by material.color). */
export function waterTexture(size = 256) {
  const n = fbm(8, 4, 1401);
  const foam = fbm(32, 2, 1402);
  return build(size, size, (x, y, o) => {
    const u = x / size;
    const v = y / size;
    const hgt = waveHeight(u, v, n);
    let g = 150 + hgt * 50;
    if (hgt > 0.62 && foam(u, v) > 0.55) g += (hgt - 0.62) * 300;
    rgb(o, g * 0.92, g * 0.98, g);
  });
}

/** Tangent-space normal map of the same waves, for sun glints on the sea (linear, not sRGB). */
export function waterNormalTexture(size = 256) {
  const n = fbm(8, 4, 1401);
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) H[y * size + x] = waveHeight(x / size, y / size, n);
  return build(
    size,
    size,
    (x, y, o) => {
      const xl = (x + size - 1) % size;
      const xr = (x + 1) % size;
      const yd = (y + size - 1) % size;
      const yu = (y + 1) % size;
      const dx = (H[y * size + xr] - H[y * size + xl]) * 2.2;
      const dy = (H[yu * size + x] - H[yd * size + x]) * 2.2;
      const len = Math.sqrt(dx * dx + dy * dy + 1);
      rgb(o, (-dx / len * 0.5 + 0.5) * 255, (-dy / len * 0.5 + 0.5) * 255, (1 / len * 0.5 + 0.5) * 255);
    },
    false,
  );
}
