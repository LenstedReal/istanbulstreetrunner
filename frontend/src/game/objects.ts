import * as THREE from "three";

import { OBSTACLES, type ObstacleKind, type ObstacleSpec } from "./districts";
import { cloneShared, mergedGroup } from "./merge";
import { buildSeagull } from "./creatures";
import { buildObstacleModel } from "./models";
import { SCENE } from "./palette";
import { roundedBox } from "./rounded";

export type { ObstacleKind };
export type PowerupKind = "magnet" | "x2" | "shield" | "wings" | "carpet";
export type ObstacleDef = ObstacleSpec;

// Collision boxes live in districts.ts (OBSTACLES); the original five keep their 1.0 values.
export const OBSTACLE_DEFS: Record<ObstacleKind, ObstacleDef> = OBSTACLES;

const lambert = (color: number, extra: Partial<THREE.MeshLambertMaterialParameters> = {}) =>
  new THREE.MeshLambertMaterial({ color, ...extra });

export class ObjectFactory {
  readonly box = new THREE.BoxGeometry(1, 1, 1);
  readonly cyl = new THREE.CylinderGeometry(1, 1, 1, 12);
  readonly cylLow = new THREE.CylinderGeometry(1, 1, 1, 8);
  readonly sphere = new THREE.SphereGeometry(1, 12, 10);
  readonly sphereLow = new THREE.SphereGeometry(1, 8, 6);
  readonly cone = new THREE.ConeGeometry(1, 1, 10);
  readonly coinGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.14, 24);
  readonly coinRimGeo = new THREE.TorusGeometry(0.38, 0.055, 8, 28).rotateX(Math.PI / 2);
  readonly keyRingGeo = new THREE.TorusGeometry(0.2, 0.06, 8, 20);
  readonly torus = new THREE.TorusGeometry(0.16, 0.06, 6, 12);
  readonly octa = new THREE.OctahedronGeometry(0.42, 0);
  readonly ico = new THREE.IcosahedronGeometry(0.42, 0);
  /** Faceted low-poly foliage. */
  readonly icoTree = new THREE.IcosahedronGeometry(1, 1);

  readonly mats = {
    tramRed: lambert(SCENE.tramRed),
    tramCream: lambert(SCENE.tramCream),
    tramDark: lambert(SCENE.tramDark),
    tramGlass: lambert(SCENE.tramGlass, { emissive: 0x1b3a55, emissiveIntensity: 0.4 }),
    headlight: lambert(SCENE.headlight, { emissive: SCENE.headlight, emissiveIntensity: 0.8 }),
    wood: lambert(SCENE.wood),
    woodLight: lambert(SCENE.woodLight),
    simit: lambert(SCENE.simit),
    white: lambert(SCENE.white),
    red: lambert(SCENE.red),
    yellow: lambert(SCENE.yellow),
    black: lambert(SCENE.black),
    metal: lambert(SCENE.metal),
    stone: lambert(SCENE.stone),
    stoneDark: lambert(SCENE.stoneDark),
    lampGlow: lambert(SCENE.lampGlow, { emissive: SCENE.lampGlow, emissiveIntensity: 0.9 }),
    dome: lambert(SCENE.dome),
    key: lambert(0xffc233, { emissive: 0x9a6a00, emissiveIntensity: 0.8 }),
    magnet: lambert(SCENE.magnet),
    magnetTip: lambert(SCENE.magnetTip),
    shield: new THREE.MeshLambertMaterial({ color: SCENE.shield, transparent: true, opacity: 0.75, emissive: 0x005566 }),
    doubler: lambert(SCENE.doubler, { emissive: 0x6a4a00, emissiveIntensity: 0.5 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false }),
    // Extra colours for the 2.0 obstacles (plain Lambert, baked into vertex colours).
    blue: lambert(0x1e5fa8),
    teal: lambert(0x2a7f62),
    orange: lambert(0xe07a2e),
    pink: lambert(0xe85d8a),
    purple: lambert(0x7b4fa3),
    grey: lambert(0x8d9196),
    greyLight: lambert(0xc9ccd0),
    silver: lambert(0xc8d2da),
    ice: lambert(0xdff3fb),
    green: lambert(0x3f8a3d),
    greenDark: lambert(0x2e5f2a),
    potato: lambert(0xc99a5b),
    cloth: lambert(0x8a5a3a),
    busBody: lambert(0x2a6fb5),
    busGlass: lambert(0x23384d, { emissive: 0x10202f, emissiveIntensity: 0.5 }),
    skin: lambert(0xe2a878),
    carpet: lambert(0xb5262e),
    carpetGold: lambert(0xe2b04a),
    feather: lambert(0xf4f4f0),
    beak: lambert(0xf2a12b),
    token: lambert(0x2f78c4, { emissive: 0x0f3e70, emissiveIntensity: 0.6 }),
    tokenGold: lambert(0xffcf4a, { emissive: 0x8a5a00, emissiveIntensity: 0.7 }),
    tramLamp: lambert(0xffd23f, { emissive: 0xffc400, emissiveIntensity: 0.6 }),
  };

  /** Vertex-coloured materials shared by every baked object. */
  private bakedMats = new Map<string, THREE.Material>();
  private protos = new Map<string, THREE.Group>();

  /**
   * 3.0.0: while `round` is set (obstacles, pick-ups and the runner, as in the app icon) plain
   * boxes get rounded edges. `roundSteps` 1 = soft chamfer (cheap, for everything on the road),
   * 2 = round (the runner, seen up close). The city itself keeps plain boxes.
   */
  round = false;
  roundSteps = 1;

  /** Box with its bottom face at `yBottom`. */
  part(mat: THREE.Material, w: number, h: number, d: number, x = 0, yBottom = 0, z = 0, geo: THREE.BufferGeometry = this.box) {
    if (this.round && geo === this.box && w > 0.025 && h > 0.025 && d > 0.025) {
      const r = Math.min(0.07, Math.min(w, h, d) * 0.22);
      const m = new THREE.Mesh(roundedBox(w, h, d, r, this.roundSteps), mat);
      m.position.set(x, yBottom + h / 2, z);
      return m;
    }
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(w, h, d);
    m.position.set(x, yBottom + h / 2, z);
    return m;
  }

  /** Mesh with explicit centre, scale and rotation. */
  private at(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.set(rx, ry, rz);
    return m;
  }

  private cached(key: string, build: () => THREE.Group, cast = true, receive = true, round = true): THREE.Group {
    let proto = this.protos.get(key);
    if (!proto) {
      const was = this.round;
      this.round = round;
      try {
        proto = mergedGroup(build(), this.bakedMats, { cast, receive });
      } finally {
        this.round = was;
      }
      this.protos.set(key, proto);
    }
    return cloneShared(proto);
  }

  makeObstacle(kind: ObstacleKind): THREE.Group {
    // 3.0.0 realism: obstacles keep sharp, real edges (no toy rounding).
    return this.cached(`ob:${kind}`, () => this.buildObstacle(kind), true, true, false);
  }

  private buildObstacle(kind: ObstacleKind): THREE.Group {
    return buildObstacleModel(this, kind);
  }

  // ------------------------------------------------------------- collectibles
  /** Coin geometry with gold face and darker rim baked into vertex colours (one draw call). */
  makeCoinGeometry(): { geometry: THREE.BufferGeometry; material: THREE.Material } {
    const g = new THREE.Group();
    const face = lambert(0xffd54a);
    const rim = lambert(0xc9951f);
    g.add(this.at(this.coinGeo, face, 0, 0, 0, 1, 1, 1));
    g.add(new THREE.Mesh(this.coinRimGeo, rim));
    for (const y of [0.08, -0.08]) g.add(this.at(this.cyl, rim, 0, y, 0, 0.2, 0.03, 0.2));
    const merged = mergedGroup(g, new Map(), { cast: true, receive: false });
    const mesh = merged.children[0] as THREE.Mesh;
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x9a6406, emissiveIntensity: 0.7 });
    return { geometry: mesh.geometry, material };
  }

  /** Golden key collectible (revive currency). Stands upright, spins around Y. */
  makeKey(): THREE.Group {
    return this.cached("key", () => {
      const g = new THREE.Group();
      const m = this.mats.key;
      g.add(this.at(this.keyRingGeo, m, 0, 0.45, 0, 1, 1, 1));
      g.add(this.part(m, 0.1, 0.55, 0.1, 0, -0.3));
      g.add(this.part(m, 0.22, 0.09, 0.1, 0.1, -0.3));
      g.add(this.part(m, 0.16, 0.09, 0.1, 0.07, -0.14));
      g.add(this.at(this.sphere, this.mats.glow, 0, 0.1, 0, 0.55, 0.8, 0.55));
      return g;
    }, true, false);
  }

  /** Ferry token piece: unlocks the next district after three. */
  makeToken(): THREE.Group {
    return this.cached("token", () => {
      const g = new THREE.Group();
      const m = this.mats;
      g.add(this.at(new THREE.CylinderGeometry(0.55, 0.55, 0.12, 28), m.token, 0, 0, 0, 1, 1, 1, Math.PI / 2));
      g.add(this.at(new THREE.TorusGeometry(0.52, 0.07, 8, 28), m.tokenGold, 0, 0, 0, 1, 1, 1));
      g.add(this.at(new THREE.TorusGeometry(0.18, 0.05, 8, 20), m.tokenGold, 0, 0, 0, 1, 1, 1));
      // Tiny ferry silhouette on the face.
      g.add(this.part(m.tokenGold, 0.5, 0.1, 0.02, 0, -0.32, 0.07));
      g.add(this.part(m.tokenGold, 0.25, 0.1, 0.02, 0.02, -0.22, 0.07));
      g.add(this.at(this.sphere, m.glow, 0, 0, 0, 0.9, 0.9, 0.5));
      return g;
    }, true, false);
  }

  makePowerup(kind: PowerupKind): THREE.Group {
    return this.cached(`pu:${kind}`, () => {
      const g = new THREE.Group();
      const m = this.mats;
      g.add(this.at(this.sphere, m.glow, 0, 0, 0, 0.7, 0.7, 0.7));
      if (kind === "magnet") {
        // Horseshoe magnet: red bend, two straight legs, silver poles.
        g.add(this.at(new THREE.TorusGeometry(0.2, 0.08, 10, 20, Math.PI), m.magnet, 0, -0.05, 0, 1, 1, 1, 0, 0, Math.PI));
        g.add(this.at(this.cyl, m.magnet, -0.2, 0.08, 0, 0.08, 0.26, 0.08));
        g.add(this.at(this.cyl, m.magnet, 0.2, 0.08, 0, 0.08, 0.26, 0.08));
        g.add(this.at(this.cyl, m.magnetTip, -0.2, 0.27, 0, 0.082, 0.12, 0.082));
        g.add(this.at(this.cyl, m.magnetTip, 0.2, 0.27, 0, 0.082, 0.12, 0.082));
      } else if (kind === "x2") {
        g.add(new THREE.Mesh(this.octa, m.doubler));
      } else if (kind === "shield") {
        g.add(new THREE.Mesh(this.ico, m.shield));
      } else if (kind === "wings") {
        for (const s of [-1, 1]) {
          g.add(this.at(this.sphereLow, m.feather, s * 0.28, 0.05, 0, 0.32, 0.08, 0.16, 0, 0, s * 0.35));
          g.add(this.at(this.sphereLow, m.feather, s * 0.42, -0.08, 0, 0.2, 0.06, 0.12, 0, 0, s * 0.6));
        }
        g.add(this.at(this.sphereLow, m.beak, 0, 0, 0, 0.08, 0.08, 0.08));
      } else {
        g.add(this.part(m.carpet, 0.8, 0.05, 0.5, 0, -0.03));
        g.add(this.part(m.carpetGold, 0.6, 0.06, 0.3, 0, -0.03));
        for (const x of [-0.42, 0.42]) g.add(this.part(m.carpetGold, 0.06, 0.04, 0.5, x, -0.04));
      }
      return g;
    }, true, false);
  }

  /** Seagull that chases the runner after a stumble (3.0.0: realistic herring gull, creatures.ts). */
  makeSeagull(): { group: THREE.Group; wingL: THREE.Object3D; wingR: THREE.Object3D } {
    return buildSeagull();
  }

  /** Small sparkle used for coin bursts. */
  readonly sparkleGeo = new THREE.OctahedronGeometry(0.09, 0);
  readonly sparkleMat = new THREE.MeshBasicMaterial({ color: 0xfff1a8, transparent: true, opacity: 0.9, depthWrite: false });
}
