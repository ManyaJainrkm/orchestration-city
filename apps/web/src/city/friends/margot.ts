/**
 * Margot, the musician at the bandstand (docs/friends.md). The bandstand holds only copies of
 * other people's projects, and whoever walks in there first thinks that this is all. She is
 * there to say that it is not: she points to the Conservatoire, where every project has a
 * picture, walks people to it, and sends them on to Théo. Pure.
 */
import { plural } from "../../lib.ts";
import type { Owner, You } from "./owner.ts";
import { count, type Story } from "./stories.ts";
import type { Answer, Beat, Talk } from "./talk.ts";

/** What there is in this city for her to talk about. */
export interface Around {
  owner: Owner;
  /** Forks on her board. */
  forks: number;
  /** Projects with a picture in the Conservatoire, and whether some of the pictures move. */
  pictures: number;
  moves: boolean;
  /** Whether there is a Conservatoire to walk to, and any concert hall to sit in. */
  gallery: boolean;
  halls: boolean;
}

const WALK: Answer = { say: "Walk me there?", does: { kind: "lead" } };
const STRAIGHT: Answer = { say: "Take me straight there.", does: { kind: "straight-there" } };
const READ: Answer = { say: "Let me read the list.", does: { kind: "enter", lot: "bandstand" } };
const THEO: Answer = { say: "Take me to Théo.", does: { kind: "meet", who: "theo" } };
const IN: Answer = { say: "Let me see!", does: { kind: "enter" } };
const THANKS: Answer = { say: "Thanks, Margot.", does: { kind: "stop" } };

/** At the bandstand. `seen`: they have been shown the Conservatoire already. */
export function atBandstand(a: Around, seen: boolean, you: You = "guest"): Talk {
  const mayor = you === "mayor";
  const { name, site } = a.owner;
  const more: Beat = {
    says: `${a.halls ? "Take a seat in any hall and the orchestra plays its code. " : ""}There are bicycles. And Théo, in the flat cap by the canal, knows a story about everything.`,
    answers: [
      ...(a.gallery ? [{ ...WALK, say: "The Conservatoire, please." }] : []),
      THEO,
      { say: "I will look around myself.", to: "bye" },
    ],
  };
  const bye: Beat = {
    says: a.gallery
      ? "Good. And when you pass a red house with arched windows, go in. That is the Conservatoire. I will know if you did not."
      : "Good. Come back when you want a song.",
    answers: [{ say: "Promise." }],
  };
  if (seen)
    return {
      start: "again",
      beats: {
        again: {
          says: a.moves
            ? "So, did you stand in front of the moving ones? I always stay too long."
            : "So, which picture is your favourite? I change mine every week.",
          answers: [
            { ...STRAIGHT, say: "Take me there again." },
            { say: "What else do people miss?", to: "more" },
            READ,
          ],
        },
        more,
        bye,
      },
    };
  const on = a.gallery ? "show" : "more";
  return {
    start: "hello",
    beats: {
      hello: {
        says: `"That is it?" ${mayor ? "In your own city, Mayor? No, no, no!" : `Everybody says that here, and goes home. No, no, no!${site ? ` ${name} built a whole city!` : ""}`} ${count(a.forks)} ${a.forks === 1 ? "fork" : "forks"} on a board is only the bandstand.`,
        answers: [
          { say: "So where is the good part?", to: on },
          { say: "What is a fork?", to: "fork" },
          READ,
        ],
      },
      fork: {
        says: `Somebody else's project that ${mayor ? "you have" : `${name} has`} a copy of, to work on. Think of cover songs. Good ones! But the originals play elsewhere.`,
        answers: [{ say: "Where?", to: on }, READ],
      },
      ...(a.gallery
        ? {
            show: {
              says: `In the Conservatoire. ${plural(a.pictures, "project")}, each in a gold frame${a.moves ? ", and some of the pictures move" : ""}. People walk right past it. I am Margot, by the way. I see them do it.`,
              answers: [WALK, STRAIGHT, { say: "What else do people miss?", to: "more" }],
            },
          }
        : {}),
      more,
      bye,
    },
  };
}

/** On the way there, when the visitor stops her. */
export function toTheGallery(): Talk {
  return {
    start: "way",
    beats: {
      way: {
        says: "It is the red house with the arched windows. You cannot miss it. And yet everybody does.",
        answers: [
          { say: "Lead on.", does: { kind: "lead" } },
          STRAIGHT,
          { say: "Enough for today.", to: "enough" },
        ],
      },
      enough: {
        says: "All right. You will find me at the bandstand. I am always at the bandstand.",
        answers: [THANKS],
      },
    },
  };
}

/** In front of the Conservatoire. `again`: they have been in, or for a walk round it. */
export function atGallery(story: Story, a: Around, again = false): Talk {
  const rest: Answer = { say: "Who knows the rest of the city?", to: "theo" };
  return {
    start: again ? "back" : "here",
    beats: {
      ...(again
        ? {
            back: {
              says: a.moves
                ? "Well? Tell me you saw the moving ones."
                : "Well? Which one is your favourite?",
              answers: [rest, { ...IN, say: "Once more." }, THANKS],
            },
          }
        : {
            here: {
              says: `And here it is. ${story.says}`,
              answers: [IN, { say: "Who picks the pictures?", to: "how" }, rest],
            },
            how: { says: story.how, answers: [IN, rest] },
          }),
      theo: {
        says: "Théo. Flat cap, by the canal, waves at everybody. He knows one true thing about every hall. Shall I take you to him?",
        answers: [THEO, { ...IN, say: "The pictures first." }, { ...THANKS, say: "Not now." }],
      },
    },
  };
}
