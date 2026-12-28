/**
 * Who lives in the city (checklist 7.13), and the visitor herself. Everyone is a rounded 3D
 * figure (people.ts) after the owner's pedestrian lineup and the art guide's NPC row: the
 * girl in a red beret and navy coat with her satchel, the curly-haired boy in a mustard coat
 * and burgundy scarf, the grandmother in her rose shawl with a basket of flowers, the old
 * man in a tweed cap with his cane, the musician with a guitar case and a pink bow, the
 * woman in a beige trench coat, the waiter with his tray, the cyclist with a basket of
 * roses, and the boy in a maroon jacket, the flower girl, the busker, the woman in a tan
 * coat, the boy with his dog and the girl with headphones.
 *
 * The visitor's pose is blended here from her animation state (visitorMotion.ts): her run,
 * her breathing and the little things she does when she stands still.
 */
import type { Activity, Bone, Pose } from "./characters.ts";
import { type Playing, sitsToPlay } from "./instruments.ts";
import type { Extra, Held, PersonSpec, Tones } from "./people.ts";

const t = (base: string, dark: string, light: string): Tones => ({ base, dark, light });

const SKIN = { fair: "#fce3ba", warm: "#e3a775", deep: "#ad6e4f" };
const HAIR = {
  brown: t("#6e3c2f", "#572626", "#934e30"),
  dark: t("#572626", "#39302d", "#6e3c2f"),
  black: t("#39302d", "#17132a", "#572626"),
  auburn: t("#934e30", "#6e3c2f", "#b05b35"),
  white: t("#fffffe", "#dbc2c5", "#fffffe"),
  blonde: t("#e69b41", "#c88843", "#f5b669"),
};
const CLOTH = {
  navy: t("#2f3271", "#1e234a", "#345198"),
  mustard: t("#c88843", "#a47926", "#e69b41"),
  burgundy: t("#8c3b3e", "#572626", "#ae3b41"),
  red: t("#ae3b41", "#84233b", "#ee828a"),
  cream: t("#fce3ba", "#dbc2c5", "#fffffe"),
  rose: t("#84233b", "#5e2c56", "#f2a6c4"),
  rust: t("#b05b35", "#934e30", "#c96b61"),
  tweed: t("#956051", "#7d514a", "#ad6e4f"),
  blue: t("#3a5a8a", "#1e234a", "#7aa0c8"),
  beige: t("#f7cd83", "#e3a775", "#fce3ba"),
  tan: t("#d49374", "#ad6e4f", "#e3a775"),
  olive: t("#5a7a3a", "#34502e", "#8aa84a"),
  plum: t("#743c6c", "#5e2c56", "#916e7d"),
  mauve: t("#916e7d", "#644754", "#c0a6a8"),
  pink: t("#ee828a", "#c96b61", "#f2a6c4"),
  brown: t("#7d514a", "#572626", "#956051"),
  leather: t("#934e30", "#6e3c2f", "#b05b35"),
  case: t("#39302d", "#6e3c2f", "#7d514a"),
  lavender: t("#6b69c8", "#4d3d9c", "#7aa0c8"),
  orange: t("#e38056", "#b05b35", "#f5b669"),
  ink: t("#39302d", "#17132a", "#4b3a4f"),
};

// The pedestrian lineup.
const BERET_GIRL: PersonSpec = {
  build: "girl",
  skin: SKIN.fair,
  hair: HAIR.brown,
  style: "curls-long",
  hat: { kind: "beret", tones: CLOTH.red },
  top: "#fce3ba",
  coat: { tones: CLOTH.navy, length: 0.06, open: false, buttons: "#ffe08a" },
  scarf: CLOTH.cream,
  skirt: { tones: CLOTH.cream, length: 0.15, ruffle: "#f7cd83" },
  legs: "#331b27",
  shoes: { colour: "#84233b", boots: true },
  bag: { kind: "satchel", tones: CLOTH.leather },
};
const CURLY_BOY: PersonSpec = {
  build: "boy",
  skin: SKIN.fair,
  hair: HAIR.brown,
  style: "curls-short",
  top: "#fce3ba",
  coat: { tones: CLOTH.mustard, length: 0.3, open: true },
  hands: "pockets",
  scarf: CLOTH.burgundy,
  trousers: { colour: "#39302d", cuffs: "#4b3a4f" },
  shoes: { colour: "#6e3c2f", boots: true },
  bag: { kind: "backpack", tones: CLOTH.brown },
};
const GRANDMOTHER: PersonSpec = {
  build: "grandmother",
  skin: SKIN.fair,
  hair: HAIR.white,
  style: "bun-white",
  glasses: true,
  old: true,
  top: "#fce3ba",
  shawl: CLOTH.rose,
  apron: { colour: "#fce3ba", long: false },
  skirt: { tones: CLOTH.rust, length: 0.36 },
  legs: "#572626",
  shoes: { colour: "#6e3c2f", boots: false },
  held: "basket",
};
const OLD_MAN: PersonSpec = {
  build: "elder",
  skin: SKIN.fair,
  hair: HAIR.white,
  style: "cropped",
  beard: true,
  glasses: true,
  old: true,
  hat: { kind: "flatcap", tones: CLOTH.tweed },
  top: "#fce3ba",
  vest: "#572626",
  coat: { tones: CLOTH.tweed, length: 0.14, open: true },
  scarf: CLOTH.blue,
  trousers: { colour: "#39302d", cuffs: "#4b3a4f" },
  shoes: { colour: "#6e3c2f", boots: false },
  held: "cane",
};
const MUSICIAN: PersonSpec = {
  build: "girl",
  skin: SKIN.fair,
  hair: HAIR.dark,
  style: "buns-bow",
  hairBow: "#f2a6c4",
  top: "#fce3ba",
  puffed: true,
  suspenders: "#6e3c2f",
  skirt: { tones: CLOTH.burgundy, length: 0.3 },
  legs: "#331b27",
  shoes: { colour: "#934e30", boots: true },
  bag: { kind: "guitar", tones: CLOTH.case },
};
/** Another one, who only passes by: the one of the art guide is Margot, at the bandstand. */
const CELLIST: PersonSpec = {
  ...MUSICIAN,
  skin: SKIN.deep,
  hair: HAIR.black,
  hairBow: "#e9b44c",
  top: "#fffffe",
  skirt: { tones: CLOTH.olive, length: 0.3 },
};
const TRENCH_WOMAN: PersonSpec = {
  build: "woman",
  skin: SKIN.fair,
  hair: HAIR.auburn,
  style: "waves-long",
  shades: true,
  earrings: true,
  top: "#17132a",
  coat: { tones: CLOTH.beige, length: 0.55, open: true, belt: true },
  hands: "pockets",
  trousers: { colour: "#4b3a4f", wide: true },
  shoes: { colour: "#6e3c2f", boots: false },
  bag: { kind: "satchel", tones: CLOTH.leather },
};
const WAITER: PersonSpec = {
  build: "boy",
  skin: SKIN.fair,
  hair: HAIR.black,
  style: "curls-short",
  top: "#fffffe",
  bowTie: "#17132a",
  suspenders: "#17132a",
  apron: { colour: "#17132a", long: true },
  trousers: { colour: "#39302d" },
  shoes: { colour: "#572626", boots: true },
  held: "tray",
};
const CYCLIST: PersonSpec = {
  build: "boy",
  skin: SKIN.fair,
  hair: HAIR.brown,
  style: "cropped",
  glasses: true,
  hat: { kind: "flatcap", tones: CLOTH.plum },
  top: "#fce3ba",
  coat: { tones: CLOTH.olive, length: 0.06, open: false },
  scarf: CLOTH.mauve,
  trousers: { colour: "#39302d", cuffs: "#4b3a4f" },
  shoes: { colour: "#6e3c2f", boots: true },
  bag: { kind: "backpack", tones: CLOTH.leather },
};

// The art guide's NPC row.
const JACKET_BOY: PersonSpec = {
  build: "boy",
  skin: SKIN.fair,
  hair: HAIR.black,
  style: "messy",
  top: "#fce3ba",
  coat: { tones: CLOTH.burgundy, length: 0.05, open: true },
  scarf: CLOTH.cream,
  trousers: { colour: "#5e5379", cuffs: "#4b3a4f" },
  shoes: { colour: "#6e3c2f", boots: false },
};
const FLOWER_GIRL: PersonSpec = {
  build: "girl",
  skin: SKIN.fair,
  hair: HAIR.brown,
  style: "bob",
  hat: { kind: "beret", tones: CLOTH.red },
  top: "#fce3ba",
  coat: { tones: CLOTH.pink, length: 0.1, open: false, buttons: "#fffffe" },
  skirt: { tones: CLOTH.blue, length: 0.14 },
  legs: "#331b27",
  shoes: { colour: "#84233b", boots: false },
  held: "flowers",
};
const BUSKER: PersonSpec = {
  build: "boy",
  skin: SKIN.warm,
  hair: HAIR.brown,
  style: "cropped",
  hat: { kind: "flatcap", tones: CLOTH.navy },
  top: "#fce3ba",
  coat: { tones: CLOTH.brown, length: 0.05, open: true },
  scarf: CLOTH.red,
  trousers: { colour: "#4b3a4f", cuffs: "#39302d" },
  shoes: { colour: "#6e3c2f", boots: true },
};
const TAN_COAT: PersonSpec = {
  build: "woman",
  skin: SKIN.fair,
  hair: HAIR.brown,
  style: "waves-long",
  top: "#fce3ba",
  coat: { tones: CLOTH.tan, length: 0.5, open: false, buttons: "#6e3c2f", belt: true },
  legs: "#331b27",
  shoes: { colour: "#572626", boots: true },
};
const DOG_BOY: PersonSpec = {
  build: "child",
  skin: SKIN.fair,
  hair: HAIR.brown,
  style: "messy",
  top: "#fce3ba",
  coat: { tones: CLOTH.tweed, length: 0.04, open: true },
  trousers: { colour: "#3a5a8a", cuffs: "#7aa0c8" },
  shoes: { colour: "#6e3c2f", boots: true },
};
const HEADPHONE_GIRL: PersonSpec = {
  build: "girl",
  skin: SKIN.fair,
  hair: HAIR.dark,
  style: "bob",
  hat: { kind: "headphones", tones: CLOTH.pink },
  hands: "straps",
  top: "#fce3ba",
  coat: { tones: CLOTH.lavender, length: 0.08, open: false },
  trousers: { colour: "#2f3271", cuffs: "#1e234a" },
  shoes: { colour: "#fce3ba", boots: false },
  bag: { kind: "backpack", tones: CLOTH.orange },
};

// More of the town, in the same style.
const GENTLEMAN: PersonSpec = {
  build: "man",
  skin: SKIN.warm,
  hair: HAIR.black,
  style: "messy",
  glasses: true,
  top: "#fce3ba",
  coat: { tones: CLOTH.brown, length: 0.5, open: true, belt: true },
  hands: "pockets",
  scarf: CLOTH.burgundy,
  trousers: { colour: "#39302d" },
  shoes: { colour: "#572626", boots: false },
};
const PARTNER_HIM: PersonSpec = {
  build: "man",
  skin: SKIN.fair,
  hair: HAIR.brown,
  style: "curls-short",
  top: "#fce3ba",
  coat: { tones: CLOTH.navy, length: 0.3, open: true },
  scarf: CLOTH.mustard,
  trousers: { colour: "#4b3a4f", cuffs: "#39302d" },
  shoes: { colour: "#6e3c2f", boots: true },
};
const PARTNER_HER: PersonSpec = {
  build: "woman",
  skin: SKIN.fair,
  hair: HAIR.blonde,
  style: "waves-long",
  top: "#fce3ba",
  coat: { tones: CLOTH.rose, length: 0.3, open: false, buttons: "#ffe08a" },
  scarf: CLOTH.cream,
  legs: "#331b27",
  shoes: { colour: "#84233b", boots: true },
};
const FLORIST: PersonSpec = {
  build: "woman",
  skin: SKIN.warm,
  hair: HAIR.dark,
  style: "buns-bow",
  hairBow: "#5a7a3a",
  top: "#fce3ba",
  puffed: true,
  apron: { colour: "#5a7a3a", long: true },
  skirt: { tones: CLOTH.mauve, length: 0.4 },
  legs: "#331b27",
  shoes: { colour: "#6e3c2f", boots: false },
  held: "flowers",
};
const BAKER: PersonSpec = {
  build: "man",
  skin: SKIN.warm,
  hair: HAIR.black,
  style: "curls-short",
  top: "#fffffe",
  apron: { colour: "#fffffe", long: true },
  trousers: { colour: "#39302d" },
  shoes: { colour: "#572626", boots: false },
};
const VENDOR: PersonSpec = {
  build: "man",
  skin: SKIN.deep,
  hair: HAIR.black,
  style: "cropped",
  hat: { kind: "flatcap", tones: CLOTH.ink },
  top: "#fce3ba",
  vest: "#5a7a3a",
  apron: { colour: "#c2816d", long: true },
  trousers: { colour: "#39302d", cuffs: "#4b3a4f" },
  shoes: { colour: "#572626", boots: true },
};
const STUDENT: PersonSpec = {
  ...HEADPHONE_GIRL,
  coat: { tones: CLOTH.mauve, length: 0.08, open: false },
};
const ARTIST: PersonSpec = {
  ...CURLY_BOY,
  hat: { kind: "beret", tones: CLOTH.ink },
  coat: { tones: CLOTH.blue, length: 0.3, open: true },
  scarf: CLOTH.orange,
  bag: { kind: "satchel", tones: CLOTH.leather },
};
const READER: PersonSpec = {
  ...TAN_COAT,
  glasses: true,
  coat: { tones: CLOTH.olive, length: 0.45, open: true, belt: true },
};

// The two who talk to the visitor (friends/), after the storyboard's "Greet and interact with
// people": he in a flat cap, waistcoat and rolled sleeves with a bag on his hip, she in a red
// beret and a red scarf, her long brown hair down, a white blouse under a dark pinafore.
const THEO: PersonSpec = {
  build: "boy",
  skin: SKIN.warm,
  hair: HAIR.brown,
  style: "messy",
  hat: { kind: "flatcap", tones: t("#a58c98", "#5e5379", "#dbc2c5") },
  top: "#fffffe",
  puffed: true,
  vest: "#8c3b3e",
  trousers: { colour: "#a47926", cuffs: "#6e3c2f" },
  shoes: { colour: "#39302d", boots: true },
  bag: { kind: "satchel", tones: CLOTH.leather },
};
const COLETTE: PersonSpec = {
  build: "woman",
  skin: SKIN.fair,
  hair: HAIR.brown,
  style: "waves-long",
  hat: { kind: "beret", tones: CLOTH.red },
  iris: "#6e3c2f",
  top: "#fffffe",
  puffed: true,
  vest: "#2f3271",
  scarf: CLOTH.red,
  skirt: { tones: CLOTH.navy, length: 0.36 },
  legs: "#331b27",
  shoes: { colour: "#84233b", boots: true },
};
const SHOPPER: PersonSpec = { ...PARTNER_HER, hair: HAIR.auburn, style: "bob", held: "bags" };

function withoutBag(spec: PersonSpec): PersonSpec {
  const rest = { ...spec };
  delete rest.bag;
  return rest;
}

export interface CastMember {
  name: string;
  spec: PersonSpec;
  extra?: Extra;
  /** What they do when placed in a scene; walkers ignore it. */
  activity: Activity;
}

const member = (name: string, spec: PersonSpec, activity: Activity, extra?: Extra): CastMember =>
  extra ? { name, spec, activity, extra } : { name, spec, activity };

/** Everyone, by name. */
export const CAST: readonly CastMember[] = [
  member("beret-girl", BERET_GIRL, "walk"),
  member("curly-boy", CURLY_BOY, "walk"),
  member("grandmother", GRANDMOTHER, "walk"),
  member("elder", OLD_MAN, "walk"),
  member("musician", CELLIST, "walk"),
  member("trench-woman", TRENCH_WOMAN, "walk"),
  member("waiter", WAITER, "stand"),
  member("cyclist", CYCLIST, "cycle", "bike"),
  member("jacket-boy", JACKET_BOY, "walk"),
  member("flower-girl", FLOWER_GIRL, "walk"),
  member("tan-coat", TAN_COAT, "walk"),
  member("dog-walker", DOG_BOY, "walk", "dog"),
  member("headphones", HEADPHONE_GIRL, "walk"),
  member("gentleman", GENTLEMAN, "walk"),
  member("partner-him", PARTNER_HIM, "walk"),
  member("partner-her", PARTNER_HER, "walk"),
  member("shopper", SHOPPER, "walk"),
  member("reader", { ...READER, held: "book" }, "walk"),
  member("student", STUDENT, "walk"),
  member("artist", ARTIST, "walk"),
  member("florist", FLORIST, "stand"),
  member("baker", BAKER, "stand"),
  member("vendor", VENDOR, "stand"),
  member("accordionist", { ...ARTIST, held: "accordion" }, "play"),
  member("busker", { ...BUSKER, held: "guitar" }, "play"),
  // Names the city's scenes ask for by role.
  member("theo", THEO, "stand"),
  member("theo-riding", THEO, "cycle", "bike"),
  member("colette", COLETTE, "stand"),
  member("colette-riding", COLETTE, "cycle", "bike"),
  member("margot", MUSICIAN, "stand"),
  member("margot-riding", MUSICIAN, "cycle", "bike"),
  member("flower-woman", GRANDMOTHER, "walk"),
  member("straw-hat", JACKET_BOY, "walk"),
  member("cafe-sipper", { ...withoutBag(BERET_GIRL), held: "cup" }, "sip"),
  member("cafe-reader", { ...GENTLEMAN, held: "book" }, "read"),
  member("talker", JACKET_BOY, "talk"),
  member("listener", PARTNER_HIM, "nod"),
  member("bench-sitter", { ...OLD_MAN, held: "none" }, "sit"),
  member("waiting", { ...TAN_COAT, held: "watch" }, "wait"),
  member("window-shopper", SHOPPER, "browse"),
  member("greeter", FLOWER_GIRL, "wave"),
  member("cafe-sipper-2", { ...withoutBag(TRENCH_WOMAN), held: "cup" }, "sip"),
  member("cafe-chatter", { ...PARTNER_HER, held: "none" }, "talk"),
  member("browser", { ...READER, held: "book" }, "read"),
  member("child", DOG_BOY, "walk"),
  member(
    "parent",
    { ...PARTNER_HER, coat: { tones: CLOTH.olive, length: 0.3, open: true }, held: "bags" },
    "walk",
  ),
];

/**
 * Everyone who can be placed in a scene, by look: each can sit, sip, read, talk, nod, wave,
 * browse, wait or stand, so a city full of terraces never repeats the same person doing the
 * same thing side by side.
 */
const LOOKS: readonly PersonSpec[] = [
  BERET_GIRL,
  CURLY_BOY,
  GRANDMOTHER,
  OLD_MAN,
  CELLIST,
  TRENCH_WOMAN,
  JACKET_BOY,
  FLOWER_GIRL,
  BUSKER,
  TAN_COAT,
  HEADPHONE_GIRL,
  GENTLEMAN,
  PARTNER_HIM,
  PARTNER_HER,
  READER,
  ARTIST,
  withoutBag(CYCLIST),
  {
    ...BERET_GIRL,
    hat: { kind: "beret", tones: CLOTH.plum },
    coat: { tones: CLOTH.burgundy, length: 0.06, open: false, buttons: "#ffe08a" },
  },
];

/** What a scene's person holds for what they are doing. */
const HELD_FOR: Partial<Record<Activity, Held>> = {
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

/**
 * Scenes with no two people of the same look within `near` metres of each other, so a café
 * table never seats the same person twice: a repeat moves on to the next look that is free.
 */
export function distinctNeighbours<T extends { who: string; at: readonly number[] }>(
  scenes: readonly T[],
  near = 2.5,
): T[] {
  const out: T[] = [];
  const lookOf = (who: string) => who.split(":")[1] ?? who;
  for (const sc of scenes) {
    const [activity, index] = sc.who.split(":");
    if (!activity || index === undefined) {
      out.push(sc);
      continue;
    }
    const x = sc.at[0] ?? 0;
    const z = sc.at[2] ?? 0;
    const taken = new Set(
      out
        .filter((o) => Math.hypot((o.at[0] ?? 0) - x, (o.at[2] ?? 0) - z) < near)
        .map((o) => lookOf(o.who)),
    );
    let k = Number(index);
    for (let tries = 0; tries < LOOKS.length && taken.has(String(k)); tries++)
      k = (k + 1) % LOOKS.length;
    out.push(k === Number(index) ? sc : { ...sc, who: `${activity}:${String(k)}` });
  }
  return out;
}

export function cast(name: string): CastMember {
  const m = CAST.find((c) => c.name === name) ?? made.get(name);
  if (m) return m;
  const [activity, index] = name.split(":");
  const look = LOOKS[Number(index)];
  if (!activity || !look || index === undefined) throw new Error(`no one called ${name}`);
  const act = activity as Activity;
  // Street musicians play an accordion or, as in the art guide, a guitar.
  const holding = act === "play" && Number(index) % 2 === 1 ? "guitar" : HELD_FOR[act];
  // Sitting, a guitar case or a backpack would push them off the chair.
  const seated = act === "sit" || act === "sip" || act === "read";
  const base = seated ? withoutBag(look) : look;
  // Talking, nodding and waving need their hands free.
  const busy = act === "talk" || act === "nod" || act === "wave";
  const spec: PersonSpec = holding
    ? { ...base, held: holding }
    : busy
      ? { ...base, held: "none" }
      : base;
  const built = member(name, spec, act);
  made.set(name, built);
  return built;
}

/** Passers-by for the city's footpaths, picked by a route's seed (couples and the cyclist are placed on purpose). */
export const PASSERS_BY: readonly string[] = [
  "beret-girl",
  "curly-boy",
  "grandmother",
  "elder",
  "musician",
  "trench-woman",
  "jacket-boy",
  "flower-girl",
  "tan-coat",
  "headphones",
  "gentleman",
  "shopper",
  "reader",
  "student",
  "artist",
];

// --------------------------------------------------------------------------- the orchestra

const TAILS: Omit<PersonSpec, "skin" | "hair" | "style"> = {
  build: "man",
  top: "#fffffe",
  coat: { tones: CLOTH.ink, length: 0.12, open: true },
  bowTie: "#17132a",
  trousers: { colour: "#17132a" },
  shoes: { colour: "#17132a", boots: false },
};
const GOWN: Omit<PersonSpec, "skin" | "hair" | "style"> = {
  build: "woman",
  top: "#1e234a",
  // Wide concert trousers, which fall over the knees like a gown when she sits.
  trousers: { colour: "#1e234a", wide: true },
  shoes: { colour: "#17132a", boots: false },
};

/** Concert black, eight different people, so no two neighbours look the same. */
const PLAYERS: readonly PersonSpec[] = [
  { ...GOWN, skin: SKIN.fair, hair: HAIR.dark, style: "waves-long", earrings: true },
  { ...TAILS, skin: SKIN.warm, hair: HAIR.black, style: "messy" },
  { ...GOWN, skin: SKIN.deep, hair: HAIR.black, style: "bob", earrings: true },
  { ...TAILS, skin: SKIN.fair, hair: HAIR.auburn, style: "curls-short", glasses: true },
  { ...GOWN, skin: SKIN.warm, hair: HAIR.brown, style: "curls-long" },
  { ...TAILS, skin: SKIN.deep, hair: HAIR.dark, style: "cropped" },
  { ...GOWN, skin: SKIN.fair, hair: HAIR.blonde, style: "bob", earrings: true },
  { ...TAILS, skin: SKIN.fair, hair: HAIR.white, style: "cropped", glasses: true, old: true },
];

/** The conductor, as in the hall reference: long auburn hair and a gown hemmed with gold. */
const CONDUCTOR: PersonSpec = {
  ...GOWN,
  skin: SKIN.fair,
  hair: HAIR.auburn,
  style: "waves-long",
  skirt: { tones: t("#1e234a", "#17132a", "#2f3271"), length: 0.62, ruffle: "#c88843" },
};

/** A member of the orchestra: look `k`, with the instrument they play. */
export function musician(plays: Playing, k: number): CastMember {
  const spec = plays === "baton" ? CONDUCTOR : PLAYERS[k % PLAYERS.length];
  if (!spec) throw new Error("no players");
  return member(`${plays}:${String(k)}`, spec, sitsToPlay(plays) ? "sit" : "stand", plays);
}

// --------------------------------------------------------------------------- the visitor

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
  /** Sitting down: 0 on her feet, 1 seated. */
  sit: number;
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

/** How far her hips drop from standing to a theatre seat's cushion. */
const SEATED_LIFT = -0.03;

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
    // Her long hair: it hangs at rest, lifts behind her as she runs and bounces each step.
    tail: [
      0.02 + g * (0.22 + 0.1 * Math.sin(st.phase * 2 - 0.9)),
      0,
      -st.lean * 0.25 + 0.08 * g * Math.sin(st.phase - 0.7),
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
  if (st.sit > 0) {
    // Seated: hands in the lap, and feet that do not reach the floor, swinging a little.
    const swing = 0.16 * Math.sin(st.time * 1.7);
    const seated: Pose["angles"] = {
      thighL: [-1.42, 0.1, 0.05],
      thighR: [-1.42, -0.1, -0.05],
      shinL: [1.3 + swing, 0, 0],
      shinR: [1.3 - swing, 0, 0],
      armL: [-0.55, 0, 0.02],
      armR: [-0.55, 0, -0.02],
      foreL: [-0.75, 0.55, 0],
      foreR: [-0.75, -0.55, 0],
      chest: [breath, 0, 0],
      hips: [0, 0, 0],
      head: [st.headPitch - 0.08, st.headYaw, 0.035],
    };
    for (const [bone, to] of Object.entries(seated))
      A[bone as Bone] = mix(A[bone as Bone], to, st.sit);
    // Down onto the cushion, and a small dip forward on the way.
    lift += (SEATED_LIFT - lift) * st.sit;
    A.chest = add(A.chest, [0.5 * Math.sin(Math.PI * st.sit), 0, 0]);
  }
  return { angles: A, lift };
}
