import { expect, it } from "vitest";
import { Matrix4, Vector3 } from "three";
import { Rig } from "../src/city/characters.ts";
import {
  aside,
  type Car,
  CAR_ROOM,
  driveOn,
  giveWay,
  PERSON_ROOM,
  reach,
  ride,
  type Ride,
  STANDING,
  TOP_SPEED,
  turnRate,
} from "../src/city/ride.ts";
import {
  BARS,
  between,
  CRANK,
  CRANK_LENGTH,
  riderPose,
  rolling,
  SADDLE,
} from "../src/city/riderPose.ts";
import { VISITOR_SKELETON } from "../src/city/visitorFigure.ts";
import { bell, freewheel, RATE } from "../src/sound/textures.ts";

const DT = 1 / 60;
const go = (r: Ride, walk: number, seconds: number, turn = 0) => {
  let now = r;
  for (let t = 0; t < seconds; t += DT) now = ride(now, { walk, turn }, DT);
  return now;
};

it("speeds up while the pedals are pushed, up to a top speed well over a run", () => {
  const one = go(STANDING, 1, 1);
  const four = go(STANDING, 1, 4);
  const long = go(STANDING, 1, 30);
  expect(one.speed).toBeGreaterThan(3);
  expect(four.speed).toBeGreaterThan(8);
  expect(long.speed).toBeLessThanOrEqual(TOP_SPEED);
  expect(long.speed).toBeGreaterThan(TOP_SPEED * 0.98);
  expect(TOP_SPEED).toBeGreaterThan(5.2 * 1.8);
});

it("rolls on when the feet rest, and the brake stops it soon without going back", () => {
  const fast = go(STANDING, 1, 10);
  const rolling = go(fast, 0, 3);
  expect(rolling.speed).toBeGreaterThan(fast.speed - 2);
  expect(rolling.crank).toBe(fast.crank);
  expect(rolling.wheel).toBeGreaterThan(fast.wheel);
  const braked = go(fast, -1, 1.1);
  expect(braked.speed).toBe(0);
  expect(go(braked, -1, 5).speed).toBe(0);
});

it("leans and steers into the curve, and turns wider the faster it goes", () => {
  const left = go(go(STANDING, 1, 4), 1, 1, -1);
  const right = go(go(STANDING, 1, 4), 1, 1, 1);
  expect(left.lean).toBeGreaterThan(0.2);
  expect(right.lean).toBeCloseTo(-left.lean);
  expect(left.steer).toBeGreaterThan(0);
  expect(go(left, 1, 2).lean).toBeCloseTo(0, 2);
  expect(turnRate(TOP_SPEED)).toBeLessThan(turnRate(0) * 0.6);
});

it("bends a limb so that its end is where it should be", () => {
  for (const bend of [1, -1] as const)
    for (const [y, z] of [
      [-0.4, 0.15],
      [-0.25, 0.1],
      [-0.3, -0.1],
    ] as const) {
      const [a, b] = reach(y, z, 0.25, 0.23, bend);
      const at = (angle: number, length: number) => [
        -Math.cos(angle) * length,
        -Math.sin(angle) * length,
      ];
      const [y1 = 0, z1 = 0] = at(a, 0.25);
      const [y2 = 0, z2 = 0] = at(a + b, 0.23);
      expect(y1 + y2).toBeCloseTo(y);
      expect(z1 + z2).toBeCloseTo(z);
      expect(Math.sign(b)).toBe(bend);
    }
});

it("keeps the feet on the pedals and the hands on the bars all the way round", () => {
  const rig = new Rig(VISITOR_SKELETON);
  const at = (bone: "shinL" | "shinR" | "foreL" | "foreR", down: number) =>
    new Vector3(0, -down, 0).applyMatrix4(rig.bones.get(bone) ?? new Matrix4());
  for (let k = 0; k < 12; k++) {
    const r = { ...STANDING, crank: (k / 12) * Math.PI * 2, speed: 5, pushing: true };
    rig.pose(riderPose(r, 0), new Matrix4());
    for (const [bone, phase] of [
      ["shinL", 0],
      ["shinR", Math.PI],
    ] as const) {
      const foot = at(bone, 0.235);
      const angle = r.crank + phase;
      expect(foot.y).toBeCloseTo(CRANK[1] - Math.cos(angle) * CRANK_LENGTH + 0.02, 1);
      expect(Math.abs(foot.z - (CRANK[2] - Math.sin(angle) * CRANK_LENGTH))).toBeLessThan(0.03);
    }
    for (const bone of ["foreL", "foreR"] as const) {
      const hand = at(bone, 0.17);
      expect(Math.abs(hand.y - BARS[1])).toBeLessThan(0.06);
      expect(Math.abs(hand.z - BARS[2])).toBeLessThan(0.06);
      expect(Math.abs(Math.abs(hand.x) - BARS[0])).toBeLessThan(0.06);
    }
    const hips = new Vector3().applyMatrix4(rig.bones.get("hips") ?? new Matrix4());
    expect(hips.z).toBeCloseTo(SADDLE[2]);
    expect(hips.y).toBeGreaterThan(SADDLE[1]);
  }
});

it("goes from standing to sitting without a jump", () => {
  const standing = { angles: { head: [0.1, 0, 0] as [number, number, number] }, lift: 0 };
  const sitting = riderPose(STANDING, 0);
  expect(between(standing, sitting, 0)).toBe(standing);
  expect(between(standing, sitting, 1)).toBe(sitting);
  const half = between(standing, sitting, 0.5);
  expect(half.lift).toBeCloseTo(sitting.lift / 2);
  expect(half.ahead).toBeCloseTo(SADDLE[2] / 2);
});

it("leans the way it steers, and lifts its nose uphill", () => {
  const at = { x: 0, z: 0, ground: 0, heading: 0 };
  // Facing +z, +x is on the left.
  const top = new Vector3(0, 1, 0).applyMatrix4(rolling(at, 0.3, 0, new Matrix4()));
  expect(top.x).toBeGreaterThan(0.2);
  const nose = new Vector3(0, 0, 1).applyMatrix4(rolling(at, 0, 0.3, new Matrix4()));
  expect(nose.y).toBeGreaterThan(0.2);
});

/** How close something driving along +z comes to a visitor `side` metres to its right. */
function closest(side: number, speed: number, visitorSpeed: number, room: typeof CAR_ROOM) {
  let moved = 0;
  let nearest = Infinity;
  for (let ahead = 40; ahead > -40; ahead -= (speed + visitorSpeed) * DT) {
    moved = giveWay(moved, aside(ahead, side, moved, room), DT);
    // Beside each other: that is when the room counts.
    if (Math.abs(ahead) < 1.6) nearest = Math.min(nearest, Math.abs(side - moved));
  }
  return { nearest, moved };
}

it("has cars out of the way of the fastest ride, wherever in the lane it comes", () => {
  for (const speed of [5, 8])
    for (const side of [-1.9, -1, -0.4, 0, 0.4, 1, 1.9]) {
      const { nearest, moved } = closest(side, speed, TOP_SPEED, CAR_ROOM);
      expect(nearest, `${String(side)} at ${String(speed)}`).toBeGreaterThan(1.45);
      // And all but back in their lane 40 metres on.
      expect(Math.abs(moved)).toBeLessThan(0.2);
      // One coming up from behind a slow ride goes round it just as well.
      expect(closest(side, speed, -3, CAR_ROOM).nearest).toBeGreaterThan(1.45);
    }
});

it("has people step aside too, and leaves those further off alone", () => {
  for (const side of [-0.8, -0.2, 0, 0.3, 0.9])
    expect(closest(side, 1.2, TOP_SPEED, PERSON_ROOM).nearest).toBeGreaterThan(0.75);
  expect(aside(3, 4, 0, CAR_ROOM)).toBe(0);
  expect(aside(30, 0, 0, CAR_ROOM)).toBe(0);
});

it("sends cars to the middle of the road and people to their right, when both are free", () => {
  expect(aside(3, 0, 0, CAR_ROOM)).toBeLessThan(0);
  expect(aside(3, 0, 0, PERSON_ROOM)).toBeGreaterThan(0);
  // Whoever has begun to step one way goes on that way.
  expect(aside(3, 0.1, 0.6, CAR_ROOM)).toBeGreaterThan(0);
});

it("rings twice, and the freewheel ticks evenly", () => {
  const ding = bell();
  const loud = (from: number, to: number) => {
    let sum = 0;
    for (let i = Math.floor(from * RATE); i < to * RATE; i++) sum += (ding[i] ?? 0) ** 2;
    return sum;
  };
  expect(loud(0.17, 0.2)).toBeGreaterThan(loud(0.13, 0.16));
  expect(Math.abs(ding[ding.length - 1] ?? 1)).toBeLessThan(1e-3);
  const ticks = freewheel(() => 0.5);
  expect(ticks).toHaveLength(RATE);
  let starts = 0;
  for (let i = 1; i < ticks.length; i++) {
    const quiet = ticks.slice(Math.max(0, i - 200), i).every((v) => Math.abs(v) < 0.02);
    if (quiet && Math.abs(ticks[i] ?? 0) > 0.02) starts++;
  }
  expect(starts).toBeGreaterThanOrEqual(23);
  expect(starts).toBeLessThanOrEqual(25);
});

/**
 * A car on a straight road, from 60 metres behind the start, and a visitor who goes along it
 * (`along` is the car's way) or stands. The camera hangs `back` metres behind the visitor.
 */
function drive(options: {
  usual?: number;
  /** The visitor's place at a time: metres along the road, to the right, and their speed. */
  visitor: (t: number) => { ahead: number; side: number; speed: number };
  /** Where the camera is from the visitor. */
  camera?: { ahead: number; side: number };
  oncoming?: (t: number, at: number) => number;
  next?: (t: number, at: number) => number;
  seconds?: number;
}) {
  const { usual = 6, camera = { ahead: -7.5, side: 0 }, seconds = 30 } = options;
  const car: Car = { aside: 0, speed: usual, braking: 0 };
  let nearest = Infinity;
  let hidden = 0;
  let slowest = Infinity;
  let fastest = 0;
  let furthest = 0;
  let at = -60;
  for (let t = 0; t < seconds; t += DT) {
    const v = options.visitor(t);
    const seen = { ahead: v.ahead - at, side: v.side };
    const eye = { ahead: seen.ahead + camera.ahead, side: seen.side + camera.side };
    driveOn(
      car,
      usual,
      {
        visitor: Math.abs(seen.ahead) < 60 ? seen : null,
        sight: Array.from({ length: 9 }, (_, k) => ({
          ahead: eye.ahead + ((seen.ahead - eye.ahead) * k) / 8,
          side: eye.side + ((seen.side - eye.side) * k) / 8,
        })),
        limit: 30,
        visitorSpeed: v.speed,
        next: options.next?.(t, at) ?? Infinity,
        oncoming: options.oncoming?.(t, at) ?? Infinity,
      },
      DT,
    );
    at += car.speed * DT;
    // The visitor from the car's body: 1.7 metres wide and 4 long.
    const beside = Math.max(0, Math.abs(v.side - car.aside) - 0.85);
    const before = Math.max(0, Math.abs(v.ahead - at) - 2);
    nearest = Math.min(nearest, Math.hypot(beside, before));
    for (let k = 0; k <= 10; k++) {
      const a = eye.ahead + ((seen.ahead - eye.ahead) * k) / 10 - (at - (v.ahead - seen.ahead));
      const s = eye.side + ((seen.side - eye.side) * k) / 10;
      if (Math.abs(a) < 2 && Math.abs(s - car.aside) < 0.85) {
        hidden += DT;
        break;
      }
    }
    furthest = Math.max(furthest, -car.aside);
    slowest = Math.min(slowest, car.speed);
    fastest = Math.max(fastest, car.speed);
  }
  return { nearest, hidden, slowest, fastest, furthest, at, car };
}

it("has cars go round someone standing in the lane, without a stop or a scratch", () => {
  for (const side of [-1.2, 0, 1.2]) {
    const seen = drive({ visitor: () => ({ ahead: 0, side, speed: 0 }) });
    expect(seen.nearest).toBeGreaterThan(0.7);
    expect(seen.hidden).toBe(0);
    expect(seen.at).toBeGreaterThan(60);
    expect(Math.abs(seen.car.aside)).toBeLessThan(0.05);
  }
});

it("has cars wait behind the visitor while another comes the other way", () => {
  // The other car takes ten seconds to pass.
  const seen = drive({
    visitor: () => ({ ahead: 0, side: 0, speed: 0 }),
    oncoming: (t) => (t < 16 ? 12 : Infinity),
  });
  expect(seen.slowest).toBeLessThan(0.05);
  expect(seen.nearest).toBeGreaterThan(0.7);
  expect(seen.hidden).toBe(0);
  expect(seen.at).toBeGreaterThan(20); // and then it goes round
});

it("stops cars short of the line between the camera and a visitor across the road", () => {
  const seen = drive({
    visitor: () => ({ ahead: 0, side: 5, speed: 0 }),
    camera: { ahead: 0, side: -9 },
  });
  expect(seen.slowest).toBeLessThan(0.01);
  expect(seen.hidden).toBe(0);
  expect(seen.at).toBeLessThan(-3);
  expect(seen.car.braking).toBeGreaterThan(0.9);
});

it("has cars speed up when the bicycle comes up behind them, and slow down again after", () => {
  // Out of a side street behind it, far faster than it goes.
  const seen = drive({
    visitor: (t) => ({ ahead: -72 + Math.min(t, 8) * 9.5, side: 0, speed: t < 8 ? 9.5 : 0 }),
  });
  expect(seen.fastest).toBeGreaterThan(9.5);
  expect(seen.nearest).toBeGreaterThan(2);
  expect(seen.car.speed).toBeCloseTo(6, 1);
});

it("never lets a car near a bicycle coming at it, or keep up with one ahead", () => {
  for (const side of [-1.5, 0, 1.5]) {
    const toward = drive({
      visitor: (t) => ({ ahead: 40 - TOP_SPEED * t, side, speed: -TOP_SPEED }),
      camera: { ahead: 8, side: 0 },
    });
    expect(toward.nearest).toBeGreaterThan(0.5);
    const ahead = drive({ visitor: (t) => ({ ahead: -30 + 5.6 * t, side, speed: 5.6 }) });
    expect(ahead.nearest).toBeGreaterThan(3);
    expect(ahead.hidden).toBe(0);
  }
});

it("slows cars down for a bend, even with a bicycle behind them", () => {
  const car: Car = { aside: 0, speed: 6, braking: 0 };
  const road = { visitor: { ahead: -6, side: 0 }, sight: [], visitorSpeed: 9 };
  for (let t = 0; t < 2; t += DT)
    driveOn(car, 6, { ...road, next: Infinity, oncoming: Infinity, limit: 3 }, DT);
  expect(car.speed).toBeCloseTo(3.6, 1);
});

it("has cars squeeze past a bicycle riding at them while another comes the other way", () => {
  for (const side of [-0.4, 0, 0.7, 1.4]) {
    const seen = drive({
      visitor: (t) => ({ ahead: 40 - TOP_SPEED * t, side, speed: -TOP_SPEED }),
      camera: { ahead: 8, side: 0 },
      oncoming: () => 5,
    });
    expect(seen.nearest).toBeGreaterThan(0.3);
    // The other car's side is 2.55 metres from this one's line.
    expect(seen.furthest).toBeLessThan(2.55 - 0.85);
  }
});

it("keeps cars in one lane apart, and waiting cars wait for as long as it takes", () => {
  // The car in front stands still for good.
  const seen = drive({
    visitor: () => ({ ahead: 1e4, side: 1e4, speed: 0 }),
    next: (_, at) => 0 - at,
  });
  expect(seen.at).toBeLessThan(-6);
  expect(seen.at).toBeGreaterThan(-9);
  expect(seen.car.speed).toBeLessThan(0.1);
});
