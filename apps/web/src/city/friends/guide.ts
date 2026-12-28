/**
 * Théo, the guide (docs/friends.md): the boy in the flat cap who knows every hall. What he says
 * when he meets the visitor, on the way, and in front of each place. The stories themselves are
 * counted facts (stories.ts); only the way he talks is written here. Pure.
 */
import { COY, type Gossip, ONE_WORD, TEASE } from "./gossip.ts";
import type { Owner, You } from "./owner.ts";
import { count, type Story } from "./stories.ts";
import type { Answer, Beat, First, Talk } from "./talk.ts";

const LEAD: Answer = { say: "Lead the way.", does: { kind: "lead" } };
const STRAIGHT: Answer = { say: "Take me straight there.", does: { kind: "straight-there" } };
const LATER: Answer = { say: "Maybe later.", to: "later" };
const leading = (first: First): Answer[] => [
  { ...LEAD, does: { kind: "lead", first } },
  { ...STRAIGHT, does: { kind: "straight-there", first } },
];

/** What he knows when the visitor walks up to him by the canal. */
export interface Meeting {
  /** Whether he has told them who he is, in any city. */
  met: boolean;
  /** What is on his mind, the first of it first. */
  gossip: readonly Gossip[];
  owner: Owner;
  you: You;
  /** The Conservatoire, if there is one and they have not been shown it. */
  gallery: Story | null;
  /** The first of the other places he would show. */
  halls: Story | null;
}

/**
 * He gives nothing away, for as long as they ask, round and round. `ask` is the first way to
 * press him, after he has said COY; `on` is what else they can say.
 */
function hush(on: readonly Answer[]): { ask: Answer; beats: Record<string, Beat> } {
  const round = [...TEASE, { press: ONE_WORD, says: COY }];
  const ask = (k: number): Answer => {
    const at = k % round.length;
    return { say: round[at]?.press ?? ONE_WORD, to: `hush${String(at)}` };
  };
  return {
    ask: ask(0),
    beats: Object.fromEntries(
      round.map(({ says }, k) => [`hush${String(k)}`, { says, answers: [ask(k + 1), ...on] }]),
    ),
  };
}

/** How many things he tells in one talk before he has to get back to his corner. */
const TALES = 3;
/**
 * What he tells in passing, one thing after another as long as they ask for more. `on` is what
 * else they can say.
 */
function tales(gossip: readonly Gossip[], on: readonly Answer[], lead = ""): Record<string, Beat> {
  const some = gossip.slice(0, TALES);
  const silent = hush(on);
  const told = Object.fromEntries(
    some.flatMap((g, k): [string, Beat][] => {
      const next = some[k + 1];
      const more: Answer[] = next
        ? [
            {
              say: "Tell me another one.",
              to: `tale${String(k + 1)}`,
              does: { kind: "chat", id: next.id },
            },
          ]
        : [];
      return [
        [
          `tale${String(k)}`,
          {
            says: (k === 0 ? lead : "") + g.says,
            answers: [{ say: g.asks, to: `then${String(k)}` }, ...on],
          },
        ],
        [
          `then${String(k)}`,
          { says: g.then, answers: [...(g.hush ? [silent.ask] : []), ...on, ...more] },
        ],
      ];
    }),
  );
  return { ...told, ...(some.some((g) => g.hush) ? silent.beats : {}) };
}

/** A talk with only the beats that can be reached from its first line. */
function from(start: string, beats: Record<string, Beat>): Talk {
  const out: Record<string, Beat> = {};
  const visit = (id: string) => {
    const beat = beats[id];
    if (!beat || out[id]) return;
    out[id] = beat;
    for (const a of beat.answers) if (a.to) visit(a.to);
  };
  visit(start);
  return { start, beats: out };
}

/**
 * By the canal, where a walk begins. He asks what they would like to see, and offers the
 * Conservatoire first, because it is what people miss. In a city built from a username he asks
 * whether it is theirs: its owner is the mayor. In the site's own he speaks of its mayor.
 */
export function greeting({ met, gossip, owner, you, gallery, halls }: Meeting): Talk {
  const { name, site } = owner;
  if (!gallery && !halls)
    return from(met ? "tale0" : "hello", {
      hello: {
        says: "Hey! I am Théo. I show people around, but this city is so new that I have no stories yet.",
        answers: [{ say: "I will have a look myself." }],
      },
      ...tales(gossip, [{ say: "Anything new to see?", to: "news" }]),
      news: {
        says: "You have seen everything I know. When somebody pushes new code, there will be news.",
        answers: [{ say: "See you then." }],
      },
    });
  const see: Answer[] = [
    ...(gallery ? [{ say: "The best part first.", to: "gallery" }] : []),
    ...(halls ? [{ say: "The halls with a story.", to: "halls" }] : []),
  ];
  const what: Answer = { say: "What goes on in the halls?", to: "place" };
  const estate =
    owner.halls > 0
      ? `${count(owner.halls)} concert ${owner.halls === 1 ? "hall" : "halls"} to your name, the richest builder in town!`
      : "The richest builder in town!";
  const hello = `Hey! First time in ${name}'s city? I am Théo, I show people around. What would you like to see?`;
  const start = you === "unknown" ? "whose" : met ? "tale0" : you === "mayor" ? "mayor" : "hello";
  return from(start, {
    whose: {
      says: `Wait. It says ${name} all over this city. Is that you? Are you the one who BUILT all this?`,
      answers: [
        { say: "That is me.", to: "mayor", does: { kind: "claim", as: "mayor" } },
        { say: "No, I am only visiting.", to: "guest", does: { kind: "claim", as: "guest" } },
      ],
    },
    mayor: {
      says: `${met ? "Mayor" : "I am Théo, and you are the MAYOR"}! ${estate} What would you like to see, Your Honour?`,
      answers: [...see, what],
    },
    guest: {
      says: `Then welcome! ${met ? "" : "I am Théo. "}The mayor here is ${name}, the richest builder in town, if you count in code. What would you like to see?`,
      answers: [...see, what],
    },
    hello: { says: hello, answers: [...see, site ? { say: `Who is ${name}?`, to: "who" } : what] },
    // They know each other: he has something to tell, and something to show.
    ...tales(
      gossip,
      [{ say: "What should I see next?", to: "next" }],
      you === "mayor" ? "Mayor! " : "",
    ),
    next: {
      says: "I have something that you have not seen yet. What shall it be?",
      answers: [...see, LATER],
    },
    who: {
      says: `Our mayor! ${name} built this whole city, every street, bridge and lamp. The richest person in town, if you count in code. I would bow, but the cap falls off.`,
      answers: [
        { say: "What did she put in the halls?", to: "place" },
        ...(gallery ? [{ say: "What should I see first?", to: "proud" }] : []),
        { say: `I am ${name}.`, to: "mayor", does: { kind: "claim", as: "mayor" } },
      ],
    },
    proud: {
      says: "What I would show off if I were her: the Conservatoire. Every project she has is in there, in a gold frame. It is the red house with the arched windows.",
      answers: leading("gallery"),
    },
    place: {
      says: "An orchestra sits in each one and plays the code. Every function has a tune, and when one calls another, that one comes in. The weather on the roof is the tests.",
      answers: [...see, LATER],
    },
    gallery: {
      says: "The Conservatoire, then! The red house with the arched windows. People walk right past it. Not you, not with me. Try to keep up!",
      answers: leading("gallery"),
    },
    halls: {
      says: `Then we are friends now, those are the rules. First stop: ${halls?.place ?? ""}. Try to keep up!`,
      answers: leading("halls"),
    },
    later: {
      says: gallery
        ? "No rush. One tip, though: the red house with the arched windows is the Conservatoire. Every project hangs in there, and people walk right past it."
        : "No rush. I am always around here. Well, I also know everybody, so it can take a while.",
      answers: [{ say: gallery ? "I will not." : "See you." }],
    },
  });
}

/** On the way, when the visitor talks to him: `gossip` is what he was just telling them. */
export function onTheWay(next: Story, gossip: Gossip): Talk {
  const enough: Answer = { say: "Enough for today.", to: "enough" };
  const on: Answer = { say: "Lead on.", does: { kind: "lead" } };
  const silent = hush([on, enough]);
  return {
    start: "way",
    beats: {
      ...(gossip.hush ? silent.beats : {}),
      way: { says: gossip.says, answers: [{ say: gossip.asks, to: "then" }, on, enough] },
      then: {
        says: gossip.then,
        answers: gossip.hush
          ? [silent.ask, on, enough]
          : [on, { ...STRAIGHT, say: `Straight to ${next.place}.` }, enough],
      },
      enough: {
        says: "Fair. You know where I live. By the canal, mostly.",
        answers: [{ say: "Thanks, Théo.", does: { kind: "stop" } }],
      },
    },
  };
}

/** What he says to somebody who comes back to him at a stop, and when they have had enough. */
const BACK = [
  "There you are. Shall we go on, or once more from the top?",
  "I kept your place. A pigeon wanted it. We talked it over.",
  "Good, you are back. I was about to tell it to the lamp post.",
] as const;
const BYE = [
  "Good walk. Find me when you want the rest. I am easy to find, I wave a lot.",
  "Then I will go and see what my dad has on the stove. Come by, there is always too much.",
  "Fair enough. I will tell Bastien you lasted longer than he does.",
] as const;

/**
 * In front of a place: its story, how he knows, and on to the next. `inside`: it has gates.
 * `turn` changes the words that are only his own.
 */
export function atStop(
  story: Story,
  next: Story | null,
  inside: boolean,
  again = false,
  turn = 0,
): Talk {
  const on: Answer = next
    ? { say: "What is next?", to: "next" }
    : { say: "Is that all?", to: "end" };
  const gallery = story.kind === "gallery";
  const go: Answer[] = inside
    ? [{ say: gallery ? "Let me see!" : "I want to see inside.", does: { kind: "enter" } }]
    : [];
  const how: Answer = {
    say: gallery
      ? "Who picks the pictures?"
      : story.kind === "private"
        ? "What is in there?"
        : "How do you know?",
    to: "how",
  };
  const silent = story.kind === "private" ? hush([on, ...go]) : null;
  return {
    start: again ? "back" : "story",
    beats: {
      ...silent?.beats,
      ...(again
        ? {
            back: {
              says: BACK[turn % BACK.length] ?? BACK[0],
              answers: [on, { say: "Once more.", to: "story" }, ...go],
            },
          }
        : {}),
      // At the Conservatoire the thing to do is to go in; at a hall, to hear the next story.
      story: { says: story.says, answers: gallery ? [...go, on, how] : [on, how, ...go] },
      how: { says: story.how, answers: [...(silent ? [silent.ask] : []), on, ...go] },
      ...(next
        ? {
            next: {
              says: `Next is ${next.place}. Coming?`,
              answers: [LEAD, STRAIGHT, { say: "Enough for today.", to: "enough" }],
            },
            enough: {
              says: BYE[turn % BYE.length] ?? BYE[0],
              answers: [{ say: "Thanks, Théo.", does: { kind: "stop" } }],
            },
          }
        : {
            end: {
              says: "That is the walk. The best part is inside, though. Take a seat in any hall and listen. Then come and find me.",
              answers: [{ say: "Thanks, Théo.", does: { kind: "stop" } }],
            },
          }),
    },
  };
}
