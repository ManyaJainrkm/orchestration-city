/**
 * What Théo talks about when he is not showing anything (docs/friends.md): his friends from
 * when they were small, his father's cooking, his school, how this city used to be, and the
 * visitor. Something else every time. His own life is made up; the stories of the city are how
 * it really was while it was being built; numbers are counted, and nothing is said about the
 * owner, a repo or La Diva that did not happen. Pure.
 */
import type { VisitorLook } from "../visitorFigure.ts";
import type { Owner, You } from "./owner.ts";

export interface Gossip {
  id: string;
  says: string;
  /** What one asks then, and what he says to that. */
  asks: string;
  then: string;
  /** About the classified house: he says that it is classified, and after that he plays hard to get. */
  hush?: true;
}

/** What there is around him to talk about. */
export interface Setting {
  owner: Owner;
  you: You;
  look: VisitorLook;
  /** Buildings with frosted windows; pictures in the Conservatoire, if there is one. */
  secrets: number;
  pictures: number;
  bandstand: boolean;
}

/**
 * What he says about the classified house, however often he is asked: nothing, and he plays
 * hard to get with it. The first answers any question; each other one answers what is
 * pressed before it, and the last press leads round to the first.
 */
export const COY = "Wouldn't you like to know.";
export const TEASE: readonly { press: string; says: string }[] = [
  {
    press: "Not even a hint?",
    says: "I could give you one. But then what would you think about all evening?",
  },
  { press: "Is it something big?", says: "Careful. You are starting to sound interested." },
  { press: "Blink twice if it is.", says: "I blink when I feel like it. That one was for me." },
  {
    press: "I will not tell anybody.",
    says: "That is what they all say. You do say it nicely, though.",
  },
  { press: "Please?", says: "Ooh. Say it again, slower. ...No. But I enjoyed it." },
  {
    press: "What would it take?",
    says: "Flowers. A handwritten letter. Ten years. And then I would say no, but warmly.",
  },
  {
    press: "Fine. I do not even care.",
    says: "Good. Me neither. ...You are still standing here, though.",
  },
  {
    press: "So there IS something in there.",
    says: "No comment. Did you see how well I said that? I practise in the mirror.",
  },
];
/** The last thing to press him with. He is back where he began. */
export const ONE_WORD = "One word. Just one.";

/** Everything he could tell here, in the order he thinks of it. */
export function gossipOf({ owner, you, look, secrets, pictures, bandstand }: Setting): Gossip[] {
  const classified = secrets > 0;
  const tell = (when: boolean, id: string, says: string, asks: string, then: string): Gossip[] =>
    when ? [{ id, says, asks, then }] : [];
  const hushed = (when: boolean, id: string, says: string, asks: string): Gossip[] =>
    when ? [{ id, says, asks, then: COY, hush: true }] : [];
  const girl = look === "girl";
  const guest = you !== "mayor";
  return [
    tell(
      true,
      "soup",
      "Smell that? My dad cooks at the café. His onion soup has eleven ingredients, and he tells everybody ten.",
      "What is the last one?",
      "I guessed for years. I said thyme. He said yes, these things take time. He was so happy with that one.",
    ),
    hushed(
      classified,
      "thrill",
      "You know the one with the frosted windows? It is CLASSIFIED now. My friend Bastien still sneaks in every once in a while. Just for the thrill.",
      "What is in there?",
    ),
    tell(
      true,
      "sun",
      "We once had a sunset here with no sun in it. True story! Everybody stood there and admired it, and nobody dared to say anything.",
      "Who said something?",
      owner.site
        ? `${owner.name}, of course. "Where is the sun?" It was up by the evening.`
        : "Somebody with good eyes. The sun was up by the evening.",
    ),
    tell(
      true,
      "school",
      "I did not go to school here, you know. I went outside the city, to the Human High School. That is really what it is called.",
      "What did they teach you?",
      "To be helpful, to be honest, and to do no harm. Great school. Terrible at football.",
    ),
    tell(
      true,
      "hair",
      girl
        ? "I could see that bow from the other side of the canal. I thought: that is somebody important, or a present."
        : "You have a leaf in your hair. I was not going to say anything. Then I thought about it all day.",
      girl ? "Which one is it?" : "Should I take it out?",
      girl
        ? "I am still finding out. So far, a bit of both."
        : "No! By now it is a landmark. I give people directions with it.",
    ),
    tell(
      true,
      "boat",
      "Bastien, Inès and I once put a paper boat in the canal, with a message on it. It came back the next day. With corrections.",
      "Who corrected it?",
      "We never found out. The spelling was excellent.",
    ),
    tell(
      true,
      "cars",
      "When I was small, cars here simply vanished when a bicycle came too close. Pop! Gone. Nobody was ever late.",
      "And now?",
      "Now they move over, like decent people. It is safer. But it was a bit of magic.",
    ),
    tell(
      bandstand,
      "chord",
      "Margot at the bandstand taught me a chord. One. I have played it at every wedding since.",
      "How did they take it?",
      "There have been no more weddings.",
    ),
    tell(
      true,
      "deadline",
      "You look like somebody with a deadline.",
      "How can you tell?",
      "Everybody who comes here has one. That is why they come here.",
    ),
    hushed(
      classified,
      "button",
      "Inès got into the one with the frosted windows when we were six, before it was CLASSIFIED. She came out with a button, and she will not say whose.",
      "Whose do you think it is?",
    ),
    tell(
      true,
      "pigeon",
      "At first you could only see this city from above, like a pigeon. Nobody walked anywhere. Then somebody put in the pavement, and here I am.",
      "Do you miss it?",
      "I do not. The pigeons do.",
    ),
    tell(
      true,
      "tart",
      "My dad has a new recipe. Pear and blue cheese in one tart. He named it after this city, because it should not work, and it does.",
      "Is it any good?",
      "I had three. Do not tell him. He gets ideas.",
    ),
    tell(
      !guest,
      "jar",
      "My mother asked me if the mayor eats properly. I said that I only do halls. So now she is making you a jar of something.",
      "A jar of what?",
      "She never says. You eat it, and then you are family. That is the law. You could change the law, of course. You are the mayor.",
    ),
    tell(
      guest && owner.site,
      "lamps",
      `When ${owner.name} walks by, the lamps stand up straighter. Lamps! I have seen it.`,
      "And you?",
      "I stood up so straight that I fell into the canal. That is not part of the tour.",
    ),
    tell(
      pictures > 1,
      "duster",
      `There are ${String(pictures)} frames in the Conservatoire. I once dusted every single one, for a bet.`,
      "Did you win?",
      "I won the duster.",
    ),
    tell(
      true,
      "beret",
      "There is a girl in a red beret on the bridge. I told her a fact once. She said it was unbearable. I think we are friends.",
      "What was the fact?",
      "That a thesis does not write itself. I stand by it.",
    ),
    tell(
      true,
      "mirror",
      "The pavement here used to be so shiny that you could look up your own nose. We all walked about with our chins down.",
      "What happened to it?",
      "It was changed, stone by stone. Now only the fountain may sparkle. It knows that, too.",
    ),
    tell(
      true,
      "exam",
      "At the Human High School there was an exam in small talk. I failed it. I told the examiner the truth about his hat.",
      "And now you are a guide.",
      "The best one! In a city where everything is counted twice, the truth is all you need.",
    ),
    tell(
      true,
      "soprano",
      "My grandmother is not afraid of La Diva. She says anybody who sings that loud only wants to be asked in for soup.",
      "Would she come?",
      "She would not fit through the door. We measured the door.",
    ),
    tell(
      true,
      "traffic",
      "Inès wants to be a conductor, with an orchestra and everything. Until then, she practises on the traffic.",
      "Does it work?",
      "The cars are very moved. They do not move. But they are moved.",
    ),
    tell(
      true,
      "bushes",
      "The bushes by the fountain were not always bushes. I am not allowed to say what they looked like.",
      "What did they look like?",
      "Green. That is the only thing they had in common with a bush.",
    ),
    tell(
      true,
      "brakes",
      "I learned to ride on a bicycle with no brakes. That is how I know where every bush in this city is.",
      "Every bush?",
      "Personally.",
    ),
  ].flat();
}

/** What he has not told yet, first; then what he told longest ago. */
export function fresh(all: readonly Gossip[], heard: readonly string[]): Gossip[] {
  return [...all].sort((a, b) => heard.lastIndexOf(a.id) - heard.lastIndexOf(b.id));
}
