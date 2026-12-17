// 3.0.0: rounded ("toy") boxes, the look of the app icon. A box of the real size (not a unit box
// scaled afterwards, which would stretch the corners) whose edges and corners are rounded with
// radius `r`: every face is a grid whose outer rows follow a quarter circle, and each vertex is
// pushed onto the rounded surface with that surface's normal, so Lambert shading is smooth.
// Geometries are cached by size; merge.ts bakes them like any other mesh.
import * as THREE from "three";

const cache = new Map<string, THREE.BufferGeometry>();

/** Tangent coordinates of one face axis: `steps` points over the rounded edge, then the flat part. */
function axisSamples(half: number, r: number, steps: number): number[] {
  const inner = half - r;
  const out: number[] = [];
  for (let k = 0; k <= steps; k++) out.push(-inner - r * Math.cos((Math.PI / 2) * (k / steps)));
  for (let k = steps; k >= 0; k--) out.push(inner + r * Math.cos((Math.PI / 2) * (k / steps)));
  return out;
}

/**
 * Rounded box centred on the origin. `r` is clamped to 45 % of the smallest half size;
 * `steps` is the number of segments per rounded edge (1 = soft chamfer, 2-3 = round).
 */
export function roundedBox(w: number, h: number, d: number, r: number, steps = 2): THREE.BufferGeometry {
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const rr = Math.max(0.001, Math.min(r, hw * 0.9, hh * 0.9, hd * 0.9));
  const key = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}|${rr.toFixed(3)}|${steps}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const half = [hw, hh, hd];
  const inner = [hw - rr, hh - rr, hd - rr];
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const n = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();

  // Each face: normal axis, sign, and the two tangent axes.
  const faces: [number, number, number, number][] = [
    [0, 1, 2, 1], [0, -1, 2, 1], [1, 1, 0, 2], [1, -1, 0, 2], [2, 1, 0, 1], [2, -1, 0, 1],
  ];
  for (const [axis, sign, ua, va] of faces) {
    const us = axisSamples(half[ua], rr, steps);
    const vs = axisSamples(half[va], rr, steps);
    const base = positions.length / 3;
    for (let j = 0; j < vs.length; j++) {
      for (let i = 0; i < us.length; i++) {
        const c = [0, 0, 0];
        c[axis] = sign * half[axis];
        c[ua] = us[i];
        c[va] = vs[j];
        p.set(c[0], c[1], c[2]);
        q.set(
          Math.max(-inner[0], Math.min(inner[0], p.x)),
          Math.max(-inner[1], Math.min(inner[1], p.y)),
          Math.max(-inner[2], Math.min(inner[2], p.z)),
        );
        n.subVectors(p, q);
        if (n.lengthSq() < 1e-12) {
          n.set(0, 0, 0);
          n.setComponent(axis, sign);
        } else n.normalize();
        p.copy(q).addScaledVector(n, rr);
        positions.push(p.x, p.y, p.z);
        normals.push(n.x, n.y, n.z);
        uvs.push(i / (us.length - 1), j / (vs.length - 1));
      }
    }
    const row = us.length;
    for (let j = 0; j < vs.length - 1; j++) {
      for (let i = 0; i < row - 1; i++) {
        const i0 = base + j * row + i;
        const i1 = i0 + 1;
        const i2 = i0 + row;
        const i3 = i2 + 1;
        // Wind every triangle so it faces outward (cross product along the face normal).
        a.fromArray(positions, i1 * 3).sub(p.fromArray(positions, i0 * 3));
        b.fromArray(positions, i2 * 3).sub(p.fromArray(positions, i0 * 3));
        const outward = a.cross(b).getComponent(axis) * sign >= 0;
        if (outward) indices.push(i0, i1, i2, i1, i3, i2);
        else indices.push(i0, i2, i1, i1, i2, i3);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  cache.set(key, geo);
  return geo;
}
