/**
 * Who lives in the city (checklist 7.13), and the visitor herself, as 3D figures
 * (characters.ts). Every passer-by has their own silhouette: a girl in a red beret and navy
 * coat, a gentleman in a brown trench coat and scarf, a woman with a long ponytail carrying
 * flowers, an old man in a flat cap with a cane, a musician with a violin case, a dog walker
 * and her terrier, a couple hand in hand, a shopper with a baguette, a reader, a woman in a
 * straw hat, and a cyclist with a basket of flowers. Then the people who stay put: café
 * sitters, two people talking, an accordion player, a bench sitter, someone waiting at the
 * crossing, a florist and a baker in aprons, a window shopper and a neighbour waving.
 *
 * The visitor's pose is blended here from her animation state (visitorMotion.ts): her run,
 * her breathing and the little things she does when she stands still.
 */
import {
  type Activity,
  CLOTH,
  HAIR,
  type Look,
  type Model,
  person,
  type Piece,
  type Pose,
  SKIN,
  type Tones,
} from "./characters.ts";

const BERET_GIRL: Look = {
  skin: SKIN.fair,
  hair: HAIR.brown,
  style: "bob",
  hat: "beret",
  hatTones: CLOTH.red,
  coat: CLOTH.navy,
  hem: 0.22,
  skirt: CLOTH.plum,
  legs: CLOTH.dark,
  scarf: CLOTH.cream,
  held: "none",
  build: 0.17,
  scale: 0.94,
};
const GENTLEMAN: Look = {
  skin: SKIN.warm,
  hair: HAIR.black,
  style: "short",
  hat: "none",
  coat: CLOTH.brown,
  hem: 0.62,
  legs: CLOTH.ink,
  scarf: CLOTH.plum,
  belt: true,
  glasses: true,
  held: "none",
  build: 0.2,
  scale: 1.04,
};
const FLOWER_WOMAN: Look = {
  skin: SKIN.fair,
  hair: HAIR.auburn,
  style: "ponytail",
  hat: "none",
  coat: CLOTH.cream,
  hem: 0.5,
  legs: CLOTH.grey,
  held: "flowers",
  build: 0.17,
  scale: 0.97,
};
const ELDER: Look = {
  skin: SKIN.warm,
  hair: HAIR.grey,
  style: "short",
  hat: "flatcap",
  hatTones: CLOTH.grey,
  coat: CLOTH.plum,
  hem: 0.55,
  legs: CLOTH.dark,
  scarf: CLOTH.burgundy,
  held: "cane",
  build: 0.19,
  scale: 0.93,
};
const MUSICIAN: Look = {
  skin: SKIN.deep,
  hair: HAIR.black,
  style: "short",
  hat: "flatcap",
  hatTones: CLOTH.ink,
  coat: CLOTH.vest,
  hem: 0,
  legs: CLOTH.ink,
  scarf: CLOTH.cream,
  held: "case",
  build: 0.19,
  scale: 1,
};
const DOG_WALKER: Look = {
  skin: SKIN.fair,
  hair: HAIR.blonde,
  style: "bun",
  hat: "none",
  coat: CLOTH.rust,
  hem: 0.38,
  legs: CLOTH.ink,
  scarf: CLOTH.red,
  held: "none",
  build: 0.17,
  scale: 0.97,
};
const PARTNER_HIM: Look = {
  skin: SKIN.warm,
  hair: HAIR.brown,
  style: "short",
  hat: "none",
  coat: CLOTH.navy,
  hem: 0.45,
  legs: CLOTH.ink,
  scarf: CLOTH.red,
  held: "none",
  build: 0.2,
  scale: 1.03,
};
const PARTNER_HER: Look = {
  skin: SKIN.fair,
  hair: HAIR.brown,
  style: "long",
  hat: "none",
  coat: CLOTH.peach,
  hem: 0.45,
  legs: CLOTH.dark,
  scarf: CLOTH.rose,
  held: "none",
  build: 0.16,
  scale: 0.94,
};
const SHOPPER: Look = {
  skin: SKIN.deep,
  hair: HAIR.black,
  style: "bun",
  hat: "none",
  coat: CLOTH.olive,
  hem: 0.4,
  legs: CLOTH.dark,
  held: "bags",
  build: 0.17,
  scale: 0.96,
};
const READER: Look = {
  skin: SKIN.fair,
  hair: HAIR.auburn,
  style: "short",
  hat: "none",
  coat: CLOTH.burgundy,
  hem: 0.2,
  legs: CLOTH.ink,
  glasses: true,
  held: "book",
  build: 0.19,
  scale: 1,
};
const STRAW_HAT: Look = {
  skin: SKIN.warm,
  hair: HAIR.brown,
  style: "long",
  hat: "straw",
  hatTones: CLOTH.straw,
  coat: CLOTH.rose,
  hem: 0.55,
  legs: CLOTH.plum,
  held: "none",
  build: 0.16,
  scale: 0.96,
};
const CYCLIST: Look = {
  skin: SKIN.fair,
  hair: HAIR.brown,
  style: "ponytail",
  hat: "none",
  coat: CLOTH.grey,
  hem: 0,
  legs: CLOTH.navy,
  scarf: CLOTH.red,
  held: "none",
  build: 0.17,
  scale: 0.96,
};
const FLORIST: Look = {
  skin: SKIN.warm,
  hair: HAIR.black,
  style: "short",
  hat: "none",
  coat: CLOTH.olive,
  hem: 0,
  legs: CLOTH.ink,
  apron: CLOTH.cream,
  held: "flowers",
  build: 0.19,
  scale: 1,
};
const BAKER: Look = {
  skin: SKIN.fair,
  hair: HAIR.brown,
  style: "short",
  hat: "baker",
  hatTones: CLOTH.white,
  coat: CLOTH.white,
  hem: 0,
  legs: CLOTH.grey,
  apron: CLOTH.white,
  held: "none",
  build: 0.21,
  scale: 1.02,
};

const WAITER: Look = {
  skin: SKIN.warm,
  hair: HAIR.black,
  style: "short",
  hat: "none",
  coat: CLOTH.white,
  hem: 0,
  legs: CLOTH.ink,
  apron: CLOTH.ink,
  held: "none",
  build: 0.19,
  scale: 1.02,
};
const VENDOR: Look = {
  skin: SKIN.fair,
  hair: HAIR.auburn,
  style: "short",
  hat: "flatcap",
  hatTones: CLOTH.olive,
  coat: CLOTH.rust,
  hem: 0,
  legs: CLOTH.grey,
  apron: CLOTH.olive,
  held: "none",
  build: 0.21,
  scale: 1.05,
};
const STUDENT: Look = {
  skin: SKIN.deep,
  hair: HAIR.black,
  style: "bob",
  hat: "none",
  coat: CLOTH.olive,
  hem: 0.1,
  skirt: CLOTH.ink,
  legs: CLOTH.dark,
  scarf: CLOTH.peach,
  glasses: true,
  held: "book",
  build: 0.16,
  scale: 0.92,
};
const ARTIST: Look = {
  skin: SKIN.fair,
  hair: HAIR.auburn,
  style: "long",
  hat: "beret",
  hatTones: CLOTH.plum,
  coat: CLOTH.cream,
  hem: 0.5,
  legs: CLOTH.vest,
  scarf: CLOTH.burgundy,
  held: "case",
  build: 0.17,
  scale: 0.98,
};
const CHILD: Look = {
  skin: SKIN.warm,
  hair: HAIR.brown,
  style: "ponytail",
  hat: "none",
  coat: CLOTH.red,
  hem: 0.12,
  legs: CLOTH.navy,
  held: "none",
  build: 0.15,
  scale: 0.62,
};
const GRANDMOTHER: Look = {
  skin: SKIN.fair,
  hair: HAIR.grey,
  style: "bun",
  hat: "none",
  coat: CLOTH.grey,
  hem: 0.6,
  legs: CLOTH.dark,
  scarf: CLOTH.rose,
  glasses: true,
  held: "bags",
  build: 0.18,
  scale: 0.9,
};

export interface CastMember {
  name: string;
  model: Model;
  /** What they do when placed in a scene; walkers ignore it. */
  activity: Activity;
}

const member = (
  name: string,
  look: Look,
  activity: Activity,
  extra?: "dog" | "bike",
): CastMember => ({
  name,
  model: person(look, extra),
  activity,
});

/** Everyone, by name. */
export const CAST: readonly CastMember[] = [
  member("beret-girl", BERET_GIRL, "walk"),
  member("gentleman", GENTLEMAN, "walk"),
  member("flower-woman", FLOWER_WOMAN, "walk"),
  member("elder", ELDER, "walk"),
  member("musician", MUSICIAN, "walk"),
  member("dog-walker", { ...DOG_WALKER, held: "none" }, "walk", "dog"),
  member("partner-him", PARTNER_HIM, "walk"),
  member("partner-her", PARTNER_HER, "walk"),
  member("shopper", SHOPPER, "walk"),
  member("reader", READER, "walk"),
  member("straw-hat", STRAW_HAT, "walk"),
  member("cyclist", CYCLIST, "cycle", "bike"),
  member("cafe-sipper", { ...BERET_GIRL, held: "cup" }, "sip"),
  member("cafe-reader", { ...GENTLEMAN, held: "book" }, "read"),
  member("talker", STRAW_HAT, "talk"),
  member("listener", { ...PARTNER_HIM, scarf: CLOTH.cream }, "nod"),
  member("accordionist", { ...MUSICIAN, held: "accordion" }, "play"),
  member("bench-sitter", { ...ELDER, held: "none" }, "sit"),
  member("waiting", { ...DOG_WALKER, held: "watch" }, "wait"),
  member("florist", FLORIST, "stand"),
  member("baker", BAKER, "stand"),
  member("window-shopper", SHOPPER, "browse"),
  member("greeter", FLOWER_WOMAN, "wave"),
  member("cafe-sipper-2", { ...STRAW_HAT, held: "cup" }, "sip"),
  member("cafe-chatter", { ...PARTNER_HER, held: "none" }, "talk"),
  member("browser", { ...READER, held: "book" }, "read"),
  member("waiter", WAITER, "stand"),
  member("vendor", VENDOR, "stand"),
  member("student", STUDENT, "walk"),
  member("artist", ARTIST, "walk"),
  member("child", CHILD, "walk"),
  member("grandmother", GRANDMOTHER, "walk"),
  member("parent", { ...PARTNER_HER, coat: CLOTH.olive, held: "bags" }, "walk"),
];

/**
 * Everyone who can be placed in a scene, by look: each can sit, sip, read, talk, nod, wave,
 * browse, wait or stand, so a city full of terraces never repeats the same person doing the
 * same thing side by side.
 */
const LOOKS: readonly Look[] = [
  BERET_GIRL,
  GENTLEMAN,
  FLOWER_WOMAN,
  ELDER,
  { ...MUSICIAN, held: "none" },
  DOG_WALKER,
  PARTNER_HIM,
  PARTNER_HER,
  SHOPPER,
  READER,
  STRAW_HAT,
  STUDENT,
  ARTIST,
  GRANDMOTHER,
  { ...CYCLIST, coat: CLOTH.burgundy },
  { ...GENTLEMAN, coat: CLOTH.grey, hat: "flatcap", hatTones: CLOTH.ink, glasses: false },
  { ...STRAW_HAT, coat: CLOTH.navy, hat: "beret", hatTones: CLOTH.burgundy, style: "bob" },
  { ...SHOPPER, coat: CLOTH.peach, style: "long", skin: SKIN.fair, hair: HAIR.blonde },
];

/** What a scene's person holds for what they are doing. */
const HELD_FOR: Partial<Record<Activity, Look["held"]>> = {
  sip: "cup",
  read: "book",
  play: "accordion",
  wait: "watch",
  sit: "none",
};

const made = new Map<string, CastMember>();

/** A scene's person: a look from LOOKS, chosen by seed, doing `activity`. */
export const sceneName = (activity: Activity, seed: number) =>
  `${activity}:${String(((Math.floor(seed) % LOOKS.length) + LOOKS.length) % LOOKS.length)}`;

export function cast(name: string): CastMember {
  const m = CAST.find((c) => c.name === name) ?? made.get(name);
  if (m) return m;
  const [activity, index] = name.split(":");
  const look = LOOKS[Number(index)];
  if (!activity || !look || index === undefined) throw new Error(`no one called ${name}`);
  const act = activity as Activity;
  const held = HELD_FOR[act];
  const built = member(name, held ? { ...look, held } : look, act);
  made.set(name, built);
  return built;
}

/** Passers-by for the city's footpaths, picked by a route's seed (couples and the cyclist are placed on purpose). */
export const PASSERS_BY: readonly string[] = [
  "beret-girl",
  "gentleman",
  "flower-woman",
  "elder",
  "musician",
  "dog-walker",
  "shopper",
  "reader",
  "straw-hat",
  "student",
  "artist",
  "grandmother",
];

// --------------------------------------------------------------------------- the visitor

/** The visitor, as in the approved sheet (visitorArt.ts): from behind, a ponytail and a red bow, navy coat, backpack. */
const VISITOR_LOOK: Look = {
  skin: SKIN.fair,
  hair: { dark: "#39302d", base: "#524026", light: "#6a5124" },
  style: "ponytail",
  hat: "none",
  coat: CLOTH.navy,
  hem: 0.16,
  skirt: CLOTH.plum,
  legs: CLOTH.dark,
  shoes: "#934e30",
  held: "none",
  build: 0.17,
  scale: 0.95,
};

function visitorModel(): Model {
  const m = person(VISITOR_LOOK);
  const P: Piece[] = m.pieces.filter((p) => !(p.bone === "tail" && p.colour === "#ae3b41"));
  const bow: Tones = { dark: "#84233b", base: "#ae3b41", light: "#ee828a" };
  // A longer, fuller ponytail, lit where the sunset catches it.
  P.push({
    bone: "tail2",
    shape: "box",
    at: [0, -0.24, -0.005],
    size: [0.06, 0.12, 0.06],
    colour: "#6a5124",
  });
  P.push({
    bone: "tail",
    shape: "box",
    at: [-0.03, -0.1, 0.0],
    size: [0.03, 0.22, 0.095],
    colour: "#934e30",
  });
  // The red bow at the top of the tail: two loops, a knot and two ends.
  for (const s of [1, -1]) {
    P.push({
      bone: "tail",
      shape: "box",
      at: [s * 0.085, 0.03, -0.02],
      size: [0.12, 0.09, 0.05],
      colour: bow.base,
      rot: [0, 0, s * 0.25],
    });
    P.push({
      bone: "tail",
      shape: "box",
      at: [s * 0.1, 0.035, -0.046],
      size: [0.05, 0.035, 0.01],
      colour: bow.light,
    });
    P.push({
      bone: "tail",
      shape: "box",
      at: [s * 0.04, -0.07, -0.02],
      size: [0.035, 0.1, 0.03],
      colour: bow.dark,
      rot: [0, 0, s * 0.3],
    });
  }
  P.push({
    bone: "tail",
    shape: "box",
    at: [0, 0.03, -0.03],
    size: [0.05, 0.06, 0.05],
    colour: bow.dark,
  });
  // The backpack: body, flap, pocket, straps over the shoulders and two buckles.
  P.push({
    bone: "chest",
    shape: "box",
    at: [0, 0.15, -0.19],
    size: [0.28, 0.32, 0.15],
    colour: "#c88843",
  });
  P.push({
    bone: "chest",
    shape: "box",
    at: [0, 0.27, -0.205],
    size: [0.29, 0.09, 0.16],
    colour: "#f5b669",
  });
  P.push({
    bone: "chest",
    shape: "box",
    at: [0, 0.06, -0.27],
    size: [0.19, 0.12, 0.03],
    colour: "#a47926",
  });
  P.push({
    bone: "chest",
    shape: "box",
    at: [0, 0.115, -0.286],
    size: [0.19, 0.012, 0.01],
    colour: "#866324",
  });
  for (const s of [1, -1]) {
    P.push({
      bone: "chest",
      shape: "box",
      at: [s * 0.1, 0.3, 0.0],
      size: [0.045, 0.04, 0.27],
      colour: "#866324",
    });
    P.push({
      bone: "chest",
      shape: "box",
      at: [s * 0.1, 0.17, 0.123],
      size: [0.045, 0.28, 0.01],
      colour: "#866324",
    });
    P.push({
      bone: "chest",
      shape: "box",
      at: [s * 0.08, 0.22, -0.283],
      size: [0.03, 0.05, 0.01],
      colour: "#ffe08a",
    });
  }
  // A lit rim down the coat's sunny side.
  P.push({
    bone: "chest",
    shape: "box",
    at: [0.171, 0.23, 0],
    size: [0.012, 0.46, 0.2],
    colour: "#6b69c8",
  });
  return { pieces: P, scale: m.scale };
}

export const VISITOR_MODEL: Model = visitorModel();

/** What the visitor is doing, from visitorMotion.ts. */
export interface VisitorState {
  /** 0 standing, 1 running, more when sprinting. */
  gait: number;
  /** Run cycle, radians: two strides per turn. */
  phase: number;
  /** Leaning into a turn, -1 left to 1 right. */
  lean: number;
  headYaw: number;
  headPitch: number;
  gesture: "none" | "strap" | "tug" | "hair" | "stretch" | "wave";
  /** How far into the gesture she is, 0 to 1 and back. */
  amount: number;
  /** Seconds, for breathing. */
  time: number;
  /** A wobble stepping down a kerb, 1 fading to 0. */
  wobble: number;
  /** Weight on one hip, -1 to 1. */
  shift: number;
}

type V3 = [number, number, number];
const mix = (a: V3 | undefined, b: V3, k: number): V3 => {
  const x = a ?? [0, 0, 0];
  return [x[0] + (b[0] - x[0]) * k, x[1] + (b[1] - x[1]) * k, x[2] + (b[2] - x[2]) * k];
};
const add = (a: V3 | undefined, b: V3): V3 => {
  const x = a ?? [0, 0, 0];
  return [x[0] + b[0], x[1] + b[1], x[2] + b[2]];
};

/**
 * Her pose: a run whose stride, lean and arm swing grow with speed, blended into breathing
 * when she stands; the left arm swings a little wider than the right and her head tilts a
 * touch, so she never looks mirrored. The ponytail and bow trail and bounce twice a stride.
 */
export function visitorPose(st: VisitorState): Pose {
  const g = Math.min(st.gait, 1.4);
  const s = Math.sin(st.phase);
  const c = Math.cos(st.phase);
  const still = Math.max(0, 1 - g * 2);
  const breath = Math.sin(st.time * 1.6) * 0.025 * still;
  const A: Pose["angles"] = {
    thighL: [-0.78 * g * s, 0, 0.03],
    thighR: [0.74 * g * s, 0, -0.03],
    shinL: [0.08 + 1.35 * g * Math.max(0, c) + 0.2 * g, 0, 0],
    shinR: [0.08 + 1.3 * g * Math.max(0, -c) + 0.2 * g, 0, 0],
    armL: [0.62 * g * s + 0.05 * still, 0, 0.1 + 0.08 * g],
    armR: [-0.52 * g * s + 0.05 * still, 0, -0.1 - 0.06 * g],
    foreL: [-0.2 - 1.0 * g, 0, 0],
    foreR: [-0.2 - 0.9 * g, 0, 0],
    chest: [0.14 * g + breath + (st.gait > 1.1 ? 0.08 : 0), 0.13 * g * s, -st.lean * 0.12],
    hips: [0, -0.1 * g * s, st.shift * 0.05 * still],
    head: [-0.08 * g + st.headPitch, st.headYaw, 0.035 + st.lean * 0.1],
    tail: [
      0.35 + g * (0.4 + 0.2 * Math.sin(st.phase * 2 - 0.9)),
      0,
      -st.lean * 0.5 + 0.12 * g * Math.sin(st.phase - 0.7),
    ],
    tail2: [
      0.08 + g * 0.35 * Math.sin(st.phase * 2 - 1.8),
      0,
      0.05 * Math.sin(st.time * 0.9) * still,
    ],
  };
  let lift = g * (0.07 * Math.abs(c) - 0.035);
  // Gestures while standing.
  const k = st.amount * still;
  if (k > 0)
    switch (st.gesture) {
      case "strap":
        A.armL = mix(A.armL, [-0.45, 0, 0.05], k);
        A.foreL = mix(A.foreL, [-1.7, 0.35, 0], k);
        A.armR = mix(A.armR, [-0.4, 0, -0.05], k * 0.8);
        A.foreR = mix(A.foreR, [-1.6, -0.35, 0], k * 0.8);
        break;
      case "tug":
        A.armR = mix(A.armR, [-0.25, 0, -0.2], k);
        A.foreR = mix(A.foreR, [-0.5, 0, 0], k);
        A.chest = add(A.chest, [0.12 * k, 0, 0]);
        A.head = add(A.head, [0.2 * k, 0, 0]);
        break;
      case "hair":
        A.armL = mix(A.armL, [-2.5, 0, 0.45], k);
        A.foreL = mix(A.foreL, [-1.5, 0, 0], k);
        A.head = add(A.head, [0, 0, -0.12 * k]);
        break;
      case "stretch":
        A.armL = mix(A.armL, [-2.95, 0, 0.25], k);
        A.armR = mix(A.armR, [-2.95, 0, -0.25], k);
        A.foreL = mix(A.foreL, [-0.2, 0, 0], k);
        A.foreR = mix(A.foreR, [-0.2, 0, 0], k);
        A.chest = add(A.chest, [-0.15 * k, 0, 0]);
        lift += 0.02 * k;
        break;
      case "wave":
        A.armR = mix(A.armR, [0, 0, -2.6], k);
        A.foreR = mix(A.foreR, [0, 0, -0.35 * Math.sin(st.time * 9)], k);
        break;
      case "none":
        break;
    }
  if (st.wobble > 0) {
    const w = st.wobble * Math.sin(st.time * 14);
    A.armL = add(A.armL, [0, 0, 0.6 * st.wobble]);
    A.armR = add(A.armR, [0, 0, -0.6 * st.wobble]);
    A.chest = add(A.chest, [0, 0, 0.12 * w]);
  }
  return { angles: A, lift };
}
