/**
 * The visitor's friends in the street (docs/friends.md): where they are, whom they walk with,
 * and what is being said. One small world that moves once a frame and tells the page only when
 * something it shows has changed. It knows nothing of WebGL or React, so whole walks through a
 * city are tested as they are.
 */
import type { City } from "@orchestration-city/schema";
import { alongPath, lengthOf } from "../diva/march.ts";
import { type Flight, fleeing } from "../diva/havoc.ts";
import { MEMORIAL } from "../diva/stage.ts";
import {
  BRIDGES,
  canalFrame,
  canalPoint,
  fromLocal,
  type Lot,
  MARQUEE,
  plazaLayout,
  type Solid,
  VENUE,
} from "../layout.ts";
import type { VisitorLook } from "../visitorFigure.ts";
import { START } from "../walk.ts";
import { ARROWS, bearing } from "../wayfinding.ts";
import { ADMIRES, atFountain, atStatue, chat } from "./colette.ts";
import { type Gossip, fresh, gossipOf } from "./gossip.ts";
import { atStop, greeting, onTheWay } from "./guide.ts";
import { type Around, atBandstand, atGallery, toTheGallery } from "./margot.ts";
import {
  befriended,
  chatted,
  claimed,
  HELLO,
  heard,
  type Memory,
  STRANGERS,
  talked,
  told,
} from "./memory.ts";
import { type Owner, ownerOf, youIn } from "./owner.ts";
import { progress, type Streets, type XZ } from "./paths.ts";
import { picturesIn, type Story, storiesOf, walkOf } from "./stories.ts";
import type { Beat, Deed, First, Talk, Who } from "./talk.ts";

const { sin, cos, hypot, min, max, exp, abs, round, atan2, PI } = Math;

/** Metres: when they notice the visitor, may be talked to, and give up a talk. */
const NOTICE = 15;
const REACH = 4;
const PART = 7;
/** How near they come to talk. */
const MEETS = 1.75;
/**
 * Whoever takes the visitor somewhere walks a little in front of them, to be followed, and to
 * one side, so that the way can be seen: metres, on foot and on a bicycle.
 */
const AHEAD = [1.9, 3.2] as const;
const ASIDE = [0.85, 1.3] as const;
/** They stay in the picture, however the visitor turns: so far from the way they face. */
const IN_VIEW = 1.1;
/** When the visitor has stood for so many seconds, they go so far on, and point the way. */
const STANDS = 1.8;
const SHOWS = 2.3;
/** The room they need between things: as much as the visitor does. */
const SLIM = 0.3;
/** Within so many metres of the place they go on to it by themselves, at a walk. */
const LAST = 7;
const WALK = 2.2;
/** The visitor is this far off the way: another one is looked for. */
const ASTRAY = 9;
/** Further behind than this they come up from behind, out of the picture. */
const LOST = 14;
/** How far ahead on the way the arrow points, if one can walk straight there; or less far. */
const ARROW = [7, 5, 3.5, 2.5, 1.5];
/** Somebody new is called to from this far, for so many seconds, and once. */
const CALLS = 16;
const CALLING = 7;
/**
 * On a walk he tells something after so many seconds, and something else so many after they
 * have closed that. Nothing new so near the end, where there is something to see.
 */
const BEGINS = 2.5;
const PAUSE = 9;
const ENDS = 25;
/** Colette has two things to say about the statue, from so near it on, with a breath between. */
const STATUE = { near: 14, breath: 1.2 };
/** Seconds to read a line in. */
const reading = (says: string) => 2.5 + says.length / 17;
/** Seconds to look around in before anybody calls. */
const SETTLES = 1.2;
/** Further than this in one step, and the visitor has travelled and not walked. */
const TRAVELLED = 20;

export interface Friend {
  who: Who;
  name: string;
  /** What to call them before they have said their name. */
  stranger: string;
  home: { x: number; z: number; heading: number };
  x: number;
  z: number;
  heading: number;
  speed: number;
  /** Steps taken, in radians: two to a turn. */
  phase: number;
  /** Stepped aside, so that the visitor does not walk through them. */
  nudge: [number, number];
  /** The way to where they are off to. */
  path: XZ[] | null;
  /** How far along it they are, once they go the last steps by themselves; before that, null. */
  far: number | null;
  /** The side of the visitor they walk on, 1 their left and -1 their right. */
  beside: 1 | -1;
  /** The way they lead, as a heading. */
  leads: number;
  /** Seconds they have been cut off from the visitor. */
  stuck: number;
  /** At home, on the way with the visitor, or there. */
  doing: "home" | "going" | "there";
  /** From 0 to 1: an arm in the air, a hand towards the place, on the bicycle, and so on. */
  waves: number;
  points: number;
  rides: number;
  talks: number;
  leans: number;
  /** Which arm points: 1 the left, -1 the right. */
  side: 1 | -1;
  flight: (Flight & { from: XZ }) | null;
  /** They have seen La Diva from close by, and will say so. */
  shaken: boolean;
}

/** The visitor and their city at one moment. */
export interface World {
  /** The evening's clock, for those who run from it. */
  t: number;
  x: number;
  z: number;
  heading: number;
  /** Metres a second. */
  speed: number;
  riding: boolean;
  look: VisitorLook;
  /** Less motion was asked for: nobody walks, they are simply there. */
  still: boolean;
  /** The city is busy with something else: a film of the evening, or the plan. */
  busy: boolean;
  streets: Streets;
  cars: readonly Solid[];
  /** La Diva is in the city, and her statue in pieces. */
  fallen: boolean;
  /** How somebody at a place would run from La Diva now; null when there is no need. */
  scare: (at: XZ, seed: number) => Flight | null;
}

/** What the page shows. A new object whenever it changes. */
export interface Shown {
  talk: { who: Who; name: string; beat: Beat } | null;
  /** Something to do or to know, when nobody is talking. */
  hint: { text: string; key: boolean } | null;
  /** What somebody tells the visitor as they walk along, until they close it or ask on. */
  aside: { who: Who; name: string; says: string; asks: string } | null;
}

/** What only the page can do. */
export interface Hooks {
  goTo: (to: { x: number; z: number; heading: number }) => void;
  enter: (lot: Lot) => void;
  remember: (m: Memory) => void;
}

const NOTHING: Shown = { talk: null, hint: null, aside: null };

/** Where Colette leans: on the bridge by the plaza, at the railing on the sunset's side. */
const RAILING = (() => {
  const b = BRIDGES[0] ?? { segment: 1, t: 0.5 };
  const [x, z] = canalPoint(b.segment, b.t);
  const { along, near } = canalFrame(b.segment);
  const at = (u: number, v: number): XZ => [
    x + near[0] * u + along[0] * v,
    z + near[1] * u + along[1] * v,
  ];
  const [sx, sz] = at(2.6, 2.35);
  return { x: sx, z: sz, heading: atan2(along[0], along[1]) };
})();

/** Where Théo waits: a few steps into the first view, to the right of the way ahead. */
const CORNER = (() => {
  const [fx, fz] = [sin(START.heading), cos(START.heading)];
  const at: XZ = [START.x + fx * 5.6 - fz * 1.5, START.z + fz * 5.6 + fx * 1.5];
  return { x: at[0], z: at[1], heading: START.heading + PI };
})();

/** Where Margot stands: by the way in to the bandstand, on its left. */
const byTheGate = (lot: Lot) => {
  const [x, z] = fromLocal(lot, -2.15, VENUE.d / 2 + 1.7);
  return { x, z, heading: lot.rotY };
};

/** What each says after La Diva has come by. */
const SHAKEN: Record<Who, string> = {
  theo: "Did you SEE that? The shoe? The SHOE? ...All right. I am calm. Where were we.",
  colette: "She went right past, singing, and did not even look down. I have never felt so alive.",
  margot: "And she never even tunes up first. ...I am fine. The guitar is fine. Everybody is fine.",
};

/** The rim of the fountain on the bridge's side. */
const FOUNTAIN: XZ = [-1.6, 10.4];

const friend = (who: Who, name: string, stranger: string, home: Friend["home"]): Friend => ({
  who,
  name,
  stranger,
  home,
  ...home,
  speed: 0,
  phase: 0,
  nudge: [0, 0],
  path: null,
  far: null,
  beside: 1,
  leads: 0,
  stuck: 0,
  doing: "home",
  waves: 0,
  points: 0,
  rides: 0,
  talks: 0,
  leans: 0,
  side: 1,
  flight: null,
  shaken: false,
});

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** Turns one heading towards another, the short way round. */
export function turned(from: number, to: number, k: number): number {
  return from + atan2(sin(to - from), cos(to - from)) * k;
}

export class Company {
  readonly theo = friend("theo", "Théo", "the boy in the flat cap", CORNER);
  readonly colette = friend("colette", "Colette", "the girl in the red beret", RAILING);
  /** At the bandstand, in a city that has one. */
  readonly margot: Friend | null;
  readonly friends: readonly Friend[];
  readonly lots: readonly Lot[];
  readonly #stories: readonly Story[];
  readonly #owner: Owner;
  #memory: Memory;
  #hooks: Hooks | null = null;
  #shown: Shown = NOTHING;
  readonly #listeners = new Set<() => void>();
  /** The talk that is on, and the line it is at. */
  #talk: { friend: Friend; talk: Talk; at: string } | null = null;
  /** Who is showing the visitor round, the places of the walk, and the one they are on. */
  #walk: { by: Friend; stops: Story[]; at: number } | null = null;
  /** The stop whose story has begun to be told. */
  #telling: Story | null = null;
  /** The look the visitor had when she last saw them, and whether it changed before her. */
  #sawLook: VisitorLook | null = null;
  #switched = false;
  #world: World | null = null;
  /** Where the visitor was a moment ago, and for how long they have been here. */
  #was: XZ | null = null;
  #here = 0;
  /** Where they have walked, the last steps first; and for how long they have stood. */
  #trail: XZ[] = [];
  #stood = 0;
  #sought = 0;
  /** For how long the line of the talk has been there to read. */
  #open = 0;
  /** What he is telling as they walk, and for how long; or for how long he will be quiet. */
  #aside: { by: Friend; talk: Talk; says: string; asks: string } | null = null;
  /** What Colette said about the statue on this walk: nothing, the fear, or all of it. */
  #statue: 0 | 1 | 2 = 0;
  #since = 0;
  #quiet = BEGINS;
  /** Where the way goes from here, and the arrow that points there, one of eight. */
  #ahead: XZ = [0, 0];
  #arrow = 0;
  /** For how long each has been calling to them as they walked by. */
  readonly #called = new Map<Who, number>();
  /** Whoever the visitor was just taken to, and will speak as soon as they are there. */
  #expects: Friend | null = null;
  /** Margot has spoken to them at the gate, and they have not left it since. */
  #received = false;
  readonly #around: Around;
  readonly #gallery: Story | null;
  /** Those who have said their name. */
  readonly #introduced = new Set<Who>();

  constructor(city: City, memory: Memory = STRANGERS) {
    this.lots = plazaLayout(city);
    this.#owner = ownerOf(city);
    this.#stories = storiesOf(city, this.lots, this.#owner.name);
    const bandstand = this.lots.find((l) => l.kind === "bandstand");
    this.margot = bandstand
      ? friend("margot", "Margot", "the girl with the guitar", byTheGate(bandstand))
      : null;
    this.friends = [this.theo, this.colette, ...(this.margot ? [this.margot] : [])];
    this.#gallery = this.#stories.find((s) => s.kind === "gallery") ?? null;
    this.#around = {
      owner: this.#owner,
      forks: city.bandstand.length,
      ...picturesIn(city),
      gallery: this.#gallery !== null,
      halls: city.halls.some((h) => h.repos.length > 0),
    };
    this.#memory = memory;
    if (memory.met || memory.gossip.length > 0) this.#introduced.add("theo");
    if (!this.#misses()) this.#introduced.add("margot");
    if (memory.seen.girl + memory.seen.boy > 0) this.#introduced.add("colette");
  }

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };
  readonly shown = () => this.#shown;
  get memory(): Memory {
    return this.#memory;
  }
  /** Where they are being taken, if they are. */
  get stop(): Story | null {
    return this.#walk ? (this.#walk.stops[this.#walk.at] ?? null) : null;
  }

  attach(hooks: Hooks): () => void {
    this.#hooks = hooks;
    return () => {
      this.#hooks = null;
      this.#talk = null;
      this.#show();
    };
  }

  // ------------------------------------------------------------------- places

  #lot(key: string | null): Lot | undefined {
    return this.lots.find((l) => l.key === key);
  }

  /**
   * Where he stands to tell a story: to the side, so that the place itself is seen; and on the
   * far side for whoever comes from `from`, so that they end up right in front of it.
   */
  spotOf(s: Story, from?: XZ): XZ {
    const lot = this.#lot(s.lot);
    const beside = (side: number): XZ => {
      if (lot) return fromLocal(lot, side * 2.9, VENUE.d / 2 + 8.5);
      const { x, z, heading } = MEMORIAL;
      const [u, v] = [side * 2.6, 5];
      return [x + sin(heading) * v + cos(heading) * u, z + cos(heading) * v - sin(heading) * u];
    };
    const [a, b] = [beside(-1), beside(1)];
    if (!from) return a;
    return hypot(a[0] - from[0], a[1] - from[1]) > hypot(b[0] - from[0], b[1] - from[1]) ? a : b;
  }

  /** Where the visitor is put when they are taken straight there, looking at the place. */
  #before(s: Story): { x: number; z: number; heading: number } {
    const lot = this.#lot(s.lot);
    const { x: mx, z: mz, heading } = MEMORIAL;
    const door: XZ = lot ? fromLocal(lot, 0, VENUE.d / 2) : [mx, mz];
    const back: XZ = lot
      ? fromLocal(lot, 0, VENUE.d / 2 + 10)
      : [mx + sin(heading) * 7.5, mz + cos(heading) * 7.5];
    const [x, z] = this.#world?.streets.nearest(back) ?? back;
    return { x, z, heading: atan2(door[0] - x, door[1] - z) };
  }

  /**
   * What the visitor looks at while somebody talks: the friend, or the place he shows. null
   * when nobody talks or they have walked on.
   */
  focus(): { x: number; y: number; z: number; close: boolean; by: Friend } | null {
    const t = this.#talk;
    if (!t) return null;
    const { friend: f } = t;
    if (f === this.#walk?.by && f.doing === "there" && this.#telling) {
      const lot = this.#lot(this.#telling.lot);
      if (!lot) return { x: MEMORIAL.x, y: 2.4, z: MEMORIAL.z, close: false, by: f };
      const [x, z] = fromLocal(lot, 0, VENUE.d / 2);
      return { x, y: MARQUEE.y, z, close: false, by: f };
    }
    return { x: f.x, y: 1.2, z: f.z, close: true, by: f };
  }

  // ------------------------------------------------------------------- the talk

  /** Whether somebody has something new, so that a bubble shows over them. */
  calls(f: Friend): boolean {
    if (this.#talk || f.flight) return false;
    if (f === this.colette) return f.doing !== "going";
    if (f.doing === "there") return this.#telling === null;
    return f.doing === "home" && (f === this.theo ? this.#next() !== null : this.#misses());
  }

  /** Whether there is a Conservatoire that nobody has shown them. */
  #misses(): boolean {
    return this.#gallery !== null && !this.#memory.told.includes(this.#gallery.id);
  }

  /** What the guides call to somebody they do not know yet. Nobody else speaks first. */
  #call(f: Friend): string | null {
    if (f === this.margot) return this.#misses() ? "Wait! That is not all of it!" : null;
    if (f !== this.theo) return null;
    if (youIn(this.#owner, this.#memory) === "unknown") return "Wait. Is that the mayor?";
    return this.#memory.met ? null : `Hey! First time in ${this.#owner.name}'s city?`;
  }

  /** Who calls to the visitor now. */
  #caller(): Friend | null {
    const w = this.#world;
    if (!w || w.busy || this.#talk || this.#walk || this.#here < SETTLES) return null;
    const calling = this.friends.filter(
      (f) =>
        this.#call(f) !== null &&
        f.doing === "home" &&
        this.calls(f) &&
        hypot(f.x - w.x, f.z - w.z) < CALLS &&
        (this.#called.get(f.who) ?? 0) < CALLING,
    );
    return calling[0] ?? null;
  }

  #next(): Story | null {
    return this.#plan("gallery")[0] ?? null;
  }
  #planned: ({ told: Memory["told"] } & Record<First, Story[]>) | null = null;
  #plan(first: First): Story[] {
    const { told } = this.#memory;
    if (this.#planned?.told !== told) {
      const { x, z } = this.theo.home;
      const walk = (f: First) =>
        walkOf(this.#stories, new Set(told), (s) => this.spotOf(s), [x, z], f);
      this.#planned = { told, gallery: walk("gallery"), halls: walk("halls") };
    }
    return this.#planned[first];
  }

  /** What he has to tell in passing, what they have not heard first. */
  #gossip(): Gossip[] {
    const you = youIn(this.#owner, this.#memory);
    const { gallery, pictures, forks } = this.#around;
    const all = gossipOf({
      owner: this.#owner,
      you,
      look: this.#world?.look ?? "girl",
      secrets: this.lots.filter((l) => l.classified).length,
      pictures: gallery ? pictures : 0,
      bandstand: forks > 0,
    });
    return fresh(all, this.#memory.gossip);
  }

  /** Something to listen to on the way: it stays for as long as they take to read it. */
  #chat(dt: number, w: World) {
    if (w.still || this.#aside?.by.flight || this.#aside?.by.doing === "home") this.#aside = null;
    if (this.#aside) {
      this.#since += dt;
      return;
    }
    if (this.#talk || w.busy || w.still) return;
    const { colette } = this;
    // What she thinks of La Diva is still to come when they are already at the fountain.
    const by =
      this.friends.find((f) => f.doing === "going") ?? (this.#statue === 1 ? colette : null);
    if (!by || by.flight || by.doing === "home") {
      this.#quiet = BEGINS;
      return;
    }
    this.#quiet -= dt;
    if (this.#quiet > 0) return;
    if (by === this.theo) this.#gossips(w);
    else if (by === colette && this.#statue < 2) {
      const near = hypot(MEMORIAL.x - w.x, MEMORIAL.z - w.z) < STATUE.near;
      if (this.#statue === 0 && !near) return;
      this.#tell(colette, atStatue(w.fallen, this.#statue === 0 ? "fear" : ADMIRES));
      this.#statue++;
    }
  }

  /** Théo has something else to tell, unless they are nearly there. */
  #gossips(w: World) {
    const goal = this.theo.path?.at(-1);
    const [gossip] = this.#gossip();
    if (!goal || !gossip || !this.stop || hypot(goal[0] - w.x, goal[1] - w.z) < ENDS) return;
    this.#tell(this.theo, onTheWay(this.stop, gossip));
    this.#remember(chatted(this.#memory, gossip.id));
  }

  /** Says the first line of a talk in passing; the first answer to it is what they may ask. */
  #tell(by: Friend, talk: Talk) {
    const beat = talk.beats[talk.start];
    const asks = beat?.answers[0]?.say;
    if (!beat || !asks) return;
    this.#aside = { by, talk, says: beat.says, asks };
    this.#since = 0;
  }

  /** The visitor has read it. False: there was nothing to close. */
  #hush(): boolean {
    if (!this.#aside) return false;
    this.#quiet = this.#aside.by === this.colette ? STATUE.breath : PAUSE;
    this.#aside = null;
    return true;
  }

  /** The visitor asks on about what he is telling. */
  ask(): void {
    if (!this.#aside) return;
    this.#begin(this.#aside.by, this.#aside.talk);
    this.answer(0);
  }

  /** The visitor has gone into a building: nobody needs to tell them that it is there. */
  entered(lot: Lot): void {
    if (this.#gallery && lot.key === this.#gallery.lot && this.#misses())
      this.#remember(heard(this.#memory, this.#gallery.id));
  }

  /** Who can be talked to now: the nearest within reach, or who calls from a few steps away. */
  #near(): Friend | null {
    const w = this.#world;
    if (!w) return null;
    const near = this.friends
      .filter((f) => !f.flight && hypot(f.x - w.x, f.z - w.z) < REACH)
      .sort((a, b) => hypot(a.x - w.x, a.z - w.z) - hypot(b.x - w.x, b.z - w.z));
    // Whoever is taking them somewhere comes first: that is who the page says they are with.
    const first = near.find((f) => f.doing === "going") ?? near[0];
    if (first) return first;
    const caller = this.#caller();
    return caller && hypot(caller.x - w.x, caller.z - w.z) < PART - 0.5 ? caller : null;
  }

  /** The visitor says hello, or gives the only answer there is. False: there was nobody. */
  act(): boolean {
    const t = this.#talk;
    if (t) {
      const answers = t.talk.beats[t.at]?.answers ?? [];
      if (answers.length === 1) this.answer(0);
      return true;
    }
    if (this.#aside) {
      this.ask();
      return true;
    }
    const f = this.#near();
    if (!f) return false;
    this.#begin(f);
    this.#show();
    return true;
  }

  /**
   * The visitor walks in at the bandstand. It has no inside: whoever goes in is spoken to, if
   * Margot is there. False: she is not, and it opens as a page.
   */
  receive(): boolean {
    const f = this.margot;
    if (!f || f.doing !== "home" || f.flight || !this.#atHome(f)) return false;
    if (!this.#received && !this.#talk) this.#begin(f);
    this.#received = true;
    this.#show();
    return true;
  }

  #atHome(f: Friend): boolean {
    return hypot(f.x - f.home.x, f.z - f.home.z) < 0.1;
  }

  /** They begin to talk: `about` something they were telling, or whatever is on their mind. */
  #begin(f: Friend, about?: Talk) {
    const w = this.#world;
    if (!w) return;
    this.#called.set(f.who, CALLING);
    let talk: Talk;
    if (about) talk = about;
    else if (f === this.colette) {
      if (f.doing === "there") talk = atFountain(w.look, w.fallen);
      else {
        talk = chat(this.#memory, w.look, this.#switched);
        this.#remember(talked(this.#memory, w.look));
      }
      this.#switched = false;
    } else if (f === this.#walk?.by && f.doing === "there" && this.stop) {
      const again = this.#telling === this.stop;
      this.#telling = this.stop;
      this.#remember(heard(this.#memory, this.stop.id));
      const lot = this.#lot(this.stop.lot);
      const { stops, at } = this.#walk;
      talk =
        f === this.margot
          ? atGallery(this.stop, this.#around, again)
          : atStop(
              this.stop,
              stops[at + 1] ?? null,
              Boolean(lot?.href),
              again,
              this.#memory.gossip.length,
            );
    } else if (f === this.margot && f.doing === "going") talk = toTheGallery();
    else if (f.doing === "going" && this.stop) {
      const [on] = this.#gossip();
      if (!on) return;
      this.#remember(chatted(this.#memory, on.id));
      talk = onTheWay(this.stop, on);
    } else {
      const you = youIn(this.#owner, this.#memory);
      if (f === this.margot) talk = atBandstand(this.#around, !this.#misses(), you);
      else {
        const halls = this.#plan("halls")[0] ?? null;
        const met = this.#memory.met || this.#memory.gossip.length > 0;
        const gossip = this.#gossip();
        // Whoever has to say whose city it is hears the rest another time.
        const says = met && you !== "unknown" ? gossip[0]?.id : HELLO;
        this.#remember(chatted(this.#memory, says ?? HELLO));
        talk = greeting({
          met,
          gossip,
          owner: this.#owner,
          you,
          gallery: this.#misses() ? this.#gallery : null,
          halls: halls?.kind === "gallery" ? null : halls,
        });
      }
    }
    if (f.shaken) {
      f.shaken = false;
      const says = SHAKEN[f.who];
      talk = {
        start: "phew",
        beats: {
          ...talk.beats,
          phew: { says, answers: [{ say: "Are you all right?", to: talk.start }] },
        },
      };
    }
    this.#hush();
    this.#talk = { friend: f, talk, at: talk.start };
    this.#open = 0;
  }

  /** The visitor gives one of the answers. */
  answer(k: number): void {
    const t = this.#talk;
    const a = t?.talk.beats[t.at]?.answers[k];
    if (!t || !a) return;
    this.#open = 0;
    if (a.to) t.at = a.to;
    else this.#talk = null;
    // Said in answer, it need not be said again.
    if (t.friend === this.colette && a.to === ADMIRES) this.#statue = 2;
    if (a.does) this.#do(a.does, t.friend);
    this.#show();
  }

  /** The visitor closes what is said without an answer. False: nobody was talking. */
  leave(): boolean {
    if (this.#talk) this.#close();
    else if (!this.#hush()) return false;
    this.#show();
    return true;
  }

  /** Walked away from: that can be an answer, too. */
  #close() {
    const t = this.#talk;
    this.#talk = null;
    const left = t?.talk.beats[t.at]?.ifLeft;
    if (t && left) this.#do(left, t.friend);
  }

  #do(deed: Deed, f: Friend) {
    switch (deed.kind) {
      case "lead":
      case "straight-there": {
        // From home they begin a walk; at a stop they go on to the next one. There is one
        // walk at a time: whoever was giving another stays where they are.
        if (this.#walk && this.#walk.by !== f) this.#rest(this.#walk.by);
        if (this.#walk && f.doing === "there") this.#walk.at++;
        else if (!this.#walk && f === this.margot)
          this.#walk = { by: f, stops: this.#gallery ? [this.#gallery] : [], at: 0 };
        else if (!this.#walk) {
          this.#walk = { by: f, stops: [...this.#plan(deed.first ?? "gallery")], at: 0 };
          this.#remember(befriended(this.#memory));
        }
        this.#introduced.add(f.who);
        const stop = this.stop;
        if (!stop) return void this.#rest(f);
        this.#telling = null;
        this.#send(f, this.spotOf(stop, [f.x, f.z]));
        if (deed.kind === "straight-there") {
          this.#put(f);
          this.#hooks?.goTo(this.#before(stop));
        }
        return;
      }
      case "stroll":
        [this.#statue, this.#quiet] = [0, BEGINS];
        return void this.#send(f, FOUNTAIN);
      case "stop":
        return void this.#rest(f);
      case "enter": {
        const lot = this.#lot(deed.lot ?? this.#telling?.lot ?? null);
        if (lot?.href) this.#hooks?.enter(lot);
        return;
      }
      case "meet": {
        this.#rest(f);
        const to = this.friends.find((o) => o.who === deed.who);
        if (!to) return;
        if (this.#walk?.by === to) this.#rest(to);
        this.#home(to);
        const { x, z, heading } = to.home;
        const at: XZ = [x + sin(heading) * 2.6, z + cos(heading) * 2.6];
        const [vx, vz] = this.#world?.streets.nearest(at) ?? at;
        this.#expects = to;
        this.#hooks?.goTo({ x: vx, z: vz, heading: atan2(x - vx, z - vz) });
        return;
      }
      case "chat":
        return void this.#remember(chatted(this.#memory, deed.id));
      case "claim":
        return void this.#remember(claimed(this.#memory, this.#owner.login, deed.as));
      case "tell": {
        const look = this.#world?.look;
        if (look) this.#remember(told(this.#memory, look, deed.said));
      }
    }
  }

  #remember(m: Memory) {
    this.#memory = m;
    this.#hooks?.remember(m);
  }

  /** The walk is over: they stay where they are, and are back home once out of sight. */
  #rest(f: Friend) {
    if (f === this.#walk?.by) {
      this.#walk = null;
      this.#telling = null;
    }
    f.path = null;
    f.speed = 0;
    f.doing = "home";
  }

  /** Back where they belong. */
  #home(f: Friend) {
    Object.assign(f, f.home, { doing: "home", path: null, speed: 0, nudge: [0, 0] });
  }

  // ------------------------------------------------------------------- on the way

  /** Sends somebody to a place, from where they are. */
  #send(f: Friend, to: XZ) {
    const w = this.#world;
    const goal = w?.streets.nearest(to) ?? to;
    [f.x, f.z, f.nudge] = [f.x + f.nudge[0], f.z + f.nudge[1], [0, 0]];
    f.path = w?.streets.way([f.x, f.z], goal) ?? [[f.x, f.z], goal];
    f.far = null;
    f.stuck = 0;
    f.doing = "going";
    // They set off first, so that the visitor sees where it goes.
    this.#stood = STANDS;
    if (!w) return;
    f.leads = w.heading;
    f.beside = (f.x - w.x) * cos(w.heading) - (f.z - w.z) * sin(w.heading) >= 0 ? 1 : -1;
  }

  /** Puts somebody at the end of their way at once. */
  #put(f: Friend) {
    const end = f.path?.at(-1);
    if (end) [f.x, f.z] = end;
    this.#arrive(f);
  }

  #arrive(f: Friend) {
    f.path = null;
    f.speed = 0;
    f.doing = "there";
  }

  /** One frame. */
  step(dt: number, w: World): void {
    this.#world = w;
    const by = this.#was ? hypot(w.x - this.#was[0], w.z - this.#was[1]) : 0;
    this.#was = [w.x, w.z];
    this.#here += dt;
    this.#sought += dt;
    this.#stood = w.speed > 0.3 ? 0 : this.#stood + dt;
    if (by > 3) this.#trail = [];
    const [last] = this.#trail;
    if (!last || hypot(w.x - last[0], w.z - last[1]) > 0.5)
      this.#trail = [[w.x, w.z] as XZ, ...this.#trail].slice(0, 40);
    // Whoever has nothing to do is home again before a traveller arrives.
    if (by > TRAVELLED)
      for (const f of this.friends)
        if (!f.flight && !this.#atHome(f) && (f.doing === "home" || f === this.colette))
          this.#home(f);
    for (const f of this.friends) {
      this.#walkOn(f, dt, w);
      this.#gestures(f, dt, w);
    }
    this.#watch(w);
    const t = this.#talk;
    this.#open += dt;
    if (t && (w.busy || t.friend.flight)) this.#talk = null;
    else if (t && hypot(t.friend.x - w.x, t.friend.z - w.z) > PART) {
      // Walked away from, but nobody loses a line that they had no time to read.
      const says = t.talk.beats[t.at]?.says ?? "";
      if (by > TRAVELLED || this.#open > reading(says)) this.#close();
    }
    const free = !this.#talk && !w.busy;
    const isBy = (f: Friend) => !f.flight && hypot(f.x - w.x, f.z - w.z) < PART - 1;
    // The story is told as soon as they are both there.
    const guide = this.#walk?.by;
    const reads = this.#aside !== null && this.#since < reading(this.#aside.says);
    if (free && !reads && guide?.doing === "there" && this.#telling !== this.stop && isBy(guide))
      this.#begin(guide);
    else if (free && this.#expects && isBy(this.#expects)) this.#begin(this.#expects);
    if (this.#talk) this.#expects = null;
    this.#chat(dt, w);
    const { margot } = this;
    if (margot && hypot(margot.home.x - w.x, margot.home.z - w.z) > REACH + 1)
      this.#received = false;
    // Whoever stands and looks may take their time to answer.
    const caller = w.speed > 0.5 ? this.#caller() : null;
    if (caller) this.#called.set(caller.who, (this.#called.get(caller.who) ?? 0) + dt);
    this.#show();
  }

  /** She notices when somebody turns into somebody else in front of her. */
  #watch(w: World) {
    const near = hypot(this.colette.x - w.x, this.colette.z - w.z) < 12;
    if (near && this.#sawLook && this.#sawLook !== w.look) {
      // Whoever she was talking to is gone, and it was not their fault.
      if (this.#talk?.friend === this.colette) this.#talk = null;
      this.#switched = true;
    }
    this.#sawLook = near ? w.look : null;
    if (!near) this.#switched = false;
  }

  #walkOn(f: Friend, dt: number, w: World) {
    if (f.flight) return this.#flee(f, w);
    const flight = w.scare([f.x, f.z], 3 + 2 * this.friends.indexOf(f));
    if (flight) {
      f.flight = { ...flight, from: [f.x, f.z] };
      return;
    }
    const [dx, dz] = [w.x - f.x, w.z - f.z];
    const apart = hypot(dx, dz);
    if (f.doing !== "going" || !f.path) {
      f.speed = 0;
      const { home } = f;
      if (f.doing === "home" || f === this.colette) {
        const strayed = hypot(f.x - home.x, f.z - home.z) > 0.1;
        // Back where they belong, when nobody is there to see it at either end.
        if (strayed && apart > 32 && hypot(home.x - w.x, home.z - w.z) > 32)
          return void this.#home(f);
      }
      const seen = apart < NOTICE;
      let look = seen ? atan2(dx, dz) : f.doing === "home" ? home.heading : f.heading;
      // Half towards what he shows.
      const at = this.#talk?.friend === f ? this.focus() : null;
      if (at && !at.close) look = turned(look, atan2(at.x - f.x, at.z - f.z), 0.45);
      f.heading = turned(f.heading, look, 1 - exp(-dt * 5));
      this.#stepAside(f, dt, w);
      return;
    }
    if (w.still) return this.#put(f);
    this.#accompany(f, dt, w);
  }

  /**
   * With the visitor, step for step: a little in front of them, wherever they go and however
   * fast, so that they can just follow. The way is shown by an arrow, too, and by an arm when
   * they stand. The last metres to the place they go by themselves, so that it is seen where
   * to stop.
   */
  #accompany(f: Friend, dt: number, w: World) {
    const goal = f.path?.at(-1);
    if (!f.path || !goal) return;
    const here: XZ = [f.x, f.z];
    const apart = hypot(w.x - f.x, w.z - f.z);
    if (apart > LOST) return this.#catchUp(f, w);
    let aim = f.far === null ? this.#aim(f.path, w) : goal;
    // Off the way, or beside it with a wall between: another one, from where they are.
    const astray = !aim || (f.far === null && progress(f.path, w.x, w.z).off > ASTRAY);
    if (astray && this.#sought > 1) {
      this.#sought = 0;
      f.path = w.streets.way([w.x, w.z], goal) ?? f.path;
      aim = this.#aim(f.path, w);
    }
    if (aim) this.#ahead = aim;
    const left = hypot(goal[0] - w.x, goal[1] - w.z);
    if (f.far === null && left < LAST) {
      f.path = w.streets.way(here, goal) ?? [here, goal];
      f.far = 0;
    } else if (f.far !== null && left > LAST * 2) f.far = null;

    let to: XZ | null;
    let pace: number;
    const alone = f.far !== null;
    if (f.far !== null) {
      const whole = lengthOf(f.path);
      pace = min(max(WALK, w.speed), max(0.7, (whole - f.far) * 2.2));
      f.far = min(whole, f.far + max(f.speed, 0.7) * dt);
      to = f.far < whole ? alongPath(f.path, f.far, 1.6).at : goal;
    } else {
      // Towards where the way goes from the visitor, as far as that is before their eyes.
      const goes = atan2(this.#ahead[0] - w.x, this.#ahead[1] - w.z) - w.heading;
      const seen = max(-IN_VIEW, min(IN_VIEW, atan2(sin(goes), cos(goes))));
      f.leads = turned(f.leads, w.heading + seen, 1 - exp(-dt * 4));
      to = this.#place(f, w);
      const d = to ? hypot(to[0] - f.x, to[1] - f.z) : 0;
      // As fast as the visitor, and a little faster for as long as they are behind.
      const most = w.riding ? w.speed * 1.4 + 2 : w.speed * 1.3 + 0.6;
      pace = min(w.speed + d * 2.2, max(WALK, most));
      f.stuck = to ? 0 : f.stuck + dt;
      if (f.stuck > 0.8 && apart > 3) return this.#catchUp(f, w);
    }
    f.speed += (pace - f.speed) * (1 - exp(-dt * 9));
    const [dx, dz] = to ? [to[0] - f.x, to[1] - f.z] : [0, 0];
    const d = hypot(dx, dz);
    const step = alone ? d : min(d, f.speed * dt);
    const next: XZ = d > 0 ? [f.x + (dx / d) * step, f.z + (dz / d) * step] : here;
    // A car goes first.
    const held = w.cars.some((c) => hypot(c.x - next[0], c.z - next[1]) < 2.6);
    this.#keepApart(f, w);
    if (d < 0.02 || held) f.speed = 0;
    else {
      [f.x, f.z] = next;
      this.#keepApart(f, w);
      const moved = hypot(f.x - here[0], f.z - here[1]);
      if (dt > 0) f.speed = min(f.speed, (moved / dt) * 1.05 + 0.02);
      // In step with the visitor, whose stride is as long at the same speed.
      f.phase += (moved / (2 + 0.12 * f.speed)) * PI * 2;
    }
    let look = f.speed > 0.4 ? atan2(dx, dz) : atan2(w.x - f.x, w.z - f.z);
    if (f.speed > 0.4 && d < 0.6 && !alone) look = f.leads;
    if (this.#pointing(f)) {
      const [ax, az] = this.#ahead;
      look = turned(look, atan2(ax - f.x, az - f.z), 0.45);
    }
    f.heading = turned(f.heading, look, 1 - exp(-dt * 7));
    // There, or as near as the visitor leaves room for.
    if (f.far !== null && f.far > lengthOf(f.path) - 0.05) this.#arrive(f);
  }

  /** Where somebody who walks with the visitor wants to be now; null when they cannot get there. */
  #place(f: Friend, w: World): XZ | null {
    const { streets } = w;
    const here: XZ = [f.x, f.z];
    const free = (p: XZ) => streets.open(p[0], p[1], SLIM) && streets.straight(here, p, SLIM);
    if (this.#stood >= STANDS && f.path) {
      const { far } = progress(f.path, w.x, w.z);
      for (const on of [SHOWS, SHOWS * 0.75, SHOWS * 0.5]) {
        const { at } = alongPath(f.path, far + on, 0);
        if (hypot(at[0] - w.x, at[1] - w.z) < SHOWS * 2 && free(at)) return at;
      }
    }
    // Whoever stands and looks about does not make them run round.
    if (w.speed < 0.3 && hypot(f.x - w.x, f.z - w.z) < SHOWS * 1.2) return here;
    const [ahead, aside] = w.riding ? [AHEAD[1], ASIDE[1]] : [AHEAD[0], ASIDE[0]];
    const [u, v] = [sin(f.leads), cos(f.leads)];
    const before = (on: number, side: number): XZ => [
      w.x + u * on + v * aside * side,
      w.z + v * on - u * aside * side,
    ];
    for (const side of [f.beside, f.beside === 1 ? -1 : 1] as const) {
      const at = before(ahead, side);
      if (!free(at)) continue;
      f.beside = side;
      return at;
    }
    // Where it is narrow, right in front; and where that will not do, behind them, where they
    // have just walked.
    const narrow = [before(ahead, 0), before(ahead * 0.6, 0)].find(free);
    return (
      narrow ?? this.#trail.find((p) => hypot(p[0] - w.x, p[1] - w.z) > 1.2 && free(p)) ?? null
    );
  }

  /** Never through the visitor, on the way to their other side; a bicycle needs more room. */
  #keepApart(f: Friend, w: World) {
    const [dx, dz] = [f.x - w.x, f.z - w.z];
    const d = hypot(dx, dz);
    if (d === 0) return;
    for (const room of w.riding ? [1.7, 0.95] : [0.95]) {
      if (d >= room) return;
      const to: XZ = [w.x + (dx / d) * room, w.z + (dz / d) * room];
      if (w.streets.open(to[0], to[1], SLIM)) return void ([f.x, f.z] = to);
    }
  }

  /**
   * Where the way goes from where the visitor stands: as far along it as they could walk
   * straight, so that whoever just follows the arrow does not end up at a railing. null when
   * there is no walking to it from here.
   */
  #aim(path: readonly XZ[], w: World): XZ | null {
    const { far } = progress(path, w.x, w.z);
    for (const on of ARROW) {
      const { at } = alongPath(path, far + on, 0);
      if (w.streets.straight([w.x, w.z], at, SLIM)) return at;
    }
    return null;
  }

  /** Whether somebody stands before the visitor and shows which way it goes. */
  #pointing(f: Friend): boolean {
    return f.doing === "going" && f.far === null && this.#stood >= STANDS && f.speed < 0.4;
  }

  /** From behind, out of the picture, and on from there. */
  #catchUp(f: Friend, w: World) {
    const goal = f.path?.at(-1);
    if (!goal) return;
    const from = this.#trail.find((p) => hypot(p[0] - w.x, p[1] - w.z) > 8.5);
    const back: XZ = [w.x - sin(w.heading) * 9.5, w.z - cos(w.heading) * 9.5];
    [f.x, f.z] = from ?? w.streets.nearest(back);
    f.heading = w.heading;
    // Their way is the visitor's from here.
    f.path = w.streets.way([w.x, w.z], goal) ?? [[w.x, w.z], goal];
    [f.far, f.stuck, f.leads] = [null, 0, w.heading];
  }

  /** Out of the visitor's way while they walk, and a step or two up to them to talk. */
  #stepAside(f: Friend, dt: number, w: World) {
    const [dx, dz] = [f.x + f.nudge[0] - w.x, f.z + f.nudge[1] - w.z];
    const d = hypot(dx, dz) || 1;
    const room = w.riding ? 1.5 : 1.05;
    const meets = this.#talk?.friend === f && this.focus()?.close === true && !w.riding;
    const by = d < room ? room - d : meets && d > MEETS ? MEETS - d : 0;
    if (by !== 0) {
      const step = max(-1.7 * dt, min(3 * dt, by));
      const to: [number, number] = [f.nudge[0] + (dx / d) * step, f.nudge[1] + (dz / d) * step];
      if (!w.streets.open(f.x + to[0], f.z + to[1], 0.3)) return;
      f.nudge = to;
      if (step < 0 && !w.still) [f.speed, f.phase] = [1.4, f.phase - step * 5.4];
    } else if (d > room + 0.4 && !meets) {
      const k = 1 - exp(-dt * 2.4);
      f.nudge = [f.nudge[0] * (1 - k), f.nudge[1] * (1 - k)];
    }
  }

  #flee(f: Friend, w: World) {
    const { flight } = f;
    if (!flight) return;
    const now = fleeing(flight, w.t);
    f.x = flight.from[0] + flight.way[0] * now.off;
    f.z = flight.from[1] + flight.way[1] * now.off;
    f.speed = now.runs ? (now.home ? 3 : 5.2) : 0;
    f.phase = w.t * (now.home ? 9 : 15);
    const away = atan2(flight.way[0], flight.way[1]);
    f.heading = away + (now.runs && !now.home ? 0 : PI);
    // Over: it was only that evening, or it ended some other way.
    if (w.t < flight.at - 1 || (w.t > flight.back && now.off === 0)) {
      [f.x, f.z] = flight.from;
      f.flight = null;
      f.shaken = w.t > flight.at;
    }
  }

  #gestures(f: Friend, dt: number, w: World) {
    const k = 1 - exp(-dt * 7);
    const apart = hypot(w.x - f.x, w.z - f.z);
    const talking = this.#talk?.friend === f;
    const hello = this.calls(f) && f.doing !== "going" && apart < NOTICE + 6 && apart > 1.5;
    f.waves += ((!talking && hello ? 1 : 0) - f.waves) * k;
    const shows = talking ? f === this.#walk?.by && f.doing === "there" : this.#pointing(f);
    f.points += ((shows ? 1 : 0) - f.points) * k;
    f.rides += ((w.riding && f.doing === "going" ? 1 : 0) - f.rides) * k;
    f.talks += ((talking ? 1 : 0) - f.talks) * k;
    const leans = f === this.colette && f.doing === "home" && apart > NOTICE && !f.flight;
    f.leans += ((leans ? 1 : 0) - f.leans) * k;
    const place = talking ? this.focus() : null;
    const [ax, az] = this.#pointing(f) ? this.#ahead : [f.x, f.z];
    const at = place ?? { x: ax, z: az, close: !this.#pointing(f) };
    // The place is to their left when it lies that way round from where they look.
    if (!at.close) f.side = sin(atan2(at.x - f.x, at.z - f.z) - f.heading) > 0 ? 1 : -1;
  }

  // ------------------------------------------------------------------- what the page shows

  #hint(): Shown["hint"] {
    const w = this.#world;
    if (!w || w.busy) return null;
    // On the way: where it goes, for whoever does not know. Standing still, they can be talked to.
    const guide = this.friends.find((f) => f.doing === "going" && !f.flight);
    if (guide?.path) {
      const { angle } = bearing(w, ...this.#ahead);
      // It turns when the way clearly does, and does not flicker between two.
      const off = angle - (this.#arrow * PI) / 4;
      if (abs(atan2(sin(off), cos(off))) > PI / 6) this.#arrow = (round(angle / (PI / 4)) + 8) % 8;
      const to = guide === this.#walk?.by && this.stop ? this.stop.place : "the fountain";
      const text = `${ARROWS[this.#arrow] ?? ""} To ${to}, with ${guide.name}`;
      const key = !this.#aside && this.#stood > 0.4 && hypot(guide.x - w.x, guide.z - w.z) < REACH;
      return { text, key };
    }
    const near = this.#near();
    const caller = this.#caller();
    const call = caller ? this.#call(caller) : null;
    const calling = caller && call ? `${capital(this.#calls(caller))}: "${call}"` : null;
    // A call can be answered from where they stand, a few steps away.
    if (calling && caller === near) return { text: calling, key: true };
    if (near && near.speed < 0.5) return { text: `Talk to ${this.#calls(near)}`, key: true };
    const run = this.friends.find((f) => f.flight && hypot(f.x - w.x, f.z - w.z) < 26);
    if (run) return { text: `${capital(this.#calls(run))}: "Run!"`, key: false };
    const waits = this.#walk?.by;
    if (waits?.doing === "there" && this.stop && this.#telling !== this.stop) {
      // Past it, or at the other side of it: which way back.
      const { angle } = bearing(w, waits.x, waits.z);
      const arrow = ARROWS[(round(angle / (PI / 4)) + 8) % 8] ?? "";
      return { text: `${arrow} ${waits.name} is at ${this.stop.place}`, key: false };
    }
    return calling ? { text: calling, key: false } : null;
  }

  #calls(f: Friend): string {
    return this.#introduced.has(f.who) ? f.name : f.stranger;
  }

  #show() {
    const t = this.#talk;
    const beat = t ? t.talk.beats[t.at] : undefined;
    if (t && beat?.says.includes(t.friend.name)) this.#introduced.add(t.friend.who);
    const talk = t && beat ? { who: t.friend.who, name: this.#calls(t.friend), beat } : null;
    const hint = talk ? null : this.#hint();
    const tells = talk ? null : this.#aside;
    const aside = tells && {
      who: tells.by.who,
      name: tells.by.name,
      says: tells.says,
      asks: tells.asks,
    };
    const was = this.#shown;
    if (
      was.aside?.says === aside?.says &&
      was.talk?.beat === talk?.beat &&
      was.hint?.text === hint?.text &&
      was.hint?.key === hint?.key
    )
      return;
    this.#shown = { talk, hint, aside };
    for (const l of this.#listeners) l();
  }
}
