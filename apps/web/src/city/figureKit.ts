/**
 * The kit every rounded figure is built from (the visitor in visitorFigure.ts, everyone
 * else in people.ts): smooth solids with their colour in their vertices. Ellipsoids,
 * tapered limbs, garments turned on a lathe, rings, rounded boxes and curved locks of hair.
 * Never a plain box.
 *
 * `atDetail` builds at a lower level of detail: the same shapes with fewer faces, for
 * people further from the camera.
 *
 * Pure: builds geometry only, tested without a browser.
 */
import {
  type BufferGeometry,
  CatmullRomCurve3,
  Color,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Matrix4,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { Bone } from "./characters.ts";

export type V3 = [number, number, number];

/** How finely shapes are made: 1 for the visitor, less for people further away. */
let detail = 1;
const n = (full: number, least: number) => Math.max(least, Math.round(full * detail));
/** How many segments a shape gets at the level of detail being built. */
export const segments = n;

/** Builds with fewer faces per shape (0 to 1), then goes back to full detail. */
export function atDetail<T>(level: number, build: () => T): T {
  const before = detail;
  detail = level;
  try {
    return build();
  } finally {
    detail = before;
  }
}

export const v = (p: V3) => new Vector3(p[0], p[1], p[2]);

/** Gives a geometry one colour in its vertices, indexed, with only what merging needs. */
export function paint(shape: BufferGeometry, hex: string): BufferGeometry {
  shape.deleteAttribute("uv");
  const g = shape.index ? shape : mergeVertices(shape);
  const c = new Color(hex);
  const count = g.getAttribute("position").count;
  const rgb = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) rgb.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new Float32BufferAttribute(rgb, 3));
  return g;
}

/** Moves a part into place: scale, then turn (x, y, z in radians), then move. */
export function place(g: BufferGeometry, at: V3, scale: V3 = [1, 1, 1], rot: V3 = [0, 0, 0]) {
  const q = new Quaternion().setFromEuler(new Euler(rot[0], rot[1], rot[2]));
  return g.applyMatrix4(new Matrix4().compose(v(at), q, v(scale)));
}

/** A smooth ellipsoid. */
export function blob(at: V3, radii: V3, hex: string, rot?: V3, full = 18): BufferGeometry {
  const w = n(full, 6);
  return paint(
    place(new SphereGeometry(1, w, Math.max(4, Math.round(w * 0.7))), at, radii, rot),
    hex,
  );
}

/** A limb from `a` to `b`, rounded at both ends, `ra` thick at a and `rb` at b. */
export function limb(a: V3, b: V3, ra: number, rb: number, hex: string): BufferGeometry {
  const len = v(b).sub(v(a)).length();
  const cap = n(5, 2);
  const profile: Vector2[] = [];
  for (let i = 0; i <= cap; i++) {
    const t = -Math.PI / 2 + (i / cap) * (Math.PI / 2);
    profile.push(new Vector2(ra * Math.cos(t), ra * Math.sin(t)));
  }
  for (let i = 0; i <= cap; i++) {
    const t = (i / cap) * (Math.PI / 2);
    profile.push(new Vector2(rb * Math.cos(t) + 1e-4, len + rb * Math.sin(t)));
  }
  const g = new LatheGeometry(profile, n(14, 6));
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), v(b).sub(v(a)).normalize());
  g.applyMatrix4(new Matrix4().compose(v(a), q, new Vector3(1, 1, 1)));
  return paint(g, hex);
}

/** A garment turned round the bone's upright axis from a profile of [radius, height]. */
export function lathe(profile: [number, number][], hex: string, depth: number, at: V3 = [0, 0, 0]) {
  const g = new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    n(22, 8),
  );
  return paint(place(g, at, [1, 1, depth]), hex);
}

/** A ring, lying flat round the bone. */
export function ring(at: V3, radius: number, tube: number, hex: string, depth = 1, rot?: V3) {
  const g = new TorusGeometry(radius, tube, n(8, 4), n(22, 8)).rotateX(Math.PI / 2);
  return paint(place(g, at, [1, 1, depth], rot), hex);
}

/** A rounded box: a bag, a book, a tray. */
export function pack(at: V3, size: V3, radius: number, hex: string, rot?: V3) {
  return paint(
    place(new RoundedBoxGeometry(size[0], size[1], size[2], n(3, 1), radius), at, [1, 1, 1], rot),
    hex,
  );
}

/** A curved lock of hair (or a strap): a tube along points, `r0` thick at the root to `r1` at the tip. */
export function lock(points: V3[], r0: number, r1: number, hex: string): BufferGeometry {
  const curve = new CatmullRomCurve3(points.map(v));
  const segs = n(18, 5);
  const sides = n(9, 4);
  const g = new TubeGeometry(curve, segs, 1, sides, false);
  const pos = g.getAttribute("position");
  const centre = new Vector3();
  const p = new Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    // Full near the root, rounding off to the tip.
    const r = r1 + (r0 - r1) * Math.sqrt(1 - t * t * t);
    curve.getPointAt(t, centre);
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j;
      p.fromBufferAttribute(pos, k).sub(centre).multiplyScalar(r).add(centre);
      pos.setXYZ(k, p.x, p.y, p.z);
    }
  }
  return paint(g, hex);
}

/** A figure's part on one bone, all its shapes merged into one geometry. */
export interface FigurePart {
  bone: Bone;
  geometry: BufferGeometry;
}

/** Merges each bone's shapes; bones with nothing on them are left out. */
export function merged(byBone: [Bone, BufferGeometry[]][]): FigurePart[] {
  return byBone
    .filter(([, parts]) => parts.length > 0)
    .map(([bone, parts]) => {
      const geometry = mergeGeometries(parts);
      if (!geometry) throw new Error(`could not merge the ${bone}`);
      for (const g of parts) g.dispose();
      return { bone, geometry };
    });
}

/**
 * A leaf: a pointed blade `length` long and `width` wide, round at the base and sharp at the
 * tip, a little thick with soft edges, cupped along its middle. It lies in the x-z plane
 * from its base at the origin toward +z; `place` it after.
 */
export function leaf(length: number, width: number, hex: string): BufferGeometry {
  const w = width / 2;
  const outline = new Shape();
  outline.moveTo(0, 0);
  outline.bezierCurveTo(w * 1.3, length * 0.15, w * 1.1, length * 0.7, 0, length);
  outline.bezierCurveTo(-w * 1.1, length * 0.7, -w * 1.3, length * 0.15, 0, 0);
  const g = new ExtrudeGeometry(outline, {
    depth: width * 0.06,
    bevelEnabled: true,
    bevelThickness: width * 0.05,
    bevelSize: width * 0.04,
    bevelSegments: n(2, 1),
    curveSegments: n(12, 5),
  });
  // Lay it flat (the outline's y becomes +z), then cup it: the sides rise a little.
  g.rotateX(Math.PI / 2);
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    pos.setY(i, pos.getY(i) + ((x * x) / (w * w)) * width * 0.18);
  }
  g.computeVertexNormals();
  return paint(g, hex);
}
