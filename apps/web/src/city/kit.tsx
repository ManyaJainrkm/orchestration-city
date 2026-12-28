/**
 * The building kit the plaza and the concert halls share: one of each basic shape, the
 * materials the pixel pass understands, and the Batch that collects parts so every (shape,
 * colour) pair is drawn once as an instanced mesh, which is what makes the phone frame rate
 * possible.
 */
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  Euler,
  IcosahedronGeometry,
  type InstancedMesh,
  type Material,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  NoBlending,
  Quaternion,
  RGBAFormat,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";
import type { Activity } from "./characters.ts";
import { type Scene, shadowMaterial, type Stroll } from "./Crowd.tsx";
import type { Solid } from "./layout.ts";
import { type Board, nameBoard } from "./lettering.ts";
import { clock, FOLIAGE_FRAGMENT, FOLIAGE_VERTEX } from "./motion.ts";
import { PALETTE, type PaletteName, type SWATCHES } from "./palette.ts";
import { season } from "./season.ts";

export type V3 = [number, number, number];
export type XZ = readonly [number, number];

/** A straight route and how it is travelled: metres a second, start fraction, colour. */
export interface Route {
  from: XZ;
  to: XZ;
  speed: number;
  start: number;
  colour: number;
}

// Shared geometry: one of each, scaled per part.
export const BOX = new BoxGeometry(1, 1, 1);
export const CYL = new CylinderGeometry(0.5, 0.5, 1, 12);
/** A mansard roof: a square frustum with its sides along the axes, 1 by 1 at the base. */
export const ROOF = new CylinderGeometry(0.5, Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4);
export const DOME = new SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
export const BLOB = new IcosahedronGeometry(1, 0);
/** A rounder clump of leaves: many small facets read as foliage once pixelated. */
export const CLUMP = new IcosahedronGeometry(1, 1);
/**
 * Lumpy clusters of leaves for the tree crowns: rounded, with their surface pushed in and
 * out, so no two clusters read as the same ball. Three shapes, picked per cluster.
 */
export const CLUSTERS = [1, 2, 3].map((seed) => {
  const g = new IcosahedronGeometry(1, 1);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const v = new Vector3(p.getX(i), p.getY(i), p.getZ(i));
    const k = 0.82 + 0.3 * Math.abs(Math.sin(v.x * 3.1 * seed + v.y * 2.3 + v.z * 1.7 * seed));
    v.multiplyScalar(k);
    p.setXYZ(i, v.x, v.y * 0.85, v.z);
  }
  g.computeVertexNormals();
  return g;
});
/** The same, finer and with smooth shading, for bushes seen from close by. */
const bush = (seed: number, detail: number) => {
  const g = new IcosahedronGeometry(1, detail);
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  for (let i = 0; i < p.count; i++) {
    const v = new Vector3(p.getX(i), p.getY(i), p.getZ(i)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
    const lump =
      Math.sin(v.x * 9 + seed * 2) * Math.sin(v.y * 11 + seed) * Math.sin(v.z * 10 - seed);
    v.multiplyScalar(0.95 + 0.17 * lump);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
};
export const BUSHES = [1, 2, 3].map((seed) => bush(seed, 3));
/** Sprigs for the hundreds of flower boxes: a quarter of a bush's facets. */
export const SPRIGS = [1, 2, 3].map((seed) => bush(seed, 1));
/** A small round glass shade. */
export const BALL_GLOW = new SphereGeometry(0.5, 8, 6);
/** A limb: a six-sided piece, narrower at its top end. */
export const LIMB = new CylinderGeometry(0.36, 0.5, 1, 6);
/** A fountain drop and a blossom petal, both tiny. */
export const DROP = new BoxGeometry(0.08, 0.08, 0.08);
export const PETAL = new BoxGeometry(0.22, 0.02, 0.16);
/** A flat round disc facing +z: the top of an arched window or door. */
export const DISC = new CylinderGeometry(0.5, 0.5, 1, 10).rotateX(Math.PI / 2);
// Eight-sided pieces for the bandstand, a flat side to the front.
export const OCTA = new CylinderGeometry(0.5, 0.5, 1, 8).rotateY(Math.PI / 8);
export const SKIRT = new CylinderGeometry(0.3, 0.5, 1, 8).rotateY(Math.PI / 8);
export const SPIRE = new CylinderGeometry(0.02, 0.5, 1, 8).rotateY(Math.PI / 8);
/** Half a tube, for the arch under the bridge. */
export const ARCH = new CylinderGeometry(1, 1, 1, 10, 1, true, 0, Math.PI);

/** A tapering four-sided section, for the tower: 0.5 across at the base, half that on top. */
export const TAPER = new CylinderGeometry(0.25, 0.5, 1, 4, 1).rotateY(Math.PI / 4);
// The alpha channel tells PixelPass what blooms: lit surfaces write zero, glowing ones their
// bloom strength. With NoBlending, three writes the material's opacity as alpha (an opaque
// material would write one) and draws it exactly as an opaque one otherwise.
export const alpha = (bloom: number) => ({ blending: NoBlending, opacity: bloom });
// Lit surfaces take the sunset light; glowing ones ignore it.
export const lit = (c: PaletteName) =>
  new MeshLambertMaterial({ color: PALETTE[c], flatShading: true, ...alpha(0) });
// Lamplight and the low sun reach under the crowns, so their shade stays warm, not black.
export const leaves = (c: PaletteName) =>
  new MeshLambertMaterial({
    color: PALETTE[c],
    emissive: PALETTE[c],
    emissiveIntensity: 0.22,
    ...alpha(0),
  });
// Glowing surfaces shine through the haze, so fog leaves them alone.
export const glow = (c: PaletteName, bloom = 0) =>
  new MeshBasicMaterial({ color: PALETTE[c], fog: false, ...alpha(bloom) });
/** A crown's material: five palette bands, a warm rim toward the sunset, and an accent. */
export const foliage = (
  ramp: readonly string[],
  rim: string,
  accent: string,
  rate: number,
  cell = 0.24,
) =>
  new ShaderMaterial({
    vertexShader: FOLIAGE_VERTEX,
    fragmentShader: FOLIAGE_FRAGMENT,
    blending: NoBlending,
    uniforms: {
      uTime: clock,
      uRamp: { value: ramp.map((c) => new Color(c)) },
      uRim: { value: new Color(rim) },
      uAccent: { value: new Color(accent) },
      uAccentRate: { value: rate },
      uCell: { value: cell },
      uKey: { value: new Vector3(-30, 40, 60).normalize() },
      uSun: { value: new Vector3(-0.2, 0.3, -0.97).normalize() },
      uSnow: season.snow,
      uWhite: { value: new Color("#f5e9ec") },
      uLilac: { value: new Color("#d2b0d4") },
    },
  });
/** Materials for any palette colour, made once each: lit, and glowing with a bloom. */
export type Swatch = (typeof SWATCHES)[number];
const litCache = new Map<string, Material>();
export const hex = (c: Swatch, bloom?: number): Material => {
  const key = `${c}:${String(bloom ?? "lit")}`;
  let m = litCache.get(key);
  if (!m) {
    m =
      bloom === undefined
        ? new MeshLambertMaterial({ color: c, flatShading: true, ...alpha(0) })
        : new MeshBasicMaterial({ color: c, fog: false, ...alpha(bloom) });
    litCache.set(key, m);
  }
  return m;
};
/** Collects part transforms, grouped by shape and material. */
/**
 * Something in the street that can be knocked over (diva/havoc.ts): where it stands, half its
 * width and how tall it is, in metres.
 */
export interface Thing {
  kind: "tree" | "lamp" | "column" | "kiosk" | "stall" | "bench" | "small";
  x: number;
  z: number;
  r: number;
  h: number;
}

/** A thing and the parts it is built of, so that they can be moved together. */
export interface BuiltThing extends Thing {
  /** Each part: the list its matrix is in, and which one. Flat ones are light and shadow. */
  parts: { list: Matrix4[]; index: number; flat: boolean }[];
}

/** Everything in the streets that can be knocked over; Plaza fills it once built. */
export const things: BuiltThing[] = [];

/** The mesh that draws each list of matrices, for whatever has to move a part of it. */
export const drawnBy = new WeakMap<readonly Matrix4[], InstancedMesh>();

export class Batch {
  readonly parts = new Map<BufferGeometry, Map<Material, Matrix4[]>>();
  /** Where each blossom tree's canopy is, in the world: its petals fall from there. */
  readonly blossoms: V3[] = [];
  /** Routes for the people walking: from x, z to x, z, and a trip. */
  readonly walkers: Route[] = [];
  /** Passers-by placed on purpose (the couple, the cyclist), and people doing things in one place. */
  readonly strolls: Stroll[] = [];
  readonly scenes: Scene[] = [];
  /** Painted signs over shop fronts: text, colours, where in the world and which way they face. */
  readonly signs: {
    text: string;
    ink: PaletteName;
    ground: PaletteName;
    at: V3;
    rotY: number;
    scale: number;
  }[] = [];

  /** A sign at a point in the current local frame, facing local +z. */
  sign(text: string, ink: PaletteName, ground: PaletteName, at: V3, scale = 1) {
    const p = new Vector3(...at).applyMatrix4(this.base);
    const q = new Vector3(0, 0, 1).transformDirection(this.base);
    this.signs.push({ text, ink, ground, at: [p.x, p.y, p.z], rotY: Math.atan2(q.x, q.z), scale });
  }
  private base = new Matrix4();

  /** Someone doing something at a point in the current local frame, facing local `rotY`. */
  person(who: string, at: V3, rotY: number, offset = 0, activity?: Activity) {
    const p = new Vector3(...at).applyMatrix4(this.base);
    const q = new Vector3(Math.sin(rotY), 0, Math.cos(rotY)).transformDirection(this.base);
    const heading = Math.atan2(q.x, q.z);
    this.scenes.push({
      who,
      at: [p.x, p.y, p.z],
      heading,
      offset,
      ...(activity ? { activity } : {}),
    });
    this.posts.push({ x: p.x, z: p.z, rotY: 0, w: 0.6, d: 0.6, h: 1.8 });
  }

  /**
   * A long shadow cast away from the low sun (toward +z), from a point in the current local
   * frame: `width` across and `length` long, in metres.
   */
  shadow(at: V3, width: number, length: number) {
    const p = new Vector3(...at).applyMatrix4(this.base);
    const saved = this.base;
    this.base = new Matrix4();
    this.part(
      CYL,
      shadowMaterial,
      [p.x + 0.08 * length, 0.03, p.z + length * 0.45],
      [width, 0.01, length],
      [0, 0.2, 0],
    );
    this.base = saved;
  }

  /** Records a point given in the current local frame, in world coordinates. */
  mark(at: V3) {
    const p = new Vector3(...at).applyMatrix4(this.base);
    this.blossoms.push([p.x, p.y, p.z]);
  }

  /** Things a visitor cannot walk through, beyond the buildings: trunks, lamp posts. */
  readonly posts: Solid[] = [];

  /** Records a post at a point in the current local frame, `width` across and `h` tall. */
  post(at: V3, width: number, h: number) {
    const p = new Vector3(...at).applyMatrix4(this.base);
    this.posts.push({ x: p.x, z: p.z, rotY: 0, w: width, d: width, h });
  }

  /** Everything that can be knocked over, whole. */
  readonly things: BuiltThing[] = [];
  private making: BuiltThing | null = null;

  /**
   * Parts added inside `fn` are one thing that can be knocked over, standing at a point of the
   * current local frame. A thing inside another belongs to the outer one.
   */
  thing(kind: Thing["kind"], at: V3, r: number, h: number, fn: () => void) {
    if (this.making) return fn();
    const p = new Vector3(...at).applyMatrix4(this.base);
    this.making = { kind, x: p.x, z: p.z, r, h, parts: [] };
    fn();
    this.things.push(this.making);
    this.making = null;
  }

  /** Parts added inside `fn` are placed relative to `at` and turned by `rotY`. */
  within(at: V3, rotY: number, fn: () => void) {
    const saved = this.base;
    this.base = saved.clone().multiply(transform(at, [0, rotY, 0], [1, 1, 1]));
    fn();
    this.base = saved;
  }

  part(geo: BufferGeometry, mat: Material, at: V3, size: V3, rot: V3 = [0, 0, 0]) {
    const byMat = this.parts.get(geo) ?? new Map<Material, Matrix4[]>();
    this.parts.set(geo, byMat);
    const list = byMat.get(mat) ?? [];
    byMat.set(mat, list);
    const flat = size[1] <= 0.02 && at[1] < 0.1;
    this.making?.parts.push({ list, index: list.length, flat });
    list.push(this.base.clone().multiply(transform(at, rot, size)));
  }
}

export function transform(at: V3, rot: V3, size: V3): Matrix4 {
  return new Matrix4().compose(
    new Vector3(...at),
    new Quaternion().setFromEuler(new Euler(...rot)),
    new Vector3(...size),
  );
}

/** What a batch holds, each shape with each of its materials, for <Instances>. */
export const listed = (b: Batch): [BufferGeometry, Material, Matrix4[]][] =>
  [...b.parts].flatMap(([geo, byMat]) =>
    [...byMat].map(([mat, matrices]): [BufferGeometry, Material, Matrix4[]] => [
      geo,
      mat,
      matrices,
    ]),
  );

export function Instances({
  geo,
  mat,
  matrices,
}: {
  geo: BufferGeometry;
  mat: Material;
  matrices: Matrix4[];
}) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    drawnBy.set(matrices, mesh);
  }, [matrices]);
  return <instancedMesh ref={ref} args={[geo, mat, matrices.length]} />;
}

export const boardTexture = (text: string, ink: PaletteName, ground: PaletteName) =>
  textureOf(nameBoard(text, ink, ground));

/** A board's pixels as a texture, sharp from close by. */
export function textureOf(art: Board) {
  const rows = new Uint8Array(art.data.length);
  const stride = art.width * 4;
  for (let y = 0; y < art.height; y++)
    rows.set(art.data.subarray(y * stride, (y + 1) * stride), (art.height - 1 - y) * stride);
  const map = new DataTexture(rows, art.width, art.height, RGBAFormat);
  map.magFilter = NearestFilter;
  map.minFilter = NearestFilter;
  map.colorSpace = SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}

export function Clock({ still }: { still: boolean }) {
  useFrame((state) => {
    clock.value = still ? 0 : state.clock.elapsedTime;
  });
  return null;
}
