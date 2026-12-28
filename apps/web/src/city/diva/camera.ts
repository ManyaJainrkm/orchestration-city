/**
 * Watching the evening as a film (docs/la-diva.md): a shot for each part of it, cut to the
 * programme. The failing hall, the river, the memorial from the ground up, ahead of her down
 * the street, the hall again with her beside it. Every city is laid out differently, so each
 * shot is a list of places the camera could stand, and the one that sees best is taken
 * (sight.ts). Only ever offered: any key or drag gives the visitor their own eyes back. Pure.
 */
import { fromLocal, type Lot, VENUE } from "../layout.ts";
import type { Thing } from "../kit.tsx";
import type { Sight, V3 } from "../sight.ts";
import { SCALE } from "./figure.ts";
import type { Hit } from "./havoc.ts";
import { alongPath, lengthOf } from "./march.ts";
import { type Programme, show } from "./show.ts";
import { BAR, BEAT } from "./song.ts";
import { BEFORE_IT, MEMORIAL, RISE, toCity, type XZ } from "./stage.ts";

export type { V3 } from "../sight.ts";

export interface View {
  eye: V3;
  look: V3;
  /** Degrees from the bottom of the picture to the top. */
  fov: number;
}

/** Where the camera is at each moment. */
type Take = (t: number) => View;

interface Shot {
  from: number;
  at: Take;
}

const mix = (a: V3, b: V3, k: number): V3 => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];
const smooth = (k: number) => {
  const u = Math.max(0, Math.min(1, k));
  return u * u * (3 - 2 * u);
};
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: V3): V3 => {
  const long = Math.hypot(...a) || 1;
  return [a[0] / long, a[1] / long, a[2] / long];
};
/** The narrowest picture the film is framed for: wider ones only show more. */
const ASPECT = 1.25;

/**
 * How good a picture is, 1 at best: how much of what it is of can be seen and is inside the
 * frame, less whatever stands right in front of the camera.
 */
export function worth({ eye, look, fov }: View, of: readonly V3[], sight: Sight): number {
  if (!sight.room(eye)) return -2;
  const ahead = unit(minus(look, eye));
  const right = unit(cross(ahead, [0, 1, 0]));
  const up = cross(right, ahead);
  const tall = Math.tan((fov * Math.PI) / 360);
  let seen = 0;
  for (const p of of) {
    const to = minus(p, eye);
    const far = dot(to, ahead);
    const inside =
      far > 0 &&
      Math.abs(dot(to, up)) < far * tall * 0.94 &&
      Math.abs(dot(to, right)) < far * tall * ASPECT * 0.94;
    seen += (sight.clear(eye, p) * (inside ? 1 : 0.35)) / of.length;
  }
  let near = 0;
  for (const h of [-0.9, -0.45, 0, 0.45, 0.9])
    for (const v of [-0.7, 0, 0.7]) {
      const way = [0, 1, 2].map(
        (i) => (ahead[i] ?? 0) + (right[i] ?? 0) * h * tall * ASPECT + (up[i] ?? 0) * v * tall,
      ) as V3;
      const [x, y, z] = unit(way);
      const end: V3 = [eye[0] + x * 8, Math.max(0.6, eye[1] + y * 8), eye[2] + z * 8];
      near += (1 - sight.clear(eye, end, 0)) / 15;
    }
  return seen - near * 0.9;
}

/** How much there is to see when something is hit. */
const worthOf = (thing: Thing | undefined, how: Hit["how"]) =>
  !thing ? 0 : ({ tree: 5, kiosk: 5, column: 4, stall: 4, lamp: 3, bench: 1.5, small: 1 }[thing.kind] + (how === "topple" ? 0.5 : 0)); // prettier-ignore

/** The take that sees best, looked at a few times through the shot; earlier ones are liked more. */
function best(
  takes: readonly Take[],
  from: number,
  until: number,
  of: (t: number) => readonly V3[],
  sight: Sight,
): Take {
  // prettier-ignore
  let top = -Infinity;
  let take = takes[0] as Take;
  const looks = [0.1, 0.5, 0.9]
    .map((k) => from + (until - from) * k)
    .map((t) => ({ t, marks: of(t) }));
  takes.forEach((one, i) => {
    const sum = looks.reduce(
      (all, { t, marks }) => all + worth(one(t), marks, sight) / looks.length,
      0,
    );
    const score = sum - (i / takes.length) * 0.35;
    if (score > top) [top, take] = [score, one];
  });
  return take;
}

/** Every shot of an evening, in order. */
export function shotsOf(
  p: Programme,
  lot: Pick<Lot, "x" | "z" | "rotY">,
  sight: Sight,
  things: readonly Thing[] = [],
): Shot[] {
  const { from } = p;
  const at = (x: number, z: number, y: number): V3 => [x, y, z];
  const [fx, fz] = fromLocal(lot, 0, VENUE.d / 2);
  const [hx, hz] = p.hall.at;
  const out = lot.rotY;
  const water = p.home.at(-1) ?? RISE;
  const [rx, rz] = RISE;
  const [bx, bz] = BEFORE_IT;

  // What each picture is of: the front of the hall, and she herself at that moment.
  const front = at(fx, fz, 7);
  const hall = [front, at(fx, fz, 11), at(fx, fz, 3)];
  const height = (t: number, share: number): V3 => {
    const { pose } = show(p, t);
    const [x, z] = toCity(pose.hips[0], pose.hips[2]);
    return [x, Math.max(1.5, (pose.hips[1] + share) * SCALE), z];
  };
  // Asked for the same moments over and over while the shots are chosen.
  const heads = new Map<number, V3>();
  const head = (t: number): V3 => {
    const known = heads.get(t) ?? height(t, 0.62);
    if (heads.size < 4000) heads.set(t, known);
    return known;
  };
  const her = (t: number) => [head(t), height(t, 0.3), height(t, -0.25)];
  const statue = [at(MEMORIAL.x, MEMORIAL.z, 2), at(MEMORIAL.x, MEMORIAL.z, 5)];

  const push =
    (since: number, long: number, a: View, b: View): Take =>
    (t) => {
      const k = smooth((t - since) / long);
      return { eye: mix(a.eye, b.eye, k), look: mix(a.look, b.look, k), fov: a.fov + (b.fov - a.fov) * k }; // prettier-ignore
    };
  /**
   * Every place round a point the camera could stand for a shot, the one asked for first:
   * then further round, nearer and further off, higher and lower. `closer` is how far it
   * moves in while the shot runs.
   */
  const round = (
    about: XZ,
    heading: number,
    far: number,
    tall: number,
    since: number,
    long: number,
    a: Omit<View, "eye">,
    b: Omit<View, "eye">,
    closer = 0,
  ): Take[] => {
    // prettier-ignore
    const all: { off: number; take: Take }[] = [];
    for (const wide of [1, 0.8, 1.25, 0.6, 1.5])
      for (const turn of [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7])
        for (const up of [1, 1.6, 2.6, 0.6]) {
          const eye: V3 = [
            about[0] + Math.sin(heading + turn) * far * wide,
            Math.max(1.4, tall * up),
            about[1] + Math.cos(heading + turn) * far * wide,
          ];
          all.push({
            off: Math.abs(turn) + Math.abs(wide - 1) * 1.5 + Math.abs(up - 1) * 0.4,
            take: push(since, long, { eye, ...a }, { eye: mix(eye, b.look, closer), ...b }),
          });
        }
    return all.sort((q, r) => q.off - r.off).map((q) => q.take);
  };
  /** The same shot from places a few steps away from the one asked for. */
  const near = (since: number, long: number, a: View, b: View): Take[] => {
    const all: { off: number; take: Take }[] = [];
    for (const dx of [0, 1.5, -1.5, 3, -3, 5, -5])
      for (const dz of [0, 1.5, -1.5, 3, -3, 5, -5])
        for (const dy of [0, 0.8, 2, 4]) {
          const by = ({ eye: [x, y, z], ...rest }: View): View => ({ eye: [x + dx, y + dy, z + dz], ...rest }); // prettier-ignore
          all.push({ off: Math.hypot(dx, dy * 1.2, dz), take: push(since, long, by(a), by(b)) });
        }
    return all.sort((q, r) => q.off - r.off).map((q) => q.take);
  };

  /** Ahead of her on her own way, looking back up at her; or behind her, at where she goes. */
  const following =
    (path: readonly XZ[], ahead: number, h: number, aside: number): Take =>
    (t) => {
      const [x, y, z] = head(t);
      const long = lengthOf(path);
      let far = 0;
      let close = Infinity;
      for (let d = 0; d <= long; d += 1.5) {
        const [px, pz] = alongPath(path, d).at;
        const off = Math.hypot(px - x, pz - z);
        if (off < close) [close, far] = [off, d];
      }
      const { at: spot, heading } = alongPath(path, Math.max(0, Math.min(long, far + ahead)));
      return {
        eye: [spot[0] + Math.cos(heading) * aside, h, spot[1] - Math.sin(heading) * aside],
        look: ahead > 0 ? [x, y * 0.72, z] : [x, y, z],
        fov: 58,
      };
    };
  const follows = (path: readonly XZ[], ahead: number, h: number): Take[] => {
    const all: { off: number; take: Take }[] = [];
    for (const more of [1, 0.8, 1.25, 1.5])
      for (const aside of [0, 2, -2, 4, -4, 7, -7])
        for (const up of [1, 1.8, 3, 4.5])
          all.push({
            off: Math.abs(aside) * 0.1 + Math.abs(more - 1) + (up - 1) * 0.3,
            take: glide(following(path, ahead * more, h * up, aside)),
          });
    return all.sort((q, r) => q.off - r.off).map((q) => q.take);
  };
  /** An average over a little more than a second takes her steps, and the samples, out of it. */
  const glide =
    (shot: Take): Take =>
    (t) => {
      const all = [-0.6, -0.36, -0.12, 0.12, 0.36, 0.6].map((d) => shot(t + d));
      const mean = (k: "eye" | "look"): V3 =>
        [0, 1, 2].map((i) => all.reduce((s, v) => s + (v[k][i] ?? 0), 0) / all.length) as V3;
      return { eye: mean("eye"), look: mean("look"), fov: all[0]?.fov ?? 55 };
    };

  /**
   * The best of what she takes with her on her way, one or two of them: from the ground beside
   * the tree or the kiosk, just before her foot gets there, until it lies.
   */
  const falls = p.hits
    .filter((h) => h.how === "topple" || h.how === "crush" || h.how === "fling")
    .filter((h) => h.at > from.marching + 1.6 && h.at < from.serenade - 3.2)
    .map((h) => ({ h, thing: things[h.i], worth: worthOf(things[h.i], h.how) }))
    .sort((a, b) => b.worth - a.worth)
    .reduce<{ h: Hit; thing: Thing }[]>((chosen, { h, thing }) => {
      const apart = chosen.every((c) => Math.abs(c.h.at - h.at) > 4.2);
      return thing && apart && chosen.length < 2 ? [...chosen, { h, thing }] : chosen;
    }, []);
  const seeing = falls.map(({ h, thing }) => {
    const since = h.at - 1.1;
    const [wx, wz] = h.dir;
    const spot: V3 = [thing.x + wx * 2, Math.max(3, thing.h * 0.55), thing.z + wz * 2];
    const tall: V3 = [thing.x, 9, thing.z];
    return {
      from: since,
      until: h.at + 1.7,
      of: () => [[thing.x, Math.min(3, thing.h), thing.z] as V3, spot, tall],
      // Across the way it falls, low down, so that it comes past the camera.
      takes: round([thing.x, thing.z], Math.atan2(wx, wz) + 1.1, 15, 1.7, since, 2.8, { look: tall, fov: 62 }, { look: spot, fov: 58 }), // prettier-ignore
    };
  });

  const both: V3 = mix(at(fx, fz, 9), at(hx, hz, 13), 0.55);
  const between: XZ = [(fx + hx) / 2, (fz + hz) / 2];
  const face: V3 = [hx, 20, hz];
  const inland = Math.atan2(hx - water[0], hz - water[1]);
  const marches = (from.marching + from.serenade) / 2;

  // prettier-ignore
  const plan: { from: number; takes: Take[]; of: (t: number) => readonly V3[] }[] = [
    // The hall where the build has failed.
    { from: 0, of: () => hall,
      takes: round([fx, fz], out + 0.35, 25, 3, 0, 3, { look: front, fov: 52 }, { look: at(fx, fz, 9), fov: 50 }, 0.2) },
    // The river, and what comes out of it.
    { from: 1.9, of: (t) => (t < from.rising + 1 ? [at(rx, rz, 2), at(rx, rz, 10)] : her(t).slice(0, 2)),
      takes: near(1.9, 4, { eye: [-17, 3.2, 57], look: [rx - 2, 6, rz], fov: 56 }, { eye: [-15, 3.2, 54.5], look: [rx - 2, 13, rz], fov: 56 }) },
    // Past the memorial, from its foot.
    { from: from.passing + 0.5, of: (t) => [...her(t), ...statue],
      takes: near(from.passing, 3.2, { eye: [-16, 2, 35], look: [3, 12, 32], fov: 60 }, { eye: [-15.6, 2, 36.4], look: [-0.5, 11, 23], fov: 60 }) },
    // Her face, on seeing it.
    { from: from.noticing + 0.2, of: (t) => [head(t)],
      takes: near(from.noticing, 3, { eye: [-13.5, 13, 42], look: [bx, 20.5, bz], fov: 30 }, { eye: [-13, 13, 41], look: [bx, 20.5, bz], fov: 27 }) },
    // The heel, over the statue's head.
    { from: from.regarding + 0.3, of: (t) => [...her(t), ...statue],
      takes: near(from.regarding, 4, { eye: [-15.6, 1.7, 36.6], look: [-1.6, 9.5, 25], fov: 60 }, { eye: [-14.4, 1.5, 35.6], look: [-1.9, 10, 25], fov: 62 }) },
    { from: from.singing - 0.8, of: (t) => her(t).slice(0, 2),
      takes: near(from.singing - 0.8, 4, { eye: [-16, 9, 39], look: [bx, 14.5, bz], fov: 46 }, { eye: [-13, 9, 41], look: [bx, 15, bz], fov: 42 }) },
    { from: from.marching + 0.9, of: her, takes: follows(p.there, 24, 2.6) },
    { from: marches, of: (t) => her(t).slice(0, 2), takes: follows(p.there, -20, 11) },
    // The hall and its guest.
    { from: from.serenade - 1.9, of: (t) => [...her(t).slice(0, 2), ...hall],
      takes: round(between, out + 0.3, 36, 5, from.serenade, 7, { look: both, fov: 60 }, { look: both, fov: 60 }, 0.1) },
    // The solo: the heels that keep the time, the hall coming down to it, and then her face as
    // she draws breath.
    { from: from.solo - 0.4, of: (t) => her(t),
      takes: round(p.hall.at, p.hall.heading + 0.5, 27, 7, from.solo, 9, { look: [hx, 10.5, hz], fov: 58 }, { look: [hx, 11.5, hz], fov: 52 }, 0.1) },
    { from: from.solo + 4 * BAR, of: (t) => [...her(t).slice(0, 2), ...hall],
      takes: round(between, out - 0.35, 38, 8, from.solo + 4 * BAR, 8, { look: both, fov: 60 }, { look: both, fov: 54 }, 0.25) },
    { from: from.holding - BAR, of: () => [face],
      takes: round(p.hall.at, p.hall.heading - 0.4, 30, 10, from.holding - BAR, 2.8, { look: [hx, 17.5, hz], fov: 46 }, { look: [hx, 19.5, hz], fov: 34 }, 0.15) },
    { from: from.holding + 0.3, of: () => [face],
      takes: round(p.hall.at, p.hall.heading + 0.55, 26, 12, from.holding, 5, { look: [hx, 18.5, hz], fov: 44 }, { look: [hx, 20, hz], fov: 36 }, 0.12) },
    // And the heel.
    { from: from.staying + BAR - BEAT, of: () => [[hx, 0.6, hz]],
      takes: round(p.hall.at, p.hall.heading + 0.7, 13, 1.6, from.staying + BAR, 6, { look: [hx, 2.4, hz], fov: 50 }, { look: [hx, 3, hz], fov: 54 }, 0.1) },
    { from: from.staying, of: (t) => [...her(t).slice(0, 2), ...hall],
      takes: round(between, out + 0.3, 36, 5, from.staying, 8, { look: both, fov: 58 }, { look: both, fov: 62 }) },
    { from: from.bowing - 0.3, of: () => [[hx, 19, hz], [hx, 10, hz], [hx, 3, hz]],
      takes: round(p.hall.at, p.hall.heading - 0.2, 30, 5, from.bowing, 4, { look: [hx, 12, hz], fov: 52 }, { look: [hx, 11, hz], fov: 48 }) },
    { from: from.homeward + 0.8, of: her, takes: follows(p.home, 22, 3) },
    { from: from.sinking - 1, of: () => [at(water[0], water[1], 15), at(water[0], water[1], 4)],
      takes: round(water, inland + 0.5, 30, 5, from.sinking, 4, { look: [water[0], 12, water[1]], fov: 52 }, { look: [water[0], 5, water[1]], fov: 48 }) },
    // And the city puts her back on her pedestal.
    { from: p.mends - 0.2, of: () => [...statue, at(MEMORIAL.x, MEMORIAL.z, 0.8)],
      takes: near(p.mends, 6, { eye: [-13.5, 2.4, 37], look: [MEMORIAL.x, 3.6, MEMORIAL.z], fov: 46 }, { eye: [-12, 2.2, 35], look: [MEMORIAL.x, 4, MEMORIAL.z], fov: 44 }) },
  ];
  for (const s of seeing) {
    // Then back to whichever of the two pictures of her walk was on.
    const [ahead, behind] = [follows(p.there, 24, 2.6), follows(p.there, -20, 11)];
    plan.push(s, { from: s.until, of: her, takes: s.until < marches ? ahead : behind });
  }
  plan.sort((a, b) => a.from - b.from);
  return plan.map(({ from: since, takes, of }, i) => ({
    from: since,
    at: best(takes, since, Math.min(plan[i + 1]?.from ?? p.lasts, since + 12), of, sight),
  }));
}

/** The picture at a moment, and which shot it is: a new one is cut to, not flown to. */
export function viewAt(shots: readonly Shot[], t: number): View & { shot: number } {
  let shot = 0;
  shots.forEach((s, i) => {
    if (t >= s.from) shot = i;
  });
  return { ...(shots[shot] as Shot).at(t), shot };
}
