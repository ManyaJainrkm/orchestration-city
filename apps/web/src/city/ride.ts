/**
 * Riding the city's bicycle, as numbers: how the pedals, the brake and the handlebars move it,
 * how the rider's legs follow the pedals, and how cars and people make way. Nobody is ever
 * hit: people step aside, and cars steer round, wait, or hurry on. Pure, so it is tested
 * without WebGL.
 */

export interface Ride {
  /** Metres a second, never negative: a bicycle does not ride backwards. */
  speed: number;
  /** How far the handlebars are turned, in radians to the left. */
  steer: number;
  /** How far bicycle and rider lean into the curve, in radians to the left. */
  lean: number;
  /** How far the pedals have turned, in radians. */
  crank: number;
  /** How far the wheels have rolled, in radians. */
  wheel: number;
  /** The pedals are being pushed; otherwise it rolls on by itself. */
  pushing: boolean;
}

export const STANDING: Ride = {
  speed: 0,
  steer: 0,
  lean: 0,
  crank: 0.6,
  wheel: 0,
  pushing: false,
};

/** Metres a second: about 38 km/h, twice a run and downhill in a dream. */
export const TOP_SPEED = 10.5;
const PUSH = 4.2;
const BRAKE = 11;
const ROLLING = 0.55;
export const WHEEL_RADIUS = 0.25;
/** Metres rolled for one turn of the pedals. */
const GEAR = 4.4;

const ease = (from: number, to: number, rate: number, dt: number) =>
  from + (to - from) * (1 - Math.exp(-rate * dt));

export interface RideInput {
  /** 1 pushes the pedals, -1 brakes, 0 lets it roll. */
  walk: number;
  /** -1 left to 1 right. */
  turn: number;
}

/** Radians a second it can turn: tight when slow, wide when fast, as on a real one. */
export const turnRate = (speed: number) => 1.9 / (1 + speed * 0.085);

/** One moment of riding. Returns the ride after it. */
export function ride(r: Ride, input: RideInput, dt: number): Ride {
  let { speed } = r;
  if (input.walk > 0) speed += PUSH * (1 - (speed / TOP_SPEED) ** 2) * dt;
  else speed = Math.max(0, speed - (input.walk < 0 ? BRAKE : ROLLING) * dt);
  speed = Math.min(TOP_SPEED, speed);
  const pushing = input.walk > 0;
  const rolled = speed * dt;
  return {
    speed,
    steer: ease(r.steer, -input.turn * (0.5 / (1 + speed * 0.16)), 9, dt),
    lean: ease(r.lean, -input.turn * Math.min(0.34, speed * 0.045), 6, dt),
    crank: pushing ? r.crank + Math.max(rolled / GEAR, dt * 0.35) * Math.PI * 2 : r.crank,
    wheel: r.wheel + rolled / WHEEL_RADIUS,
    pushing,
  };
}

// ---------------------------------------------------------------- the rider's limbs

/**
 * The two angles of a limb that hangs down from its joint and reaches a point `y` up and `z`
 * ahead of it: the upper part's, and the lower part's relative to it. `bend` is 1 for a knee,
 * which folds back, and -1 for an elbow, which folds forward. Out of reach, it stretches.
 */
export function reach(
  y: number,
  z: number,
  upper: number,
  lower: number,
  bend: 1 | -1,
): [upper: number, lower: number] {
  const most = (upper + lower) * 0.999;
  const least = Math.abs(upper - lower) * 1.001 + 0.001;
  const d = Math.min(most, Math.max(least, Math.hypot(y, z)));
  const toward = Math.atan2(-z, -y);
  const open = Math.acos((upper * upper + d * d - lower * lower) / (2 * upper * d));
  const inside = Math.acos((upper * upper + lower * lower - d * d) / (2 * upper * lower));
  return [toward - bend * open, bend * (Math.PI - inside)];
}

// ---------------------------------------------------------------- making way

/** How much room each kind gives: metres aside, and metres ahead at which they begin. */
export interface Room {
  clear: number;
  from: number;
  /** Which way when both are free: cars to the middle of the road, not onto the pavement. */
  prefers: "left" | "right";
}
export const CAR_ROOM: Room = { clear: 2, from: 17, prefers: "left" };
export const PERSON_ROOM: Room = { clear: 1.15, from: 7, prefers: "right" };

/**
 * How far to the right of its own line something should be, so that the visitor has room:
 * negative is to the left. `ahead` and `side` are where the visitor is from that line, along
 * its way and to its right; `was` is how far aside it is now, so it does not change its mind
 * halfway unless the visitor moves over to that side.
 */
export function aside(ahead: number, side: number, was: number, room: Room): number {
  const { clear, from, prefers } = room;
  const far = Math.abs(ahead);
  if (far > from || Math.abs(side) > clear) return 0;
  // All the way over well before they meet, and back again once past.
  const need = Math.min(1, (from - far) / (from * 0.45));
  const beside = Math.abs(side) > clear * 0.45;
  const toRight = beside ? side < 0 : Math.abs(was) > 0.15 ? was > 0 : prefers === "right";
  return need * (toRight ? clear + side : side - clear);
}

/** Moves toward where it should be, quickly enough to be out of the way of a fast bicycle. */
export const giveWay = (was: number, to: number, dt: number) => {
  const next = ease(was, to, to === 0 ? 1.6 : 4.5, dt);
  return Math.abs(next) < 0.004 && to === 0 ? 0 : next;
};

// ---------------------------------------------------------------- driving

/** What a car is doing now. */
export interface Car {
  /** Metres to the right of its own line. */
  aside: number;
  /** Metres a second. */
  speed: number;
  /** How hard it brakes, 0 to 1: its lights show it. */
  braking: number;
}

/** A place as the driver sees it: metres ahead, and to the right of the car's own line. */
export interface Seen {
  ahead: number;
  side: number;
}

export interface Road {
  /** The visitor, or null when they are nowhere near. */
  visitor: Seen | null;
  /** Points from the camera to the visitor: nothing may stop between the two. */
  sight: readonly Seen[];
  /** The visitor's speed along the car's way: negative when they come toward it. */
  visitorSpeed: number;
  /** Metres to the next car in the same lane, and to the next one coming the other way. */
  next: number;
  oncoming: number;
  /** The fastest the lane can be taken here (lanes.ts). */
  limit: number;
}

/** Half a car's length, and how far from its middle line nothing may be when it passes. */
const HALF = 2;
const WIDE = 1.6;
/** The room left when it stops, and between two cars from middle to middle. */
const STOPS = 1.2;
const QUEUE = 6.5;
/** How far over it can squeeze with another car coming the other way: to its left, and right. */
const SQUEEZE = { left: 1.3, kerb: 1 };
/** The fastest it goes to get out of the way, over its usual speed. */
const HURRY = 7;

/**
 * One moment of driving. The car goes round the visitor when it can. When it cannot, because
 * another comes the other way or they stand across the road, it stops and waits; when they
 * come up behind it, it goes faster. It never halts between the visitor and the camera.
 */
export function driveOn(car: Car, usual: number, road: Road, dt: number): void {
  const { visitor, sight, visitorSpeed, next, oncoming } = road;
  let want = 0;
  let limit = Math.min(usual, road.limit);
  if (visitor) {
    const behind = visitor.ahead < 0;
    const together = visitorSpeed > 0.5;
    // One going the same way is seen earlier, and one behind only matters once it is close.
    const from = behind ? 8 : together ? 26 : CAR_ROOM.from;
    want = aside(visitor.ahead, visitor.side, car.aside, { ...CAR_ROOM, from });
    const inLane = Math.abs(car.aside) < 0.4;
    if (inLane && !behind && visitorSpeed > usual - 1) want = 0;
    else if (want < 0 && oncoming < 26 && car.aside > -SQUEEZE.left - 0.1) {
      // One riding at it cannot be waited for: it squeezes over as far as it can.
      if (visitorSpeed < -2 && visitor.side < -0.15)
        want = Math.min(SQUEEZE.kerb, CAR_ROOM.clear + visitor.side);
      else if (visitorSpeed < -2 || visitor.side > CAR_ROOM.clear - SQUEEZE.left)
        want = Math.max(want, -SQUEEZE.left);
      else if (inLane) want = 0;
    }
    if (behind && together && visitor.ahead > -18 && Math.abs(visitor.side) < 2.6)
      limit = Math.min(road.limit * 1.2, usual + HURRY, Math.max(usual, visitorSpeed + 2.5));
  }
  car.aside = giveWay(car.aside, want, dt);

  // Where the line from the camera to the visitor crosses the car's path, if it does.
  let [first, last] = [Infinity, -Infinity];
  for (const { ahead, side } of sight) {
    if (Math.abs(side - car.aside) > WIDE) continue;
    first = Math.min(first, ahead);
    last = Math.max(last, ahead);
  }
  const upTo = (metres: number) => Math.max(0, metres - HALF - STOPS);
  if (first > HALF) limit = Math.min(limit, upTo(first));
  else if (last > -HALF && visitor) {
    // Already in between: on past them, unless the visitor is what is in front.
    const facing = visitor.ahead > 0 && Math.abs(visitor.side - car.aside) < WIDE;
    limit = facing ? Math.min(limit, upTo(visitor.ahead)) : usual + HURRY;
  }
  limit = Math.min(limit, Math.max(0, next - QUEUE) * 1.2);

  const before = car.speed;
  car.speed += Math.max(-14 * dt, Math.min(4 * dt, limit - car.speed));
  if (car.speed < 0.02 && limit === 0) car.speed = 0;
  const brakes = car.speed < before - 1.5 * dt || car.speed < 0.3 ? 1 : 0;
  car.braking += (brakes - car.braking) * (1 - Math.exp(-dt * 10));
}
