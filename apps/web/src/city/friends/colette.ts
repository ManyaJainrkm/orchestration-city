/**
 * Colette, on the bridge (docs/friends.md): a student in a red beret who should be writing her
 * thesis. She likes the visitor. If they come back as the other one, the girl with the bow or
 * the boy with the leaf, she remembers the first, and says they had the same nose. What they
 * answer comes back to them later. Sweet, short, and theirs to walk away from. Pure.
 */
import type { VisitorLook } from "../visitorFigure.ts";
import type { Memory } from "./memory.ts";
import { type Answer, type Beat, otherLook, type Said, type Talk } from "./talk.ts";

const WALK: Answer = { say: "Walk with me to the fountain?", to: "walk" };
const SEE_YOU: Answer = { say: "See you around.", to: "bye" };

/** What she says of somebody of a look, in their absence. */
const OF: Record<VisitorLook, { guy: string; with: string; they: string; kin: string }> = {
  boy: { guy: "a guy", with: "a leaf in his hair", they: "He", kin: "brother" },
  girl: { guy: "a girl", with: "a red bow as big as the moon", they: "She", kin: "sister" },
};

/** The ends every talk can come to. */
const ENDS: Record<string, Beat> = {
  walk: {
    says: "It is just over there. ...Yes. Obviously yes. Slowly, though.",
    answers: [{ say: "Slowly, then.", does: { kind: "stroll" } }],
  },
  bye: {
    says: "The sun never sets here, so there is no tomorrow. Come back whenever. Ask for Colette.",
    answers: [{ say: "I will." }],
  },
};

/** Only the lines that can be reached from the first: a talk has no loose ends. */
function talk(start: string, beats: Record<string, Beat>): Talk {
  const all = { ...ENDS, ...beats };
  const used: Record<string, Beat> = {};
  const visit = (id: string) => {
    const beat = all[id];
    if (!beat || used[id]) return;
    used[id] = beat;
    for (const a of beat.answers) if (a.to) visit(a.to);
  };
  visit(start);
  return { start, beats: used };
}

/** Meeting her for the first time, and she has not met the other one either. */
function first(look: VisitorLook): Talk {
  const boy = look === "boy";
  return talk("hello", {
    hello: boy
      ? {
          says: "Excuse me. I am sorry. There is a leaf in your hair.",
          answers: [
            { say: "It lives there.", to: "lives" },
            { say: "I grew it for you.", to: "line" },
            { say: "Thanks. Bye!", to: "off" },
          ],
        }
      : {
          says: "Excuse me. I am sorry. That is the best bow in the whole city.",
          answers: [
            { say: "It holds up the rest of me.", to: "lives" },
            { say: "I wore it for you.", to: "line" },
            { say: "Thanks. Bye!", to: "off" },
          ],
        },
    lives: {
      says: boy
        ? "Then it has better taste in places to live than I do. I practically live on this bridge."
        : "Structural, then. I respect that. I practically live on this bridge, so I know about structures.",
      answers: [
        { say: "Why the bridge?", to: "thesis" },
        { say: "What are you reading?", to: "reading" },
      ],
    },
    line: {
      says: "That is the worst line anybody has tried on this bridge, and I am here every evening. ...Do you have another?",
      answers: [
        { say: "Is it the sunset, or are you blushing?", to: "blush" },
        { say: "No. That was my only one.", to: "honest" },
      ],
    },
    blush: {
      says: "It is the sunset. It is always the sunset. Stop looking at me and look at the sunset.",
      answers: [{ say: "I am looking.", to: "name" }],
    },
    honest: {
      says: "Honest! Now that is a good line. You should have started with that.",
      answers: [{ say: "I will next time.", to: "name" }],
    },
    thesis: {
      says: "I am meant to be writing my thesis. But look at that water. Who could write a thesis next to that water?",
      answers: [{ say: "Not me.", to: "name" }],
    },
    reading: {
      says: "A love story. It takes them three hundred pages to say hello. You took about a minute.",
      answers: [{ say: "I skipped ahead.", to: "name" }],
    },
    name: {
      says: `I am Colette, by the way. If I forget your name, I will remember the ${boy ? "leaf" : "bow"}.`,
      answers: [WALK, SEE_YOU],
    },
    off: {
      says: boy
        ? "Wait, do not take it out! ...The leaf stays. I have decided."
        : "You are welcome! ...Well, that was smooth, Colette.",
      answers: [{ say: "(Wave.)" }],
    },
  });
}

/** She has met the other one, and here is that nose again. */
function nose(look: VisitorLook, switched: boolean): Talk {
  const them = OF[otherLook(look)];
  const tell = (said: Said) => ({ kind: "tell", said }) as const;
  const him = look === "girl";
  return talk("nose", {
    nose: {
      says: `Wait. ${switched ? `There was ${them.guy} right here` : `I met ${them.guy} here`}, with ${them.with}. ${them.they} had a nose just like yours. Do you know ${him ? "him" : "her"}?`,
      answers: [
        { say: `Yes, ${him ? "he" : "she"} is my ${them.kin}.`, to: "kin", does: tell("sibling") },
        { say: "Or maybe you just like this nose.", to: "flirt", does: tell("flirted") },
        { say: "(Say nothing. Keep walking.)", to: "nothing", does: tell("ignored") },
      ],
      ifLeft: tell("ignored"),
    },
    kin: {
      says: `Your ${them.kin}! Good. I mean, good for you both. Does ${him ? "he" : "she"} ever... mention bridges?`,
      answers: [
        { say: `${them.they} talks of nothing else.`, to: "bridges" },
        { say: `Only the ${him ? "leaf" : "bow"}.`, to: "only" },
      ],
    },
    bridges: {
      says: "Do not tell them I asked. ...No. Tell them a little.",
      answers: [{ say: "A little. Promise.", to: "bye" }],
    },
    only: {
      says: `Of course. It is a very good ${him ? "leaf" : "bow"}. Say hello to it from me.`,
      answers: [{ say: "I will.", to: "bye" }],
    },
    flirt: {
      says: "Oh. I had a whole sentence ready, and now it is gone.",
      answers: [
        { say: "Take your time.", to: "time" },
        { say: `${them.they} left. I am here.`, to: "here" },
      ],
    },
    time: {
      says: "You are worse than the other one. Stay a minute, it might come back. The sentence, I mean.",
      answers: [WALK, SEE_YOU],
    },
    here: {
      says: "That is... an excellent point. My thesis has nothing that good in it.",
      answers: [WALK, SEE_YOU],
    },
    nothing: {
      says: "The nose AND the silence. Very mysterious. Noted.",
      answers: [{ say: "(Wave.)" }],
    },
  });
}

/** She has news for them of the other one, by what that one answered. */
function news(look: VisitorLook, said: Said): Talk {
  const them = OF[otherLook(look)];
  const her = look === "boy";
  const she = them.they;
  switch (said) {
    case "sibling":
      return talk("news", {
        news: {
          says: `I met your ${them.kin}! The one with ${her ? "the bow" : "the leaf"}. Same nose. ${she} told me everything.`,
          answers: [
            { say: "Everything?", to: "all" },
            { say: `I do not have a ${them.kin}.`, to: "none" },
          ],
        },
        all: {
          says: "Enough. ...All right, nothing. But look how worried you are!",
          answers: [WALK, SEE_YOU],
        },
        none: {
          says: "Then somebody on this bridge was very funny, and I was very polite. Same nose, though. I know noses.",
          answers: [WALK, SEE_YOU],
        },
      });
    case "flirted":
      return talk("news", {
        news: {
          says: `${her ? "A girl with a red bow" : "A guy with a leaf in his hair"} came by. Your nose. Much better lines.`,
          answers: [
            { say: `I taught ${her ? "her" : "him"} those.`, to: "taught" },
            { say: "Are you trying to make me jealous?", to: "jealous" },
          ],
        },
        taught: {
          says: "Then you kept the bad ones for yourself. That is generous, in a way.",
          answers: [WALK, SEE_YOU],
        },
        jealous: {
          says: "Is it working? No, do not say. Let me have this.",
          answers: [WALK, SEE_YOU],
        },
      });
    case "ignored":
      return talk("news", {
        news: {
          says: "Somebody with your nose walked straight past me. Not one word. I am blaming the wind.",
          answers: [
            { say: `That is not like ${her ? "her" : "him"}.`, to: "know" },
            { say: "I would never walk past you.", to: "never" },
          ],
        },
        know: {
          says: `So you DO know ${her ? "her" : "him"}. I knew it. I know noses.`,
          answers: [WALK, SEE_YOU],
        },
        never: {
          says: "It is a narrow bridge. It would be a lot of work. But thank you.",
          answers: [WALK, SEE_YOU],
        },
      });
  }
}

/** They changed from one into the other right in front of her. */
function changed(): Talk {
  return talk("changed", {
    changed: {
      says: "You were standing right there, and then you were somebody else. ...I have been reading too many novels.",
      answers: [
        { say: "What happens in the next chapter?", to: "chapter" },
        { say: "It is only the light.", to: "light" },
      ],
    },
    chapter: {
      says: "They go for a walk, usually. By the water. I do not make the rules.",
      answers: [WALK, SEE_YOU],
    },
    light: {
      says: "It is always the light. That is exactly what they say in the novels, too.",
      answers: [WALK, SEE_YOU],
    },
  });
}

const AGAIN = [
  "You again. I kept you a place at the railing.",
  "I wrote one sentence of my thesis today. It is about this bridge. It is not a good sentence.",
  "Shh. The water is doing the thing again. Look.",
  "A boy in a flat cap keeps telling me facts. He is right every time. It is unbearable.",
] as const;
const BOOK = [
  "He finally said hello. Page three hundred and two. I cried on a duck.",
  "They have met again, and nobody has said anything yet. Eighty pages of weather.",
] as const;

/** Friends by now. */
function again(times: number): Talk {
  return talk("again", {
    again: {
      says: AGAIN[times % AGAIN.length] ?? AGAIN[0],
      answers: [WALK, { say: "How is the book?", to: "book" }, SEE_YOU],
    },
    book: { says: BOOK[times % BOOK.length] ?? BOOK[0], answers: [WALK, SEE_YOU] },
  });
}

/**
 * What she says to somebody of this look. `switched`: they were the other one a moment ago,
 * and she saw it.
 */
export function chat(m: Memory, look: VisitorLook, switched = false): Talk {
  const other = otherLook(look);
  // She has met the other one, or just seen them here: she asks about them once.
  const knows = switched || m.seen[other] > 0;
  if (knows && !m.asked[look] && !m.asked[other]) return nose(look, switched);
  const said = m.said[other];
  if (said) return news(look, said);
  if (switched) return changed();
  return m.seen[look] === 0 ? first(look) : again(m.seen[look]);
}

/** The line in which Colette says what she really thinks of La Diva. */
export const ADMIRES = "admires";

/**
 * La Diva's statue, on the way to the fountain. Everybody is afraid of her, and Colette would
 * like the visitor to be, too. She is also her only admirer in town. She tells what La Diva
 * does and never when she was here: that is for the memorial. `fallen`: the statue lies in
 * pieces, because she is in the city now. `onward` ends it.
 */
const statue = (fallen: boolean, onward: Answer): Record<string, Beat> => ({
  fear: {
    says: fallen
      ? "Mind the pieces. That was a statue of La Diva, until La Diva walked past. She is still here. She stays until somebody mends their tests."
      : "Do not look her in the eyes. That is La Diva. When the tests of a hall fail and nobody fixes them, she COMES. You hear the heels first.",
    answers: [
      { say: "And then?", to: "then" },
      { say: "It is only a statue.", to: "only" },
    ],
  },
  then: {
    says: "Then the ground shakes. Lamps, trees, whatever is in the way: she does not walk round things. She sings at the broken hall, and she does not go until it is fixed.",
    answers: [{ say: "Should I be scared?", to: ADMIRES }],
  },
  only: {
    says: "That is what the lamp posts think, too. The real one is as tall as the houses, and she never looks down.",
    answers: [{ say: "Should I be scared?", to: ADMIRES }],
  },
  [ADMIRES]: {
    says: "Be terrified! I am. But, unpopular opinion? I ADMIRE her. Those heels, that face, and not one apology. I said sorry to a door this morning.",
    answers: [
      { say: "You ADMIRE her?", to: "fan" },
      { say: "You are a little strange, Colette.", to: "strange" },
    ],
  },
  fan: {
    says: "I practised the walk at home once. The neighbours thought it was her. They had packed before I got to the kitchen.",
    answers: [onward],
  },
  strange: {
    says: "Thank you! That is the nicest thing anybody has said to me next to a statue. Now come on, before she hears us.",
    answers: [onward],
  },
});
/** What she says as they pass the statue: first the fear, then what she really thinks. */
export function atStatue(fallen: boolean, line: "fear" | typeof ADMIRES): Talk {
  return talk(line, statue(fallen, { say: "(Keep walking.)" }));
}

/** At the fountain, together. */
export function atFountain(look: VisitorLook, fallen = false): Talk {
  return talk("there", {
    ...statue(fallen, { say: "Back to the water, then.", to: "two" }),
    there: {
      says: "There. A fountain, a sunset and good company. In a novel, that is chapter one.",
      answers: [
        { say: "What is chapter two?", to: "two" },
        { say: "You have something in your hair, too.", to: "hair" },
        { say: "Who is that statue of?", to: "fear" },
      ],
    },
    two: {
      says: `That depends on who comes back to the bridge. I hope it is the one with the ${look === "boy" ? "leaf" : "bow"}.`,
      answers: [{ say: "It will be.", does: { kind: "stop" } }],
    },
    hair: {
      says: "It is a hat! ...You are doing that on purpose. Stay exactly like that.",
      answers: [{ say: "I will try.", does: { kind: "stop" } }],
    },
  });
}
