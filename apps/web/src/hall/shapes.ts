/**
 * The hall's own shapes, in metres: arches and the walls they open in, velvet drapes and
 * swags, curved balcony fronts, theatre seats. Built once and placed by Auditorium.tsx.
 * Pure geometry, no materials.
 */
import {
  type BufferGeometry,
  BufferGeometry as Geometry,
  CatmullRomCurve3,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Path,
  Shape,
  TubeGeometry,
  Vector3,
} from "three";

/** An opening with straight sides and a round (elliptical) top. */
export interface Arch {
  x: number;
  /** Half its width. */
  half: number;
  /** Its foot, where the curve starts, and the curve's rise. */
  y0: number;
  spring: number;
  rise: number;
}

export const archTop = (a: Arch) => a.spring + a.rise;

/** The height of the arch over a point across it, or its foot outside it. */
export function archAt(a: Arch, x: number): number {
  const u = (x - a.x) / a.half;
  return Math.abs(u) >= 1 ? a.spring : a.spring + a.rise * Math.sqrt(1 - u * u);
}

function trace<P extends Path>(p: P, a: Arch): P {
  p.moveTo(a.x - a.half, a.y0);
  p.lineTo(a.x - a.half, a.spring);
  p.absellipse(a.x, a.spring, a.half, a.rise, Math.PI, 0, true);
  p.lineTo(a.x + a.half, a.y0);
  p.closePath();
  return p;
}

/** A wall in the x-y plane, `depth` thick toward +z, with arched openings through it. */
export function wall(
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  depth: number,
  arches: readonly Arch[],
): BufferGeometry {
  const s = new Shape();
  s.moveTo(x0, y0);
  s.lineTo(x1, y0);
  s.lineTo(x1, y1);
  s.lineTo(x0, y1);
  s.closePath();
  for (const a of arches) s.holes.push(trace(new Path(), a));
  return new ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 20 });
}

/** The moulding round an arch: a band `thick` wide outside it, `depth` deep. */
export function band(a: Arch, thick: number, depth: number, curveSegments = 28): BufferGeometry {
  const s = new Shape();
  const out = a.half + thick;
  s.moveTo(a.x - out, a.y0);
  s.lineTo(a.x - out, a.spring);
  s.absellipse(a.x, a.spring, out, a.rise + thick, Math.PI, 0, true);
  s.lineTo(a.x + out, a.y0);
  s.lineTo(a.x + a.half, a.y0);
  s.lineTo(a.x + a.half, a.spring);
  s.absellipse(a.x, a.spring, a.half, a.rise, 0, Math.PI, false);
  s.lineTo(a.x - a.half, a.y0);
  s.closePath();
  return new ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments });
}

/** A filled arch: a panel, or the back of a niche. */
export function panel(a: Arch, depth = 0.05): BufferGeometry {
  return new ExtrudeGeometry(trace(new Shape(), a), {
    depth,
    bevelEnabled: false,
    curveSegments: 16,
  });
}

/** Points evenly spaced round an arch, from its left foot to its right one. */
export function along(a: Arch, out: number, count: number): [number, number][] {
  const pts: [number, number][] = [];
  const line: [number, number][] = [[a.x - a.half - out, a.y0]];
  for (let i = 0; i <= 40; i++) {
    const t = Math.PI - (i / 40) * Math.PI;
    line.push([a.x + (a.half + out) * Math.cos(t), a.spring + (a.rise + out) * Math.sin(t)]);
  }
  line.push([a.x + a.half + out, a.y0]);
  const len = line.map((p, i) => {
    const q = line[i - 1];
    return q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : 0;
  });
  const total = len.reduce((n, l) => n + l, 0);
  for (let k = 0; k < count; k++) {
    let d = (total * (k + 0.5)) / count;
    let i = 1;
    while (i < line.length - 1 && d > (len[i] ?? 0)) d -= len[i++] ?? 0;
    const p = line[i - 1] ?? [0, 0];
    const q = line[i] ?? p;
    const t = d / Math.max(len[i] ?? 1, 1e-6);
    pts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
  }
  return pts;
}

/** A surface from a grid of points: u across (0 to 1), v down (0 to 1). */
export function sheet(
  nu: number,
  nv: number,
  at: (u: number, v: number) => [number, number, number],
): BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      pos.push(...at(i / nu, j / nv));
      if (i < nu && j < nv) {
        const a = j * (nu + 1) + i;
        const b = a + nu + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  const g = new Geometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * One side of the great curtain, for the left: hanging from the arch, swept back to a cord
 * at `tie` metres, and falling straight from there. Its folds gather where it is tied.
 */
export function curtain(
  outer: number,
  inner: number,
  top: number,
  tie: number,
  floor: number,
): BufferGeometry {
  const width = inner - outer;
  const edge = (y: number) => {
    // How far across it reaches at a height: full at the top, a fifth at the cord.
    if (y > tie) return 0.2 + 0.8 * Math.pow((y - tie) / (top - tie), 1.7);
    return 0.2 + 0.16 * smooth(0, 1, (tie - y) / (tie - floor));
  };
  return sheet(72, 30, (u, v) => {
    const y = top + (floor - top) * v;
    const w = edge(y) * width;
    const deep = 0.1 + 0.13 * edge(y);
    // Every fold runs from the rail to the cord, so they fan out as the curtain widens.
    return [outer + u * w, y - (1 - u) * 0, deep * Math.sin(u * Math.PI * 2 * 9 + v * 0.8)];
  });
}

/** The curtain's gold hem, down its free edge. */
export function curtainHem(
  outer: number,
  inner: number,
  top: number,
  tie: number,
  floor: number,
): BufferGeometry {
  const pts: Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const y = top + (floor - top) * (i / 24);
    const e =
      y > tie
        ? 0.2 + 0.8 * Math.pow((y - tie) / (top - tie), 1.7)
        : 0.2 + 0.16 * smooth(0, 1, (tie - y) / (tie - floor));
    pts.push(new Vector3(outer + e * (inner - outer), y, 0.06));
  }
  return new TubeGeometry(new CatmullRomCurve3(pts), 48, 0.06, 5, false);
}

/**
 * A swag: velvet hung between two points and sagging `drop` in the middle, in curved folds
 * that follow the sag, deeper toward its lower edge.
 */
export function swag(
  a: readonly [number, number],
  b: readonly [number, number],
  drop: number,
): BufferGeometry {
  return sheet(28, 22, (u, v) => {
    const sag = 1 - (2 * u - 1) ** 2;
    const y = a[1] + (b[1] - a[1]) * u - v * (0.28 + (drop - 0.28) * sag);
    const fold = Math.sin(v * Math.PI * 2 * 4.5) * 0.09 * (0.35 + 0.65 * sag);
    return [a[0] + (b[0] - a[0]) * u, y, fold + 0.22 * sag * Math.sin(v * Math.PI * 0.6)];
  });
}

/** The fringe along a swag's lower edge. */
export function swagHem(
  a: readonly [number, number],
  b: readonly [number, number],
  drop: number,
): BufferGeometry {
  const pts: Vector3[] = [];
  for (let i = 0; i <= 14; i++) {
    const u = i / 14;
    const sag = 1 - (2 * u - 1) ** 2;
    pts.push(
      new Vector3(
        a[0] + (b[0] - a[0]) * u,
        a[1] + (b[1] - a[1]) * u - (0.28 + (drop - 0.28) * sag) - 0.05,
        0.24 * sag + 0.04,
      ),
    );
  }
  return new TubeGeometry(new CatmullRomCurve3(pts), 28, 0.075, 5, false);
}

/** Straight hanging velvet with even folds, `w` wide and `h` tall, its top edge at y = 0. */
export function hanging(w: number, h: number, folds: number): BufferGeometry {
  return sheet(folds * 6, 2, (u, v) => [
    (u - 0.5) * w,
    -v * h,
    0.09 * Math.sin(u * Math.PI * 2 * folds),
  ]);
}

/** How far a balcony front bulges at `u` (0 to 1) along its bay. */
export const bulge = (u: number, depth: number) => depth * Math.pow(Math.sin(Math.PI * u), 0.6);

/** A strip along a balcony's curved front, `w` long, from y0 to y1, leaning out by `lean`. */
export function front(w: number, depth: number, y0: number, y1: number, lean = 0): BufferGeometry {
  return sheet(24, 4, (u, v) => {
    const y = y1 + (y0 - y1) * v;
    // The belly: fullest a third of the way up.
    const belly = lean * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.1));
    return [(u - 0.5) * w, y, bulge(u, depth) + belly];
  });
}

/** A flat floor or soffit under a balcony's curved front. */
export function ledge(w: number, depth: number, thick: number): BufferGeometry {
  const s = new Shape();
  s.moveTo(-w / 2, 0);
  for (let i = 0; i <= 24; i++) s.lineTo((i / 24 - 0.5) * w, -bulge(i / 24, depth));
  s.lineTo(w / 2, 0);
  s.closePath();
  return new ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }).rotateX(-Math.PI / 2);
}

/** The inside of the vault: half an ellipse across, along z. */
export function vault(half: number, spring: number, rise: number, z0: number, z1: number) {
  return sheet(28, 12, (u, v) => {
    const t = Math.PI * u;
    return [half * Math.cos(t), spring + rise * Math.sin(t), z0 + (z1 - z0) * v];
  });
}

/** One rib of the vault, a gold arc across the room. */
export function rib(half: number, spring: number, rise: number, r: number): BufferGeometry {
  const pts = Array.from({ length: 25 }, (_, i) => {
    const t = (Math.PI * i) / 24;
    return new Vector3((half - r) * Math.cos(t), spring + (rise - r) * Math.sin(t), 0);
  });
  return new TubeGeometry(new CatmullRomCurve3(pts), 36, r, 5, false);
}

/** A theatre seat's back, seen from behind: rounded at the top. `grow` widens it for the rim. */
export function seatBack(grow: number, depth: number): BufferGeometry {
  const w = 0.32 + grow;
  const top = 0.86;
  const s = new Shape();
  s.moveTo(-w, 0.22 - grow);
  s.lineTo(-w, top - 0.1);
  s.bezierCurveTo(-w, top + 0.06 + grow, -w * 0.45, top + 0.1 + grow, 0, top + 0.1 + grow);
  s.bezierCurveTo(w * 0.45, top + 0.1 + grow, w, top + 0.06 + grow, w, top - 0.1);
  s.lineTo(w, 0.22 - grow);
  s.closePath();
  return new ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 6 })
    .translate(0, 0, -depth / 2)
    .rotateX(0.12);
}

/** A hanging banner with a pointed end, its top edge at y = 0. */
export function banner(half: number, h: number, depth: number): BufferGeometry {
  const s = new Shape();
  s.moveTo(-half, 0);
  s.lineTo(half, 0);
  s.lineTo(half, -h + half * 0.9);
  s.lineTo(0, -h);
  s.lineTo(-half, -h + half * 0.9);
  s.closePath();
  return new ExtrudeGeometry(s, { depth, bevelEnabled: false });
}

/** A grand piano's case from above: straight on one side, curved on the other. */
export function pianoCase(depth: number): BufferGeometry {
  const s = new Shape();
  s.moveTo(-0.75, 0);
  s.lineTo(0.75, 0);
  s.lineTo(0.75, 0.55);
  s.bezierCurveTo(0.75, 1.1, 0.2, 1.0, 0.05, 1.5);
  s.bezierCurveTo(-0.05, 1.95, -0.75, 1.95, -0.75, 1.5);
  s.closePath();
  return new ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 10 }).rotateX(
    -Math.PI / 2,
  );
}
