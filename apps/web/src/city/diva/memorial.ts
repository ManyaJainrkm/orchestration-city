/**
 * The La Diva Memorial (docs/la-diva.md): the city's monument to its own disaster. Round steps,
 * a carved square plinth with a lyre on each face, a drum, and a bronze of her with her
 * microphone, one hand up. It is built from separate pieces, because it gets broken: each
 * piece falls as a real body would, worked out once from where the shoe lands, and comes back
 * the same way she does, without explanation. Pure: geometry and numbers only.
 *
 * City metres, y up, the face toward +z; the origin is the middle of the lowest step.
 */
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  atDetail,
  blob,
  lathe,
  limb,
  lock,
  pack,
  paint,
  place,
  ring,
  type V3,
} from "../figureKit.ts";
import { DIVA_BONES, type DivaBone, divaBody, GRIP, microphone } from "./figure.ts";
import { type DivaPose, DivaRig, type Hand } from "./pose.ts";

const STONE = { light: "#f5e9ec", pale: "#dbc2c5", mid: "#c0a6a8", dark: "#a58c98", inside: "#e3b3a4" } as const; // prettier-ignore
const BRONZE = { high: "#f5b669", light: "#c88843", mid: "#a47926", dark: "#6a5124", deep: "#39302d" } as const; // prettier-ignore

/** The statue is this many times a person's height. */
const STATUE = 1.72;
/** Heights: the top of the steps, of the plinth, and of the drum she stands on. */
export const LEVEL = { steps: 0.72, plinth: 3.02, drum: 3.42 } as const;
/** To the top of her raised hand. */
export const TALL = LEVEL.drum + 2.25 * STATUE;

export interface Piece {
  name: string;
  /** Round the piece's own middle. */
  geometry: BufferGeometry;
  /** Where its middle is, whole. */
  at: V3;
  /** How big it is, for lying on the ground. */
  size: V3;
  bronze: boolean;
}

/** Shapes joined, with the few attributes stone needs. */
function join(shapes: BufferGeometry[]): BufferGeometry {
  const flat = shapes.map((s) => {
    const g = s.index ? s.toNonIndexed() : s;
    for (const name of Object.keys(g.attributes))
      if (!["position", "normal", "color"].includes(name)) g.deleteAttribute(name);
    return g;
  });
  const all = mergeGeometries(flat);
  if (!all) throw new Error("could not build the memorial");
  return all;
}

/** Shapes in the memorial's frame, as one piece round its own middle. */
function piece(name: string, shapes: BufferGeometry[], bronze = false): Piece {
  const geometry = join(shapes);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (!box) throw new Error(`nothing in ${name}`);
  const c = box.getCenter(new Vector3());
  const s = box.getSize(new Vector3());
  geometry.translate(-c.x, -c.y, -c.z);
  return { name, geometry, at: [c.x, c.y, c.z], size: [s.x, s.y, s.z], bronze };
}

const box = (at: V3, size: V3, hex: string, rot?: V3) =>
  place(paint(new BoxGeometry(1, 1, 1), hex), at, size, rot);

/** Part of a round step: from one angle to another, between two radii. */
function wedge(
  r0: number,
  r1: number,
  y0: number,
  y1: number,
  a0: number,
  a1: number,
  hex: string,
  inside: string,
) {
  // prettier-ignore
  const n = Math.max(1, Math.round((a1 - a0) / 0.2));
  const position: number[] = [];
  const colour: number[] = [];
  const quad = (a: V3, b: V3, c: V3, d: V3, h: string) => {
    const k = new Color(h);
    for (const p of [a, b, c, a, c, d]) {
      position.push(...p);
      colour.push(k.r, k.g, k.b);
    }
  };
  const p = (r: number, a: number, y: number): V3 => [r * Math.sin(a), y, r * Math.cos(a)];
  for (let i = 0; i < n; i++) {
    const [a, b] = [a0 + ((a1 - a0) * i) / n, a0 + ((a1 - a0) * (i + 1)) / n];
    quad(p(r1, a, y0), p(r1, b, y0), p(r1, b, y1), p(r1, a, y1), hex);
    quad(p(r1, a, y1), p(r1, b, y1), p(r0, b, y1), p(r0, a, y1), hex);
    if (r0 > 0) quad(p(r0, b, y0), p(r0, a, y0), p(r0, a, y1), p(r0, b, y1), inside);
  }
  quad(p(r0, a0, y0), p(r1, a0, y0), p(r1, a0, y1), p(r0, a0, y1), inside);
  quad(p(r1, a1, y0), p(r0, a1, y0), p(r0, a1, y1), p(r1, a1, y1), inside);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(position, 3));
  g.setAttribute("color", new Float32BufferAttribute(colour, 3));
  g.computeVertexNormals();
  return g;
}

/** A lyre in low relief, about 0.7 m across, facing +z. */
function lyre(at: V3, hex: string, light: string): BufferGeometry[] {
  const [x, y, z] = at;
  const arm = (s: number): BufferGeometry =>
    lock(
      [
        [x + s * 0.06, y - 0.27, z],
        [x + s * 0.25, y - 0.12, z],
        [x + s * 0.17, y + 0.12, z],
        [x + s * 0.27, y + 0.3, z],
      ],
      0.045,
      0.03,
      hex,
    );
  return [
    arm(1),
    arm(-1),
    limb([x - 0.24, y + 0.2, z], [x + 0.24, y + 0.2, z], 0.03, 0.03, hex),
    blob([x, y - 0.28, z], [0.1, 0.06, 0.05], hex, undefined, 10),
    ...[-0.08, 0, 0.08].map((d) =>
      limb([x + d, y - 0.24, z], [x + d, y + 0.2, z], 0.012, 0.012, light),
    ),
  ];
}

/** How she stands in bronze: at rest on one leg, a hand in the air, before the last note. */
function bronzePose(): { pose: DivaPose; stand: V3 } {
  const right: Hand = {
    at: [-0.4, 0.86, 0.1],
    fingers: [-0.45, 0.95, 0.15],
    palm: [0.7, 0.35, 0.6],
    elbow: [-0.6, -0.6, -0.3],
  };
  const left: Hand = {
    at: [0.13, 0.17, 0.225],
    fingers: [-0.25, 0, 1],
    palm: [-1, 0, -0.25],
    elbow: [0.8, -0.8, -0.3],
  };
  const hips: V3 = [-0.02, 0.945, 0];
  const grip: V3 = [
    hips[0] + left.at[0] - 0.024 - 0.017,
    hips[1] + left.at[1],
    hips[2] + left.at[2] + 0.062,
  ];
  return {
    stand: [grip[0], grip[1] - GRIP, grip[2]],
    pose: {
      hips,
      turn: [-0.02, -0.12, -0.05],
      chest: [-0.05, 0.1, 0.06],
      neck: [-0.03, 0.05, 0.02],
      head: [-0.04, 0.06, 0.05],
      bun: [0, 0, 0],
      footL: { at: [0.1, 0, 0.09], yaw: 0.25, tip: 0 },
      footR: { at: [-0.085, 0, -0.03], yaw: -0.2, tip: 0 },
      handL: left,
      handR: right,
      mouth: 0,
      eyes: 0.8,
    },
  };
}

/** What each of her colours becomes in bronze, by how light it is, so the face still reads. */
function inBronze(c: Color): string {
  const l = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
  return l > 0.72 ? BRONZE.high : l > 0.4 ? BRONZE.light : l > 0.14 ? BRONZE.mid : l > 0.035 ? BRONZE.dark : BRONZE.deep; // prettier-ignore
}

/** Which piece of the statue each bone belongs to. */
const BREAKS_AT: Record<string, readonly DivaBone[]> = {
  head: ["neck", "head", "bun", "eyes", "mouth"],
  "right arm": ["upperR", "foreR", "handR"],
  "left arm": ["upperL", "foreL", "handL"],
  torso: ["chest"],
  skirt: ["hips", "thighL", "thighR"],
  "left leg": ["shinL", "footL"],
  "right leg": ["shinR", "footR"],
};

/** The same figure as hers, cast in bronze: posed, coloured, and parted where it will break. */
function statue(): Piece[] {
  const rig = new DivaRig();
  const { pose, stand } = bronzePose();
  rig.pose(pose);
  const body = divaBody(0.36);
  const at = body.getAttribute("position");
  const colour = body.getAttribute("color");
  const bone = body.getAttribute("skinIndex");
  const weight = body.getAttribute("skinWeight");
  const moved: Vector3[] = [];
  const most: number[] = [];
  const out = new Vector3();
  for (let i = 0; i < at.count; i++) {
    const p = new Vector3(at.getX(i), at.getY(i), at.getZ(i));
    const sum = new Vector3();
    let [top, who] = [-1, 0];
    for (let k = 0; k < 4; k++) {
      const w = weight.getComponent(i, k);
      const b = bone.getComponent(i, k);
      const m = rig.bones[b]?.matrixWorld;
      if (w > 0 && m) sum.addScaledVector(out.copy(p).applyMatrix4(m), w);
      if (w > top) [top, who] = [w, b];
    }
    moved.push(sum.multiplyScalar(STATUE).add(new Vector3(0, LEVEL.drum, 0)));
    most.push(who);
  }
  const index = body.index;
  const count = index ? index.count : at.count;
  const corner = (i: number) => (index ? index.getX(i) : i);
  const pieces = Object.entries(BREAKS_AT).map(([name, bones]) => {
    const mine = new Set(bones.map((b) => DIVA_BONES.indexOf(b)));
    const position: number[] = [];
    const hue: number[] = [];
    const tone = new Color();
    for (let i = 0; i < count; i += 3) {
      const tri = [corner(i), corner(i + 1), corner(i + 2)];
      if (!mine.has(most[tri[0] ?? 0] ?? -1)) continue;
      for (const c of tri) {
        const p = moved[c] as Vector3;
        position.push(p.x, p.y, p.z);
        tone.set(inBronze(new Color(colour.getX(c), colour.getY(c), colour.getZ(c))));
        hue.push(tone.r, tone.g, tone.b);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(position, 3));
    g.setAttribute("color", new Float32BufferAttribute(hue, 3));
    g.computeVertexNormals();
    return piece(name, [g], true);
  });
  const mic = microphone(0.36);
  const tone = new Color();
  const c = mic.getAttribute("color");
  for (let i = 0; i < c.count; i++) {
    tone.set(inBronze(tone.setRGB(c.getX(i), c.getY(i), c.getZ(i))));
    c.setXYZ(i, tone.r, tone.g, tone.b);
  }
  mic
    .rotateY(0.2)
    .translate(...stand)
    .scale(STATUE, STATUE, STATUE)
    .translate(0, LEVEL.drum, 0);
  body.dispose();
  return [...pieces, piece("microphone", [mic], true)];
}

/** The plinth: eight rough blocks behind carved corners, swags and a lyre on each face. */
function plinth(): Piece[] {
  const out: Piece[] = [];
  const [y0, y1] = [LEVEL.steps, LEVEL.plinth];
  // The foot moulding and the cornice, each in four corners.
  const corners = [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ] as const;
  corners.forEach(([sx, sz], i) => {
    const c = (y: number, h: number, w: number, hex: string) =>
      box([(sx * w) / 4, y + h / 2, (sz * w) / 4], [w / 2, h, w / 2], hex);
    out.push(
      piece(`foot ${String(i)}`, [
        c(y0, 0.2, 2.24, STONE.mid),
        c(y0 + 0.2, 0.1, 2.06, STONE.pale),
        c(y0 + 0.3, 0.08, 1.9, STONE.light),
        // A scroll at each corner, as on the old fountains.
        ring([sx * 0.94, y0 + 0.5, sz * 0.94], 0.13, 0.075, STONE.pale, 1, [
          0,
          Math.atan2(sx, sz) + Math.PI / 2,
          0,
        ]),
        blob([sx * 0.94, y0 + 0.5, sz * 0.94], [0.09, 0.09, 0.09], STONE.light, undefined, 8),
      ]),
      piece(`cornice ${String(i)}`, [
        c(y1 - 0.34, 0.1, 1.86, STONE.pale),
        c(y1 - 0.24, 0.12, 2.06, STONE.light),
        c(y1 - 0.12, 0.12, 2.24, STONE.pale),
      ]),
    );
  });
  // The die between them, in two courses of four, their joints not quite in the middle.
  const [d0, d1] = [y0 + 0.38, y1 - 0.34];
  const mid = d0 + (d1 - d0) * 0.46;
  const W = 0.8;
  [
    [d0, mid, 0.12, -0.1],
    [mid, d1, -0.14, 0.13],
  ].forEach(([a = 0, b = 0, cx = 0, cz = 0], course) => {
    corners.forEach(([sx, sz], i) => {
      const [x0, x1] = sx > 0 ? [cx, W] : [-W, cx];
      const [z0, z1] = sz > 0 ? [cz, W] : [-W, cz];
      const shapes = [
        box([(x0 + x1) / 2, (a + b) / 2, (z0 + z1) / 2], [x1 - x0, b - a, z1 - z0], STONE.inside),
        // Carved corners: a pilaster on each.
        box([sx * 0.76, (a + b) / 2, sz * 0.76], [0.24, b - a, 0.24], STONE.light),
        // The faces themselves, a skin of paler stone over the rough inside.
        box([(x0 + x1) / 2, (a + b) / 2, sz * W], [x1 - x0, b - a, 0.02], STONE.pale),
        box([sx * W, (a + b) / 2, (z0 + z1) / 2], [0.02, b - a, z1 - z0], STONE.pale),
      ];
      if (course === 1) {
        // Half a swag of laurel on each face, hung from the corner.
        const swag = (turn: number, s: number) => {
          const g = lock(
            [
              [s * 0.62, b - 0.08, 0.84],
              [s * 0.36, b - 0.3, 0.87],
              [0, b - 0.36, 0.88],
            ],
            0.05,
            0.075,
            STONE.light,
          );
          return g.rotateY(turn);
        };
        const face = Math.atan2(sx, 0);
        shapes.push(swag(sz > 0 ? 0 : Math.PI, sz > 0 ? sx : -sx));
        shapes.push(swag(face, sx > 0 ? -sz : sz));
      }
      out.push(piece(`block ${String(course)}${String(i)}`, shapes));
    });
  });
  // A lyre in bronze on the back and both sides; the plaque is on the front.
  [Math.PI / 2, Math.PI, -Math.PI / 2].forEach((turn, i) => {
    const y = d0 + 0.52;
    out.push(
      piece(
        `lyre ${String(i)}`,
        lyre([0, y, 0.84], BRONZE.mid, BRONZE.high).map((g) => g.rotateY(turn)),
        true,
      ),
    );
  });
  return out;
}

/** The plaque on its front, as a slab; its letters are drawn over it (Memorial.tsx). */
export const PLAQUE = { at: [0, LEVEL.steps + 0.38 + 0.6, 0.85] as V3, w: 1.24, h: 0.96 };
const plaque = (): Piece =>
  piece(
    "plaque",
    [
      box(PLAQUE.at, [PLAQUE.w + 0.12, PLAQUE.h + 0.12, 0.05], BRONZE.mid),
      ...[-1, 1].flatMap((sx) =>
        [-1, 1].map((sy) =>
          blob(
            [sx * (PLAQUE.w / 2 + 0.01), PLAQUE.at[1] + sy * (PLAQUE.h / 2 + 0.01), 0.885],
            [0.035, 0.035, 0.025],
            BRONZE.high,
            undefined,
            6,
          ),
        ),
      ),
    ],
    true,
  );

/** The drum under her feet, in two halves, and the top step in six. */
const drum = (): Piece[] =>
  [0, 1].map((i) => {
    const [a0, a1] = [i * Math.PI + 0.5, (i + 1) * Math.PI + 0.5];
    const [y0, y1] = [LEVEL.plinth, LEVEL.drum];
    return piece(`drum ${String(i)}`, [
      wedge(0, 0.86, y0, y0 + 0.1, a0, a1, STONE.light, STONE.inside),
      wedge(0, 0.72, y0 + 0.1, y1 - 0.08, a0, a1, STONE.pale, STONE.inside),
      wedge(0, 0.8, y1 - 0.08, y1, a0, a1, STONE.light, STONE.inside),
    ]);
  });
const topStep = (): Piece[] =>
  Array.from({ length: 6 }, (_, i) =>
    piece(`step ${String(i)}`, [
      wedge(0, 1.95, 0.48, LEVEL.steps, (i / 6) * Math.PI * 2, ((i + 1) / 6) * Math.PI * 2, STONE.pale, STONE.inside), // prettier-ignore
    ]),
  );

/** Everything that breaks. */
export function memorialPieces(): Piece[] {
  return atDetail(0.6, () => [...topStep(), ...plinth(), plaque(), ...drum(), ...statue()]);
}

/** What stays: the two lower steps, scratched but standing. */
export const memorialSteps = (): BufferGeometry =>
  join([
    wedge(0, 3.05, 0, 0.24, 0, Math.PI * 2, STONE.mid, STONE.inside),
    wedge(0, 2.5, 0.24, 0.48, 0, Math.PI * 2, STONE.dark, STONE.inside),
  ]);

// ------------------------------------------------------------------- breaking and mending

/** Where a piece is and how it is turned. */
export interface Lie {
  at: Vector3;
  turn: Quaternion;
}

const FPS = 30;
/** Seconds until the last piece has stopped. */
export const FALLS = 3.2;
const GRAVITY = 9.8;

/** A number from 0 to 1 that is always the same for the same piece. */
const chance = (i: number, salt: number) => {
  const s = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** The ground under a point of the broken memorial: the two steps that stay, or the paving. */
const floorAt = (x: number, z: number) => {
  const r = Math.hypot(x, z);
  return r < 2.5 ? 0.48 : r < 3.05 ? 0.24 : 0;
};

/**
 * Every piece's fall, worked out once: thrown outward from under the shoe, higher pieces
 * farther, turning as it goes, a bounce or two, and still. Thirty frames a second.
 */
export class Fall {
  readonly #tracks: { at: Vector3[]; turn: Quaternion[] }[];
  readonly #pieces: readonly Piece[];

  constructor(pieces: readonly Piece[]) {
    this.#pieces = pieces;
    this.#tracks = pieces.map((p, i) => this.#fall(p, i));
  }

  #fall(p: Piece, i: number) {
    const at = new Vector3(...p.at);
    const turn = new Quaternion();
    const high = p.at[1] / TALL;
    // Outward from the middle; what stands right under the shoe goes any way it can.
    const round = Math.atan2(p.at[0], p.at[2]) + (chance(i, 1) - 0.5) * 1.1;
    const any = chance(i, 2) * Math.PI * 2;
    const r = Math.hypot(p.at[0], p.at[2]);
    const way = r > 0.25 ? round : any;
    const heavy = p.size[0] * p.size[1] * p.size[2];
    const out = (1.6 + 3.6 * chance(i, 3)) * (0.55 + 0.9 * high) * (heavy > 0.6 ? 0.75 : 1.1);
    const speed = new Vector3(
      Math.sin(way) * out,
      1.2 + 3.4 * chance(i, 4) * (0.4 + 0.6 * high),
      Math.cos(way) * out,
    );
    const axis = new Vector3(chance(i, 5) - 0.5, (chance(i, 6) - 0.5) * 0.5, chance(i, 7) - 0.5);
    axis.normalize();
    let spin = (2 + 5 * chance(i, 8)) * (heavy > 0.6 ? 0.5 : 1);
    // The top step only shifts and tilts.
    if (p.name.startsWith("step")) {
      speed.multiplyScalar(0.16);
      spin *= 0.06;
    }
    // Lying down, a piece rests on about its thinnest side.
    const rest = Math.min(...p.size) * 0.42;
    const sizes = [...p.size].sort((a, b) => a - b);
    const stand = ((sizes[0] ?? 0) + (sizes[1] ?? 0)) * 0.25;
    const lie = { at: [at.clone()], turn: [turn.clone()] };
    const step = new Quaternion();
    for (let f = 1; f <= FALLS * FPS; f++) {
      for (let k = 0; k < 4; k++) {
        const dt = 1 / FPS / 4;
        speed.y -= GRAVITY * dt;
        at.addScaledVector(speed, dt);
        turn.premultiply(step.setFromAxisAngle(axis, spin * dt));
        const under = floorAt(at.x, at.z) + (Math.abs(spin) > 1.2 ? stand : rest);
        if (at.y < under) {
          at.y = under;
          speed.y = speed.y < -1.4 ? -speed.y * 0.28 : 0;
          speed.x *= 0.62;
          speed.z *= 0.62;
          spin *= 0.55;
        }
      }
      lie.at.push(at.clone());
      lie.turn.push(turn.clone());
    }
    return lie;
  }

  /** Where piece `i` is, `since` seconds after it broke; whole before that. */
  broken(i: number, since: number, out: Lie): Lie {
    const track = this.#tracks[i];
    if (!track) return out;
    const f = Math.max(0, Math.min(track.at.length - 1, since * FPS));
    const [a, b] = [Math.floor(f), Math.min(track.at.length - 1, Math.floor(f) + 1)];
    out.at.copy(track.at[a] as Vector3).lerp(track.at[b] as Vector3, f - a);
    out.turn.copy(track.turn[a] as Quaternion).slerp(track.turn[b] as Quaternion, f - a);
    return out;
  }

  /**
   * And `since` seconds after it began to mend: from the bottom up, each piece lifts, turns
   * upright on its way through the air, and clicks into its place.
   */
  mended(i: number, since: number, out: Lie): Lie {
    const p = this.#pieces[i];
    if (!p) return out;
    this.broken(i, Infinity, out);
    const begins = (p.at[1] / TALL) * (MENDS - 2.2) + chance(i, 9) * 0.5;
    const u = Math.max(0, Math.min(1, (since - begins) / 1.7));
    if (u === 0) return out;
    const e = u * u * (3 - 2 * u);
    const from = out.at.clone();
    out.at.lerp(new Vector3(...p.at), e);
    // Out and up on the way, so no piece passes through the ones already standing.
    out.at.y += Math.sin(Math.PI * e) * (0.9 + 0.35 * p.at[1]);
    const away = Math.sin(Math.PI * e) * 0.8;
    const r = Math.hypot(from.x, from.z) || 1;
    out.at.x += (from.x / r) * away;
    out.at.z += (from.z / r) * away;
    out.turn.slerp(new Quaternion(), Math.min(1, e * 1.25));
    return out;
  }
}
/** Seconds until the last piece is back. */
export const MENDS = 5;

// ---------------------------------------------------------------------------- round about it

/** The first notes of her own tune (song.ts), laid in the paving round her: steps up a staff. */
const TUNE = [3, 4, 3, 2, 1, 0, 4, 5, 4, 3, 4, 5] as const;

/** Five lines round the memorial and her tune on them, flat in the paving. */
export function pavement(): BufferGeometry {
  const shapes: BufferGeometry[] = [];
  const [inner, gapOf] = [4.35, 0.2];
  for (let l = 0; l < 5; l++) {
    const r = inner + l * gapOf;
    shapes.push(wedge(r, r + 0.035, 0, 0.012, 0, Math.PI * 2, BRONZE.mid, BRONZE.mid));
  }
  TUNE.concat(TUNE).forEach((up, i, all) => {
    const a = (i / all.length) * Math.PI * 2 + 0.1;
    // Outward is down the staff, so it reads from the paving outside it.
    const r = inner + 4 * gapOf - (up * gapOf) / 2;
    const at: V3 = [r * Math.sin(a), 0.012, r * Math.cos(a)];
    shapes.push(blob(at, [0.13, 0.012, 0.1], BRONZE.high, [0, a + 0.35, 0], 10));
    const stem = r - 0.32;
    shapes.push(
      box([stem * Math.sin(a + 0.026), 0.014, stem * Math.cos(a + 0.026)], [0.035, 0.014, 0.62], BRONZE.high, [0, a, 0]), // prettier-ignore
    );
  });
  return join(shapes);
}

/** Blue lilies, ferns and a low hedge in four beds round the steps, with ways in between. */
export function flowers(): BufferGeometry {
  const shapes: BufferGeometry[] = [];
  const beds = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];
  let n = 0;
  for (const mid of beds) {
    shapes.push(wedge(3.1, 3.95, 0, 0.16, mid - 0.5, mid + 0.5, STONE.pale, STONE.mid));
    shapes.push(wedge(3.18, 3.87, 0.05, 0.19, mid - 0.475, mid + 0.475, "#43234a", "#43234a"));
    for (let k = 0; k < 17; k++, n++) {
      const a = mid - 0.44 + (0.88 * k) / 16;
      const r = 3.3 + 0.44 * chance(n, 21);
      const [x, z] = [r * Math.sin(a), r * Math.cos(a)];
      const tall = 0.42 + 0.34 * chance(n, 22);
      const lean = 0.1 * (chance(n, 23) - 0.5);
      shapes.push(
        blob([x, 0.27, z], [0.17, 0.15, 0.17], k % 3 ? "#34502e" : "#5a7a3a", [0, a, 0], 6),
        limb([x, 0.2, z], [x + lean, tall, z], 0.014, 0.012, "#5a7a3a"),
      );
      const hue = ["#6b69c8", "#96a4cf", "#6b69c8", "#7aa0c8", "#fffffe"][n % 5] ?? "#6b69c8";
      // A round head of small bells.
      for (let b = 0; b < 6; b++) {
        const t = (b / 6) * Math.PI * 2 + n;
        shapes.push(
          blob(
            [x + lean + 0.075 * Math.sin(t), tall + 0.02 + 0.03 * (b % 2), z + 0.075 * Math.cos(t)],
            [0.05, 0.055, 0.05],
            hue,
            undefined,
            4,
          ),
        );
      }
    }
  }
  return atDetail(0.5, () => join(shapes));
}

/** What people leave: bouquets in paper, one small platform shoe, and a hard hat. */
export function offerings(): BufferGeometry {
  const shapes: BufferGeometry[] = [];
  const bouquet = (x: number, z: number, turn: number, hue: string, y = 0.24) => {
    const g = [
      place(lathe([[0.02, 0], [0.05, 0.14], [0.15, 0.4], [0.16, 0.42]], "#fce3ba", 1), [0, 0, 0]), // prettier-ignore
      ...Array.from({ length: 7 }, (_, i) =>
        blob(
          [0.085 * Math.sin(i * 0.9) * (i ? 1 : 0), 0.44, 0.085 * Math.cos(i * 0.9) * (i ? 1 : 0)],
          [0.055, 0.055, 0.055],
          i % 3 ? hue : "#fffffe",
          undefined,
          6,
        ),
      ),
      blob([0, 0.4, 0], [0.14, 0.05, 0.14], "#5a7a3a", undefined, 8),
    ];
    // Laid down, leaning on the step above.
    for (const s of g) shapes.push(place(s, [x, y, z], [1, 1, 1], [-0.62, turn, 0]));
  };
  bouquet(-0.85, 2.72, -0.3, "#ee628e");
  bouquet(-0.42, 2.8, -0.1, "#f2a6c4");
  bouquet(1.05, 2.62, 0.4, "#ae3b41");
  bouquet(1.45, 2.42, 0.55, "#ffe08a");
  // The hard hat, on the second step: somebody means well.
  shapes.push(
    blob([0.62, 0.52, 2.2], [0.17, 0.15, 0.2], "#e69b41", undefined, 12),
    place(paint(new BoxGeometry(1, 1, 1), "#e69b41"), [0.62, 0.52, 2.36], [0.26, 0.025, 0.18]),
    limb([0.62, 0.66, 2.02], [0.62, 0.66, 2.36], 0.022, 0.018, "#f5b669"),
  );
  // And a shoe, child's size, in silver.
  shapes.push(
    pack([-0.68, 0.53, 2.24], [0.1, 0.06, 0.2], 0.02, "#c9bfe4", [0, 0.5, 0]),
    pack([-0.73, 0.57, 2.16], [0.07, 0.14, 0.07], 0.02, "#96a4cf", [0, 0.5, 0]),
    ring([-0.64, 0.6, 2.3], 0.05, 0.014, "#c9bfe4", 1, [Math.PI / 2, 0, 0.5]),
  );
  return atDetail(0.6, () => join(shapes));
}

/** Where the candles stand: on the steps, in front. */
export const CANDLES: readonly V3[] = [[-1.4, 0.24, 2.45], [-1.62, 0.24, 2.28], [-1.2, 0.24, 2.6], [0.2, 0.24, 2.95], [0.42, 0.24, 2.9], [1.85, 0.24, 2.2], [-0.15, 0.48, 2.3], [0.1, 0.48, 2.32]]; // prettier-ignore

/** The lit case beside the way in, with the last appearance in it: its board, facing +z. */
export const CASE = { at: [2.9, 0, 3.75] as V3, turn: -0.34, bottom: 0.98, w: 2.1, h: 1.3, tilt: -0.2 }; // prettier-ignore
export function displayCase(): BufferGeometry {
  const { w, h, bottom } = CASE;
  const y = bottom + h / 2;
  const shapes = [
    ...[-1, 1].flatMap((s) => [
      limb([s * (w / 2 - 0.18), 0, 0], [s * (w / 2 - 0.18), bottom, 0], 0.045, 0.035, "#39302d"),
      blob([s * (w / 2 - 0.18), 0.04, 0], [0.13, 0.06, 0.13], "#39302d", undefined, 8),
      ring([s * (w / 2 - 0.18), bottom - 0.16, 0.02], 0.09, 0.018, "#866324"),
    ]),
    box([0, y, -0.05], [w + 0.16, h + 0.16, 0.1], "#34502e"),
    box([0, y + h / 2 + 0.05, 0.02], [w + 0.2, 0.08, 0.18], "#866324"),
    box([0, y - h / 2 - 0.05, 0.02], [w + 0.2, 0.08, 0.18], "#866324"),
    ...[-1, 1].map((s) => box([s * (w / 2 + 0.05), y, 0.02], [0.08, h, 0.18], "#866324")),
    // A small gable with a note on it, like the frames round the city's posters.
    blob([0, y + h / 2 + 0.16, 0], [0.42, 0.13, 0.05], "#866324", undefined, 12),
    blob([-0.04, y + h / 2 + 0.13, 0.06], [0.05, 0.035, 0.02], "#ffe08a", undefined, 8),
    limb([0, y + h / 2 + 0.13, 0.06], [0, y + h / 2 + 0.26, 0.06], 0.012, 0.012, "#ffe08a"),
  ];
  return atDetail(0.6, () => join(shapes));
}

/** A plain painted frame on two iron legs, for the notices and posters about her. */
export function boardStand({ w, h, low }: { w: number; h: number; low: number }): BufferGeometry {
  const y = low + h / 2;
  const legs = [-1, 1].map((s) => limb([s * (w / 2 - 0.08), 0, -0.04], [s * (w / 2 - 0.08), low + h, -0.04], 0.035, 0.03, "#39302d")); // prettier-ignore
  const shapes = [
    ...legs,
    box([0, y, -0.02], [w + 0.1, h + 0.1, 0.07], "#34502e"),
    box([0, y + h / 2 + 0.05, 0], [w + 0.16, 0.06, 0.14], "#866324"),
    box([0, y - h / 2 - 0.05, 0], [w + 0.16, 0.06, 0.12], "#866324"),
  ];
  return atDetail(0.5, () => join(shapes));
}

/** For the tests and the shadow: how wide the whole statue is, whole. */
export const reachOf = (pieces: readonly Piece[]) =>
  Math.max(...pieces.map((p) => Math.hypot(p.at[0], p.at[2]) + Math.max(p.size[0], p.size[2]) / 2));

/** The matrix that puts a piece where it lies. */
const ONE = new Vector3(1, 1, 1);
export const matrixOf = (lie: Lie, out: Matrix4) => out.compose(lie.at, lie.turn, ONE);
