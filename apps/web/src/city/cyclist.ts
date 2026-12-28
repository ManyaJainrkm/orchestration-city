/**
 * Getting on the bicycle, riding it and getting off again. One bicycle: it waits where it was
 * left, and comes along when the visitor calls it from further away.
 */
import type { Solid } from "./layout.ts";
import { ride, type Ride, STANDING, turnRate } from "./ride.ts";
import type { Spot } from "./riderPose.ts";
import { visitor } from "./Crowd.tsx";
import { canStand, facing, groundAt, move, type Walker } from "./walk.ts";

/** Seconds to hop on or off. */
const HOP = 0.45;
/** A bicycle left within this many metres is walked to; from further away it comes along. */
const NEARBY = 4;
/** Half the distance between the wheels, for the slope it stands on. */
const HALF = 0.42;
/** Room for the handlebars; where the visitor already stands closer to a wall, less will do. */
const MARGIN = 0.55;
/** The longest step at once, so a fast ride never jumps over a post. */
const STEP = 0.25;

/** Where the bicycle was left, kept while the visitor is inside a hall. */
let left: Walker | null = null;

const spot = (w: Walker): Spot => ({ ...w, ground: groundAt(w.x, w.z) });

/** The paving is a little above the ground it lies on; the tyres roll on top of it. */
const onWheels = (w: Walker): Spot => ({ ...w, ground: groundAt(w.x, w.z) + 0.04 });

/** How steeply the ground rises along the bicycle, in radians. */
function slopeAt(w: Walker): number {
  const [fx, fz] = facing(w.heading);
  const rise =
    groundAt(w.x + fx * HALF, w.z + fz * HALF) - groundAt(w.x - fx * HALF, w.z - fz * HALF);
  return Math.atan2(rise, HALF * 2);
}

export class Cyclist {
  on = false;
  #ride: Ride = STANDING;
  #spin = 0;
  /** Where it will wait once the visitor has ridden into a hall. */
  #waits: Walker | null = null;

  constructor(solids: readonly Solid[]) {
    visitor.mounted = 0;
    visitor.bicycle = null;
    if (left && canStand(left.x, left.z, solids)) this.#stand(left);
  }

  #stand(at: Walker) {
    visitor.bicycle = { ...onWheels(at), ride: this.#ride, slope: slopeAt(at), stands: true };
    left = { x: at.x, z: at.z, heading: at.heading };
  }

  /** Onto the saddle: from now on the visitor is where the bicycle is. */
  mount(w: Walker): Walker {
    const waits = visitor.bicycle;
    const near = waits && Math.hypot(waits.x - w.x, waits.z - w.z) < NEARBY;
    const at = near ? { x: waits.x, z: waits.z, heading: waits.heading } : w;
    visitor.feet = { ...spot(w), heading: visitor.heading };
    this.#ride = { ...STANDING, crank: this.#ride.crank };
    this.#spin = 0;
    this.on = true;
    this.#stand(at);
    return at;
  }

  /** Off it, to its left if there is room, and it waits on its stand. */
  dismount(w: Walker, solids: readonly Solid[]): Walker {
    this.on = false;
    this.#ride = { ...STANDING, crank: this.#ride.crank };
    this.#stand(w);
    const [fx, fz] = facing(w.heading);
    for (const side of [0.55, -0.55]) {
      const [x, z] = [w.x + fz * side, w.z - fx * side];
      if (canStand(x, z, solids)) return { x, z, heading: w.heading };
    }
    return w;
  }

  /** Straight to somewhere else, as when a hall is picked from the list. */
  arrive() {
    this.#ride = { ...this.#ride, speed: 0, steer: 0, lean: 0 };
    this.#spin = 0;
  }

  /**
   * One frame of riding. `turned` is how far the view was dragged round, `swiped` how far a
   * finger pulled the street along, which speeds up or brakes as the keys do.
   */
  pedal(
    w: Walker,
    input: { walk: number; turn: number; turned: number; swiped: number },
    dt: number,
    solids: readonly Solid[],
  ): Walker {
    const before = this.#ride;
    // The first moment is spent getting on.
    const walk = visitor.mounted < 1 && input.walk > 0 ? 0 : input.walk;
    const next = ride(before, { walk, turn: input.turn }, dt);
    const speed = Math.max(0, Math.min(10.5, next.speed + input.swiped * 1.5));
    this.#spin += (input.turn * turnRate(speed) - this.#spin) * (1 - Math.exp(-dt * 10));
    if (input.turn === 0 && Math.abs(this.#spin) < 0.01) this.#spin = 0;
    const turn = this.#spin * dt + input.turned;
    const forward = speed * dt;
    const margin = canStand(w.x, w.z, solids, MARGIN) ? MARGIN : undefined;
    const steps = Math.max(1, Math.ceil(forward / STEP));
    let now = w;
    for (let k = 0; k < steps; k++) now = move(now, forward / steps, turn / steps, solids, margin);
    // Against a wall it stops, or slides along at the speed that is left.
    const rolled = Math.hypot(now.x - w.x, now.z - w.z);
    this.#ride = { ...next, speed: dt > 0 ? Math.min(speed, rolled / dt + 0.4) : speed };
    return now;
  }

  /** After the frame's movement: the figure and the bicycle where they belong. */
  show(w: Walker, dt: number) {
    const to = this.on ? 1 : 0;
    const step = dt / HOP;
    visitor.mounted += Math.max(-step, Math.min(step, to - visitor.mounted));
    if (Math.abs(to - visitor.mounted) < 1e-3) visitor.mounted = to;
    if (!this.on) {
      if (visitor.mounted > 0) visitor.feet = { ...spot(w) };
      return;
    }
    const slope = slopeAt(w);
    const was = visitor.bicycle?.slope ?? slope;
    visitor.bicycle = {
      ...onWheels(w),
      ride: this.#ride,
      slope: was + (slope - was) * (1 - Math.exp(-dt * 12)),
      stands: visitor.mounted < 0.4,
    };
    left = this.#waits ?? { x: w.x, z: w.z, heading: w.heading };
  }

  /** Riding in through a hall's gates: the bicycle stays outside, where it is put. */
  goIn(waits: Walker) {
    if (this.on) this.#waits = waits;
  }

  /** The page closes; the bicycle is still there on coming back. */
  leave() {
    visitor.bicycle = null;
    visitor.mounted = 0;
  }

  get speed() {
    return this.#ride.speed;
  }
  get moving(): { speed: number; pushing: boolean } | null {
    return this.on ? { speed: this.#ride.speed, pushing: this.#ride.pushing } : null;
  }
}
