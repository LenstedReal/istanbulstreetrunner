import * as THREE from "three";

import type { RunnerLook } from "../wardrobe";
import { buildHumanRig, type HumanMats, type HumanRig } from "./characters";
import { buildGullWing } from "./creatures";
import { ObjectFactory } from "./objects";
import { SCENE } from "./palette";

export const DEFAULT_LOOK: RunnerLook = {
  skin: SCENE.skin,
  hair: SCENE.hair,
  hairStyle: "short",
  jacket: SCENE.jacket,
  jacketTrim: SCENE.jacketDark,
  pants: SCENE.pants,
  shoes: SCENE.shoes,
  cap: SCENE.cap,
  bag: SCENE.cap,
};

export interface RunnerPose {
  jumping: boolean;
  rolling: boolean;
  rollT: number;
  crashed: boolean;
  crashT: number;
  idle: boolean;
  flying: boolean;
  carpet: boolean;
  stumble: number;
  /** -1..1 lean while changing lane. */
  lean: number;
}

const lambert = (color: number) => new THREE.MeshLambertMaterial({ color });

/**
 * The runner, facing -Z (3.0.0): a realistic young person about 1.78 m tall, with a sculpted
 * head and face, hoodie, joggers, sneakers and a backpack, on a real joint chain (pelvis,
 * hips, knees, ankles, chest, shoulders, elbows, head). Long and bun hair use the female body.
 * Built from procedural shapes so it needs no asset loading; the wardrobe recolours it (setLook).
 */
export class Runner {
  group = new THREE.Group();
  private body = new THREE.Group();
  private rigs: { male: HumanRig; female: HumanRig };
  private rig: HumanRig;
  private shieldBubble: THREE.Mesh;
  private wings: THREE.Group;
  private wingPivots: THREE.Object3D[] = [];
  private carpet: THREE.Group;
  private carpetCloth: THREE.Mesh;
  private mats: HumanMats = {
    skin: lambert(0xf1c27d),
    hair: lambert(0x3a2518),
    top: lambert(0xd62828),
    trim: lambert(0x9a1b1b),
    bottom: lambert(0x1f2a44),
    shoes: lambert(0xfdfbf7),
    sole: lambert(0xf2efe9),
    lace: lambert(0xeeece6),
    cap: lambert(0x00a8cc),
    capDark: lambert(0x007a94),
    bag: lambert(0x00a8cc),
    bagDark: lambert(0x007a94),
    strap: lambert(0x2b2a2c),
    eye: lambert(0x2b1d14),
    eyeWhite: lambert(0xf3efe8),
    lip: lambert(0xb7675a),
    brow: lambert(0x2a1a12),
  };

  constructor(f: ObjectFactory, look: RunnerLook = DEFAULT_LOOK) {
    this.rigs = { male: buildHumanRig(this.mats), female: buildHumanRig(this.mats, { female: true }) };
    this.rig = this.rigs.male;
    this.body.add(this.rigs.male.root, this.rigs.female.root);

    // Seagull wings on the back (Martı Kanadı power-up): real gull wings, two joints each.
    this.wings = new THREE.Group();
    this.wings.position.set(0, 1.38, 0.2);
    for (const s of [-1, 1]) {
      const w = buildGullWing(s, 1.25);
      w.pivot.position.x = s * 0.1;
      this.wingPivots.push(w.pivot);
      this.wings.add(w.pivot);
    }
    this.wings.visible = false;
    this.body.add(this.wings);

    // Flying carpet (Uçan Halı power-up): a woven kilim with a border and tassels.
    this.carpet = new THREE.Group();
    const red = lambert(0xa8242c);
    const gold = new THREE.MeshLambertMaterial({ color: 0xe2b04a, emissive: 0x3a2400 });
    const navy = lambert(0x1f2f55);
    const cream = lambert(0xefe2c4);
    this.carpetCloth = f.part(red, 1.2, 0.05, 1.8, 0, 0);
    this.carpet.add(this.carpetCloth);
    this.carpet.add(f.part(gold, 1.08, 0.052, 1.68, 0, 0.002));
    this.carpet.add(f.part(red, 0.96, 0.054, 1.56, 0, 0.004));
    this.carpet.add(f.part(navy, 0.6, 0.056, 1.1, 0, 0.006));
    for (const z of [-0.36, 0, 0.36]) {
      const d = f.part(cream, 0.26, 0.058, 0.26, 0, 0.008, z);
      d.rotation.y = Math.PI / 4;
      this.carpet.add(d);
      const d2 = f.part(red, 0.12, 0.06, 0.12, 0, 0.01, z);
      d2.rotation.y = Math.PI / 4;
      this.carpet.add(d2);
    }
    const tassel = lambert(0xe9d9b0);
    for (const z of [-0.95, 0.95]) for (let i = 0; i < 9; i++) this.carpet.add(f.part(tassel, 0.03, 0.02, 0.12, -0.52 + i * 0.13, 0.015, z));
    this.carpet.visible = false;

    this.shieldBubble = new THREE.Mesh(
      f.sphere,
      new THREE.MeshLambertMaterial({ color: SCENE.shieldBubble, transparent: true, opacity: 0.3, emissive: 0x1a6f84, depthWrite: false }),
    );
    this.shieldBubble.scale.set(0.95, 1.15, 0.95);
    this.shieldBubble.position.y = 0.98;
    this.shieldBubble.visible = false;

    this.carpet.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) c.castShadow = true;
    });
    this.group.add(this.body, this.carpet, this.shieldBubble);
    this.setLook(look);
  }

  setLook(look: RunnerLook) {
    const m = this.mats as Record<keyof HumanMats, THREE.MeshLambertMaterial>;
    const skin = new THREE.Color(look.skin);
    m.skin.color.copy(skin);
    // Lips a little darker and redder than the skin; brows a shade darker than the hair.
    m.lip.color.copy(skin).multiply(new THREE.Color(0.82, 0.62, 0.6));
    m.hair.color.set(look.hair);
    m.brow.color.set(look.hair).multiplyScalar(0.85);
    m.top.color.set(look.jacket);
    m.trim.color.set(look.jacketTrim);
    m.bottom.color.set(look.pants);
    m.shoes.color.set(look.shoes);
    m.bag.color.set(look.bag);
    m.bagDark.color.set(look.bag).multiplyScalar(0.72);
    if (look.cap !== null) {
      m.cap.color.set(look.cap);
      m.capDark.color.set(look.cap).multiplyScalar(0.78);
    }
    const female = look.hairStyle === "long" || look.hairStyle === "bun";
    this.rigs.male.root.visible = !female;
    this.rigs.female.root.visible = female;
    this.rig = female ? this.rigs.female : this.rigs.male;
    for (const rig of [this.rigs.male, this.rigs.female]) {
      for (const [style, obj] of Object.entries(rig.hairStyles)) obj.visible = style === look.hairStyle;
      rig.cap.visible = look.cap !== null;
      // Under a cap the bun knot and the volume of curls would poke through.
      for (const h of rig.capHides) h.visible = look.cap === null;
      if (look.cap !== null && look.hairStyle === "curly") rig.hairStyles.curly.visible = false;
      if (look.cap !== null && look.hairStyle === "curly") rig.hairStyles.short.visible = true;
    }
  }

  setShield(on: boolean) {
    this.shieldBubble.visible = on;
  }

  /** Joint angles in radians. Thigh/arm +x swings forward (toward -Z), knee -x bends back, elbow +x bends forward. */
  private pose(legL: number, kneeL: number, legR: number, kneeR: number, armL: number, elbowL: number, armR: number, elbowR: number) {
    const r = this.rig;
    r.hipL.rotation.x = legL;
    r.kneeL.rotation.x = kneeL;
    r.hipR.rotation.x = legR;
    r.kneeR.rotation.x = kneeR;
    r.shoulderL.rotation.x = armL;
    r.elbowL.rotation.x = elbowL;
    r.shoulderR.rotation.x = armR;
    r.elbowR.rotation.x = elbowR;
  }

  /** Arm abduction: positive lifts the arm out to its own side. */
  private armsOut(l: number, r: number) {
    this.rig.shoulderL.rotation.z = -l;
    this.rig.shoulderR.rotation.z = r;
  }

  private reset() {
    const r = this.rig;
    for (const j of [r.hips, r.chest, r.head, r.hipL, r.hipR, r.kneeL, r.kneeR, r.ankleL, r.ankleR, r.shoulderL, r.shoulderR, r.elbowL, r.elbowR]) j.rotation.set(0, 0, 0);
    r.hips.position.z = 0;
    r.chest.position.z = 0;
  }

  animate(t: number, speedFactor: number, s: RunnerPose) {
    const b = this.body;
    const r = this.rig;
    this.wings.visible = s.flying && !s.crashed;
    this.carpet.visible = s.carpet && !s.crashed;
    b.rotation.set(0, 0, 0);
    b.position.set(0, 0, 0);
    b.scale.set(1, 1, 1);
    this.reset();
    if (s.crashed) {
      // Thrown backward off balance: arms fling out, head snaps back, legs buckle.
      const k = Math.min(1, s.crashT / 0.5);
      const e = 1 - (1 - k) * (1 - k);
      b.rotation.x = e * 1.35;
      b.position.y = -e * 0.08;
      b.position.z = e * 0.15;
      this.pose(0.7 * e, -0.6 * e, 0.25 * e, -0.3 * e, 0.9 * e, 0.4 * e, 1.1 * e, 0.3 * e);
      this.armsOut(0.9 * e, 0.8 * e);
      r.head.rotation.x = 0.35 * e;
      r.ankleL.rotation.x = 0.4 * e;
      r.ankleR.rotation.x = 0.3 * e;
      return;
    }
    if (s.idle) {
      // Standing on the spot: breathing, weight shifting, looking around.
      const ph = t * 2;
      r.chest.rotation.x = Math.sin(ph) * 0.012;
      b.position.y = Math.sin(ph) * 0.004;
      r.hips.rotation.z = Math.sin(t * 0.6) * 0.03;
      r.chest.rotation.z = -Math.sin(t * 0.6) * 0.025;
      r.head.rotation.y = Math.sin(t * 0.7) * 0.35;
      r.head.rotation.x = Math.sin(t * 0.45) * 0.05;
      this.pose(0.02, -0.04, -0.03, -0.08, 0.06, 0.22, 0.04, 0.26);
      this.armsOut(0.08 + Math.sin(ph) * 0.01, 0.08 + Math.sin(ph) * 0.01);
      r.ankleL.rotation.x = -0.02;
      r.ankleR.rotation.x = 0.06;
      return;
    }
    const ph = t * 9 * speedFactor;
    b.rotation.z = -s.lean * 0.18;
    if (s.flying) {
      // Gliding: body near horizontal, arms spread like the wings, legs trailing.
      b.rotation.x = -0.55;
      b.position.y = Math.sin(t * 3) * 0.06;
      this.pose(-0.25 + Math.sin(t * 4) * 0.08, -0.35, -0.15 - Math.sin(t * 4) * 0.08, -0.5, 0.2, 0.15, 0.2, 0.15);
      this.armsOut(1.25, 1.25);
      r.head.rotation.x = -0.4;
      r.ankleL.rotation.x = -0.6;
      r.ankleR.rotation.x = -0.6;
      const flap = Math.sin(t * 9) * 0.35;
      this.wingPivots[0].rotation.z = 0.15 + flap;
      this.wingPivots[1].rotation.z = -0.15 - flap;
      return;
    }
    if (s.carpet) {
      // Surfer stance on the carpet: one knee down, arms out for balance; the cloth ripples.
      b.position.y = -0.3 + Math.sin(t * 2.4) * 0.03;
      r.chest.rotation.x = -0.25;
      r.head.rotation.x = 0.2;
      this.pose(1.35, -2.0, 0.15, -1.75, 0.45, 0.6, 0.3, 0.7);
      this.armsOut(0.65 + Math.sin(t * 2) * 0.05, 0.75 - Math.sin(t * 2) * 0.05);
      r.ankleL.rotation.x = 0.5;
      r.ankleR.rotation.x = -0.4;
      this.carpet.rotation.x = Math.sin(t * 3) * 0.04;
      this.carpet.rotation.z = Math.sin(t * 2.2) * 0.05 + s.lean * 0.15;
      this.carpetCloth.scale.y = 1;
      return;
    }
    if (s.rolling) {
      // Slide-tuck under the obstacle: deep crouch, chest to knees, arms wrapped forward.
      const k = Math.sin(Math.min(1, s.rollT) * Math.PI);
      const deep = 0.8 + 0.2 * k;
      b.position.y = -0.45 * deep;
      b.position.z = 0.1;
      b.rotation.x = -0.35 * deep;
      r.chest.rotation.x = -0.55 * deep;
      r.head.rotation.x = 0.45;
      this.pose(2.2 * deep, -2.35 * deep, 2.0 * deep, -2.45 * deep, 1.5, 1.5, 1.4, 1.6);
      this.armsOut(0.12, 0.12);
      r.ankleL.rotation.x = 0.35;
      r.ankleR.rotation.x = 0.35;
      return;
    }
    if (s.jumping) {
      // Hurdle leap: lead knee driven up, trail leg folded back, opposite arm forward.
      b.rotation.x = -0.12;
      r.chest.rotation.x = -0.12;
      this.pose(1.35, -1.25, -0.25, -1.55, -0.7, 0.9, 1.6, 0.55);
      this.armsOut(0.35, 0.2);
      r.ankleL.rotation.x = 0.15;
      r.ankleR.rotation.x = -0.5;
      r.head.rotation.x = 0.1;
      return;
    }
    // Run cycle. Stance: the leg lands almost straight in front and pushes back; swing: the
    // knee folds high behind and drives forward. Opposite arm, chest and pelvis counter-rotate.
    const wobble = s.stumble > 0 ? Math.sin(t * 14) * 0.08 * Math.min(1, s.stumble) : 0;
    const sw = Math.sin(ph);
    b.rotation.x = -0.12 + wobble;
    r.chest.rotation.x = -0.1;
    // Two bounces per stride, highest in the flight phase.
    b.position.y = 0.02 + Math.abs(Math.sin(ph)) * 0.055;
    const thigh = (p: number) => 0.3 + 0.78 * Math.sin(p);
    const knee = (p: number) => -0.22 - 1.65 * Math.pow(Math.max(0, Math.cos(p + 0.85)), 1.6) - 0.2 * Math.max(0, Math.sin(p - 1.57));
    const ankle = (p: number) => 0.25 * Math.sin(p + 0.4) - 0.1;
    const pr = ph + Math.PI;
    this.pose(thigh(ph), knee(ph), thigh(pr), knee(pr), -0.62 * sw + 0.12, 1.45 + 0.25 * sw, 0.62 * sw + 0.12, 1.45 - 0.25 * sw);
    r.ankleL.rotation.x = ankle(ph);
    r.ankleR.rotation.x = ankle(pr);
    this.armsOut(0.1, 0.1);
    r.shoulderL.rotation.y = 0.1;
    r.shoulderR.rotation.y = -0.1;
    r.chest.rotation.y = 0.14 * sw;
    r.hips.rotation.y = -0.1 * sw;
    r.head.rotation.y = -0.12 * sw;
    r.head.rotation.x = 0.1;
    if (s.stumble > 0) r.head.rotation.y = Math.sin(t * 2) > 0.6 ? 0.9 : r.head.rotation.y;
  }
}
