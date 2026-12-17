// 3.0.0: realistic birds from procedural shapes. The herring gull (martı) that chases the
// runner after a stumble, its wings (also worn by the runner for the Martı Kanadı power-up)
// and the city pigeon (güvercin) used in obstacles. No assets are loaded.
import * as THREE from "three";

import { compactGroup } from "./characters";

const mats = new Map<string, THREE.MeshLambertMaterial>();
function lam(color: number): THREE.MeshLambertMaterial {
  const k = color.toString(16);
  let m = mats.get(k);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    mats.set(k, m);
  }
  return m;
}

const geos = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geos.get(key);
  if (!g) {
    g = make();
    geos.set(key, g);
  }
  return g;
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  return m;
}

function ell(key: string, rx: number, ry: number, rz: number, w = 12, h = 8) {
  return cached(`e:${key}`, () => new THREE.SphereGeometry(1, w, h).scale(rx, ry, rz));
}

/** Mirror a geometry in X and keep its triangles facing outward. */
function mirrorX(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = (g.index ? g.toNonIndexed() : g.clone()).scale(-1, 1, 1);
  for (const name of ["position", "normal", "uv"]) {
    const a = n.attributes[name] as THREE.BufferAttribute | undefined;
    if (!a) continue;
    const s = a.itemSize;
    const arr = a.array as Float32Array;
    for (let i = 0; i < a.count; i += 3) {
      for (let k = 0; k < s; k++) {
        const t = arr[(i + 1) * s + k];
        arr[(i + 1) * s + k] = arr[(i + 2) * s + k];
        arr[(i + 2) * s + k] = t;
      }
    }
  }
  return n;
}

/**
 * A thin flat panel from an outline in (span, chord) coordinates: span along +X, chord
 * forward along +Y in the outline, which becomes -Z (forward) in the model. Slight camber.
 */
function panel(key: string, side: number, pts: [number, number][], thick = 0.01, camber = 0.25): THREE.BufferGeometry {
  return cached(`p:${key}:${side}`, () => {
    const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 6 });
    g.translate(0, 0, -thick / 2);
    g.rotateX(-Math.PI / 2); // outline y -> -z, extrusion -> y
    const p = g.attributes.position as THREE.BufferAttribute;
    // Camber: the middle of the chord bulges up a little, like a real wing.
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i);
      p.setY(i, p.getY(i) - camber * z * z + camber * 0.004);
    }
    g.computeVertexNormals();
    return side < 0 ? mirrorX(g) : g;
  });
}

const GULL = {
  white: 0xf5f5f1,
  mantle: 0xa7b0b9,
  mantleDark: 0x8e98a2,
  black: 0x1d1d20,
  beak: 0xf2c230,
  spot: 0xd8352a,
  leg: 0xe6a294,
  eye: 0xf0e2a0,
};

/**
 * One gull wing on a shoulder pivot (side -1 = left, +1 = right), chord toward +Z. The hand
 * (outer wing with the black tip and white "mirror" spots) is a second joint: it follows the
 * shoulder further down on the downstroke and sweeps back on the upstroke, so code that only
 * turns the pivot around Z (engine.ts) gets a natural two-joint flap.
 */
export function buildGullWing(side: number, scale = 1): { pivot: THREE.Group; tip: THREE.Group } {
  const s = side;
  const pivot = new THREE.Group();
  const arm = new THREE.Group();
  arm.scale.setScalar(scale);
  pivot.add(arm);
  // Inner wing: broad, grey with a white trailing edge.
  arm.add(mesh(panel("arm", s, [[0, 0.01], [0.3, 0.0], [0.31, -0.17], [0.12, -0.2], [0, -0.19]], 0.014), lam(GULL.mantle)));
  arm.add(mesh(panel("armTE", s, [[0.0, -0.17], [0.31, -0.15], [0.31, -0.18], [0.12, -0.215], [0, -0.205]], 0.012, 0.25), lam(GULL.white), 0, -0.001, 0));
  // Coverts: a soft ridge along the leading edge.
  arm.add(mesh(cached(`lead:${s}`, () => new THREE.CapsuleGeometry(0.014, 0.28, 3, 8).rotateZ(Math.PI / 2)), lam(GULL.mantleDark), s * 0.15, 0.004, 0.012));
  const tip = new THREE.Group();
  tip.position.x = s * 0.3;
  arm.add(tip);
  // Hand: grey primaries narrowing to a black, pointed tip with two white mirrors.
  tip.add(mesh(panel("hand", s, [[0, 0.0], [0.22, 0.012], [0.27, -0.01], [0.28, -0.12], [0.1, -0.165], [0, -0.17]], 0.012), lam(GULL.mantle)));
  tip.add(mesh(panel("handTip", s, [[0.2, 0.014], [0.36, -0.02], [0.44, -0.07], [0.36, -0.105], [0.25, -0.13], [0.2, -0.13]], 0.012), lam(GULL.black)));
  tip.add(mesh(ell("mirror", 0.018, 0.006, 0.012), lam(GULL.white), s * 0.39, 0.009, 0.065));
  tip.add(mesh(ell("mirror2", 0.012, 0.006, 0.009), lam(GULL.white), s * 0.31, 0.009, 0.075));
  compactGroup(arm);
  // Second joint follows the shoulder.
  const base = pivot.updateMatrix.bind(pivot);
  pivot.updateMatrix = () => {
    const rz = pivot.rotation.z;
    const up = s * rz; // > 0 while the wing is raised
    tip.rotation.z = rz * 0.55;
    tip.rotation.y = -s * Math.max(0, up) * 0.55;
    base();
  };
  pivot.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) c.castShadow = true;
  });
  return { pivot, tip };
}

/**
 * Herring gull, beak toward -Z, about 1.3x life size so it reads at game distance.
 * `wingL`/`wingR` turn around Z to flap (positive wingL / negative wingR = downstroke).
 */
export function buildSeagull(scale = 1.3): { group: THREE.Group; wingL: THREE.Object3D; wingR: THREE.Object3D } {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(scale);
  group.add(body);
  const W = lam(GULL.white);
  // Torpedo body turned on a lathe, nose forward (-Z), a little flatter than round.
  body.add(mesh(cached("gbody", () => {
    const prof: [number, number][] = [[0.004, -0.27], [0.026, -0.23], [0.055, -0.15], [0.078, -0.05], [0.083, 0.03], [0.074, 0.11], [0.052, 0.16], [0.028, 0.19], [0.004, 0.2]];
    const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 16);
    g.rotateX(-Math.PI / 2);
    g.scale(1, 0.86, 1);
    g.computeVertexNormals();
    return g;
  }), W));
  // Grey mantle (back) between the wings.
  body.add(mesh(ell("mantle", 0.066, 0.028, 0.15, 14, 8), lam(GULL.mantle), 0, 0.045, 0.02));
  // Neck and head, slightly raised; pale eye, red orbital ring.
  body.add(mesh(ell("neck", 0.05, 0.05, 0.06), W, 0, 0.04, -0.16));
  body.add(mesh(ell("ghead", 0.046, 0.048, 0.056, 14, 10), W, 0, 0.068, -0.21));
  for (const s of [-1, 1]) {
    body.add(mesh(ell("geye", 0.008, 0.008, 0.008, 8, 6), lam(GULL.eye), s * 0.036, 0.082, -0.228));
    body.add(mesh(ell("gpup", 0.0045, 0.0045, 0.004, 6, 4), lam(GULL.black), s * 0.041, 0.082, -0.231));
  }
  // Beak: upper mandible with a hooked tip, lower mandible with the red gonys spot.
  body.add(mesh(cached("bk", () => new THREE.ConeGeometry(0.0125, 0.07, 8).rotateX(-Math.PI / 2).scale(0.85, 1.1, 1)), lam(GULL.beak), 0, 0.066, -0.293));
  body.add(mesh(ell("hook", 0.007, 0.009, 0.008, 6, 4), lam(GULL.beak), 0, 0.061, -0.323));
  body.add(mesh(ell("lower", 0.009, 0.006, 0.026, 8, 4), lam(GULL.beak), 0, 0.054, -0.3));
  body.add(mesh(ell("spot", 0.0055, 0.005, 0.006, 6, 4), lam(GULL.spot), 0, 0.051, -0.312));
  // Tail fan (white), legs tucked back with pink webbed feet.
  body.add(mesh(panel("tail", 1, [[-0.055, 0], [0.055, 0], [0.065, -0.11], [0, -0.12], [-0.065, -0.11]], 0.01, 0.1), W, 0, 0.005, 0.17));
  for (const s of [-1, 1]) {
    body.add(mesh(cached("gleg", () => new THREE.CylinderGeometry(0.005, 0.006, 0.07, 6).rotateX(1.25)), lam(GULL.leg), s * 0.025, -0.055, 0.1));
    body.add(mesh(cached("gfoot", () => new THREE.ConeGeometry(0.018, 0.045, 3).rotateX(Math.PI / 2).scale(1, 0.25, 1)), lam(GULL.leg), s * 0.027, -0.066, 0.145));
  }
  compactGroup(body);
  body.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) c.castShadow = true;
  });
  const wing = (s: number) => {
    const w = buildGullWing(s, scale);
    w.pivot.position.set(s * 0.05 * scale, 0.05 * scale, -0.07 * scale);
    group.add(w.pivot);
    return w.pivot;
  };
  return { group, wingL: wing(-1), wingR: wing(1) };
}

export interface PigeonOpts {
  /** Wing angle: 0 = level, + raised, - lowered (flying). */
  flap?: number;
  /** Standing on the ground with folded wings. */
  standing?: boolean;
  /** Plumage variant 0..2 (blue-bar grey, dark chequer, pale). */
  variant?: number;
}

const PIGEON = [
  { body: 0x8e97a6, head: 0x5d6676, wing: 0x9ba3b0, bar: 0x2b2c30 },
  { body: 0x6f7682, head: 0x4b525d, wing: 0x7b828e, bar: 0x2a2b2f },
  { body: 0xaab0ba, head: 0x6b7380, wing: 0xb9bfc8, bar: 0x3a3b40 },
];

/**
 * A rock pigeon (about 33 cm, 65 cm wingspan), beak toward +Z as models.ts expects; feet at
 * y = 0 when standing, body centre at y = 0 when flying. Plain Lambert meshes, ready to bake.
 */
export function buildPigeon(o: PigeonOpts = {}): THREE.Group {
  const v = PIGEON[(o.variant ?? 0) % PIGEON.length];
  const g = new THREE.Group();
  const b = new THREE.Group();
  g.add(b);
  const body = lam(v.body);
  b.add(mesh(cached("pbody", () => {
    const prof: [number, number][] = [[0.004, -0.13], [0.03, -0.1], [0.055, -0.04], [0.062, 0.02], [0.055, 0.07], [0.035, 0.1], [0.004, 0.11]];
    const geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 14);
    geo.rotateX(Math.PI / 2); // nose toward +Z
    geo.scale(1, 0.92, 1);
    geo.computeVertexNormals();
    return geo;
  }), body));
  // Iridescent neck (green with a purple sheen), small dark head, orange eye, dark beak with white cere.
  b.add(mesh(ell("pneck", 0.04, 0.042, 0.04), lam(0x4f8a7b), 0, 0.035, 0.085));
  b.add(mesh(ell("psheen", 0.036, 0.03, 0.03), lam(0x7a5c8c), 0, 0.028, 0.07));
  b.add(mesh(ell("phead", 0.03, 0.032, 0.036, 12, 8), lam(v.head), 0, 0.068, 0.118));
  for (const s of [-1, 1]) {
    b.add(mesh(ell("peye", 0.0065, 0.0065, 0.006, 6, 4), lam(0xe0702a), s * 0.024, 0.076, 0.128));
    b.add(mesh(ell("ppup", 0.0035, 0.0035, 0.003, 6, 4), lam(0x111111), s * 0.028, 0.076, 0.13));
  }
  b.add(mesh(cached("pbeak", () => new THREE.ConeGeometry(0.0065, 0.026, 6).rotateX(Math.PI / 2)), lam(0x3b3434), 0, 0.062, 0.162));
  b.add(mesh(ell("pcere", 0.008, 0.005, 0.007, 6, 4), lam(0xe9e6e0), 0, 0.07, 0.148));
  // Tail with a dark terminal band.
  b.add(mesh(panel("ptail", 1, [[-0.035, 0], [0.035, 0], [0.04, 0.09], [-0.04, 0.09]], 0.008, 0), lam(v.body), 0, 0.004, -0.1));
  b.add(mesh(panel("pband", 1, [[-0.04, 0.07], [0.04, 0.07], [0.041, 0.092], [-0.041, 0.092]], 0.009, 0), lam(v.bar), 0, 0.005, -0.1));
  if (o.standing) {
    // Folded wings with the two black bars, red legs.
    for (const s of [-1, 1]) {
      b.add(mesh(ell("pfold", 0.022, 0.035, 0.09), lam(v.wing), s * 0.045, 0.012, -0.02, -0.12, 0, 0));
      for (const z of [-0.01, -0.04]) b.add(mesh(ell("pbar", 0.006, 0.02, 0.006, 6, 4), lam(v.bar), s * 0.066, 0.012, z));
      b.add(mesh(cached("pleg", () => new THREE.CylinderGeometry(0.004, 0.004, 0.05, 5)), lam(0xc8564f), s * 0.02, -0.065, 0.0));
      b.add(mesh(cached("pfoot", () => new THREE.ConeGeometry(0.014, 0.03, 3).rotateX(Math.PI / 2).scale(1, 0.25, 1)), lam(0xc8564f), s * 0.02, -0.089, 0.012));
    }
    b.position.y = 0.093;
  } else {
    const flap = o.flap ?? 0.3;
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(s * 0.035, 0.03, 0.05);
      pivot.rotation.z = s * flap;
      const wing = new THREE.Group();
      // Outline in (span, chord) toward -Z for the shared panel; the pigeon faces +Z, so flip.
      wing.rotation.y = Math.PI;
      wing.add(mesh(panel("pwing", -s, [[0, 0.01], [0.16, 0.0], [0.27, -0.03], [0.3, -0.07], [0.2, -0.1], [0.06, -0.11], [0, -0.1]], 0.008, 0.3), lam(v.wing)));
      wing.add(mesh(panel("pprim", -s, [[0.17, -0.005], [0.27, -0.03], [0.3, -0.07], [0.22, -0.095], [0.17, -0.09]], 0.009, 0.3), lam(v.head)));
      for (const [a, b2] of [[-0.06, -0.068], [-0.08, -0.088]] as const) {
        wing.add(mesh(panel(`pbar${a}`, -s, [[0.02, a], [0.13, a + 0.002], [0.13, b2], [0.02, b2]], 0.0095, 0.3), lam(v.bar)));
      }
      pivot.add(wing);
      b.add(pivot);
    }
    // Legs tucked under the tail in flight.
    for (const s of [-1, 1]) b.add(mesh(cached("pleg2", () => new THREE.CylinderGeometry(0.004, 0.004, 0.04, 5).rotateX(-1.2)), lam(0xc8564f), s * 0.018, -0.045, -0.05));
  }
  compactGroup(b);
  return g;
}
