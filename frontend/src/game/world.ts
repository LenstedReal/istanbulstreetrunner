import * as THREE from "three";

import { CHUNK_LEN, NUM_CHUNKS } from "./constants";
import { DISTRICTS, type DistrictDef, type DistrictId } from "./districts";
import { bakeGroup } from "./merge";
import { ObjectFactory } from "./objects";
import { SCENE } from "./palette";
import {
  asphaltTexture, brickTexture, cloudTexture, cobbleTexture, facadeTexture, leafTexture, roofTexture, shutterTexture, sidewalkTexture,
  stoneTexture, waterNormalTexture, waterTexture, windowTexture, woodTexture,
} from "./textures";

/** Real-world size (metres) of one tile of each texture; chunks are 30 m, so every size divides 30. */
const TILE = { facade: [5, 10], stone: [2.5, 2.5], brick: [2, 2], cobble: [1.2, 1.2], asphalt: [5, 5], sidewalk: [2, 2] } as const;
const worldUv = <M extends THREE.Material>(m: M, t: readonly [number, number]): M => {
  m.userData.worldUv = [t[0], t[1]];
  return m;
};

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(arr: readonly T[]) => arr[Math.floor(Math.random() * arr.length)];

const MAX_BUILDINGS_PER_SIDE = 5;
const MAX_WINDOWS = 420;
const MAX_BALCONIES = 18;
const MAX_CUMBAS = 6;
const MAX_ROOF_PROPS = 8;
/** Shutter paints seen on old Istanbul houses: green, brown, blue-grey, ox-red, cream. */
const SHUTTER_COLORS = [0x3f6e4c, 0x6e4a30, 0x4b6a80, 0x8a3a2e, 0xe6dcc6, 0x2f5a5a];
/** Unit hip roof (1 x 1 x 1, base at y = -0.5): a four-sided pyramid stretched over the building. */
/** Gable roof (triangular prism along Z) for long halls such as Haydarpaşa station. */
const PRISM_SHAPE = (() => {
  const geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 3, 1);
  geo.rotateX(Math.PI / 2);
  geo.rotateZ(Math.PI);
  geo.translate(0, 0.25, 0);
  geo.scale(1.15, 2, 1);
  return geo;
})();
const PRISM = (() => {
  const geo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1);
  geo.rotateY(Math.PI / 4);
  return geo;
})();
const BOLLARDS = 20;
const TREES = 3;
const LAMPS = 2;
const BINS = 2;
const PLANTERS = 2;
const RAILING_POSTS = 11;
/** One shared sheen for rails, bollards, bins, railings and other street metal (fewer draw calls). */
const METAL = { specular: 0x6a6e74, shininess: 40 } as const;

/** 0: bare buildings, 1: balconies and signs, 2: every prop (from the quality profile). */
export type Detail = 0 | 1 | 2;

interface SharedMats {
  road: THREE.MeshLambertMaterial;
  cobble: THREE.Material;
  rail: THREE.Material;
  wire: THREE.Material;
  sidewalk: THREE.Material;
  curb: THREE.Material;
  laneMark: THREE.Material;
  bollard: THREE.Material;
  bin: THREE.Material;
  roof: THREE.Material;
  shopBand: THREE.Material;
  railing: THREE.Material;
  dome: THREE.Material;
  window: THREE.Material;
  treeTrunk: THREE.Material;
  treeLeaf: THREE.Material;
  treeLeafDark: THREE.Material;
  palmLeaf: THREE.Material;
  cumba: THREE.Material;
  metal: THREE.Material;
  lampGlow: THREE.Material;
  bridgeRail: THREE.Material;
  globe: THREE.Material;
  frame: THREE.Material;
  shopGlass: THREE.Material;
  pot: THREE.Material;
  wood: THREE.Material;
  // 3.0.0
  ledge: THREE.Material;
  tiles: THREE.Material;
  shutter: THREE.Material;
  plinth: THREE.Material;
}

/** Per-district building and awning materials, created once and shared by every chunk. */
interface DistrictMats {
  buildings: THREE.MeshLambertMaterial[];
  awnings: THREE.MeshLambertMaterial[];
}

/**
 * One 30 m slice of street. Its pieces live in an off-scene "source" group; after
 * every recycle the visible pieces are baked into a handful of meshes, so a chunk
 * costs about ten draw calls instead of ~90.
 */
class Chunk {
  readonly group = new THREE.Group();
  private src = new THREE.Group();
  private baked: THREE.Mesh[] = [];
  private buildings: THREE.Mesh[] = [];
  private parapets: THREE.Mesh[] = [];
  /** 3.0.0: darker stone plinth along the foot of every building. */
  private plinths: THREE.Mesh[] = [];
  private shopBands: THREE.Mesh[] = [];
  private domes: THREE.Mesh[] = [];
  private awnings: THREE.Mesh[] = [];
  private balconies: THREE.Group[] = [];
  private cumbas: THREE.Group[] = [];
  /** 3.0.0: tiled pitched roofs (Istanbul houses) and painted wooden shutters. */
  private pitched: THREE.Mesh[] = [];
  private shutters: THREE.InstancedMesh;
  private roofProps: THREE.Mesh[] = [];
  private windows: THREE.InstancedMesh;
  /** Cream window frames behind every window (same matrices, larger). */
  private frames: THREE.InstancedMesh;
  private shopGlass: THREE.Mesh[] = [];
  private planters: THREE.Group[] = [];
  private bench: THREE.Group;
  private trees: THREE.Group[] = [];
  private palms: THREE.Group[] = [];
  private lamps: THREE.Group[] = [];
  private bins: THREE.Mesh[] = [];
  private manhole: THREE.Mesh;
  private tramParts: THREE.Object3D[] = [];
  private bollards: THREE.InstancedMesh;
  private railings: THREE.Group[] = [];
  private sidewalks: THREE.Mesh[] = [];
  private curbs: THREE.Mesh[] = [];
  private cobbleStrip: THREE.Mesh;
  private dummy = new THREE.Object3D();
  /** Window tints over the window texture (glass, frame and curtain are in the texture). */
  private litColor = new THREE.Color(0xffdcae);
  private darkColor = new THREE.Color(0xe4e9ec);
  private tmpColor = new THREE.Color();

  constructor(
    f: ObjectFactory,
    shared: SharedMats,
    private bakedMats: Map<string, THREE.Material>,
  ) {
    const g = this.src;
    const road = f.part(shared.road, 8.2, 0.1, CHUNK_LEN, 0, -0.1, -CHUNK_LEN / 2);
    this.cobbleStrip = f.part(shared.cobble, 2.0, 0.11, CHUNK_LEN, 0, -0.1, -CHUNK_LEN / 2);
    g.add(road, this.cobbleStrip);
    const railL = f.part(shared.rail, 0.1, 0.04, CHUNK_LEN, -0.7, 0, -CHUNK_LEN / 2);
    const railR = f.part(shared.rail, 0.1, 0.04, CHUNK_LEN, 0.7, 0, -CHUNK_LEN / 2);
    g.add(railL, railR);
    this.tramParts.push(railL, railR, this.cobbleStrip);
    for (const side of [-1, 1]) {
      const sw = f.part(shared.sidewalk, 3.2, 0.22, CHUNK_LEN, side * 5.7, -0.1, -CHUNK_LEN / 2);
      g.add(sw);
      this.sidewalks.push(sw);
      const curb = f.part(shared.curb, 0.12, 0.24, CHUNK_LEN, side * 4.12, -0.1, -CHUNK_LEN / 2);
      g.add(curb);
      this.curbs.push(curb);
      const pole = new THREE.Mesh(f.cylLow, shared.metal);
      pole.scale.set(0.09, 6.2, 0.09);
      pole.position.set(side * 4.6, 3.1, -CHUNK_LEN / 2 + side * 7);
      g.add(pole);
      this.tramParts.push(pole);
      // Railing used on the bridge and along the sea.
      const r = new THREE.Group();
      r.add(f.part(shared.bridgeRail, 0.1, 0.08, CHUNK_LEN, 0, 1.05, -CHUNK_LEN / 2));
      r.add(f.part(shared.bridgeRail, 0.06, 0.05, CHUNK_LEN, 0, 0.55, -CHUNK_LEN / 2));
      for (let i = 0; i < RAILING_POSTS; i++) r.add(f.part(shared.bridgeRail, 0.09, 1.1, 0.09, 0, 0, -i * (CHUNK_LEN / (RAILING_POSTS - 1))));
      r.position.x = side * 7.2;
      r.visible = false;
      g.add(r);
      this.railings.push(r);
    }
    const wire1 = f.part(shared.wire, 9.4, 0.03, 0.03, 0, 5.9, -CHUNK_LEN / 2);
    const wire2 = f.part(shared.wire, 0.03, 0.03, CHUNK_LEN, -0.7, 5.6, -CHUNK_LEN / 2);
    const wire3 = f.part(shared.wire, 0.03, 0.03, CHUNK_LEN, 0.7, 5.6, -CHUNK_LEN / 2);
    g.add(wire1, wire2, wire3);
    this.tramParts.push(wire1, wire2, wire3);

    // Lane dashes and bollards stay instanced (one draw call each) in the live group.
    const dashes = new THREE.InstancedMesh(f.box, shared.laneMark, 20);
    let n = 0;
    for (const x of [-1.1, 1.1]) {
      for (let i = 0; i < 10; i++) {
        this.dummy.position.set(x, 0.005, -1.5 - i * 3);
        this.dummy.scale.set(0.12, 0.01, 1.4);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.updateMatrix();
        dashes.setMatrixAt(n++, this.dummy.matrix);
      }
    }
    dashes.receiveShadow = true;
    this.group.add(dashes);
    this.bollards = new THREE.InstancedMesh(f.cylLow, shared.bollard, BOLLARDS);
    n = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i < BOLLARDS / 2; i++) {
        this.dummy.position.set(side * 4.35, 0.35, -1.5 - i * 3);
        this.dummy.scale.set(0.09, 0.7, 0.09);
        this.dummy.updateMatrix();
        this.bollards.setMatrixAt(n++, this.dummy.matrix);
      }
    }
    this.bollards.castShadow = true;
    this.group.add(this.bollards);
    this.manhole = new THREE.Mesh(f.cyl, shared.bollard);
    this.manhole.scale.set(0.45, 0.02, 0.45);
    g.add(this.manhole);

    for (let i = 0; i < MAX_BUILDINGS_PER_SIDE * 2; i++) {
      const b = new THREE.Mesh(f.box, shared.roof);
      g.add(b);
      this.buildings.push(b);
      const parapet = new THREE.Mesh(f.box, shared.ledge);
      g.add(parapet);
      this.parapets.push(parapet);
      const plinth = new THREE.Mesh(f.box, shared.plinth);
      g.add(plinth);
      this.plinths.push(plinth);
      const roof = new THREE.Mesh(PRISM, shared.tiles);
      roof.visible = false;
      g.add(roof);
      this.pitched.push(roof);
      const band = new THREE.Mesh(f.box, shared.shopBand);
      g.add(band);
      this.shopBands.push(band);
      const dome = new THREE.Mesh(f.sphereLow, shared.dome);
      dome.visible = false;
      g.add(dome);
      this.domes.push(dome);
      const awning = new THREE.Mesh(f.box, shared.roof);
      awning.visible = false;
      g.add(awning);
      this.awnings.push(awning);
      // Warm lit shop window on the ground floor.
      const glass = new THREE.Mesh(f.box, shared.shopGlass);
      glass.visible = false;
      g.add(glass);
      this.shopGlass.push(glass);
    }
    for (let i = 0; i < MAX_BALCONIES; i++) {
      const b = new THREE.Group();
      // Stone slab with a moulded edge, wrought-iron railing with balusters.
      b.add(f.part(shared.ledge, 1.2, 0.16, 2.2, 0, 0, 0));
      b.add(f.part(shared.ledge, 1.26, 0.05, 2.28, 0, 0.0, 0));
      b.add(f.part(shared.railing, 0.05, 0.05, 2.2, -0.57, 1.0, 0));
      b.add(f.part(shared.railing, 0.04, 0.04, 2.2, -0.57, 0.2, 0));
      for (let k = 0; k < 9; k++) b.add(f.part(shared.railing, 0.025, 0.82, 0.025, -0.57, 0.18, -1.04 + k * 0.26));
      for (const z of [-1.08, 1.08]) {
        b.add(f.part(shared.railing, 1.2, 0.05, 0.05, 0, 1.0, z));
        b.add(f.part(shared.railing, 0.025, 0.82, 0.025, -0.2, 0.18, z));
      }
      b.add(f.part(shared.pot, 0.24, 0.2, 0.24, -0.35, 0.16, 0.55));
      b.visible = false;
      g.add(b);
      this.balconies.push(b);
    }
    for (let i = 0; i < MAX_CUMBAS; i++) {
      // Ottoman bay window: a closed wooden box hanging over the street.
      const c = new THREE.Group();
      c.add(f.part(shared.cumba, 1.0, 2.2, 2.6, 0, 0, 0));
      c.add(f.part(shared.roof, 1.15, 0.12, 2.8, 0, 2.2, 0));
      for (const z of [-0.8, 0, 0.8]) c.add(f.part(shared.window, 1.02, 0.9, 0.5, -0.0, 0.9, z));
      c.visible = false;
      g.add(c);
      this.cumbas.push(c);
    }
    for (let i = 0; i < MAX_ROOF_PROPS; i++) {
      const p = new THREE.Mesh(f.box, shared.metal);
      p.visible = false;
      g.add(p);
      this.roofProps.push(p);
    }
    this.windows = new THREE.InstancedMesh(f.box, shared.window, MAX_WINDOWS);
    this.group.add(this.windows);
    this.frames = new THREE.InstancedMesh(f.box, shared.frame, MAX_WINDOWS);
    this.group.add(this.frames);
    // Two shutters per window share one instanced mesh (one draw call per chunk).
    this.shutters = new THREE.InstancedMesh(f.box, shared.shutter, MAX_WINDOWS * 2);
    this.shutters.count = 0;
    this.group.add(this.shutters);

    for (let i = 0; i < TREES; i++) {
      const t = new THREE.Group();
      const trunk = new THREE.Mesh(f.cylLow, shared.treeTrunk);
      trunk.scale.set(0.14, 1.4, 0.14);
      trunk.position.y = 0.7;
      trunk.scale.set(0.15, 2.4, 0.15);
      trunk.position.y = 1.2;
      // Plane tree (çınar): irregular crown of overlapping leaf clusters on a tall trunk.
      const crown: [number, number, number, number, number, THREE.Material][] = [
        [0, 3.3, 0, 1.5, 1.25, shared.treeLeaf], [0.75, 2.85, 0.35, 1.0, 0.9, shared.treeLeafDark],
        [-0.7, 2.95, -0.3, 1.05, 0.95, shared.treeLeaf], [0.2, 3.9, -0.45, 0.95, 0.8, shared.treeLeafDark],
        [-0.25, 2.7, 0.7, 0.8, 0.7, shared.treeLeafDark],
      ];
      t.add(trunk);
      for (const [x, y, z, r, ry, m] of crown) {
        const leaf = new THREE.Mesh(f.icoTree, m);
        leaf.scale.set(r, ry, r);
        leaf.position.set(x, y, z);
        t.add(leaf);
      }
      const limb = new THREE.Mesh(f.cylLow, shared.treeTrunk);
      limb.scale.set(0.07, 1.1, 0.07);
      limb.position.set(0.35, 2.4, 0.1);
      limb.rotation.z = -0.6;
      t.add(limb);
      g.add(t);
      this.trees.push(t);
      const p = new THREE.Group();
      const ptrunk = new THREE.Mesh(f.cylLow, shared.treeTrunk);
      ptrunk.scale.set(0.12, 4.2, 0.12);
      ptrunk.position.y = 2.1;
      p.add(ptrunk);
      for (let k = 0; k < 6; k++) {
        const fr = new THREE.Mesh(f.cone, shared.palmLeaf);
        const a = (k / 6) * Math.PI * 2;
        fr.scale.set(0.25, 1.6, 0.08);
        fr.position.set(Math.cos(a) * 0.65, 4.0, Math.sin(a) * 0.65);
        fr.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2);
        p.add(fr);
      }
      p.visible = false;
      g.add(p);
      this.palms.push(p);
    }
    for (let i = 0; i < LAMPS; i++) {
      const l = new THREE.Group();
      // Black post with a white globe on top.
      const pole = new THREE.Mesh(f.cylLow, shared.railing);
      pole.scale.set(0.07, 3.5, 0.07);
      pole.position.y = 1.75;
      const base = new THREE.Mesh(f.cylLow, shared.railing);
      base.scale.set(0.14, 0.4, 0.14);
      base.position.y = 0.2;
      const neck = new THREE.Mesh(f.cylLow, shared.railing);
      neck.scale.set(0.12, 0.12, 0.12);
      neck.position.y = 3.5;
      const globe = new THREE.Mesh(f.sphere, shared.globe);
      globe.scale.setScalar(0.28);
      globe.position.y = 3.8;
      l.add(pole, base, neck, globe);
      g.add(l);
      this.lamps.push(l);
    }
    for (let i = 0; i < BINS; i++) {
      const bin = new THREE.Mesh(f.cylLow, shared.bin);
      bin.scale.set(0.3, 0.9, 0.3);
      g.add(bin);
      this.bins.push(bin);
    }
    for (let i = 0; i < PLANTERS; i++) {
      const p = new THREE.Group();
      p.add(f.part(shared.pot, 0.55, 0.45, 0.55, 0, 0));
      const bush = new THREE.Mesh(f.icoTree, shared.treeLeaf);
      bush.scale.setScalar(0.42);
      bush.position.y = 0.75;
      p.add(bush);
      g.add(p);
      this.planters.push(p);
    }
    this.bench = new THREE.Group();
    for (const z of [-0.65, 0.65]) this.bench.add(f.part(shared.railing, 0.42, 0.42, 0.08, 0, 0, z));
    this.bench.add(f.part(shared.wood, 0.45, 0.07, 1.5, 0, 0.42), f.part(shared.wood, 0.07, 0.4, 1.5, 0.2, 0.5));
    g.add(this.bench);
  }

  /** True between a deferred randomize() and its rebake(): the chunk is hidden meanwhile. */
  needsBake = false;

  /** `bake = false` leaves the merge for a later frame (see CityWorld.update). */
  randomize(def: DistrictDef, mats: DistrictMats, detail: Detail, bake = true) {
    let bi = 0;
    let wi = 0;
    let bal = 0;
    let cu = 0;
    let rp = 0;
    let si = 0;
    const d = this.dummy;
    for (const p of this.tramParts) p.visible = def.rails;
    this.cobbleStrip.visible = def.rails;
    for (const [i, side] of ([-1, 1] as const).entries()) {
      const kind = side < 0 ? def.left : def.right;
      this.railings[i].visible = kind !== "buildings";
      this.sidewalks[i].visible = true;
      this.curbs[i].visible = true;
      if (kind !== "buildings") continue;
      let cursor = 0;
      let placed = 0;
      const [fMin, fMax] = def.floors;
      while (cursor > -CHUNK_LEN + 2.5 && placed < MAX_BUILDINGS_PER_SIDE) {
        let depth = rand(5.5, 10);
        if (cursor - depth < -CHUNK_LEN) depth = -CHUNK_LEN - cursor;
        const width = rand(5, 8);
        const floors = Math.round(rand(fMin, fMax));
        const height = Math.random() < 0.12 ? floors * 2.5 + rand(6, 9) : floors * 2.5 + rand(1.5, 3);
        const x = side * (6.2 + width / 2);
        const zc = cursor - depth / 2;
        const b = this.buildings[bi];
        b.visible = true;
        b.material = pick(mats.buildings);
        b.scale.set(width, height, depth - 0.5);
        b.position.set(x, height / 2, zc);

        const plinth = this.plinths[bi];
        plinth.visible = true;
        plinth.scale.set(width + 0.16, 0.7, depth - 0.34);
        plinth.position.set(x, 0.35, zc);

        const parapet = this.parapets[bi];
        parapet.visible = true;
        parapet.scale.set(width + 0.3, 0.35, depth - 0.2);
        parapet.position.set(x, height + 0.1, zc);

        const shop = Math.random() < def.shopChance;
        const band = this.shopBands[bi];
        band.visible = shop;
        band.scale.set(0.12, 3.4, depth - 0.5);
        band.position.set(side * 6.15, 1.7, zc);
        const glass = this.shopGlass[bi];
        glass.visible = shop && depth > 3;
        glass.scale.set(0.06, 2.0, Math.max(1, depth - 2.2));
        glass.position.set(side * 6.08, 1.35, zc);

        // About half of the lower houses get a tiled hip roof instead of a flat top.
        const roof = this.pitched[bi];
        const hasDome = Math.random() < def.domeChance;
        if (detail >= 1 && !hasDome && floors <= 4 && Math.random() < 0.5) {
          roof.visible = true;
          roof.scale.set(width + 0.5, Math.min(2.4, width * 0.32), depth - 0.1);
          roof.position.set(x, height + 0.27, zc);
          parapet.scale.set(width + 0.45, 0.22, depth - 0.15);
        } else roof.visible = false;

        const dome = this.domes[bi];
        if (hasDome) {
          const r = Math.min(width, depth) * 0.34;
          dome.visible = true;
          dome.scale.setScalar(r);
          dome.position.set(x, height, zc);
        } else dome.visible = false;

        const awning = this.awnings[bi];
        if (detail >= 1 && shop && Math.random() < 0.55 && depth > 4) {
          awning.visible = true;
          awning.material = pick(mats.awnings);
          awning.scale.set(1.1, 0.08, depth - 1.4);
          awning.position.set(side * (6.2 - 0.45), 3.1, zc);
          awning.rotation.z = side * 0.3;
        } else awning.visible = false;

        if (detail >= 1 && cu < MAX_CUMBAS && height > 8 && depth > 5 && Math.random() < def.cumbaChance) {
          const c = this.cumbas[cu++];
          c.visible = true;
          c.position.set(side * (6.2 - 0.5), 5.0 + Math.floor(rand(0, 2)) * 2.5, zc);
          c.rotation.y = side > 0 ? Math.PI : 0;
        } else if (detail >= 1 && height > 8 && depth > 5 && Math.random() < def.balconyChance) {
          // Balconies stacked on the upper floors, as on Istanbul apartment blocks.
          const floors = Math.max(1, Math.floor((height - 4.5) / 2.5));
          for (let fl = 1; fl <= floors && bal < MAX_BALCONIES; fl++) {
            if (fl > 1 && Math.random() < 0.25) continue;
            const g = this.balconies[bal++];
            g.visible = true;
            g.position.set(side * (6.2 - 0.6), 3.2 + fl * 2.5 - 1.2, zc);
            g.rotation.y = side > 0 ? Math.PI : 0;
          }
        }
        if (detail >= 2 && rp < MAX_ROOF_PROPS && Math.random() < 0.5) {
          const p = this.roofProps[rp++];
          p.visible = true;
          p.scale.set(rand(0.8, 1.4), rand(0.6, 1.2), rand(0.8, 1.4));
          p.position.set(x + rand(-width * 0.25, width * 0.25), height + p.scale.y / 2, zc + rand(-depth * 0.2, depth * 0.2));
        }

        const face = side * 6.2;
        for (let wz = cursor - 0.9; wz > cursor - depth + 0.6 && wi < MAX_WINDOWS; wz -= 1.6) {
          for (let wy = shop ? 4.6 : 2.1; wy < height - 1.2 && wi < MAX_WINDOWS; wy += 2.5) {
            d.position.set(face, wy, wz);
            d.scale.set(0.12, 1.05, 0.72);
            d.rotation.set(0, 0, 0);
            d.updateMatrix();
            this.windows.setMatrixAt(wi, d.matrix);
            this.tmpColor.copy(Math.random() < 0.3 ? this.litColor : this.darkColor);
            this.tmpColor.multiplyScalar(0.82 + Math.random() * 0.22);
            this.windows.setColorAt(wi, this.tmpColor);
            d.scale.set(0.1, 1.3, 0.95);
            d.updateMatrix();
            this.frames.setMatrixAt(wi, d.matrix);
            if (detail >= 1) {
              // Painted wooden shutters, open against the wall on both sides.
              this.tmpColor.setHex(pick(SHUTTER_COLORS)).multiplyScalar(0.85 + Math.random() * 0.25);
              for (const dz of [-0.62, 0.62]) {
                d.position.set(face - side * 0.04, wy, wz + dz);
                d.scale.set(0.06, 1.2, 0.36);
                d.updateMatrix();
                this.shutters.setMatrixAt(si, d.matrix);
                this.shutters.setColorAt(si, this.tmpColor);
                si++;
              }
            }
            wi++;
          }
        }
        cursor -= depth + rand(0.3, 1.2);
        bi++;
        placed++;
      }
    }
    for (; bi < this.buildings.length; bi++) {
      this.shopGlass[bi].visible = false;
      this.buildings[bi].visible = false;
      this.parapets[bi].visible = false;
      this.plinths[bi].visible = false;
      this.pitched[bi].visible = false;
      this.shopBands[bi].visible = false;
      this.domes[bi].visible = false;
      this.awnings[bi].visible = false;
    }
    for (; bal < MAX_BALCONIES; bal++) this.balconies[bal].visible = false;
    for (; cu < MAX_CUMBAS; cu++) this.cumbas[cu].visible = false;
    for (; rp < MAX_ROOF_PROPS; rp++) this.roofProps[rp].visible = false;
    this.windows.count = wi;
    this.windows.instanceMatrix.needsUpdate = true;
    if (this.windows.instanceColor) this.windows.instanceColor.needsUpdate = true;
    this.windows.visible = wi > 0;
    this.frames.count = detail >= 1 ? wi : 0;
    this.frames.instanceMatrix.needsUpdate = true;
    this.frames.visible = detail >= 1 && wi > 0;
    this.shutters.count = si;
    this.shutters.instanceMatrix.needsUpdate = true;
    if (this.shutters.instanceColor) this.shutters.instanceColor.needsUpdate = true;
    this.shutters.visible = si > 0;
    this.bollards.visible = def.left === "buildings" || def.right === "buildings";

    const sideOf = (s: -1 | 1) => (s < 0 ? def.left : def.right);
    for (let i = 0; i < TREES; i++) {
      const side: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
      const tree = this.trees[i];
      const palm = this.palms[i];
      tree.visible = detail >= 1 && def.trees === "plane";
      palm.visible = detail >= 1 && def.trees === "palm";
      const obj = palm.visible ? palm : tree;
      const sea = sideOf(side) !== "buildings";
      obj.position.set(side * rand(sea ? 5.0 : 5.2, sea ? 5.6 : 6.4), 0, -rand(1, CHUNK_LEN - 1));
      obj.scale.setScalar(rand(0.8, 1.25));
      obj.rotation.y = rand(0, Math.PI * 2);
    }
    this.lamps.forEach((l, i) => {
      const side = i === 0 ? -1 : 1;
      l.visible = detail >= 1;
      l.position.set(side * 4.55, 0, -rand(2, CHUNK_LEN - 2));
      l.rotation.y = side > 0 ? Math.PI : 0;
    });
    this.bins.forEach((b, i) => {
      const side = i === 0 ? 1 : -1;
      b.visible = detail >= 2 && Math.random() < 0.7;
      b.position.set(side * rand(4.6, 5.2), 0.45, -rand(1, CHUNK_LEN - 1));
    });
    this.planters.forEach((p, i) => {
      const side = i === 0 ? -1 : 1;
      p.visible = detail >= 1 && sideOf(side) === "buildings";
      p.position.set(side * 5.75, 0, -rand(2, CHUNK_LEN - 2));
    });
    {
      const side: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
      this.bench.visible = detail >= 2 && Math.random() < 0.6;
      this.bench.position.set(side * 5.6, 0, -rand(3, CHUNK_LEN - 3));
      this.bench.rotation.y = side > 0 ? Math.PI : 0;
    }
    this.manhole.visible = def.street !== "bridge" && Math.random() < 0.6;
    this.manhole.position.set(pick([-2.2, 2.2]), 0.0, -rand(2, CHUNK_LEN - 2));
    this.needsBake = true;
    if (bake) this.rebake();
  }

  /** Replace the previous baked meshes with fresh ones built from the visible source pieces. */
  rebake() {
    this.needsBake = false;
    for (const m of this.baked) {
      this.group.remove(m);
      m.geometry.dispose();
    }
    this.baked = [];
    const { parts } = bakeGroup(this.src, this.bakedMats);
    for (const p of parts) {
      const mesh = new THREE.Mesh(p.geometry, p.material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.group.add(mesh);
      this.baked.push(mesh);
    }
  }

  dispose() {
    for (const m of this.baked) m.geometry.dispose();
    this.baked = [];
  }
}

/** Far skyline variants, toggled per district. */
interface Backdrops {
  galata: THREE.Group;
  mosque: THREE.Group;
  golden_horn: THREE.Group;
  bosphorus: THREE.Group;
  fener: THREE.Group;
  haydarpasa: THREE.Group;
  maiden: THREE.Group;
  sultanahmet: THREE.Group;
  fortress: THREE.Group;
}

export class CityWorld {
  readonly group = new THREE.Group();
  readonly backdrop = new THREE.Group();
  private chunks: Chunk[] = [];
  private ground: THREE.Mesh;
  private sea: THREE.Mesh;
  private shared: SharedMats;
  private districtMats = new Map<DistrictId, DistrictMats>();
  private bakedMats = new Map<string, THREE.Material>();
  private facade: THREE.Texture;
  private brick: THREE.Texture;
  private waterNormal!: THREE.Texture;
  private textures: { asphalt: THREE.Texture; cobble: THREE.Texture; sidewalk: THREE.Texture };
  private waterTex!: THREE.Texture;
  private sky!: THREE.Mesh;
  private sun!: THREE.Mesh;
  private halo!: THREE.Mesh;
  private backdrops!: Backdrops;
  private def: DistrictDef = DISTRICTS.istiklal;
  private viewDistance = 200;
  private detail: Detail = 2;
  /** Bump-mapped relief on (quality profile). */
  private bump = true;

  constructor(
    scene: THREE.Scene,
    f: ObjectFactory,
    opts: { detail: Detail; anisotropy: number; viewDistance: number; textureSize?: 256 | 512; bump?: boolean },
  ) {
    this.detail = opts.detail;
    this.viewDistance = opts.viewDistance;
    // 3.0.0: realistic textures at real-world scale (see TILE and merge.ts world UVs). 3.0.1: the
    // quality profile picks the size (512 on medium and up, 256 on low) and whether the bump maps
    // (lighting relief, an extra texture read per pixel) are used (high and ultra only).
    const big = opts.textureSize ?? (opts.detail >= 1 ? 512 : 256);
    const aniso = Math.max(1, opts.anisotropy);
    const bump = opts.bump ?? opts.detail >= 1;
    this.bump = bump;
    this.facade = facadeTexture(big);
    this.brick = brickTexture(big);
    const asphalt = asphaltTexture(big);
    const cobble = cobbleTexture(big);
    const sidewalk = sidewalkTexture(big);
    const stone = stoneTexture(big);
    const roofTex = roofTexture(opts.detail >= 1 ? 256 : 128);
    const tilesTex = roofTex.clone();
    tilesTex.repeat.set(20, 4);
    tilesTex.needsUpdate = true;
    const wood = woodTexture(opts.detail >= 1 ? 256 : 128);
    const windowTex = windowTexture();
    const shutterTex = shutterTexture();
    const leaves = leafTexture();
    leaves.repeat.set(2, 2);
    for (const t of [asphalt, cobble, sidewalk, stone, this.facade, this.brick, roofTex, tilesTex, windowTex]) t.anisotropy = aniso;
    this.textures = { asphalt, cobble, sidewalk };
    const relief = <M extends THREE.MeshLambertMaterial>(m: M, scale: number): M => {
      if (bump && m.map) {
        m.bumpMap = m.map;
        m.bumpScale = scale;
      }
      return m;
    };
    this.shared = {
      road: worldUv(new THREE.MeshLambertMaterial({ color: 0xffffff, map: cobble }), TILE.cobble),
      cobble: relief(worldUv(new THREE.MeshLambertMaterial({ color: 0xf4f0ea, map: cobble }), TILE.cobble), 2.2),
      // All street metal shares one sheen, so the merge keeps it in one draw call per chunk.
      rail: new THREE.MeshPhongMaterial({ color: 0x8e949a, ...METAL }),
      wire: new THREE.MeshBasicMaterial({ color: 0x2a2a2a }),
      sidewalk: relief(worldUv(new THREE.MeshLambertMaterial({ color: 0xf2eee8, map: sidewalk }), TILE.sidewalk), 1.4),
      curb: relief(worldUv(new THREE.MeshLambertMaterial({ color: 0xd8d2c8, map: stone }), TILE.stone), 1.2),
      laneMark: new THREE.MeshLambertMaterial({ color: 0xece8de }),
      bollard: new THREE.MeshPhongMaterial({ color: 0x2f3133, ...METAL }),
      bin: new THREE.MeshPhongMaterial({ color: 0x3d4a40, ...METAL }),
      roof: new THREE.MeshLambertMaterial({ color: 0xffffff, map: roofTex }),
      shopBand: new THREE.MeshLambertMaterial({ color: 0x3d3835 }),
      railing: new THREE.MeshPhongMaterial({ color: 0x232222, ...METAL }),
      dome: new THREE.MeshPhongMaterial({ color: 0x7d8a92, ...METAL }),
      window: new THREE.MeshLambertMaterial({ color: 0xffffff, map: windowTex, emissive: 0xffffff, emissiveMap: windowTex, emissiveIntensity: 0.1 }),
      // Plain bark colour: shares the plain-lambert draw call with lane marks, frames and pots.
      treeTrunk: new THREE.MeshLambertMaterial({ color: 0x6e5d4c }),
      treeLeaf: new THREE.MeshLambertMaterial({ color: 0xe8f0d8, map: leaves }),
      treeLeafDark: new THREE.MeshLambertMaterial({ color: 0xb8c8a8, map: leaves }),
      palmLeaf: new THREE.MeshLambertMaterial({ color: 0xc8d8a8, map: leaves, side: THREE.DoubleSide }),
      cumba: new THREE.MeshLambertMaterial({ color: 0x9a6a48, map: wood }),
      metal: new THREE.MeshPhongMaterial({ color: 0x4a4e52, ...METAL }),
      lampGlow: f.mats.lampGlow,
      bridgeRail: new THREE.MeshPhongMaterial({ color: 0x55606a, ...METAL }),
      globe: new THREE.MeshLambertMaterial({ color: 0xfffaf0, emissive: 0xfff1d2, emissiveIntensity: 0.55 }),
      frame: new THREE.MeshLambertMaterial({ color: 0xe9e2d4 }),
      shopGlass: new THREE.MeshPhongMaterial({ color: 0x6b6a66, map: windowTex, emissive: 0x5a3a18, emissiveIntensity: 0.5, specular: 0xffffff, shininess: 90 }),
      pot: new THREE.MeshLambertMaterial({ color: 0xa9583c }),
      wood: new THREE.MeshLambertMaterial({ color: 0x9a6a48, map: wood }),
      ledge: relief(worldUv(new THREE.MeshLambertMaterial({ color: 0xf0ebe0, map: stone }), TILE.stone), 1.2),
      tiles: new THREE.MeshLambertMaterial({ color: 0xffffff, map: tilesTex }),
      shutter: new THREE.MeshLambertMaterial({ color: 0xffffff, map: shutterTex }),
      plinth: relief(worldUv(new THREE.MeshLambertMaterial({ color: 0xb3a998, map: stone }), TILE.stone), 1.2),
    };

    this.ground = f.part(new THREE.MeshLambertMaterial({ color: SCENE.ground }), 400, 0.1, 400, 0, -0.25, 0);
    this.ground.receiveShadow = true;
    scene.add(this.ground);
    // Sea: a wave texture that stays put while the plane follows the runner (see update()),
    // with a slow drift so the water is never frozen, and a soft sun glint.
    this.waterTex = waterTexture();
    this.waterTex.repeat.set(40, 40);
    this.waterTex.anisotropy = aniso;
    this.waterNormal = waterNormalTexture();
    this.waterNormal.repeat.set(60, 60);
    this.waterNormal.anisotropy = aniso;
    this.sea = new THREE.Mesh(
      new THREE.PlaneGeometry(600, 600, 1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshPhongMaterial({
        color: 0x2f6f93, specular: 0xfff4e0, shininess: 120, emissive: 0x08202e, map: this.waterTex,
        normalMap: this.waterNormal, normalScale: new THREE.Vector2(0.55, 0.55),
      }),
    );
    this.sea.position.y = -0.6;
    this.sea.receiveShadow = true;
    this.sea.visible = false;
    scene.add(this.sea);

    for (let i = 0; i < NUM_CHUNKS; i++) {
      const c = new Chunk(f, this.shared, this.bakedMats);
      this.chunks.push(c);
      this.group.add(c.group);
    }
    scene.add(this.group);

    this.buildBackdrop(f);
    scene.add(this.backdrop);
    this.applyDistrict(this.def);
    this.reset();
  }

  private matsFor(def: DistrictDef): DistrictMats {
    let m = this.districtMats.get(def.id);
    if (!m) {
      m = {
        // Plaster in the district's colours, plus one bare-brick house in the old quarters.
        buildings: [
          ...def.buildingColors.map((c) => worldUv(new THREE.MeshLambertMaterial({ color: c, map: this.facade }), TILE.facade)),
          ...(def.street === "cobble" ? [worldUv(new THREE.MeshLambertMaterial({ color: 0xf0e6dc, map: this.brick }), TILE.brick)] : []),
        ],
        awnings: def.awningColors.map((c) => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide })),
      };
      this.districtMats.set(def.id, m);
    }
    return m;
  }

  get district(): DistrictDef {
    return this.def;
  }

  /** Switch the look of the street; the next reset() rebuilds every chunk with it. */
  setDistrict(id: DistrictId) {
    const def = DISTRICTS[id] ?? DISTRICTS.istiklal;
    if (def === this.def) return;
    this.def = def;
    this.applyDistrict(def);
  }

  private applyDistrict(def: DistrictDef) {
    const road = this.shared.road;
    if (def.street === "cobble") {
      road.map = this.textures.cobble;
      road.color.set(0xf2eee8);
      road.userData.worldUv = [...TILE.cobble];
    } else if (def.street === "promenade") {
      road.map = this.textures.sidewalk;
      road.color.set(0xe6ddd0);
      road.userData.worldUv = [...TILE.sidewalk];
    } else if (def.street === "bridge") {
      road.map = this.textures.asphalt;
      road.color.set(0xe2e2e2);
      road.userData.worldUv = [...TILE.asphalt];
    } else {
      road.map = this.textures.asphalt;
      road.color.set(0xffffff);
      road.userData.worldUv = [...TILE.asphalt];
    }
    road.bumpMap = this.bump && def.street !== "bridge" ? road.map : null;
    road.bumpScale = def.street === "cobble" ? 2.2 : 1.2;
    road.needsUpdate = true;
    // Baked chunk materials are clones; drop them so the new road texture is picked up.
    for (const m of this.bakedMats.values()) m.dispose();
    this.bakedMats.clear();

    const water = def.left !== "buildings" || def.right !== "buildings";
    this.sea.visible = water;
    this.ground.visible = !water;
    (this.ground.material as THREE.MeshLambertMaterial).color.set(def.ground);

    const colors = this.sky.geometry.getAttribute("color") as THREE.BufferAttribute;
    const top = new THREE.Color(def.sky);
    const bottom = new THREE.Color(def.haze);
    [top, top, bottom, bottom].forEach((c, i) => colors.setXYZ(i, c.r, c.g, c.b));
    colors.needsUpdate = true;
    this.sun.position.x = def.sun.dir[0] >= 0 ? 70 : -70;
    this.halo.position.copy(this.sun.position);
    for (const [k, g] of Object.entries(this.backdrops)) g.visible = k === def.backdrop;
  }

  reset() {
    const mats = this.matsFor(this.def);
    this.chunks.forEach((c, i) => {
      c.group.position.z = CHUNK_LEN - i * CHUNK_LEN;
      c.randomize(this.def, mats, this.detail);
    });
  }

  update(playerZ: number) {
    let minZ = Infinity;
    for (const c of this.chunks) minZ = Math.min(minZ, c.group.position.z);
    const mats = this.matsFor(this.def);
    // 3.0.0 smoothness: a recycled chunk is laid out in one frame and merged in a later one,
    // at most one merge per frame, so the two biggest jobs never land in the same frame. The
    // chunk is ~190 m ahead (in the fog) and stays hidden until its merge is done.
    let baked = false;
    for (const c of this.chunks) {
      if (!baked && c.needsBake) {
        c.rebake();
        baked = true;
      }
    }
    let recycled = false;
    for (const c of this.chunks) {
      if (!recycled && c.group.position.z - CHUNK_LEN > playerZ + 22) {
        c.group.position.z = minZ - CHUNK_LEN;
        minZ = c.group.position.z;
        c.randomize(this.def, mats, this.detail, false);
        recycled = true;
      }
      // Chunks past the fog end are invisible anyway; skip drawing them.
      c.group.visible = !c.needsBake && playerZ - c.group.position.z < this.viewDistance + 10;
    }
    this.ground.position.z = playerZ - 100;
    this.sea.position.z = playerZ - 150;
    // Keep the waves fixed in the world as the plane moves, plus a gentle drift.
    const t = (Date.now() % 600000) / 1000;
    this.waterTex.offset.set(t * 0.002, (-(playerZ - 150) / 600) * 40 + t * 0.008);
    this.waterNormal.offset.set(-t * 0.004, (-(playerZ - 150) / 600) * 60 + t * 0.014);
    this.backdrop.position.z = playerZ - 215;
  }

  dispose() {
    for (const c of this.chunks) c.dispose();
  }

  // --------------------------------------------------------------- backdrop
  private buildBackdrop(f: ObjectFactory) {
    const b = this.backdrop;
    const skyGeo = new THREE.PlaneGeometry(1400, 520, 1, 1);
    skyGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(4 * 3), 3));
    this.sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false }));
    this.sky.position.set(0, 180, -30);
    this.sky.renderOrder = -10;
    b.add(this.sky);

    // The sun is bright enough to feed the bloom pass on high/ultra.
    this.sun = new THREE.Mesh(f.sphere, new THREE.MeshBasicMaterial({ color: new THREE.Color(SCENE.sunDisc).multiplyScalar(2.2), fog: false }));
    this.sun.scale.setScalar(14);
    this.sun.position.set(70, 95, -25);
    b.add(this.sun);
    this.halo = new THREE.Mesh(f.sphere, new THREE.MeshBasicMaterial({ color: SCENE.sunDisc, fog: false, transparent: true, opacity: 0.22, depthWrite: false }));
    this.halo.scale.setScalar(26);
    this.halo.position.copy(this.sun.position);
    b.add(this.halo);

    // 3.0.0: soft textured cumulus (flat sky cards facing the street) instead of ball clouds.
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: cloudTexture(), transparent: true, depthWrite: false, fog: false });
    const clouds = new THREE.Group();
    const cloudPlane = new THREE.PlaneGeometry(1, 0.5);
    for (const [x, y, s] of [[-130, 118, 70], [-60, 142, 46], [25, 150, 60], [110, 124, 80], [170, 146, 40], [-10, 128, 34]] as const) {
      const c = new THREE.Mesh(cloudPlane, cloudMat);
      c.scale.set(s, s, 1);
      c.position.set(x, y, -42);
      clouds.add(c);
    }
    const cloudGroup = this.bakeInto(clouds);
    cloudGroup.renderOrder = -5;
    b.add(cloudGroup);

    const far = new THREE.MeshLambertMaterial({ color: SCENE.backdropFar, fog: false });
    const near = new THREE.MeshLambertMaterial({ color: SCENE.backdrop, fog: false });
    // Distant hills covered with houses, the way Istanbul's hills look from the street:
    // a soft green-grey slope, pale houses in the haze, a few cypress trees.
    const hillMat = new THREE.MeshLambertMaterial({ color: 0xa7b3a1, fog: false });
    const hazeHouses = [0xe9e1d2, 0xdccfba, 0xd9c4b0, 0xcfd6da, 0xe6d6bf, 0xd2bfa6, 0xc9cfc4].map((c) => new THREE.MeshLambertMaterial({ color: c, fog: false }));
    const roofHaze = new THREE.MeshLambertMaterial({ color: 0xb98a76, fog: false });
    const cypress = new THREE.MeshLambertMaterial({ color: 0x5f7a5a, fog: false });
    const hills = (g: THREE.Group, list: readonly (readonly [number, number])[]) => {
      list.forEach(([x, r], hi) => {
        const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 14), hillMat);
        hill.scale.set(r * 1.8, r * 0.55, r);
        hill.position.set(x, -r * 0.1, -20);
        g.add(hill);
        const n = Math.round(r * 0.5);
        for (let k = 0; k < n; k++) {
          const u = -0.82 + (1.64 * (k + 0.5)) / n + (((k * 37 + hi * 11) % 7) - 3) * 0.012;
          const top = r * 0.55 * Math.sqrt(Math.max(0, 1 - u * u)) - r * 0.1;
          const rows = 1 + ((k + hi) % 2);
          for (let row = 0; row < rows; row++) {
            const y = top * (0.45 + row * 0.3) - 1;
            const zf = -20 + r * Math.sqrt(Math.max(0, 1 - u * u - Math.pow((y + r * 0.1) / (r * 0.55), 2))) * 0.96;
            const w = 3 + ((k * 13 + row) % 4);
            const h = 3 + ((k * 7 + row * 3) % 5);
            g.add(f.part(hazeHouses[(k + row + hi) % hazeHouses.length], w, h, 3, x + u * r * 1.8, y, zf));
            if ((k + row) % 3 === 0) g.add(f.part(roofHaze, w + 0.4, 0.8, 3.2, x + u * r * 1.8, y + h, zf));
            if ((k * 5 + row) % 6 === 0) {
              const c = new THREE.Mesh(f.cone, cypress);
              c.scale.set(1.2, 7, 1.2);
              c.position.set(x + u * r * 1.8 + 3, y + 3.5, zf + 0.5);
              g.add(c);
            }
          }
        }
      });
    };
    const mosque = (g: THREE.Group, cx: number, s: number) => {
      const dome = new THREE.Mesh(f.sphere, near);
      dome.scale.setScalar(16 * s);
      dome.position.set(cx, 14 * s, 0);
      g.add(dome);
      g.add(f.part(near, 40 * s, 16 * s, 32 * s, cx, 0, 0));
      for (const dx of [-16, 16]) {
        const hd = new THREE.Mesh(f.sphere, near);
        hd.scale.set(9 * s, 7 * s, 9 * s);
        hd.position.set(cx + dx * s, 14 * s, 0);
        g.add(hd);
      }
      for (const [dx, dz] of [[-26, -20], [26, -20], [-26, 20], [26, 20]] as const) {
        const m = new THREE.Mesh(f.cyl, near);
        m.scale.set(1.8 * s, 48 * s, 1.8 * s);
        m.position.set(cx + dx * s, 24 * s, dz * s);
        g.add(m);
        const tip = new THREE.Mesh(f.cone, near);
        tip.scale.set(2.2 * s, 7 * s, 2.2 * s);
        tip.position.set(cx + dx * s, 51 * s, dz * s);
        g.add(tip);
      }
    };
    // Landmarks in real cut stone (world-scale texture, baked once with the skyline).
    const stoneTex = stoneTexture(256);
    const stoneM = (c: number) => worldUv(new THREE.MeshLambertMaterial({ color: c, map: stoneTex, fog: false }), [4, 4]);
    const stone = stoneM(0xe6d8bc);
    const stoneDark = stoneM(0xbfae90);
    const slate = new THREE.MeshLambertMaterial({ color: 0x4d5a66, fog: false });
    const hole = new THREE.MeshLambertMaterial({ color: 0x2c2723, fog: false });
    /**
     * Galata Tower (3.0.0 redraw): wide stone plinth, a tall shaft with rows of narrow slit
     * windows, a moulded cornice, the arcaded gallery with its balcony and railing, an upper
     * band of small windows, and the steep slate cone with a gilded finial.
     */
    const tower = (g: THREE.Group, x: number, s: number, z = 10) => {
      const r = 7 * s;
      const warm = stoneM(0xeee0c4);
      const band = stoneM(0xd6c4a0);
      const gold = new THREE.MeshLambertMaterial({ color: 0xd9b04a, fog: false, emissive: 0x3a2a00 });
      const ring = (y: number, hgt: number, n: number, w: number, rr = r, mat: THREE.Material = hole) => {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + (y % 2) * 0.2;
          const m = new THREE.Mesh(f.box, mat);
          m.scale.set(w * s, hgt * s, 0.7 * s);
          m.position.set(x + Math.sin(a) * rr, y * s + (hgt * s) / 2, z + Math.cos(a) * rr);
          m.rotation.y = a;
          g.add(m);
        }
      };
      // Plinth and shaft.
      g.add(f.part(stoneDark, r * 2.5, 3 * s, r * 2.5, x, 0, z, f.cyl));
      g.add(f.part(warm, r * 2.2, 2 * s, r * 2.2, x, 3 * s, z, f.cyl));
      g.add(f.part(stone, r * 2, 33 * s, r * 2, x, 5 * s, z, f.cyl));
      for (const y of [13, 22, 30]) g.add(f.part(band, r * 2.06, 0.7 * s, r * 2.06, x, y * s, z, f.cyl));
      // Narrow slit windows, staggered, on the shaft.
      ring(8, 2.4, 6, 0.8);
      ring(16, 2.6, 7, 0.9);
      ring(25, 2.6, 7, 0.9);
      // Cornice under the gallery.
      g.add(f.part(band, r * 2.2, 1.2 * s, r * 2.2, x, 38 * s, z, f.cyl));
      g.add(f.part(warm, r * 2.35, 0.8 * s, r * 2.35, x, 39.2 * s, z, f.cyl));
      // Gallery: dark arcade between stone piers.
      g.add(f.part(hole, r * 1.92, 4.2 * s, r * 1.92, x, 40 * s, z, f.cyl));
      ring(40, 4.2, 16, 1.0, r * 0.98, warm);
      g.add(f.part(warm, r * 2.1, 0.8 * s, r * 2.1, x, 44.2 * s, z, f.cyl));
      // Balcony slab and railing around the gallery.
      g.add(f.part(band, r * 2.3, 0.5 * s, r * 2.3, x, 40 * s, z, f.cyl));
      ring(40.5, 1.3, 40, 0.14, r * 1.13, slate);
      g.add(f.part(slate, r * 2.3, 0.14 * s, r * 2.3, x, 41.8 * s, z, f.cyl));
      // Upper band with small windows, then the cone.
      g.add(f.part(stone, r * 1.95, 3 * s, r * 1.95, x, 45 * s, z, f.cyl));
      ring(45.6, 1.7, 12, 0.9, r * 0.98);
      g.add(f.part(band, r * 2.15, 0.6 * s, r * 2.15, x, 48 * s, z, f.cyl));
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 24), slate);
      cap.scale.set(r * 1.06, 17 * s, r * 1.06);
      cap.position.set(x, 48.6 * s + 8.5 * s, z);
      g.add(cap);
      g.add(f.part(gold, 0.5 * s, 3.4 * s, 0.5 * s, x, 65.2 * s, z, f.cyl));
      const ball = new THREE.Mesh(f.sphere, gold);
      ball.scale.setScalar(0.7 * s);
      ball.position.set(x, 66.4 * s, z);
      g.add(ball);
    };
    const waterStrip = (g: THREE.Group) => {
      const tex = waterTexture();
      tex.repeat.set(60, 6);
      const w = new THREE.Mesh(new THREE.PlaneGeometry(1400, 120).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x6a9cbd, fog: false, emissive: 0x1a3a50, map: tex }));
      w.position.set(0, -0.5, 30);
      g.add(w);
    };

    const galata = new THREE.Group();
    hills(galata, [[-160, 70], [-60, 55], [40, 60], [150, 75]]);
    mosque(galata, -75, 0.8);
    // The tower stands at the end of the street, as seen from Istiklal.
    tower(galata, 6, 1.5, -70);
    const mosqueGroup = new THREE.Group();
    hills(mosqueGroup, [[-170, 60], [-30, 70], [120, 65]]);
    mosque(mosqueGroup, 10, 1.35);
    tower(mosqueGroup, 110, 0.6);
    const golden = new THREE.Group();
    hills(golden, [[-150, 80], [0, 65], [160, 70]]);
    waterStrip(golden);
    mosque(golden, -70, 1.1);
    mosque(golden, 60, 0.7);
    tower(golden, 130, 0.8);
    const bosphorus = new THREE.Group();
    hills(bosphorus, [[-170, 85], [-40, 75], [110, 90]]);
    waterStrip(bosphorus);
    // Suspension bridge: two towers, a deck and the main cable as a chain of boxes.
    const span = 240;
    for (const x of [-span / 2, span / 2]) {
      bosphorus.add(f.part(near, 3, 70, 3, x - 4, 0, 0));
      bosphorus.add(f.part(near, 3, 70, 3, x + 4, 0, 0));
      bosphorus.add(f.part(near, 11, 3, 3, x, 66, 0));
    }
    bosphorus.add(f.part(near, span + 140, 2.5, 6, 0, 38, 0));
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const x = -span / 2 + t * span;
      const y = 70 - Math.sin(t * Math.PI) * 28;
      bosphorus.add(f.part(near, span / 24 + 0.6, 0.9, 0.9, x, y, 0));
      if (i % 2 === 0) bosphorus.add(f.part(near, 0.4, y - 40, 0.4, x, 40.5, 0));
    }
    mosque(bosphorus, 10, 0.45);

    // ------------------------------------------------------------ 3.0.0 skylines
    const lm = (c: number) => new THREE.MeshLambertMaterial({ color: c, fog: false });
    const brick = lm(0xa8503c);
    const brickDark = lm(0x86402f);
    const cream = lm(0xe8dcc4);
    const lead = lm(0x7d8a92);
    const pink = lm(0xd9a08c);
    const greenRoof = lm(0x5e7f6a);
    const grass = lm(0x6f8f5a);
    const hillHouses = (g: THREE.Group, x0: number, x1: number, y: number, n: number, seed: number) => {
      const cols = [0xd9a37a, 0xe8d5b8, 0xc97b5a, 0xa9bcc9, 0xe0c7a2, 0xd7b27a, 0xb98b6e];
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const w = 6 + ((i * 7 + seed) % 5);
        const h = 7 + ((i * 11 + seed) % 9);
        g.add(f.part(lm(cols[(i + seed) % cols.length]), w, h, 6, x0 + (x1 - x0) * t, y, -6 - ((i * 13) % 10)));
      }
    };
    /** Classical mosque with a main dome, semi-domes and `minarets` slender minarets. */
    const grandMosque = (g: THREE.Group, cx: number, s: number, minarets: number, body: THREE.Material, roofM: THREE.Material) => {
      g.add(f.part(body, 46 * s, 18 * s, 40 * s, cx, 0, 0));
      const dome = new THREE.Mesh(f.sphere, roofM);
      dome.scale.set(15 * s, 12 * s, 15 * s);
      dome.position.set(cx, 22 * s, 0);
      g.add(dome);
      g.add(f.part(body, 30 * s, 6 * s, 30 * s, cx, 16 * s, 0, f.cyl));
      for (const dx of [-15, 15]) {
        const hd = new THREE.Mesh(f.sphere, roofM);
        hd.scale.set(9 * s, 7 * s, 9 * s);
        hd.position.set(cx + dx * s, 17 * s, 0);
        g.add(hd);
      }
      for (const [dx, dz] of [[-19, -15], [19, -15], [-19, 15], [19, 15]] as const) {
        const sd = new THREE.Mesh(f.sphere, roofM);
        sd.scale.setScalar(4.5 * s);
        sd.position.set(cx + dx * s, 18 * s, dz * s);
        g.add(sd);
      }
      const spots: [number, number][] =
        minarets === 6 ? [[-30, -22], [30, -22], [-30, 22], [30, 22], [-38, 30], [38, 30]] : [[-26, -20], [26, -20], [-26, 20], [26, 20]];
      for (const [dx, dz] of spots) {
        const m = new THREE.Mesh(f.cyl, body);
        m.scale.set(1.5 * s, 52 * s, 1.5 * s);
        m.position.set(cx + dx * s, 26 * s, dz * s);
        g.add(m);
        for (const y of [30, 40]) g.add(f.part(body, 4 * s, 1.2 * s, 4 * s, cx + dx * s, y * s, dz * s, f.cyl));
        const tip = new THREE.Mesh(f.cone, roofM);
        tip.scale.set(1.9 * s, 9 * s, 1.9 * s);
        tip.position.set(cx + dx * s, 56 * s, dz * s);
        g.add(tip);
      }
    };

    // Fener · Balat: the red-brick Fener Greek school on its hill above the Golden Horn.
    const fener = new THREE.Group();
    hills(fener, [[-160, 70], [10, 80], [150, 65]]);
    hillHouses(fener, -120, 120, 18, 12, 1);
    fener.add(f.part(brick, 52, 24, 22, 4, 26, -10));
    fener.add(f.part(brickDark, 54, 2, 24, 4, 38, -10));
    fener.add(f.part(brickDark, 54, 2, 24, 4, 49, -10));
    for (let i = 0; i < 9; i++) for (const y of [31, 42]) fener.add(f.part(lm(0xf0e2c0), 2.4, 4.2, 0.6, -18 + i * 5.5, y, 1.2));
    const fdome = new THREE.Mesh(f.sphere, lead);
    fdome.scale.set(9, 11, 9);
    fdome.position.set(4, 52, -10);
    fener.add(fdome);
    fener.add(f.part(brick, 12, 8, 12, 4, 48, -10, f.cyl));
    for (const dx of [-24, 32]) {
      fener.add(f.part(brick, 9, 30, 9, dx, 26, -8));
      const cap = new THREE.Mesh(f.cone, lead);
      cap.scale.set(6.4, 9, 6.4);
      cap.position.set(dx, 60.5, -8);
      cap.rotation.y = Math.PI / 4;
      fener.add(cap);
    }
    mosque(fener, -110, 0.7);
    waterStrip(fener);

    // Kadıköy · Moda: Haydarpaşa station on the water, two conical corner towers.
    const haydarpasa = new THREE.Group();
    hills(haydarpasa, [[-170, 60], [-20, 55], [140, 70]]);
    waterStrip(haydarpasa);
    haydarpasa.add(f.part(cream, 70, 22, 20, -10, 0, 8));
    haydarpasa.add(f.part(lm(0xcdbf9f), 72, 2, 22, -10, 11, 8));
    for (let i = 0; i < 12; i++) for (const y of [4, 14]) haydarpasa.add(f.part(lm(0x55606a), 2.6, 5, 0.6, -36 + i * 4.8, y, 18.4));
    haydarpasa.add(f.part(lead, 72, 8, 20, -10, 22, 8, PRISM_SHAPE));
    for (const dx of [-42, 22]) {
      haydarpasa.add(f.part(cream, 13, 34, 13, dx, 0, 8, f.cyl));
      const cap = new THREE.Mesh(f.cone, lead);
      cap.scale.set(8, 14, 8);
      cap.position.set(dx, 41, 8);
      haydarpasa.add(cap);
    }
    hillHouses(haydarpasa, 40, 160, 8, 7, 3);

    // Üsküdar: the Maiden's Tower on its rock in the Bosphorus, the old city beyond.
    const maiden = new THREE.Group();
    hills(maiden, [[-170, 70], [-40, 60], [120, 75]]);
    waterStrip(maiden);
    const rock = new THREE.Mesh(f.sphereLow, lm(0x8a8478));
    rock.scale.set(16, 4, 9);
    rock.position.set(30, -1, 40);
    maiden.add(rock);
    maiden.add(f.part(cream, 22, 7, 10, 30, 0, 40));
    maiden.add(f.part(cream, 7, 24, 7, 30, 0, 40, f.cyl));
    maiden.add(f.part(lm(0x55606a), 7.6, 1.2, 7.6, 30, 18, 40, f.cyl));
    const mcap = new THREE.Mesh(f.cone, lead);
    mcap.scale.set(4.6, 9, 4.6);
    mcap.position.set(30, 28.5, 40);
    maiden.add(mcap);
    maiden.add(f.part(lm(0xd62828), 3, 2, 0.2, 31.6, 34, 40));
    maiden.add(f.part(lm(0x3a3a3a), 0.2, 6, 0.2, 30, 32, 40));
    grandMosque(maiden, -80, 0.55, 4, lm(0xd4cab8), lead);
    hillHouses(maiden, 40, 170, 12, 8, 5);

    // Sultanahmet: the Blue Mosque (six minarets) beside the rose-coloured Hagia Sophia.
    const sultanahmet = new THREE.Group();
    hills(sultanahmet, [[-170, 55], [0, 60], [160, 58]]);
    grandMosque(sultanahmet, -40, 1.0, 6, lm(0xd8d0c2), lm(0x8394a0));
    grandMosque(sultanahmet, 90, 0.85, 4, pink, lm(0x8a8f8a));
    sultanahmet.add(f.part(greenRoof, 120, 4, 40, 20, 0, 30));

    // Rumeli Hisarı · Bebek: the fortress walls and towers on the hill, the bridge beyond.
    const fortress = new THREE.Group();
    hills(fortress, [[-170, 85], [-10, 90], [150, 80]]);
    const wall = lm(0xc8b89c);
    const wallDark = lm(0x9c8c72);
    // The castle sits on its own green slope, smaller and further back than the houses.
    const hisar = new THREE.Group();
    const slope = new THREE.Mesh(f.sphereLow, grass);
    slope.scale.set(120, 26, 40);
    slope.position.set(0, -6, 30);
    hisar.add(slope);
    hisar.add(f.part(grass, 220, 3, 30, -10, 0, 34));
    // Walls climb the slope from the shore; their bases are buried in the hill.
    for (let i = 0; i < 8; i++) {
      const x = -90 + i * 25;
      const y = i * 1.6;
      hisar.add(f.part(wall, 26, 14 + y, 4, x, 0, 38));
      for (let c = 0; c < 6; c++) hisar.add(f.part(wallDark, 2, 2.2, 4.2, x - 11 + c * 4.4, 14 + y, 38));
    }
    for (const [x, y, r, h] of [[-80, 0, 8, 26], [10, 0, 10, 36], [80, 0, 8, 32]] as const) {
      hisar.add(f.part(wall, r * 2, h, r * 2, x, y, 34, f.cyl));
      for (let c = 0; c < 10; c++) {
        const a = (c / 10) * Math.PI * 2;
        hisar.add(f.part(wallDark, 2.2, 2.4, 2.2, x + Math.cos(a) * r, y + h, 34 + Math.sin(a) * r));
      }
      const cap = new THREE.Mesh(f.cone, lead);
      cap.scale.set(r * 1.08, h * 0.5, r * 1.08);
      cap.position.set(x, y + h + h * 0.25 + 1.2, 34);
      if (x === 80) hisar.add(cap);
    }
    hisar.scale.setScalar(0.6);
    hisar.position.set(48, 4, 18);
    fortress.add(hisar);
    waterStrip(fortress);
    // FSM bridge far behind.
    for (const x of [-120, 140]) fortress.add(f.part(far, 3, 80, 3, x, 0, -60));
    fortress.add(f.part(far, 300, 2.5, 5, 10, 46, -60));
    for (let i = 0; i < 40; i++) {
      const t0 = i / 40;
      const t1 = (i + 1) / 40;
      const x0 = -120 + t0 * 260;
      const x1 = -120 + t1 * 260;
      const y0 = 78 - Math.sin(t0 * Math.PI) * 30;
      const y1 = 78 - Math.sin(t1 * Math.PI) * 30;
      const seg = f.part(far, Math.hypot(x1 - x0, y1 - y0) + 0.4, 0.8, 0.8, (x0 + x1) / 2, (y0 + y1) / 2 - 0.4, -60);
      seg.rotation.z = Math.atan2(y1 - y0, x1 - x0);
      fortress.add(seg);
    }

    this.backdrops = {
      galata: this.bakeInto(galata),
      mosque: this.bakeInto(mosqueGroup),
      golden_horn: this.bakeInto(golden),
      bosphorus: this.bakeInto(bosphorus),
      fener: this.bakeInto(fener),
      haydarpasa: this.bakeInto(haydarpasa),
      maiden: this.bakeInto(maiden),
      sultanahmet: this.bakeInto(sultanahmet),
      fortress: this.bakeInto(fortress),
    };
    for (const g of Object.values(this.backdrops)) b.add(g);
  }

  /** Static skyline pieces never move relative to each other: bake them once. */
  private bakeInto(src: THREE.Group): THREE.Group {
    const out = new THREE.Group();
    const { parts } = bakeGroup(src, new Map());
    for (const p of parts) {
      const mesh = new THREE.Mesh(p.geometry, p.material);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      out.add(mesh);
    }
    return out;
  }
}
