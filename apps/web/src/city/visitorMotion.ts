/**
 * What the visitor is doing, moment by moment (checklist 4.6 to 4.14), as numbers for her
 * 3D pose (cast.ts, visitorPose). Pure and fed only numbers, so it is tested without WebGL.
 *
 *   - Running: the stride advances with the distance actually covered, so her feet never
 *     slide or run on the spot; a sprint lengthens the stride as well as quickening it.
 *   - Starting and stopping: the gait eases up and down with her real speed (CityView eases
 *     the speed), and on stopping her chest rocks forward and settles.
 *   - Turning: she leans into it; turning on the spot, her head leads and her feet take
 *     small steps.
 *   - Standing: she breathes, shifts her weight, and every few seconds does something on
 *     an uneven rhythm: looks round, adjusts her straps, tugs her coat, touches her hair,
 *     stretches. Near a hall she first looks up at it.
 *   - Stepping down to lower ground mid-run: a short wobble.
 */
import type { VisitorState } from "./cast.ts";

export interface VisitorInput {
  /** Seconds since the last update. */
  dt: number;
  /** Metres a second along her heading; negative walks backwards. */
  speed: number;
  /** Turn input, -1 left to 1 right. */
  turning: number;
  /** True when a hall is close: her first idle look is up at it. */
  nearHall?: boolean;
  /** True on the frame her feet drop to lower ground. */
  stepDown?: boolean;
  /** True while she sits, or sits down; false stands her up again. */
  seated?: boolean;
  /** Where she looks while seated, in radians to her left. */
  looking?: number;
}

/** Running speed (CityView's RUN_SPEED) that counts as a full gait. */
const RUN = 5.2;

type Beat = readonly [
  what: VisitorState["gesture"] | "lookL" | "lookR" | "lookUp",
  seconds: number,
];
const VARIATIONS: readonly (readonly Beat[])[] = [
  [
    ["lookL", 1.6],
    ["lookR", 1.8],
  ],
  [["strap", 1.8]],
  [["tug", 1.2]],
  [["hair", 1.6]],
  [["stretch", 2.0]],
  [
    ["lookR", 1.0],
    ["lookL", 1.0],
  ],
];

export class VisitorAnimator {
  private readonly state: VisitorState = {
    gait: 0,
    phase: 0,
    lean: 0,
    headYaw: 0,
    headPitch: 0,
    gesture: "none",
    amount: 0,
    time: 0,
    wobble: 0,
    shift: 0,
    sit: 0,
  };
  private idle = 0;
  private next = 4.5;
  private variation = 0;
  private beats: { list: readonly Beat[]; i: number; t: number } | null = null;
  private settle = 0;
  private lookedUp = false;

  update(input: VisitorInput): VisitorState {
    const st = this.state;
    const { dt } = input;
    st.time += dt;
    const speed = Math.abs(input.speed);
    const target = speed / RUN;
    const before = st.gait;
    st.gait += (target - st.gait) * (1 - Math.exp(-dt * 10));
    if (target === 0 && st.gait < 0.01) st.gait = 0;
    // Stride length grows with speed: about 2.6 m a cycle running, longer sprinting.
    const stride = 2.0 + 0.12 * speed;
    st.phase += (input.speed * dt * Math.PI * 2) / stride;
    // Turning on the spot: small steps.
    if (speed < 0.3 && input.turning !== 0) {
      st.phase += dt * 6;
      st.gait = Math.max(st.gait, 0.12);
    }
    st.lean += (input.turning * Math.min(1, st.gait + 0.3) - st.lean) * (1 - Math.exp(-dt * 6));
    // Stopping: the chest rocks forward and settles.
    if (before > 0.5 && target < 0.1) this.settle = 1;
    this.settle = Math.max(0, this.settle - dt * 2.5);
    // A wobble down a kerb.
    if (input.stepDown && speed > 0.5) st.wobble = 1;
    st.wobble = Math.max(0, st.wobble - dt * 2.2);

    // About half a second down, and up again.
    const sit = input.seated ? 1 : 0;
    st.sit += Math.sign(sit - st.sit) * Math.min(Math.abs(sit - st.sit), dt * 2.2);

    let yaw = input.turning * 0.35;
    let pitch = 0;
    if (input.seated) {
      this.idle = 0;
      this.beats = null;
      st.gesture = "none";
      st.amount = 0;
      yaw = input.looking ?? 0;
    } else if (speed > 0.15 || input.turning !== 0) {
      this.idle = 0;
      this.beats = null;
      this.next = 4.5;
      st.amount = Math.max(0, st.amount - dt * 4);
      if (st.amount === 0) st.gesture = "none";
    } else {
      this.idle += dt;
      st.shift = Math.sin(this.idle * 0.45);
      if (!this.beats && this.idle >= this.next) {
        const list: readonly Beat[] =
          input.nearHall && !this.lookedUp
            ? [["lookUp", 2.6]]
            : (VARIATIONS[this.variation++ % VARIATIONS.length] ?? []);
        if (input.nearHall) this.lookedUp = true;
        this.beats = { list, i: 0, t: 0 };
      }
      if (this.beats) {
        const b = this.beats;
        b.t += dt;
        let beat = b.list[b.i];
        while (beat && b.t >= beat[1]) {
          b.t -= beat[1];
          b.i++;
          beat = b.list[b.i];
        }
        if (beat) {
          const [what, length] = beat;
          // Ease in and out of each beat.
          const k = Math.max(0, Math.min(1, b.t / 0.35, (length - b.t) / 0.35));
          if (what === "lookL") yaw = 0.85 * k;
          else if (what === "lookR") yaw = -0.85 * k;
          else if (what === "lookUp") pitch = -0.45 * k;
          else {
            st.gesture = what;
            st.amount = k;
          }
        } else {
          this.beats = null;
          this.idle = 0;
          st.gesture = "none";
          st.amount = 0;
          // Uneven gaps between variations, so it never feels like a metronome.
          this.next = 5 + ((this.variation * 2.7) % 4);
        }
      }
    }
    st.headYaw += (yaw - st.headYaw) * (1 - Math.exp(-dt * 7));
    st.headPitch = pitch - 0.12 * Math.sin(this.settle * Math.PI) * this.settle;
    return st;
  }
}
