// Bakes a group of small meshes into a few meshes with vertex colours, so a tram
// built from 33 boxes costs 2–3 draw calls instead of 33. Written here instead of
// using three's BufferGeometryUtils so it has no extra import paths on Metro.
import * as THREE from "three";

type AnyMat = THREE.Material & {
  color?: THREE.Color;
  emissive?: THREE.Color;
  emissiveIntensity?: number;
  map?: THREE.Texture | null;
  bumpMap?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  shininess?: number;
  specular?: THREE.Color;
};

/**
 * 3.0.0: a material with `userData.worldUv = [metresU, metresV]` gets UVs from the baked
 * positions (box projection on the dominant normal axis) instead of the mesh's own 0–1 UVs, so
 * a texture keeps its real-world scale whatever the size of the box it lands on: every facade,
 * pavement and road has the same texel density and the patterns line up across pieces.
 */
function worldUvOf(m: AnyMat): [number, number] | null {
  const w = (m.userData as { worldUv?: unknown } | undefined)?.worldUv;
  return Array.isArray(w) && w.length === 2 && w[0] > 0 && w[1] > 0 ? [w[0] as number, w[1] as number] : null;
}

function projectWorldUv(positions: Float32Array, normals: Float32Array, uvs: Float32Array, from: number, to: number, su: number, sv: number) {
  for (let v = from; v < to; v++) {
    const o = v * 3;
    const nx = Math.abs(normals[o]);
    const ny = Math.abs(normals[o + 1]);
    const nz = Math.abs(normals[o + 2]);
    const x = positions[o];
    const y = positions[o + 1];
    const z = positions[o + 2];
    let u: number;
    let w: number;
    if (ny >= nx && ny >= nz) {
      u = x / su;
      w = -z / sv;
    } else if (nx >= nz) {
      u = (normals[o] > 0 ? -z : z) / su;
      w = y / sv;
    } else {
      u = (normals[o + 2] > 0 ? x : -x) / su;
      w = y / sv;
    }
    uvs[v * 2] = u;
    uvs[v * 2 + 1] = w;
  }
}

interface Entry {
  mesh: THREE.Mesh;
  matrix: THREE.Matrix4;
}

interface Bucket {
  key: string;
  template: AnyMat;
  entries: Entry[];
  vertices: number;
  hasUv: boolean;
}

const tmpPos = new THREE.Vector3();
const tmpNrm = new THREE.Vector3();
const tmpColor = new THREE.Color();
const normalMatrix = new THREE.Matrix3();
const relative = new THREE.Matrix4();
const inverseRoot = new THREE.Matrix4();

function materialKey(m: AnyMat): string {
  // Colour is baked into vertices; everything else must match to share a material.
  return [
    m.type,
    m.transparent ? `t${m.opacity}` : "o",
    m.emissive ? `${m.emissive.getHexString()}:${m.emissiveIntensity ?? 1}` : "-",
    m.map ? m.map.uuid : "-",
    m.bumpMap ? m.bumpMap.uuid : "-",
    m.normalMap ? m.normalMap.uuid : "-",
    m.shininess !== undefined ? `s${m.shininess}:${m.specular?.getHexString() ?? ""}` : "-",
    worldUvOf(m)?.join("x") ?? "-",
    (m.userData as { vertexEmissive?: boolean } | undefined)?.vertexEmissive ? "ve" : "-",
    m.side,
    (m as THREE.MeshBasicMaterial).fog === false ? "nf" : "f",
    (m as THREE.MeshLambertMaterial).flatShading ? "flat" : "smooth",
  ].join("|");
}

/** Can this mesh be baked? Instanced meshes and multi-materials stay as they are. */
function mergeable(mesh: THREE.Mesh): boolean {
  if ((mesh as THREE.InstancedMesh).isInstancedMesh) return false;
  if (Array.isArray(mesh.material)) return false;
  const geo = mesh.geometry as THREE.BufferGeometry;
  return !!geo.getAttribute("position") && !!geo.getAttribute("normal");
}

function vertexCount(mesh: THREE.Mesh): number {
  const geo = mesh.geometry as THREE.BufferGeometry;
  const index = geo.getIndex();
  return index ? index.count : geo.getAttribute("position").count;
}

export interface MergedPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

/**
 * Collect every visible, bakeable mesh under `root` (in root space) into one
 * geometry per material kind. Meshes that cannot be baked are returned in `kept`.
 * `materialCache` lets many merges share the same vertex-coloured materials.
 */
export function bakeGroup(
  root: THREE.Object3D,
  materialCache: Map<string, THREE.Material>,
  filter: (mesh: THREE.Mesh) => boolean = () => true,
): { parts: MergedPart[]; kept: THREE.Mesh[] } {
  root.updateMatrixWorld(true);
  inverseRoot.copy(root.matrixWorld).invert();
  const buckets = new Map<string, Bucket>();
  const kept: THREE.Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!isVisibleUpTo(mesh, root)) return;
    if (!mergeable(mesh) || !filter(mesh)) {
      kept.push(mesh);
      return;
    }
    const mat = mesh.material as AnyMat;
    const key = materialKey(mat);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { key, template: mat, entries: [], vertices: 0, hasUv: true };
      buckets.set(key, bucket);
    }
    bucket.entries.push({ mesh, matrix: new THREE.Matrix4().multiplyMatrices(inverseRoot, mesh.matrixWorld) });
    bucket.vertices += vertexCount(mesh);
    if (!(mesh.geometry as THREE.BufferGeometry).getAttribute("uv")) bucket.hasUv = false;
  });
  const parts: MergedPart[] = [];
  for (const b of buckets.values()) {
    const n = b.vertices;
    const positions = new Float32Array(n * 3);
    const normals = new Float32Array(n * 3);
    const colors = new Float32Array(n * 3);
    const uvs = b.hasUv || b.template.map || worldUvOf(b.template) ? new Float32Array(n * 2) : null;
    let v = 0;
    for (const { mesh, matrix } of b.entries) {
      const geo = mesh.geometry as THREE.BufferGeometry;
      const pos = geo.getAttribute("position");
      const nrm = geo.getAttribute("normal");
      const uv = geo.getAttribute("uv");
      const index = geo.getIndex();
      const mc = (mesh.material as AnyMat).color;
      if (mc) tmpColor.copy(mc);
      else tmpColor.setRGB(1, 1, 1);
      normalMatrix.getNormalMatrix(matrix);
      const count = index ? index.count : pos.count;
      // 2.1.1: plain float attributes take a direct path (same arithmetic as Vector3.applyMatrix4,
      // applyMatrix3 and normalize, so the result is identical); a chunk rebake was ~10k vertices of
      // method calls and showed as a hitch every 30 m. Anything unusual uses the general path below.
      if (plain(pos, 3) && plain(nrm, 3) && (!uv || plain(uv, 2)) && (!index || !(index as AttrFlags).isInterleavedBufferAttribute)) {
        v = bakeFast(pos.array as ArrayLike<number>, nrm.array as ArrayLike<number>, uv ? (uv.array as ArrayLike<number>) : null, index ? (index.array as ArrayLike<number>) : null,
          count, matrix.elements, normalMatrix.elements, tmpColor, positions, normals, colors, uvs, v);
        continue;
      }
      for (let k = 0; k < count; k++, v++) {
        const i = index ? index.getX(k) : k;
        tmpPos.fromBufferAttribute(pos, i).applyMatrix4(matrix);
        tmpNrm.fromBufferAttribute(nrm, i).applyMatrix3(normalMatrix).normalize();
        positions[v * 3] = tmpPos.x;
        positions[v * 3 + 1] = tmpPos.y;
        positions[v * 3 + 2] = tmpPos.z;
        normals[v * 3] = tmpNrm.x;
        normals[v * 3 + 1] = tmpNrm.y;
        normals[v * 3 + 2] = tmpNrm.z;
        colors[v * 3] = tmpColor.r;
        colors[v * 3 + 1] = tmpColor.g;
        colors[v * 3 + 2] = tmpColor.b;
        if (uvs) {
          uvs[v * 2] = uv ? uv.getX(i) : 0;
          uvs[v * 2 + 1] = uv ? uv.getY(i) : 0;
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const wuv = worldUvOf(b.template);
    if (wuv && uvs) projectWorldUv(positions, normals, uvs, 0, n, wuv[0], wuv[1]);
    if (uvs) geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    setBounds(geometry, positions);
    const cachedMaterial = materialCache.get(b.key);
    const material: THREE.Material = cachedMaterial ?? b.template.clone();
    if (!cachedMaterial) {
      (material as AnyMat).color?.set(0xffffff);
      (material as THREE.MeshLambertMaterial).vertexColors = true;
      if ((b.template.userData as { vertexEmissive?: boolean } | undefined)?.vertexEmissive) applyVertexEmissive(material);
      materialCache.set(b.key, material);
    }
    parts.push({ geometry, material });
  }
  return { parts, kept };
}

type AttrFlags = { isInterleavedBufferAttribute?: boolean; normalized?: boolean; itemSize?: number; array?: unknown };

/**
 * Same result as computeBoundingSphere() + computeBoundingBox() on a geometry whose only attribute that
 * matters is `positions` (no morph targets), in two plain loops instead of three passes of Vector3 calls.
 */
function setBounds(geometry: THREE.BufferGeometry, p: Float32Array) {
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, z);
  }
  const box = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
  const center = new THREE.Vector3();
  box.getCenter(center);
  const cx = center.x, cy = center.y, cz = center.z;
  let maxRadiusSq = 0;
  for (let i = 0; i < p.length; i += 3) {
    const dx = cx - p[i], dy = cy - p[i + 1], dz = cz - p[i + 2];
    maxRadiusSq = Math.max(maxRadiusSq, dx * dx + dy * dy + dz * dz);
  }
  geometry.boundingSphere = new THREE.Sphere(center, Math.sqrt(maxRadiusSq));
  geometry.boundingBox = box;
}

/** A plain, non-interleaved, non-normalised float attribute with the expected item size. */
function plain(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, itemSize: number): boolean {
  const a = attr as unknown as AttrFlags;
  return !a.isInterleavedBufferAttribute && !a.normalized && a.itemSize === itemSize && a.array instanceof Float32Array;
}

/** Writes `count` vertices from typed arrays into the merged arrays starting at `v`; returns the next free vertex. */
function bakeFast(
  pos: ArrayLike<number>, nrm: ArrayLike<number>, uv: ArrayLike<number> | null, index: ArrayLike<number> | null, count: number,
  me: ArrayLike<number>, ne: ArrayLike<number>, color: THREE.Color,
  positions: Float32Array, normals: Float32Array, colors: Float32Array, uvs: Float32Array | null, v: number,
): number {
  const e0 = me[0], e1 = me[1], e2 = me[2], e3 = me[3], e4 = me[4], e5 = me[5], e6 = me[6], e7 = me[7];
  const e8 = me[8], e9 = me[9], e10 = me[10], e11 = me[11], e12 = me[12], e13 = me[13], e14 = me[14], e15 = me[15];
  const n0 = ne[0], n1 = ne[1], n2 = ne[2], n3 = ne[3], n4 = ne[4], n5 = ne[5], n6 = ne[6], n7 = ne[7], n8 = ne[8];
  const cr = color.r, cg = color.g, cb = color.b;
  for (let k = 0; k < count; k++, v++) {
    const i = index ? index[k] : k;
    const i3 = i * 3;
    // Vector3.applyMatrix4
    const x = pos[i3], y = pos[i3 + 1], z = pos[i3 + 2];
    const w = 1 / (e3 * x + e7 * y + e11 * z + e15);
    const o3 = v * 3;
    positions[o3] = (e0 * x + e4 * y + e8 * z + e12) * w;
    positions[o3 + 1] = (e1 * x + e5 * y + e9 * z + e13) * w;
    positions[o3 + 2] = (e2 * x + e6 * y + e10 * z + e14) * w;
    // Vector3.applyMatrix3, then normalize (divide by the length, or by 1 for a zero vector)
    const a = nrm[i3], b = nrm[i3 + 1], c = nrm[i3 + 2];
    let nx = n0 * a + n3 * b + n6 * c;
    let ny = n1 * a + n4 * b + n7 * c;
    let nz = n2 * a + n5 * b + n8 * c;
    const inv = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    nx *= inv;
    ny *= inv;
    nz *= inv;
    normals[o3] = nx;
    normals[o3 + 1] = ny;
    normals[o3 + 2] = nz;
    colors[o3] = cr;
    colors[o3 + 1] = cg;
    colors[o3 + 2] = cb;
    if (uvs) {
      uvs[v * 2] = uv ? uv[i * 2] : 0;
      uvs[v * 2 + 1] = uv ? uv[i * 2 + 1] : 0;
    }
  }
  return v;
}

function isVisibleUpTo(o: THREE.Object3D, root: THREE.Object3D): boolean {
  let p: THREE.Object3D | null = o;
  while (p && p !== root) {
    if (!p.visible) return false;
    p = p.parent;
  }
  return true;
}

/** Build a ready group from a prototype: baked parts plus clones of the meshes that could not be baked. */
export function mergedGroup(proto: THREE.Object3D, materialCache: Map<string, THREE.Material>, shadows: { cast: boolean; receive: boolean }): THREE.Group {
  const { parts, kept } = bakeGroup(proto, materialCache);
  const g = new THREE.Group();
  for (const p of parts) {
    const m = new THREE.Mesh(p.geometry, p.material);
    m.castShadow = shadows.cast;
    m.receiveShadow = shadows.receive;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    g.add(m);
  }
  proto.updateMatrixWorld(true);
  inverseRoot.copy(proto.matrixWorld).invert();
  for (const k of kept) {
    const c = new THREE.Mesh(k.geometry, k.material);
    relative.multiplyMatrices(inverseRoot, k.matrixWorld);
    relative.decompose(c.position, c.quaternion, c.scale);
    c.castShadow = shadows.cast;
    c.receiveShadow = shadows.receive;
    g.add(c);
  }
  return g;
}

/** Clone a merged group cheaply: geometry and materials are shared. */
export function cloneShared(src: THREE.Group): THREE.Group {
  const g = new THREE.Group();
  for (const child of src.children) {
    const m = child as THREE.Mesh;
    const c = new THREE.Mesh(m.geometry, m.material);
    c.position.copy(m.position);
    c.quaternion.copy(m.quaternion);
    c.scale.copy(m.scale);
    c.castShadow = m.castShadow;
    c.receiveShadow = m.receiveShadow;
    c.matrixAutoUpdate = m.matrixAutoUpdate;
    if (!m.matrixAutoUpdate) c.updateMatrix();
    g.add(c);
  }
  return g;
}

/** Glow in the baked vertex colour: lamps, lights and screens of one model share a single material. */
export function applyVertexEmissive(material: THREE.Material) {
  material.userData.vertexEmissive = true;
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "vec3 totalEmissiveRadiance = emissive;",
      "vec3 totalEmissiveRadiance = emissive * vColor.rgb;",
    );
  };
  material.customProgramCacheKey = () => "vertexEmissive";
}
