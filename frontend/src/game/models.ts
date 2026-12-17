// 3.0.0: the obstacle models at real proportions with sharp edges, real-world colours and
// glossy / satin / matte surfaces (see mat()). Every model stays inside its collision box
// from districts.ts (OBSTACLES), so the game plays exactly as before; only the look changed.
// Facing: the runner comes from +Z, so the +Z side is the side the player sees.
import * as THREE from "three";

import type { ObstacleKind } from "./districts";
import type { ObjectFactory } from "./objects";
import { grimeTexture } from "./textures";

const matCache = new Map<string, THREE.MeshPhongMaterial>();
let grime: THREE.Texture | null = null;
/**
 * 3.0.0 realism: shared Phong material by colour (merge.ts bakes the colour into vertices), with a
 * light grime / ambient-occlusion texture on every panel and a sheen that depends on what the
 * colour is: glass and chrome are glossy, paint is satin, rubber, wood and food are matte.
 */
function mat(color: number, emissive = 0, emissiveIntensity = 0): THREE.MeshPhongMaterial {
  // Few materials per model = few draw calls: three surface classes plus one shared "lit" class
  // whose glow comes from the baked vertex colour (merge.ts: userData.vertexEmissive).
  const e = new THREE.Color(emissive);
  const glow = emissiveIntensity * (0.2126 * e.r + 0.7152 * e.g + 0.0722 * e.b);
  const lit = glow >= 0.12;
  const gloss = GLOSS.get(color);
  const kind = lit ? "lit" : gloss === "glass" || gloss === "metal" ? "glossy" : gloss === "matte" ? "matte" : "paint";
  // Cached per colour (merge.ts bakes the colour into vertices); the merge key ignores colour,
  // so every part of one class still ends up in one draw call.
  const key = `${kind}|${color}`;
  let m = matCache.get(key);
  if (!m) {
    grime ??= grimeTexture();
    const [specular, shininess] = kind === "glossy" ? [0xc8d0d8, 70] : kind === "matte" ? [0x111111, 6] : kind === "lit" ? [0x555555, 40] : [0x3a3a3a, 28];
    m = new THREE.MeshPhongMaterial({ color, map: grime, specular, shininess });
    if (lit) {
      m.emissive.set(0xffffff);
      m.emissiveIntensity = 0.75;
      m.userData.vertexEmissive = true;
    }
    matCache.set(key, m);
  }
  return m;
}

// Real-world colours: faded paint, dull metal, dirty white (nothing toy-bright).
const C = {
  red: 0xb3262a, redDark: 0x7e1a1d, cream: 0xe6dcc6, white: 0xe9e6df, black: 0x1c1b1b, rubber: 0x1e1d1d,
  steel: 0x7f858b, steelDark: 0x4b4f54, chrome: 0xc4cad0, glass: 0x6f8fa6, glassDark: 0x1f2f3d,
  yellow: 0xe0ac2e, amber: 0xf0a032, orange: 0xd2702e, green: 0x3a7d45, greenDark: 0x2a5a32,
  leaf: 0x4a7f3a, blue: 0x1f5c9e, blueDark: 0x173f6e, teal: 0x2a7474, wood: 0x84552f, woodDark: 0x5c3a22,
  woodLight: 0xae8058, stone: 0xcbbd9f, stoneDark: 0x9a8a70, skin: 0xd9a07a, skinDark: 0xa57250,
  simit: 0xb8762e, sesame: 0xdcc387, ice: 0xd8e8ee, fish: 0xb9c4cc, pink: 0xd27088, purple: 0x7a5aa8,
  terracotta: 0xa85a3a, brass: 0xbf9440, navy: 0x1f2a44, grey: 0x8d9298, greyLight: 0xc6cacd,
};
const GLOSS = new Map<number, "glass" | "metal" | "matte">([
  [C.glass, "glass"], [C.glassDark, "glass"], [C.ice, "glass"], [C.chrome, "metal"], [C.steel, "metal"], [C.steelDark, "metal"],
  [C.brass, "metal"], [C.rubber, "matte"], [C.wood, "matte"], [C.woodDark, "matte"], [C.woodLight, "matte"], [C.simit, "matte"],
  [C.sesame, "matte"], [C.skin, "matte"], [C.leaf, "matte"], [C.stone, "matte"], [C.stoneDark, "matte"],
]);

type V3 = [number, number, number];

export function buildObstacleModel(f: ObjectFactory, kind: ObstacleKind): THREE.Group {
  const k = new Kit(f);
  switch (kind) {
    case "tram": return k.tram();
    case "cart": return k.simitCart();
    case "barrier": return k.barrier();
    case "sign": return k.roadSign();
    case "pillar": return k.lampPost();
    case "icecream": return k.icecream();
    case "cat": return k.cat();
    case "fishcrates": return k.fishCrates();
    case "flowercart": return k.flowerCart();
    case "pigeons": return k.pigeons();
    case "porter": return k.porter();
    case "tray": return k.tray();
    case "lines": return k.fishingLines();
    case "buckets": return k.buckets();
    case "bus": return k.bus();
    case "kumpir": return k.kumpir();
    case "scooter": return k.scooter();
    case "bench": return k.bench();
    case "rugs": return k.rugs();
    case "planters": return k.planters();
    case "handcart": return k.handcart();
    case "bikes": return k.bikes();
    case "fishstall": return k.fishStall();
    case "garland": return k.garland();
    case "tourists": return k.tourists();
    case "carpetstack": return k.carpetStack();
    case "boat": return k.boat();
  }
}

class Kit {
  g = new THREE.Group();
  constructor(private f: ObjectFactory) {}

  // ------------------------------------------------------------------ helpers
  private take(): THREE.Group {
    const out = this.g;
    this.g = new THREE.Group();
    return out;
  }
  /** Rounded box, bottom at y. */
  box(color: number | THREE.Material, w: number, h: number, d: number, x = 0, y = 0, z = 0, rot?: V3): THREE.Mesh {
    const m = this.f.part(typeof color === "number" ? mat(color) : color, w, h, d, x, y, z);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    this.g.add(m);
    return m;
  }
  /** Cylinder by centre, radius and height; `axis` "x"/"z" lays it down. */
  cyl(color: number | THREE.Material, x: number, y: number, z: number, r: number, h: number, axis: "y" | "x" | "z" = "y", r2?: number, seg = 14): THREE.Mesh {
    const geo = new THREE.CylinderGeometry(r2 ?? r, r, h, seg);
    const m = new THREE.Mesh(geo, typeof color === "number" ? mat(color) : color);
    m.position.set(x, y, z);
    if (axis === "x") m.rotation.z = Math.PI / 2;
    if (axis === "z") m.rotation.x = Math.PI / 2;
    this.g.add(m);
    return m;
  }
  ball(color: number | THREE.Material, x: number, y: number, z: number, sx: number, sy = sx, sz = sx, seg = 12): THREE.Mesh {
    const m = new THREE.Mesh(seg > 10 ? this.f.sphere : this.f.sphereLow, typeof color === "number" ? mat(color) : color);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    this.g.add(m);
    return m;
  }
  cone(color: number, x: number, y: number, z: number, r: number, h: number, seg = 12, rot?: V3): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat(color));
    m.position.set(x, y, z);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    this.g.add(m);
    return m;
  }
  torus(color: number, x: number, y: number, z: number, r: number, tube: number, rot: V3 = [Math.PI / 2, 0, 0], arc = Math.PI * 2): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 18, arc), mat(color));
    m.position.set(x, y, z);
    m.rotation.set(rot[0], rot[1], rot[2]);
    this.g.add(m);
    return m;
  }
  /** Thin rod between two points. */
  rod(color: number, a: V3, b: V3, r = 0.025): THREE.Mesh {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const len = va.distanceTo(vb);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat(color));
    m.position.copy(va).add(vb).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
    this.g.add(m);
    return m;
  }
  /** Wheel standing on the ground (axle along X). */
  wheel(x: number, z: number, r: number, width: number, hub = C.chrome) {
    this.cyl(C.rubber, x, r, z, r, width, "x", undefined, 18);
    this.cyl(hub, x + Math.sign(x || 1) * (width / 2 + 0.004), r, z, r * 0.55, 0.012, "x", undefined, 14);
    this.cyl(C.steelDark, x + Math.sign(x || 1) * (width / 2 + 0.01), r, z, r * 0.18, 0.02, "x", undefined, 10);
  }
  /** Standing person (about 1.7 m), facing +Z. */
  person(x: number, z: number, o: { top: number; bottom: number; skin?: number; hair?: number; hat?: number | null; scale?: number; rotY?: number; armUp?: boolean; bag?: number }) {
    const p = new THREE.Group();
    const s = o.scale ?? 1;
    const outer = this.g;
    this.g = p;
    const skin = o.skin ?? C.skin;
    for (const sx of [-0.09, 0.09]) {
      this.box(o.bottom, 0.14, 0.8, 0.16, sx, 0.08);
      this.box(C.black, 0.15, 0.09, 0.26, sx, 0, 0.04);
    }
    this.box(o.bottom, 0.36, 0.16, 0.22, 0, 0.82);
    this.box(o.top, 0.42, 0.56, 0.26, 0, 0.94);
    this.box(o.top, 0.34, 0.08, 0.2, 0, 1.48);
    for (const sx of [-1, 1]) {
      if (o.armUp && sx > 0) {
        this.box(o.top, 0.11, 0.42, 0.12, sx * 0.27, 1.44, 0);
        this.ball(skin, sx * 0.27, 1.92, 0, 0.065);
      } else {
        this.box(o.top, 0.11, 0.48, 0.12, sx * 0.27, 0.98, 0, [0, 0, sx * 0.08]);
        this.ball(skin, sx * 0.29, 0.92, 0.01, 0.06);
      }
    }
    this.cyl(skin, 0, 1.57, 0, 0.055, 0.1);
    this.ball(skin, 0, 1.72, 0, 0.13, 0.15, 0.135);
    for (const ex of [-0.045, 0.045]) this.ball(C.black, ex, 1.74, 0.122, 0.016);
    this.ball(o.hair ?? 0x3a2518, 0, 1.79, -0.015, 0.138, 0.11, 0.14);
    if (o.hat !== undefined && o.hat !== null) {
      this.cyl(o.hat, 0, 1.86, 0, 0.12, 0.08, "y", 0.13);
      this.box(o.hat, 0.22, 0.025, 0.12, 0, 1.82, 0.12);
    }
    if (o.bag !== undefined) this.box(o.bag, 0.3, 0.36, 0.14, 0, 1.0, -0.18);
    this.g = outer;
    p.position.set(x, 0, z);
    p.scale.setScalar(s);
    p.rotation.y = o.rotY ?? 0;
    this.g.add(p);
    return p;
  }

  // -------------------------------------------------------------- 1.0 obstacles
  /** Nostalgic İstiklal tram, as on the app icon: red body, white roof cap, big windscreen. */
  tram() {
    const red = mat(C.red);
    // Chassis and bogies.
    this.box(C.black, 1.66, 0.42, 6.5, 0, 0.18);
    for (const z of [-2.3, 2.3]) {
      this.box(C.steelDark, 1.4, 0.32, 1.5, 0, 0.06, z);
      for (const zz of [z - 0.45, z + 0.45]) {
        this.wheel(0.74, zz, 0.27, 0.1, C.steel);
        this.wheel(-0.74, zz, 0.27, 0.1, C.steel);
      }
    }
    // Body: lower panel, window band, upper band.
    this.box(red, 1.9, 1.05, 6.9, 0, 0.5);
    this.box(C.cream, 1.92, 0.12, 6.92, 0, 1.18);
    this.box(red, 1.9, 0.9, 6.9, 0, 1.3);
    this.box(red, 1.9, 0.26, 6.9, 0, 2.2);
    // Side windows with dark frames.
    for (const sx of [-0.955, 0.955]) {
      for (let i = 0; i < 6; i++) {
        const z = -2.75 + i * 1.1;
        this.box(C.glassDark, 0.03, 0.72, 0.86, sx, 1.39, z);
        this.box(mat(C.glass, 0x14324c, 0.35), 0.035, 0.6, 0.76, sx * 1.004, 1.44, z);
      }
      // Doors (front pair) and route number plate.
      this.box(C.redDark, 0.035, 1.6, 0.8, sx * 1.006, 0.52, 2.35);
      this.box(C.glassDark, 0.04, 0.5, 0.3, sx * 1.01, 1.4, 2.2);
      this.box(C.glassDark, 0.04, 0.5, 0.3, sx * 1.01, 1.4, 2.52);
    }
    // White roof cap with rounded top, roof equipment and pantograph.
    this.box(C.white, 1.88, 0.42, 6.8, 0, 2.38);
    this.box(C.greyLight, 1.2, 0.16, 2.2, 0, 2.78, -0.6);
    this.box(C.steelDark, 0.12, 0.6, 0.12, 0, 2.94, 0.4);
    this.rod(C.black, [0, 3.5, 0.4], [-0.55, 3.5, 0.4], 0.035);
    this.rod(C.black, [0, 3.5, 0.4], [0.55, 3.5, 0.4], 0.035);
    this.rod(C.steelDark, [-0.3, 2.95, 0.4], [0, 3.48, 0.4], 0.025);
    this.rod(C.steelDark, [0.3, 2.95, 0.4], [0, 3.48, 0.4], 0.025);
    // Front face: windscreen, lamps, number box, bumper.
    for (const zs of [1, -1]) {
      const z = zs * 3.46;
      this.box(C.glassDark, 1.6, 0.98, 0.06, 0, 1.28, z);
      this.box(mat(C.glass, 0x1b3a55, 0.45), 1.48, 0.86, 0.07, 0, 1.34, z + zs * 0.01);
      this.box(C.black, 0.06, 0.86, 0.08, 0, 1.34, z + zs * 0.02);
      this.box(C.black, 0.8, 0.22, 0.08, 0, 2.08, z);
      this.box(mat(C.amber, 0x8a5200, 0.6), 0.72, 0.15, 0.09, 0, 2.11, z);
      for (const lx of [-0.56, 0.56]) {
        this.box(C.white, 0.46, 0.4, 0.07, lx, 0.66, z);
        this.box(mat(C.yellow, 0xffc400, 0.7), 0.36, 0.3, 0.09, lx, 0.71, z);
      }
      this.box(C.white, 0.42, 0.1, 0.08, 0, 0.82, z);
      this.box(C.black, 2.06, 0.34, 0.5, 0, 0.14, z - zs * 0.08);
    }
    return this.take();
  }

  /** Simit seller's red cart, three simits on poles and a glass case. */
  simitCart() {
    this.box(C.red, 1.3, 0.42, 0.9, 0, 0.32);
    this.box(C.white, 1.32, 0.07, 0.92, 0, 0.52);
    this.box(C.redDark, 1.34, 0.05, 0.94, 0, 0.74);
    // Glass display case with simits inside.
    this.box(C.woodDark, 1.18, 0.04, 0.76, 0, 0.78);
    for (const sx of [-0.57, 0.57]) for (const sz of [-0.36, 0.36]) this.box(C.white, 0.035, 0.15, 0.035, sx, 0.8, sz);
    this.box(mat(C.ice, 0x334455, 0.1), 1.16, 0.02, 0.74, 0, 0.94);
    for (let i = 0; i < 4; i++) this.torus(C.simit, -0.42 + i * 0.28, 0.83, 0.05, 0.1, 0.035);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) this.ball(C.sesame, -0.47 + i * 0.28 + (j % 2) * 0.05, 0.86, -0.02 + j * 0.04, 0.008);
    // Big simits on the top pole, as vendors stack them.
    this.box(C.steel, 0.03, 0.12, 0.03, 0, 0.96);
    this.rod(C.steel, [-0.5, 1.08, 0], [0.5, 1.08, 0], 0.018);
    for (let i = 0; i < 3; i++) {
      this.torus(C.simit, -0.38 + i * 0.38, 1.07, 0, 0.13, 0.05, [0, 0, 0]);
      for (let s = 0; s < 6; s++) {
        const a = (s / 6) * Math.PI * 2;
        this.ball(C.sesame, -0.38 + i * 0.38 + Math.cos(a) * 0.13, 1.07 + Math.sin(a) * 0.13, 0.05, 0.01);
      }
    }
    // Wheels and handles.
    this.wheel(0.7, 0.18, 0.28, 0.08);
    this.wheel(-0.7, 0.18, 0.28, 0.08);
    this.box(C.steelDark, 0.06, 0.32, 0.06, 0, 0, -0.32);
    for (const sx of [-0.4, 0.4]) this.rod(C.steel, [sx, 0.66, -0.45], [sx, 0.86, -0.72], 0.018);
    return this.take();
  }

  /** Road-works barrier with reflective stripes and warning lamps. */
  barrier() {
    for (const sx of [-0.78, 0.78]) {
      this.box(C.steelDark, 0.08, 0.86, 0.08, sx, 0);
      this.box(C.steelDark, 0.42, 0.06, 0.34, sx, 0, 0);
      this.box(C.black, 0.34, 0.05, 0.3, sx, 0.02, 0);
      this.ball(mat(C.amber, 0xff9900, 0.8), sx, 0.94, 0, 0.06);
      this.cyl(C.black, sx, 0.88, 0, 0.05, 0.04);
    }
    for (const [y, h] of [[0.58, 0.24], [0.22, 0.16]] as const) {
      this.box(C.white, 1.64, h, 0.06, 0, y);
      for (let i = 0; i < 5; i++) this.box(C.red, 0.18, h + 0.005, 0.065, -0.66 + i * 0.33, y, 0, [0, 0, 0.5]);
    }
    return this.take();
  }

  /** Overhead "Dikkat! Yol çalışması" sign on two posts: roll under. */
  roadSign() {
    for (const sx of [-0.9, 0.9]) {
      this.cyl(C.steel, sx, 1.08, 0, 0.045, 2.16);
      this.box(C.steelDark, 0.3, 0.06, 0.3, sx, 0);
    }
    this.box(C.black, 1.86, 0.78, 0.05, 0, 1.32);
    this.box(C.yellow, 1.78, 0.7, 0.06, 0, 1.36);
    for (let i = 0; i < 4; i++) this.box(C.black, 0.16, 0.7, 0.065, -0.66 + i * 0.44, 1.36, 0, [0, 0, 0.45]);
    this.box(C.white, 0.9, 0.18, 0.07, 0, 1.62);
    this.box(C.red, 0.86, 0.14, 0.075, 0, 1.64);
    for (const sx of [-0.7, 0.7]) this.ball(mat(C.amber, 0xff8a00, 0.9), sx, 2.12, 0, 0.055);
    return this.take();
  }

  /** Ottoman-style street lamp on a stone base: change lane. */
  lampPost() {
    this.box(C.stoneDark, 0.84, 0.22, 0.84, 0, 0);
    this.box(C.stone, 0.7, 0.42, 0.7, 0, 0.22);
    this.box(C.stoneDark, 0.76, 0.06, 0.76, 0, 0.64);
    this.cyl(C.black, 0, 1.6, 0, 0.17, 1.9, "y", 0.12);
    this.cyl(C.black, 0, 0.78, 0, 0.24, 0.16, "y", 0.2);
    for (const y of [0.9, 1.4, 2.0]) this.torus(C.brass, 0, y, 0, 0.13, 0.025);
    this.box(C.black, 0.5, 0.06, 0.5, 0, 2.55);
    for (const sx of [-0.2, 0.2]) for (const sz of [-0.2, 0.2]) this.box(C.black, 0.04, 0.46, 0.04, sx, 2.6, sz);
    this.box(mat(0xfff0b8, 0xffd36b, 1.0), 0.36, 0.42, 0.36, 0, 2.62);
    this.cone(C.black, 0, 3.22, 0, 0.36, 0.3, 4, [0, Math.PI / 4, 0]);
    this.ball(C.brass, 0, 3.4, 0, 0.05);
    return this.take();
  }

  // -------------------------------------------------------------- 2.0 obstacles
  /** Maraş ice-cream stand with striped canopy. */
  icecream() {
    this.box(C.white, 1.46, 0.88, 0.96, 0, 0.14);
    this.box(C.red, 1.48, 0.14, 0.98, 0, 0.7);
    this.box(C.redDark, 1.48, 0.06, 0.98, 0, 0.14);
    this.box(C.woodLight, 1.56, 0.07, 1.06, 0, 1.02);
    // Freezer lids with tubs of ice cream.
    for (let i = 0; i < 4; i++) {
      const x = -0.5 + i * 0.33;
      this.cyl(C.steel, x, 1.1, 0.12, 0.13, 0.08);
      this.ball([C.white, C.pink, 0x8a5a3a, 0xf2d36b][i], x, 1.15, 0.12, 0.12, 0.06, 0.12);
    }
    for (let i = 0; i < 3; i++) {
      this.cone(C.woodLight, -0.35 + i * 0.35, 1.3, -0.25, 0.06, 0.2, 10, [Math.PI, 0, 0]);
      this.ball([C.white, C.pink, 0x8a5a3a][i], -0.35 + i * 0.35, 1.44, -0.25, 0.08);
    }
    for (const sx of [-0.7, 0.7]) this.cyl(C.steel, sx, 1.68, 0.4, 0.03, 1.3);
    for (const sx of [-0.7, 0.7]) this.cyl(C.steel, sx, 1.68, -0.4, 0.03, 1.3);
    // Striped canopy with scalloped front.
    for (let i = 0; i < 7; i++) this.box(i % 2 ? C.white : C.red, 0.24, 0.1, 1.24, -0.72 + i * 0.24, 2.3);
    for (let i = 0; i < 7; i++) this.ball(i % 2 ? C.white : C.red, -0.72 + i * 0.24, 2.28, 0.62, 0.12, 0.08, 0.04);
    this.box(C.red, 1.5, 0.2, 0.04, 0, 2.06, 0.62);
    this.box(C.white, 1.0, 0.12, 0.045, 0, 2.1, 0.62);
    this.wheel(0.62, 0.36, 0.12, 0.06);
    this.wheel(-0.62, 0.36, 0.12, 0.06);
    this.wheel(0.62, -0.36, 0.12, 0.06);
    this.wheel(-0.62, -0.36, 0.12, 0.06);
    return this.take();
  }

  /** Tabby street cat walking across: jump over. */
  cat() {
    const fur = C.orange;
    const dark = 0xb5531c;
    this.ball(fur, 0, 0.3, 0, 0.16, 0.15, 0.3);
    for (let i = 0; i < 3; i++) this.box(dark, 0.3, 0.02, 0.05, 0, 0.44 - i * 0.01, -0.16 + i * 0.15, [0.1, 0, 0]);
    this.ball(C.white, 0, 0.24, 0.12, 0.1, 0.09, 0.12);
    this.ball(fur, 0, 0.46, 0.3, 0.13, 0.12, 0.12);
    this.ball(C.white, 0, 0.42, 0.39, 0.07, 0.05, 0.05);
    this.ball(0xe58a9a, 0, 0.45, 0.425, 0.018);
    for (const sx of [-0.065, 0.065]) {
      this.cone(fur, sx, 0.59, 0.29, 0.05, 0.1, 6);
      this.cone(0xf2b0b8, sx, 0.585, 0.305, 0.025, 0.06, 6);
      this.ball(0xc8e04a, sx, 0.49, 0.405, 0.022, 0.026, 0.01);
      this.ball(C.black, sx, 0.49, 0.412, 0.008, 0.02, 0.006);
    }
    for (const [x, z] of [[-0.08, 0.17], [0.08, 0.17], [-0.08, -0.17], [0.08, -0.17]] as const) {
      this.cyl(fur, x, 0.1, z, 0.035, 0.22, "y", 0.03);
      this.ball(C.white, x, 0.02, z + 0.01, 0.04, 0.025, 0.05);
    }
    this.rod(fur, [0, 0.36, -0.28], [0, 0.48, -0.42], 0.03);
    this.rod(fur, [0, 0.48, -0.42], [0, 0.6, -0.4], 0.028);
    this.ball(dark, 0, 0.6, -0.4, 0.03);
    return this.take();
  }

  /** Blue fish crates on crushed ice: jump over. */
  fishCrates() {
    for (const sx of [-0.4, 0.4]) {
      this.box(C.blue, 0.76, 0.42, 0.78, sx, 0);
      this.box(C.blueDark, 0.7, 0.04, 0.72, sx, 0.4);
      this.box(C.blueDark, 0.2, 0.06, 0.02, sx, 0.3, 0.39);
      this.box(mat(C.ice, 0x5b7c8c, 0.15), 0.66, 0.08, 0.68, sx, 0.4);
      for (let i = 0; i < 4; i++) {
        const fx = sx - 0.22 + i * 0.15;
        this.ball(C.fish, fx, 0.52, 0.02, 0.055, 0.04, 0.24);
        this.ball(0x6d7f8c, fx, 0.55, 0.02, 0.03, 0.02, 0.2);
        this.cone(C.fish, fx, 0.52, -0.25, 0.05, 0.1, 6, [Math.PI / 2, 0, 0]);
        this.ball(C.black, fx + 0.03, 0.54, 0.2, 0.012);
      }
    }
    this.box(C.white, 0.72, 0.3, 0.7, 0.05, 0.48, -0.1, [0, 0.15, 0]);
    this.box(C.blue, 0.74, 0.04, 0.72, 0.05, 0.78, -0.1, [0, 0.15, 0]);
    return this.take();
  }

  /** Flower seller's cart under a green umbrella: change lane. */
  flowerCart() {
    this.box(C.woodDark, 1.5, 0.5, 1.2, 0, 0.32);
    this.box(C.wood, 1.54, 0.06, 1.24, 0, 0.82);
    for (let i = 0; i < 5; i++) this.box(C.woodLight, 0.04, 0.46, 1.22, -0.6 + i * 0.3, 0.34);
    this.wheel(0.8, 0, 0.32, 0.08, C.wood);
    this.wheel(-0.8, 0, 0.32, 0.08, C.wood);
    // Buckets of flowers in rows.
    const blooms = [C.red, C.yellow, C.pink, C.purple, C.white, C.orange];
    let n = 0;
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 4; i++) {
        const x = -0.54 + i * 0.36;
        const z = -0.28 + row * 0.5;
        this.cyl(C.steel, x, 1.0, z, 0.13, 0.32, "y", 0.15);
        for (let s = 0; s < 5; s++) {
          const a = (s / 5) * Math.PI * 2;
          const bx = x + Math.cos(a) * 0.06;
          const bz = z + Math.sin(a) * 0.06;
          this.cyl(C.greenDark, bx, 1.2, bz, 0.012, 0.22);
          this.ball(blooms[(n + s) % blooms.length], bx, 1.33, bz, 0.065, 0.05, 0.065);
        }
        n++;
      }
    }
    this.cyl(C.white, 0, 1.4, -0.45, 0.03, 1.4);
    this.cone(C.teal, 0, 2.02, -0.2, 1.0, 0.38, 12);
    this.cone(C.white, 0, 1.86, -0.2, 1.02, 0.04, 12);
    return this.take();
  }

  /** Pigeons flying up across the lane: roll under. */
  pigeons() {
    const spots: V3[] = [[-0.62, 1.55, 0.1], [0.05, 1.86, -0.18], [0.62, 1.52, 0.22], [-0.25, 2.18, 0.26], [0.42, 2.14, -0.08], [-0.75, 2.05, -0.2]];
    spots.forEach(([x, y, z], i) => {
      const body = i % 3 === 0 ? 0x8d929a : 0x9fa6ad;
      this.ball(body, x, y, z, 0.12, 0.1, 0.19);
      this.ball(0x5f6b78, x, y + 0.09, z + 0.15, 0.075);
      this.ball(0x4f9a8a, x, y + 0.04, z + 0.1, 0.07, 0.05, 0.04);
      this.cone(0x3a3a3a, x, y + 0.08, z + 0.24, 0.018, 0.06, 6, [Math.PI / 2, 0, 0]);
      const up = i % 2 ? 0.55 : -0.35;
      this.box(0xb9c0c7, 0.42, 0.02, 0.17, x - 0.2, y + 0.02, z, [0, 0, up]);
      this.box(0xb9c0c7, 0.42, 0.02, 0.17, x + 0.2, y + 0.02, z, [0, 0, -up]);
      this.box(0x4a4f57, 0.16, 0.025, 0.08, x - 0.38, y + 0.02 + Math.sin(up) * 0.2, z, [0, 0, up]);
      this.box(0x4a4f57, 0.16, 0.025, 0.08, x + 0.38, y + 0.02 + Math.sin(up) * 0.2, z, [0, 0, -up]);
      this.box(0x6d7480, 0.1, 0.02, 0.12, x, y, z - 0.2);
    });
    // Breadcrumbs scattered on the ground show where they took off.
    for (let i = 0; i < 10; i++) this.ball(0xe2c27a, -0.7 + (i * 0.37) % 1.4, 0.015, -0.3 + ((i * 0.53) % 0.6), 0.02, 0.012, 0.02);
    return this.take();
  }

  /** Hamal carrying a tall load on his back: change lane. */
  porter() {
    this.person(0, 0.15, { top: 0x7a5a3a, bottom: 0x3b3b44, hat: 0x5a4632, skin: C.skin, rotY: 0, bag: 0x7a5a3a });
    // Saddle (semer) and the load.
    this.box(C.woodDark, 0.62, 0.12, 0.3, 0, 0.98, -0.2);
    this.box(0xb98a52, 0.8, 0.5, 0.6, 0, 1.1, -0.42);
    this.box(0x8a6a44, 0.82, 0.04, 0.62, 0, 1.38, -0.42);
    this.box(0xd9c49a, 0.76, 0.46, 0.56, 0, 1.6, -0.42);
    this.box(C.white, 0.7, 0.36, 0.52, 0, 2.06, -0.42);
    this.rod(0x5a4632, [-0.42, 1.12, -0.1], [-0.42, 2.38, -0.1], 0.02);
    this.rod(0x5a4632, [0.42, 1.12, -0.1], [0.42, 2.38, -0.1], 0.02);
    this.rod(0x5a4632, [-0.42, 2.38, -0.1], [0.42, 2.38, -0.1], 0.02);
    return this.take();
  }

  /** Street seller's folding tray with goods: jump over. */
  tray() {
    for (const sx of [-0.62, 0.62]) {
      this.rod(C.steel, [sx, 0, 0.32], [sx, 0.62, -0.32], 0.022);
      this.rod(C.steel, [sx, 0, -0.32], [sx, 0.62, 0.32], 0.022);
    }
    this.box(C.woodLight, 1.46, 0.05, 0.84, 0, 0.62);
    this.box(C.woodDark, 1.5, 0.08, 0.04, 0, 0.62, 0.42);
    // Goods: tissue packs, lighters, phone cases, socks.
    const colors = [C.red, C.blue, C.yellow, C.green, C.white, C.orange, C.purple, C.pink];
    for (let i = 0; i < 8; i++) {
      const x = -0.56 + (i % 4) * 0.37;
      const z = i < 4 ? -0.18 : 0.16;
      this.box(colors[i], 0.3, 0.08 + (i % 3) * 0.03, 0.22, x, 0.67, z);
    }
    for (let i = 0; i < 5; i++) this.box(colors[(i + 3) % 8], 0.05, 0.14, 0.03, -0.5 + i * 0.25, 0.67, 0.36);
    return this.take();
  }

  /** Fishing rods and lines from the bridge rail: roll under. */
  fishingLines() {
    for (const sx of [-1.0, 1.0]) {
      this.rod(C.woodDark, [sx, 0, -0.05], [sx * 0.94, 2.7, 0.02], 0.03);
      this.rod(C.black, [sx * 0.94, 2.7, 0.02], [sx * 0.9, 2.9, 0.04], 0.012);
      this.cyl(C.steelDark, sx * 0.99, 0.6, 0, 0.06, 0.06, "x");
      this.box(C.blue, 0.26, 0.3, 0.2, sx * 0.9, 0, 0.25);
    }
    for (let i = 0; i < 4; i++) this.rod(0xe8eef2, [-0.94, 1.28 + i * 0.12, 0.02], [0.94, 1.28 + i * 0.12, 0.02], 0.007);
    for (const x of [-0.5, 0.05, 0.55]) {
      this.rod(0xe8eef2, [x, 1.28, 0.02], [x, 1.0, 0.02], 0.005);
      this.ball(mat(0xc9d4dc, 0x22303a, 0.2), x, 0.94, 0.02, 0.035, 0.1, 0.02);
      this.ball(C.red, x, 1.1, 0.02, 0.022);
    }
    return this.take();
  }

  /** Bait buckets of the bridge fishermen: jump over. */
  buckets() {
    const spots: [number, number, number][] = [[-0.45, 0.1, C.blue], [0.05, -0.12, C.yellow], [0.5, 0.12, C.red]];
    for (const [x, z, c] of spots) {
      this.cyl(c, x, 0.29, z, 0.22, 0.58, "y", 0.25, 16);
      this.torus(c, x, 0.58, z, 0.245, 0.02);
      this.cyl(mat(0x3c6a7a, 0x102a33, 0.3), x, 0.56, z, 0.23, 0.02);
      this.torus(C.steelDark, x, 0.62, z, 0.22, 0.008, [0, 0, 0], Math.PI);
      for (let i = 0; i < 3; i++) this.ball(C.fish, x - 0.08 + i * 0.08, 0.59, z, 0.025, 0.02, 0.08);
    }
    return this.take();
  }

  /** City bus (İETT style blue and white): blocks a lane, comes toward the runner. */
  bus() {
    this.box(C.black, 1.8, 0.34, 8.9, 0, 0.18);
    this.box(C.blue, 2.0, 1.2, 9.1, 0, 0.42);
    this.box(C.white, 2.02, 1.02, 9.12, 0, 1.62);
    this.box(C.blue, 2.0, 0.3, 9.1, 0, 2.64);
    this.box(C.greyLight, 1.4, 0.22, 2.4, 0, 2.94, -1.6);
    for (const sx of [-1.005, 1.005]) {
      for (let i = 0; i < 6; i++) this.box(mat(C.glassDark, 0x0e1e2c, 0.4), 0.04, 0.76, 1.18, sx, 1.74, -3.5 + i * 1.42);
      this.box(C.blueDark, 0.045, 1.9, 1.0, sx, 0.36, 3.3);
      this.box(C.blueDark, 0.045, 1.9, 1.0, sx, 0.36, -0.4);
    }
    for (const zs of [1, -1]) {
      const z = zs * 4.56;
      this.box(mat(C.glassDark, 0x10202f, 0.5), 1.76, 1.06, 0.06, 0, 1.52, z);
      this.box(C.black, 1.2, 0.26, 0.07, 0, 2.62, z);
      this.box(mat(C.amber, 0x8a5200, 0.7), 1.1, 0.16, 0.08, 0, 2.67, z);
      for (const lx of [-0.72, 0.72]) {
        this.box(mat(C.white, 0xffffff, 0.6), 0.34, 0.18, 0.07, lx, 0.72, z);
        this.box(mat(C.amber, 0xff8800, 0.5), 0.14, 0.1, 0.075, lx * 1.2, 0.98, z);
      }
      this.box(C.black, 2.04, 0.3, 0.2, 0, 0.12, z);
      this.box(C.white, 0.5, 0.12, 0.075, 0, 0.42, z);
    }
    for (const z of [-3.1, 3.1]) {
      this.wheel(0.94, z, 0.44, 0.24);
      this.wheel(-0.94, z, 0.44, 0.24);
    }
    return this.take();
  }

  /** Kumpir stand with a glass case of baked potatoes: change lane. */
  kumpir() {
    this.box(C.white, 1.6, 0.96, 1.1, 0, 0);
    this.box(C.orange, 1.62, 0.14, 1.12, 0, 0.78);
    this.box(C.woodLight, 1.7, 0.07, 1.2, 0, 0.96);
    this.box(mat(C.ice, 0x334455, 0.08), 1.5, 0.48, 0.04, 0, 1.03, 0.5);
    this.box(mat(C.ice, 0x334455, 0.08), 0.04, 0.48, 1.0, -0.75, 1.03, 0);
    this.box(mat(C.ice, 0x334455, 0.08), 0.04, 0.48, 1.0, 0.75, 1.03, 0);
    for (let i = 0; i < 4; i++) {
      const x = -0.54 + i * 0.36;
      this.ball(C.simit, x, 1.14, 0.05, 0.15, 0.1, 0.2);
      this.ball(0xf5e2a0, x, 1.22, 0.05, 0.1, 0.05, 0.14);
      this.ball([C.red, C.green, C.yellow, C.pink][i], x, 1.27, 0.05, 0.05, 0.025, 0.06);
    }
    for (const sx of [-0.78, 0.78]) this.cyl(C.steel, sx, 1.7, 0.45, 0.03, 1.4);
    for (const sx of [-0.78, 0.78]) this.cyl(C.steel, sx, 1.7, -0.45, 0.03, 1.4);
    this.box(C.orange, 1.84, 0.3, 1.34, 0, 2.28);
    this.box(C.white, 1.5, 0.16, 0.05, 0, 2.35, 0.68);
    this.box(C.red, 0.5, 0.1, 0.055, -0.35, 2.38, 0.68);
    return this.take();
  }

  /** Shared e-scooter coming the other way: jump over. */
  scooter() {
    this.box(C.black, 0.18, 0.07, 0.92, 0, 0.12);
    this.box(C.teal, 0.2, 0.03, 0.7, 0, 0.19);
    this.wheel(0, 0.42, 0.11, 0.06);
    this.wheel(0, -0.42, 0.11, 0.06);
    this.rod(C.greyLight, [0, 0.18, 0.44], [0, 0.94, 0.5], 0.025);
    this.rod(C.black, [-0.26, 0.94, 0.5], [0.26, 0.94, 0.5], 0.02);
    for (const sx of [-0.26, 0.26]) this.cyl(C.rubber, sx, 0.94, 0.5, 0.025, 0.08, "x");
    this.box(mat(C.white, 0xffffff, 0.8), 0.07, 0.05, 0.03, 0, 0.8, 0.53);
    this.box(mat(C.red, 0xff2200, 0.7), 0.08, 0.03, 0.02, 0, 0.18, -0.47);
    this.box(C.teal, 0.06, 0.16, 0.06, 0, 0.62, 0.5);
    return this.take();
  }

  /** Seaside bench with cast-iron legs: jump over. */
  bench() {
    for (const sx of [-0.7, 0.7]) {
      this.box(C.black, 0.07, 0.42, 0.06, sx, 0, 0.16);
      this.box(C.black, 0.07, 0.8, 0.06, sx, 0, -0.18, [-0.12, 0, 0]);
      this.box(C.black, 0.07, 0.05, 0.44, sx, 0.42, 0);
      this.torus(C.black, sx, 0.56, 0.08, 0.08, 0.02, [0, Math.PI / 2, 0], Math.PI);
    }
    for (let i = 0; i < 4; i++) this.box(C.wood, 1.62, 0.04, 0.09, 0, 0.44, -0.16 + i * 0.11);
    for (let i = 0; i < 3; i++) this.box(C.wood, 1.62, 0.09, 0.035, 0, 0.56 + i * 0.12, -0.25 + i * 0.015, [-0.12, 0, 0]);
    return this.take();
  }

  // ------------------------------------------------------------- 3.0.0 obstacles
  /** Carpets hung out to dry on a line across the street (Balat): roll under. */
  rugs() {
    for (const sx of [-1.0, 1.0]) this.cyl(C.woodDark, sx, 1.4, 0, 0.04, 2.8);
    this.rod(C.steelDark, [-1.0, 2.62, 0], [1.0, 2.62, 0], 0.012);
    const sets: [number, number, number, number][] = [
      [-0.55, 0.78, C.red, C.navy], [0.0, 0.62, 0x2a6f8a, C.amber], [0.55, 0.78, 0x7a2a4a, C.cream],
    ];
    for (const [x, w, base, edge] of sets) {
      this.box(base, w * 0.6, 1.28, 0.03, x, 1.3, 0);
      this.box(edge, w * 0.6 + 0.02, 0.08, 0.035, x, 2.48, 0);
      this.box(edge, w * 0.6 + 0.02, 0.08, 0.035, x, 1.32, 0);
      this.box(edge, w * 0.36, 0.7, 0.036, x, 1.6, 0);
      this.box(base, w * 0.22, 0.4, 0.038, x, 1.75, 0);
      for (let t = 0; t < 5; t++) this.box(C.cream, 0.02, 0.07, 0.02, x - w * 0.24 + t * w * 0.12, 1.24, 0);
    }
    return this.take();
  }

  /** Row of painted flower pots on the pavement (Balat): jump over. */
  planters() {
    const pots: [number, number, number][] = [[-0.6, 0.0, C.terracotta], [-0.2, 0.06, 0x3fa3d6], [0.2, -0.04, C.terracotta], [0.6, 0.04, 0xf2b33d]];
    pots.forEach(([x, z, c], i) => {
      this.cyl(c, x, 0.2, z, 0.17, 0.4, "y", 0.21, 14);
      this.torus(c, x, 0.4, z, 0.21, 0.025);
      this.cyl(0x5a3a22, x, 0.39, z, 0.19, 0.02);
      for (let s = 0; s < 6; s++) {
        const a = (s / 6) * Math.PI * 2 + i;
        this.ball(i % 2 ? C.leaf : C.greenDark, x + Math.cos(a) * 0.09, 0.5 + (s % 2) * 0.08, z + Math.sin(a) * 0.09, 0.09, 0.08, 0.09, 8);
      }
      this.ball([C.red, C.pink, C.white, C.purple][i], x, 0.68, z, 0.055);
      this.ball([C.yellow, C.red, C.pink, C.white][i], x + 0.07, 0.64, z + 0.05, 0.045);
    });
    return this.take();
  }

  /** Junk collector's push cart piled high (Balat): change lane. */
  handcart() {
    this.box(C.steelDark, 1.3, 0.06, 1.9, 0, 0.42);
    for (const sx of [-0.66, 0.66]) this.box(C.steel, 0.04, 0.5, 1.9, sx, 0.46);
    this.box(C.steel, 1.34, 0.5, 0.04, 0, 0.46, 0.95);
    this.box(C.steel, 1.34, 0.5, 0.04, 0, 0.46, -0.95);
    this.wheel(0.72, 0.4, 0.34, 0.1);
    this.wheel(-0.72, 0.4, 0.34, 0.1);
    this.box(C.steelDark, 0.06, 0.4, 0.06, 0, 0, -0.75);
    for (const sx of [-0.5, 0.5]) this.rod(C.steel, [sx, 0.9, -0.95], [sx, 1.0, -1.25], 0.025);
    // Pile: cardboard, a chair, an old TV, scrap.
    this.box(0xb58a52, 1.1, 0.45, 0.8, -0.05, 0.5, 0.4, [0, 0.1, 0]);
    this.box(0xc9a06a, 0.8, 0.35, 0.6, 0.1, 0.95, 0.35, [0, -0.2, 0]);
    this.box(0x3b3b44, 0.6, 0.48, 0.5, -0.2, 0.5, -0.45);
    this.box(mat(0x2c4a63, 0x102030, 0.2), 0.44, 0.34, 0.02, -0.2, 0.57, -0.19);
    this.box(C.woodDark, 0.5, 0.05, 0.5, 0.3, 1.3, 0.1);
    for (const [x, z] of [[0.08, -0.12], [0.52, -0.12], [0.08, 0.32], [0.52, 0.32]] as const) this.box(C.woodDark, 0.04, 0.42, 0.04, x, 0.9, z);
    this.box(C.woodDark, 0.5, 0.45, 0.05, 0.3, 1.33, -0.14);
    this.rod(C.steel, [-0.5, 1.0, -0.2], [0.4, 1.6, -0.6], 0.03);
    this.cyl(0xd9d4c8, -0.45, 1.2, -0.3, 0.14, 0.36, "y", 0.16);
    return this.take();
  }

  /** Bicycles leaning on a rack (Kadıköy · Moda): jump over. */
  bikes() {
    this.box(C.steel, 1.7, 0.04, 0.04, 0, 0.62);
    for (const sx of [-0.82, 0.82]) this.box(C.steel, 0.04, 0.62, 0.04, sx, 0);
    const frames = [C.red, C.teal, C.yellow];
    frames.forEach((c, i) => {
      const x = -0.55 + i * 0.55;
      for (const z of [-0.3, 0.3]) {
        this.torus(C.rubber, x, 0.32, z, 0.3, 0.03, [0, Math.PI / 2, 0]);
        this.torus(C.chrome, x, 0.32, z, 0.26, 0.008, [0, Math.PI / 2, 0]);
        this.cyl(C.steelDark, x, 0.32, z, 0.03, 0.06, "x");
      }
      this.rod(c, [x, 0.32, -0.3], [x, 0.62, -0.02], 0.025);
      this.rod(c, [x, 0.32, -0.3], [x, 0.32, 0.05], 0.022);
      this.rod(c, [x, 0.32, 0.05], [x, 0.62, -0.02], 0.025);
      this.rod(c, [x, 0.62, -0.02], [x, 0.66, 0.25], 0.025);
      this.rod(c, [x, 0.32, 0.3], [x, 0.66, 0.25], 0.022);
      this.rod(C.black, [x, 0.66, 0.25], [x, 0.82, 0.22], 0.02);
      this.rod(C.black, [x - 0.2, 0.84, 0.22], [x + 0.2, 0.84, 0.22], 0.016);
      this.box(C.black, 0.1, 0.04, 0.2, x, 0.76, -0.08);
      this.rod(C.steelDark, [x, 0.62, -0.02], [x, 0.74, -0.06], 0.015);
      if (i === 1) this.box(0xd9c49a, 0.3, 0.16, 0.22, x, 0.86, 0.2);
    });
    return this.take();
  }

  /** Fish stall with an awning and a tray of fish on ice (Kadıköy): change lane. */
  fishStall() {
    this.box(C.white, 1.7, 0.86, 1.2, 0, 0);
    this.box(C.blue, 1.72, 0.12, 1.22, 0, 0.66);
    this.box(C.steel, 1.76, 0.06, 1.3, 0, 0.86, 0, [0.12, 0, 0]);
    this.box(mat(C.ice, 0x4a6a7a, 0.2), 1.6, 0.08, 1.12, 0, 0.92, 0, [0.12, 0, 0]);
    const fish = [0xc9d4dc, 0xd97a6a, 0xc9d4dc, 0xbfc9a8, 0xc9d4dc];
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < 5; i++) {
        const x = -0.6 + i * 0.3;
        const z = -0.36 + r * 0.36;
        const y = 1.03 - (z * 0.12);
        this.ball(fish[(i + r) % 5], x, y, z, 0.05, 0.04, 0.17);
        this.cone(fish[(i + r) % 5], x, y, z - 0.19, 0.04, 0.08, 6, [Math.PI / 2, 0, 0]);
        this.ball(C.black, x + 0.025, y + 0.01, z + 0.14, 0.01);
      }
    }
    this.box(C.yellow, 0.16, 0.1, 0.02, -0.5, 1.06, 0.6);
    this.box(C.yellow, 0.16, 0.1, 0.02, 0.4, 1.06, 0.6);
    for (const sx of [-0.84, 0.84]) for (const sz of [-0.58, 0.58]) this.cyl(C.steel, sx, 1.62, sz, 0.03, 1.5);
    for (let i = 0; i < 7; i++) this.box(i % 2 ? C.white : C.blue, 0.26, 0.08, 1.4, -0.78 + i * 0.26, 2.32, 0.04, [0.12, 0, 0]);
    this.box(C.blue, 1.8, 0.24, 0.04, 0, 2.12, 0.72);
    this.box(C.white, 1.0, 0.12, 0.045, 0, 2.18, 0.72);
    this.ball(mat(0xfff3c2, 0xffd27a, 1.0), 0, 2.02, 0, 0.07);
    return this.take();
  }

  /** String of little flags across the street (Kadıköy): roll under. */
  garland() {
    for (const sx of [-1.0, 1.0]) {
      this.cyl(C.steel, sx, 1.15, 0, 0.035, 2.3);
      this.box(C.steelDark, 0.24, 0.05, 0.24, sx, 0);
    }
    const n = 9;
    const colors = [C.red, C.yellow, C.blue, C.green, C.white, C.orange, C.purple, C.pink, C.teal];
    for (let i = 0; i < n; i++) {
      const t0 = i / n;
      const t1 = (i + 1) / n;
      const y0 = 2.2 - Math.sin(t0 * Math.PI) * 0.35;
      const y1 = 2.2 - Math.sin(t1 * Math.PI) * 0.35;
      this.rod(C.black, [-1 + t0 * 2, y0, 0], [-1 + t1 * 2, y1, 0], 0.006);
      const tm = (t0 + t1) / 2;
      const ym = 2.2 - Math.sin(tm * Math.PI) * 0.35;
      this.cone(colors[i % colors.length], -1 + tm * 2, ym - 0.17, 0, 0.12, 0.32, 3, [Math.PI, 0, 0]);
      this.ball(mat(0xfff1b8, 0xffd060, 1.0), -1 + t0 * 2, y0 - 0.03, 0, 0.025);
    }
    return this.take();
  }

  /** Tour group following a guide's flag (Sultanahmet): change lane. */
  tourists() {
    this.person(-0.38, 0.22, { top: 0x2f8fd0, bottom: 0xd9c49a, hair: 0xe8c47a, hat: 0xf4ead6, scale: 0.98, bag: 0x3b3b44 });
    this.person(0.36, 0.1, { top: 0xe85d5d, bottom: 0x2b2b33, hair: 0x2a1a10, scale: 0.94, rotY: -0.2 });
    this.person(0.02, -0.3, { top: 0x3c9a4a, bottom: 0x34495e, hair: 0x6a3a1a, scale: 1.0, armUp: true, hat: null });
    this.rod(C.steel, [0.29, 1.9, -0.3], [0.29, 2.55, -0.3], 0.012);
    this.box(C.yellow, 0.34, 0.22, 0.02, 0.46, 2.32, -0.3);
    this.box(C.red, 0.34, 0.06, 0.025, 0.46, 2.42, -0.3);
    // A camera on a strap for the first tourist.
    this.box(C.black, 0.14, 0.09, 0.06, -0.38, 1.18, 0.4);
    this.cyl(C.steelDark, -0.38, 1.225, 0.45, 0.03, 0.04, "z");
    return this.take();
  }

  /** Stack of folded carpets in front of a shop (Sultanahmet): jump over. */
  carpetStack() {
    const colors: [number, number][] = [[C.red, C.navy], [0x2a6f8a, C.amber], [0x7a2a4a, C.cream], [0xb5262e, C.amber], [0x3b5a3a, C.cream]];
    colors.forEach(([base, edge], i) => {
      const y = i * 0.15;
      const off = ((i * 37) % 7) / 70 - 0.05;
      this.box(base, 1.5 - (i % 2) * 0.06, 0.14, 1.0 - (i % 3) * 0.05, off, y, off * 0.5);
      this.box(edge, 1.52 - (i % 2) * 0.06, 0.04, 1.02 - (i % 3) * 0.05, off, y + 0.05, off * 0.5);
      for (let t = 0; t < 6; t++) this.box(C.cream, 0.02, 0.02, 0.08, off - 0.6 + t * 0.24, y + 0.06, 0.5 + off * 0.5);
    });
    this.box(0x6a2a3a, 0.5, 0.08, 0.35, 0.3, 0.75, -0.15, [0, 0.4, 0]);
    return this.take();
  }

  /** Wooden rowing boat on a launch trolley (Üsküdar, Rumeli Hisarı): jump over. */
  boat() {
    // Trolley.
    this.box(C.steelDark, 1.2, 0.05, 2.1, 0, 0.18);
    for (const z of [-0.7, 0.7]) {
      this.wheel(0.6, z, 0.14, 0.08);
      this.wheel(-0.6, z, 0.14, 0.08);
    }
    // Hull: lower half of a stretched sphere, open at the top, blue outside with a white band.
    const hull = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    const outer = new THREE.Mesh(hull, new THREE.MeshPhongMaterial({ color: C.blue, side: THREE.DoubleSide, specular: 0x3a3a3a, shininess: 28 }));
    outer.scale.set(0.66, 0.5, 1.15);
    outer.position.set(0, 0.86, 0);
    this.g.add(outer);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.985, 0.1, 24, 1, true), new THREE.MeshPhongMaterial({ color: C.white, side: THREE.DoubleSide, specular: 0x3a3a3a, shininess: 28 }));
    band.scale.set(0.665, 1, 1.155);
    band.position.set(0, 0.82, 0);
    this.g.add(band);
    this.torus(C.woodDark, 0, 0.87, 0, 1, 0.035, [Math.PI / 2, 0, 0]).scale.set(0.66, 1.15, 1);
    // Floor boards, seats and oars inside.
    this.cyl(C.wood, 0, 0.5, 0, 1, 0.03).scale.set(0.42, 1, 0.82);
    this.box(C.woodLight, 1.1, 0.05, 0.24, 0, 0.66, 0.3);
    this.box(C.woodLight, 1.1, 0.05, 0.24, 0, 0.66, -0.35);
    this.rod(C.woodLight, [-0.45, 0.72, -0.85], [0.3, 0.8, 0.9], 0.025);
    this.box(C.woodLight, 0.12, 0.03, 0.34, 0.33, 0.78, 1.02, [0, 0.4, 0]);
    this.rod(C.woodLight, [0.45, 0.72, -0.85], [-0.2, 0.8, 0.9], 0.025);
    this.box(C.red, 0.26, 0.1, 0.02, 0, 0.55, 1.1);
    return this.take();
  }
}
