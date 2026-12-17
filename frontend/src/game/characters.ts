// 3.0.0: realistic people built from smooth procedural shapes (lathe-turned limbs and torso,
// a sculpted ellipsoid head with a face, hair, sneakers, clothes). No assets are loaded.
// Used by the runner (animated rig with real joints) and by people in obstacles (buildPerson).
// Units are metres; an adult is about 1.78 m tall, about 7.5 heads.
import * as THREE from "three";

import { roundedBox } from "./rounded";

export type HairStyle = "short" | "long" | "bun" | "curly";

/** Materials of one person. The runner keeps these and recolours them for the wardrobe. */
export interface HumanMats {
  skin: THREE.Material;
  hair: THREE.Material;
  top: THREE.Material;
  trim: THREE.Material;
  bottom: THREE.Material;
  shoes: THREE.Material;
  sole: THREE.Material;
  lace: THREE.Material;
  cap: THREE.Material;
  capDark: THREE.Material;
  bag: THREE.Material;
  bagDark: THREE.Material;
  strap: THREE.Material;
  eye: THREE.Material;
  eyeWhite: THREE.Material;
  lip: THREE.Material;
  brow: THREE.Material;
}

export interface HumanRig {
  /** Root at the feet; the whole body leans and turns around it. */
  root: THREE.Group;
  /** Pelvis: carries the legs, turns against the chest while running. */
  hips: THREE.Group;
  /** Chest from the waist up: arms, neck, head and backpack. */
  chest: THREE.Group;
  head: THREE.Group;
  hipL: THREE.Group;
  hipR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  ankleL: THREE.Group;
  ankleR: THREE.Group;
  shoulderL: THREE.Group;
  shoulderR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  hairStyles: Record<HairStyle, THREE.Group>;
  /** Hair parts hidden under a cap (bun knot, curls). */
  capHides: THREE.Object3D[];
  cap: THREE.Group;
  backpack: THREE.Group;
}

// Joint heights (rest pose, metres above the ground).
export const BODY = {
  hipY: 0.93,
  hipX: 0.092,
  thigh: 0.43,
  shin: 0.42,
  waistY: 1.04,
  shoulderX: 0.195,
  shoulderY: 0.405, // above the waist
  upperArm: 0.285,
  forearm: 0.245,
  neckY: 0.5, // head pivot above the waist
  headR: [0.079, 0.112, 0.097] as const,
  headC: [0, 0.112, -0.008] as const, // head centre above the head pivot
};

// --------------------------------------------------------------------------------- geometry
const cache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = cache.get(key);
  if (!g) {
    g = make();
    cache.set(key, g);
  }
  return g;
}

/** Turned shape from (radius, y) pairs in rising y order, squashed in depth by `depth`. */
function lathe(key: string, profile: [number, number][], seg = 14, depth = 1): THREE.BufferGeometry {
  return cached(`lathe:${key}`, () => {
    const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), y));
    const g = new THREE.LatheGeometry(pts, seg);
    if (depth !== 1) g.scale(1, 1, depth);
    g.computeVertexNormals();
    return g;
  });
}

/** Smooth ellipsoid. */
function ellipsoid(key: string, rx: number, ry: number, rz: number, ws = 14, hs = 10): THREE.BufferGeometry {
  return cached(`ell:${key}`, () => new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz));
}

function cylinder(key: string, rTop: number, rBot: number, h: number, seg = 12, open = false): THREE.BufferGeometry {
  return cached(`cyl:${key}`, () => new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open));
}

/** The head: an ellipsoid with a narrower jaw, a chin, flatter sides and a fuller back. */
function headGeometry(): THREE.BufferGeometry {
  return cached("head", () => {
    const [rx, ry, rz] = BODY.headR;
    const g = new THREE.SphereGeometry(1, 26, 20);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      // Jaw: the lower half narrows toward the chin; the chin comes a little forward.
      if (y < 0) {
        const t = -y;
        x *= 1 - 0.3 * t * t;
        if (z < 0) z *= 1 - 0.12 * t + 0.1 * t * t * (1 - Math.abs(x) * 2);
        else z *= 1 - 0.35 * t;
      }
      // Temples a little flatter, back of the skull fuller.
      x *= 1 - 0.06 * Math.max(0, y);
      if (z > 0) z *= 1.06;
      p.setXYZ(i, x * rx, y * ry, z * rz);
    }
    g.computeVertexNormals();
    return g;
  });
}

/** Point on the front of the head at (x, y) (head-centre coordinates), pushed out by `out`. */
function onFace(x: number, y: number, out = 0): THREE.Vector3 {
  const [rx, ry, rz] = BODY.headR;
  const k = 1 - (x / rx) ** 2 - (y / ry) ** 2;
  return new THREE.Vector3(x, y, -rz * Math.sqrt(Math.max(0.02, k)) - out);
}

/** Hair shell over the top and back of the head; `bulk` > 1 for curls. */
function hairCap(key: string, bulk: number, curls: number): THREE.BufferGeometry {
  return cached(`hair:${key}`, () => {
    const [rx, ry, rz] = BODY.headR;
    const g = new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const front = Math.max(0, -z);
      // The hairline sits higher at the forehead than at the nape.
      let s = 1.06 * bulk;
      let yy = y;
      if (front > 0.3) yy = y + (1 - y) * 0.18 * front;
      if (curls > 0) s *= 1 + curls * (0.5 + 0.5 * Math.sin(x * 23 + z * 17) * Math.sin(y * 19 + x * 7));
      p.setXYZ(i, x * rx * s, yy * ry * s, z * rz * s + 0.004);
    }
    g.computeVertexNormals();
    return g;
  });
}

function mergeInto(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let count = 0;
  const parts = list.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    count += n.attributes.position.count;
    return n;
  });
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  let o = 0;
  for (const g of parts) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array as Float32Array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array as Float32Array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array as Float32Array, o * 2);
    o += c;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

/**
 * Joins the plain meshes directly under `group` that share a material into one mesh, so a
 * limb made of a dozen shapes costs one or two draw calls. Sub-groups are compacted too.
 */
export function compactGroup(group: THREE.Object3D) {
  const buckets = new Map<THREE.Material, THREE.Mesh[]>();
  for (const c of [...group.children]) {
    const m = c as THREE.Mesh;
    if (m.isMesh && m.children.length === 0 && !Array.isArray(m.material) && m.visible && !m.userData.keep) {
      const list = buckets.get(m.material) ?? [];
      list.push(m);
      buckets.set(m.material, list);
    } else if (!m.isMesh) {
      compactGroup(c);
    }
  }
  for (const [mat, list] of buckets) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      m.updateMatrix();
      return m.geometry.clone().applyMatrix4(m.matrix);
    });
    const merged = new THREE.Mesh(mergeInto(geos), mat);
    merged.castShadow = list.some((m) => m.castShadow);
    for (const m of list) group.remove(m);
    group.add(merged);
  }
}

// --------------------------------------------------------------------------------- builders
function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

/** Sneaker under the ankle joint (ankle 8 cm above the ground), toe toward -Z. */
function sneaker(m: HumanMats): THREE.Group {
  const g = new THREE.Group();
  // Midsole and outsole: white foam with a darker tread, toe spring at the front.
  g.add(mesh(roundedBox(0.104, 0.032, 0.285, 0.014, 2), m.sole, 0, -0.063, -0.052));
  g.add(mesh(roundedBox(0.1, 0.012, 0.275, 0.005, 1), m.strap, 0, -0.077, -0.052));
  // Upper: rounded toe box rising to the collar around the ankle.
  g.add(mesh(cached("sn-up", () => {
    const s = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
    s.scale(0.05, 0.06, 0.138);
    return s;
  }), m.shoes, 0, -0.05, -0.05));
  g.add(mesh(cylinder("sn-col", 0.047, 0.052, 0.06, 14), m.shoes, 0, -0.03, 0.012));
  g.add(mesh(cylinder("sn-sock", 0.041, 0.043, 0.03, 12), m.sole, 0, 0.003, 0.012));
  // Toe cap, side stripe and laces.
  g.add(mesh(ellipsoid("sn-toe", 0.048, 0.03, 0.05, 12, 8), m.sole, 0, -0.045, -0.15));
  for (const s of [-1, 1]) g.add(mesh(roundedBox(0.006, 0.026, 0.14, 0.003, 1), m.trim, s * 0.049, -0.03, -0.03, 0, 0, 0));
  for (let i = 0; i < 4; i++) g.add(mesh(roundedBox(0.05, 0.006, 0.012, 0.002, 1), m.lace, 0, -0.004 - i * 0.007, -0.03 - i * 0.026, -0.4));
  return g;
}

function hand(m: HumanMats, side: number): THREE.Group {
  // A loose running fist: palm block, curled fingers, thumb on top.
  const g = new THREE.Group();
  g.add(mesh(roundedBox(0.034, 0.072, 0.072, 0.014, 2), m.skin, 0, -0.04, -0.005));
  g.add(mesh(roundedBox(0.036, 0.036, 0.06, 0.016, 2), m.skin, side * -0.006, -0.082, -0.012));
  g.add(mesh(cached("thumb", () => new THREE.CapsuleGeometry(0.011, 0.03, 3, 8)), m.skin, side * -0.013, -0.05, -0.045, 0.6, 0, 0));
  return g;
}

/**
 * Builds a person in a standing rest pose, facing -Z, with joints for animation.
 * `opts.female` gives a narrower waist and shoulders; `opts.hood` adds the hood and drawstrings.
 */
export function buildHumanRig(m: HumanMats, opts: { female?: boolean; backpack?: boolean; hood?: boolean } = {}): HumanRig {
  const B = BODY;
  const fem = opts.female ? 1 : 0;
  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = B.hipY;
  root.add(hips);

  // Pelvis in trousers.
  hips.add(mesh(lathe(`pelvis${fem}`, [[0.07, -0.13], [0.145, -0.09], [0.158 + fem * 0.01, -0.03], [0.155, 0.04], [0.148, 0.1]], 16, 0.66), m.bottom));

  const leg = (hip: THREE.Group, knee: THREE.Group, ankle: THREE.Group, s: number) => {
    hip.position.set(s * B.hipX, 0, 0);
    // Thigh: full at the top, tapering to the knee; joggers sit a little loose.
    hip.add(mesh(lathe("thigh", [[0.05, -B.thigh], [0.056, -0.36], [0.066, -0.24], [0.077, -0.1], [0.082, -0.02], [0.07, 0.03]], 14, 0.92), m.bottom));
    hip.add(mesh(ellipsoid("knee", 0.051, 0.048, 0.053), m.bottom, 0, -B.thigh, 0));
    knee.position.set(0, -B.thigh, 0);
    // Shin with the calf: the joggers gather into a cuff above the sneaker.
    const shin = mesh(lathe("shin", [[0.04, -B.shin + 0.005], [0.043, -B.shin + 0.04], [0.047, -0.3], [0.058, -0.17], [0.055, -0.06], [0.05, 0.0]], 14, 1), m.bottom);
    knee.add(shin);
    knee.add(mesh(cylinder("cuff", 0.043, 0.042, 0.035, 14), m.trim, 0, -B.shin + 0.04, 0));
    ankle.position.set(0, -B.shin, 0);
    ankle.add(sneaker(m));
    knee.add(ankle);
    hip.add(knee);
    hips.add(hip);
  };
  const hipL = new THREE.Group(), hipR = new THREE.Group();
  const kneeL = new THREE.Group(), kneeR = new THREE.Group();
  const ankleL = new THREE.Group(), ankleR = new THREE.Group();
  leg(hipL, kneeL, ankleL, -1);
  leg(hipR, kneeR, ankleR, 1);

  // Chest: hoodie torso from the hem up to the neckline.
  const chest = new THREE.Group();
  chest.position.y = B.waistY;
  root.add(chest);
  const sh = 1 - fem * 0.08;
  chest.add(mesh(lathe(`torso${fem}`, [
    [0.162, -0.16], [0.166, -0.12], [0.158 - fem * 0.02, 0.0], [0.152 - fem * 0.025, 0.1], [0.168 * sh, 0.22],
    [0.182 * sh, 0.31], [0.178 * sh, 0.37], [0.15 * sh, 0.42], [0.09, 0.46], [0.055, 0.475],
  ], 18, 0.64), m.top));
  // Ribbed hem band and the kangaroo pocket.
  chest.add(mesh(lathe("hem", [[0.169, -0.165], [0.171, -0.12], [0.167, -0.105]], 18, 0.66), m.trim));
  chest.add(mesh(roundedBox(0.19, 0.1, 0.012, 0.005, 1), m.trim, 0, -0.05, -0.1));
  if (fem) chest.add(mesh(ellipsoid("bust", 0.13, 0.06, 0.05, 14, 8), m.top, 0, 0.24, -0.075));
  // Hood bunched behind the neck, collar and drawstrings.
  if (opts.hood !== false) {
    chest.add(mesh(ellipsoid("hood", 0.12, 0.07, 0.085, 14, 8), m.top, 0, 0.43, 0.075, -0.3));
    chest.add(mesh(cached("collar", () => new THREE.TorusGeometry(0.068, 0.022, 8, 18).rotateX(Math.PI / 2).scale(1, 1, 0.9)), m.top, 0, 0.465, 0.004));
    for (const s of [-1, 1]) {
      chest.add(mesh(cylinder("cord", 0.004, 0.004, 0.13, 6), m.lace, s * 0.028, 0.38, -0.104, 0.06));
      chest.add(mesh(ellipsoid("aglet", 0.007, 0.012, 0.007, 6, 4), m.lace, s * 0.028, 0.31, -0.108));
    }
  }
  // Neck.
  chest.add(mesh(cylinder("neck", 0.045, 0.05, 0.1, 12), m.skin, 0, 0.5, 0.0));

  // Head: sculpted skull, face, ears, hair styles and cap.
  const head = new THREE.Group();
  head.position.set(0, B.neckY, 0.005);
  chest.add(head);
  const [cx, cy, cz] = B.headC;
  const face = new THREE.Group();
  face.position.set(cx, cy, cz);
  head.add(face);
  face.add(mesh(headGeometry(), m.skin));
  for (const s of [-1, 1]) {
    const e = onFace(s * 0.03, 0.012, -0.004);
    face.add(mesh(ellipsoid("eyeW", 0.012, 0.008, 0.008, 10, 6), m.eyeWhite, e.x, e.y, e.z));
    face.add(mesh(ellipsoid("iris", 0.0062, 0.0062, 0.004, 8, 6), m.eye, e.x, e.y, e.z - 0.006));
    const b = onFace(s * 0.031, 0.032, -0.002);
    face.add(mesh(roundedBox(0.03, 0.006, 0.008, 0.002, 1), m.brow, b.x, b.y, b.z, 0, 0, s * -0.12));
    // Ears.
    face.add(mesh(ellipsoid("ear", 0.012, 0.028, 0.019, 8, 6), m.skin, s * 0.078, 0.0, 0.006, 0, s * 0.3, 0));
  }
  const n = onFace(0, -0.004, 0);
  face.add(mesh(cached("nose", () => {
    const g = new THREE.ConeGeometry(0.012, 0.04, 8);
    g.rotateX(-0.3);
    return g;
  }), m.skin, n.x, n.y - 0.012, n.z + 0.004));
  const l = onFace(0, -0.056, -0.002);
  face.add(mesh(ellipsoid("lip", 0.02, 0.0055, 0.008, 10, 6), m.lip, l.x, l.y, l.z));

  const short = new THREE.Group();
  short.add(mesh(hairCap("short", 1, 0), m.hair, 0, 0.004, 0.004, -0.2));
  // Sideburns.
  for (const s of [-1, 1]) short.add(mesh(roundedBox(0.008, 0.035, 0.018, 0.003, 1), m.hair, s * 0.077, 0.01, -0.002));
  const long = new THREE.Group();
  long.add(mesh(hairCap("long", 1.02, 0), m.hair, 0, 0.004, 0.004, -0.15));
  long.add(mesh(lathe("hairfall", [[0.07, -0.24], [0.085, -0.2], [0.092, -0.1], [0.09, 0.0], [0.084, 0.05]], 16, 1.05), m.hair, 0, 0, 0.012));
  const bun = new THREE.Group();
  bun.add(mesh(hairCap("bun", 1.01, 0), m.hair, 0, 0.004, 0.004, -0.15));
  const knot = new THREE.Group();
  knot.add(mesh(ellipsoid("knot", 0.042, 0.038, 0.042, 12, 8), m.hair, 0, 0.098, 0.07));
  knot.add(mesh(cached("tie", () => new THREE.TorusGeometry(0.03, 0.007, 6, 14).rotateX(1.1)), m.trim, 0, 0.083, 0.05));
  bun.add(knot);
  const curly = new THREE.Group();
  curly.add(mesh(hairCap("curly", 1.12, 0.07), m.hair, 0, 0.012, 0.006, -0.2));
  // The hair groups sit in the face frame so they follow the head centre.
  face.add(short, long, bun, curly);
  const hairStyles = { short, long, bun, curly };

  // Baseball cap: crown, button, brim pointing forward.
  const cap = new THREE.Group();
  cap.add(mesh(cached("crown", () => {
    const g = new THREE.SphereGeometry(1, 22, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
    g.scale(0.099, 0.11, 0.115);
    return g;
  }), m.cap, 0, 0.022, 0.006));
  cap.add(mesh(cylinder("band", 0.0975, 0.098, 0.02, 22), m.capDark, 0, 0.026, 0.006));
  cap.add(mesh(ellipsoid("button", 0.012, 0.006, 0.012, 8, 4), m.capDark, 0, 0.13, 0.006));
  cap.add(mesh(cached("brim", () => {
    const g = new THREE.CylinderGeometry(0.085, 0.085, 0.007, 20, 1, false, Math.PI / 2, Math.PI);
    g.scale(1, 1, 0.95);
    return g;
  }), m.capDark, 0, 0.026, -0.068, 0.12, 0, 0));
  cap.rotation.x = -0.12;
  face.add(cap);

  // Arms: deltoid, sleeve, elbow, forearm, ribbed cuff, hand.
  const arm = (shoulder: THREE.Group, elbow: THREE.Group, s: number) => {
    shoulder.position.set(s * B.shoulderX * sh, B.shoulderY, 0.0);
    shoulder.add(mesh(ellipsoid("delt", 0.068, 0.062, 0.064), m.top, s * -0.008, -0.012, 0));
    shoulder.add(mesh(lathe("upper", [[0.045, -B.upperArm], [0.05, -0.22], [0.056, -0.11], [0.06, -0.03]], 12, 0.95), m.top));
    shoulder.add(mesh(ellipsoid("elb", 0.043, 0.042, 0.044, 10, 8), m.top, 0, -B.upperArm, 0));
    elbow.position.set(0, -B.upperArm, 0);
    elbow.add(mesh(lathe("fore", [[0.035, -B.forearm + 0.02], [0.039, -0.17], [0.045, -0.08], [0.046, 0]], 12, 0.92), m.top));
    elbow.add(mesh(cylinder("cuffA", 0.036, 0.034, 0.04, 12), m.trim, 0, -B.forearm + 0.01, 0));
    const h = hand(m, s);
    h.position.set(0, -B.forearm, 0);
    elbow.add(h);
    shoulder.add(elbow);
    chest.add(shoulder);
  };
  const shoulderL = new THREE.Group(), shoulderR = new THREE.Group();
  const elbowL = new THREE.Group(), elbowR = new THREE.Group();
  arm(shoulderL, elbowL, -1);
  arm(shoulderR, elbowR, 1);

  // Backpack: padded body, front pocket, zips, top handle and shoulder straps.
  const backpack = new THREE.Group();
  backpack.add(mesh(roundedBox(0.29, 0.4, 0.13, 0.05, 3), m.bag, 0, 0.17, 0.17));
  backpack.add(mesh(roundedBox(0.22, 0.15, 0.05, 0.03, 2), m.bagDark, 0, 0.06, 0.245));
  backpack.add(mesh(roundedBox(0.2, 0.008, 0.008, 0.003, 1), m.lace, 0, 0.136, 0.271));
  backpack.add(mesh(cached("bp-zip", () => new THREE.TorusGeometry(0.125, 0.004, 4, 24, Math.PI).scale(1, 1.25, 1)), m.lace, 0, 0.2, 0.238));
  backpack.add(mesh(cached("handle", () => new THREE.TorusGeometry(0.03, 0.008, 6, 12, Math.PI)), m.strap, 0, 0.37, 0.15));
  for (const s of [-1, 1]) {
    backpack.add(mesh(roundedBox(0.045, 0.2, 0.012, 0.005, 1), m.strap, s * 0.1, 0.3, -0.112, -0.25, 0, s * 0.05));
    backpack.add(mesh(roundedBox(0.045, 0.014, 0.22, 0.006, 1), m.strap, s * 0.1, 0.415, 0.0, 0.1, 0, 0));
    backpack.add(mesh(roundedBox(0.04, 0.1, 0.012, 0.005, 1), m.strap, s * 0.1, -0.06, 0.1));
  }
  backpack.visible = opts.backpack !== false;
  chest.add(backpack);

  compactGroup(root);
  root.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) c.castShadow = true;
  });
  return {
    root, hips, chest, head, hipL, hipR, kneeL, kneeR, ankleL, ankleR, shoulderL, shoulderR, elbowL, elbowR,
    hairStyles, capHides: [knot, curly], cap, backpack,
  };
}

/** Plain Lambert materials for a person from colours (cached by colour). */
const matCache = new Map<string, THREE.MeshLambertMaterial>();
function lam(color: number): THREE.MeshLambertMaterial {
  const key = color.toString(16);
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    matCache.set(key, m);
  }
  return m;
}

function shade(color: number, k: number): number {
  const c = new THREE.Color(color);
  c.multiplyScalar(k);
  return c.getHex();
}

export interface PersonOpts {
  top: number;
  bottom: number;
  skin?: number;
  hair?: number;
  hairStyle?: HairStyle;
  /** Cap colour, or null/undefined for none. */
  hat?: number | null;
  shoes?: number;
  /** Backpack colour (none when undefined). */
  bag?: number;
  female?: boolean;
  /** Right arm raised (waving, taking a photo). */
  armUp?: boolean;
  /** Mid-stride walking pose instead of standing. */
  walking?: boolean;
}

/**
 * A static person for obstacles and scenery: about 1.78 m, feet on y = 0, FACING +Z (as
 * models.ts expects). Returns plain meshes with Lambert materials, ready to be baked by merge.ts.
 */
export function buildPerson(o: PersonOpts): THREE.Group {
  const skin = o.skin ?? 0xe0a47c;
  const hair = o.hair ?? 0x2e1f16;
  const m: HumanMats = {
    skin: lam(skin),
    hair: lam(hair),
    top: lam(o.top),
    trim: lam(shade(o.top, 0.72)),
    bottom: lam(o.bottom),
    shoes: lam(o.shoes ?? 0x3a3530),
    sole: lam(0xefece6),
    lace: lam(0xe8e6e0),
    cap: lam(o.hat ?? 0x333333),
    capDark: lam(shade(o.hat ?? 0x333333, 0.75)),
    bag: lam(o.bag ?? 0x333333),
    bagDark: lam(shade(o.bag ?? 0x333333, 0.75)),
    strap: lam(0x2a2a2c),
    eye: lam(0x2a1d14),
    eyeWhite: lam(0xf1ede6),
    lip: lam(shade(skin, 0.78)),
    brow: lam(shade(hair, 0.9)),
  };
  const r = buildHumanRig(m, { female: o.female, backpack: o.bag !== undefined, hood: false });
  const style = o.hairStyle ?? (o.female ? "long" : "short");
  for (const [k, g] of Object.entries(r.hairStyles)) g.visible = k === style;
  r.cap.visible = o.hat !== undefined && o.hat !== null;
  if (r.cap.visible) for (const h of r.capHides) h.visible = false;
  // Relaxed pose: arms slightly away from the body, elbows a little bent.
  r.shoulderL.rotation.set(0.05, 0, -0.1);
  r.shoulderR.rotation.set(0.05, 0, 0.1);
  r.elbowL.rotation.x = 0.25;
  r.elbowR.rotation.x = 0.25;
  if (o.walking) {
    r.hipL.rotation.x = 0.35;
    r.kneeL.rotation.x = -0.15;
    r.hipR.rotation.x = -0.3;
    r.kneeR.rotation.x = -0.35;
    r.ankleR.rotation.x = -0.25;
    r.shoulderL.rotation.x = -0.3;
    r.shoulderR.rotation.x = 0.3;
  }
  if (o.armUp) {
    r.shoulderR.rotation.set(2.6, 0, 0.25);
    r.elbowR.rotation.x = 0.7;
  }
  // Remove what is hidden so the bake skips it.
  r.root.traverse((c) => {
    for (const ch of [...c.children]) if (!ch.visible) c.remove(ch);
  });
  const out = new THREE.Group();
  r.root.rotation.y = Math.PI; // face +Z
  out.add(r.root);
  return out;
}
