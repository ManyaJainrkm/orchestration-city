# Score compiler rules, version 3

Status: version 1 was decided Dec 15 and reviewed by the owner (D26 to D29). Version 2 (Dec 22 to 23; D51, D52) made each repo its own piece. Version 3 (Dec 24; D58) makes every piece obey the rules of tonal music and checks that it does. Both wait for the owner's review. Built in `packages/compiler`.

The compiler turns one repo's IR into the piece its hall plays. It is a pure function: `compile(ir, context) -> score`. No clock, no I/O, no `Math.random`. The only randomness is a PRNG seeded from stable symbol IDs. The score format is `packages/schema/src/score.ts`.

The music comes from the static structure of the code. It is a reading of that structure, never a trace of the code running.

**The method in one paragraph.** Two old, documented ways of turning something else into music are combined. A **musical cryptogram** spells names as notes: composers have done it since the 1500s, and in 1909 Ravel, Debussy and others spelled Haydn's name this way. **Parameter mapping**, the standard method of data sonification, ties one measured fact to one musical choice: how branchy the code is picks the mode, how long its functions are picks the speed. Everything else is ordinary harmony: chords that leave home and return, phrases that ask and answer, a middle in another key. The code says what a tune would like; the rules of music say what it may do (section 5).

## 1. Input and output

- **IR** (D20): symbols, call edges, entry points, metrics, authorship, all for one commit.
- **Context** (`ScoreContext`): commits on the default branch in the last 30 days, and the CI state. These change daily without a commit, so they stay out of the IR.
- **Score**: the piece, its key and speed, the facts they came from, players, phrases (which symbol plays when, which letters its tune spells, and which devices shaped it) and notes. Integers only. Canonical JSON: sorted keys, sorted arrays, no timestamps.

## 2. Which piece, which key, how fast

One tick is a sixteenth note.

**The piece** comes from what starts the code. The entry points outside the tests are counted by kind, and the kind with the most decides:

| What starts most of the code     | Piece      | Bar             | Speed (quarter notes a minute) | Why                                                      |
| -------------------------------- | ---------- | --------------- | ------------------------------ | -------------------------------------------------------- |
| Screens (UI components)          | waltz      | 3 beats         | 132 to 184                     | a person and a page take turns, like dancers             |
| Routes, workers, durable objects | barcarolle | 2 swaying beats | 78 to 112                      | requests come in like waves under a boat                 |
| Scripts, command-line commands   | march      | 4 beats         | 96 to 126                      | a program sets off and goes to the end                   |
| A package's public functions     | invention  | 4 beats         | 84 to 112                      | small ideas for others to build with                     |
| Only tests                       | etude      | 4 beats         | 104 to 138                     | a study                                                  |
| Nothing                          | nocturne   | 4 slow beats    | 60 to 82                       | nothing calls it from outside: a piece for a quiet night |

Each piece has its own bass, its own harp figure and its own theme rhythm (`STYLES` in `music.ts`).

**The key note** is the first letter of the repo's name, spelled as in section 4.

**The mode** comes from the decisions (ifs, cases, ands and ors) in every hundred functions, leaving out the tests. The modes are in order of brightness: each is the one before with one note lowered.

| Decisions per 100 functions | below 25 | below 50 | below 90   | below 150 | below 250 | 250 or more |
| --------------------------- | -------- | -------- | ---------- | --------- | --------- | ----------- |
| Mode                        | Lydian   | major    | Mixolydian | Dorian    | minor     | Phrygian    |

**The speed** comes from the median length of a function: 3 lines or fewer plays at the piece's fastest, 14 or more at its slowest, evenly in between.

## 3. Which code plays, in what order

1. **Playable symbols** are named functions and methods. An anonymous function (`<anon:k>`) folds into its nearest named ancestor: its lines, branches and loops are added to the ancestor's, the ancestor's nesting is the deeper of the two, and its call edges count as the ancestor's. An anonymous function with no named function around it (a top-level callback, such as a test block) plays on its own. Modules and classes do not play; their edges are followed.
2. **Reading order** is a breadth-first walk over the call graph. It starts from the entry points, ordered by kind (script, package-entry, worker-handler, durable-object, route, cli-command, ui-component, test), then by ID, and walks from one entry point at a time, so each entry point is followed by the code it calls. Whatever starts in a file of tests comes last, with the tests. The methods of an entry class count as entry points: the runtime calls them. From each symbol it follows resolved edges, then inferred candidates, each in ID order. Then it starts again from each node nothing calls (unreferenced code, and module-level code), in ID order, and finally from code that is called only inside its own unreached cycle, so every playable symbol has a place.
3. **Reach** is how the walk first got to a symbol: `entry` (always, for an entry point), `resolved`, `inferred` (only through a guessed edge) or `unreferenced`.
4. **Melody** is the whole repo's code, whoever wrote it: every playable symbol that is not template code (D19) and is reached from somewhere. When nothing in the repo is reached from anywhere (a repo of loose helpers), all of it that is not template code plays.
5. **The owner's code** is what git blame credits to the owner by more than half of a symbol's lines (folded). It decides nothing in a repo the owner mostly wrote. When others wrote most of the functions, the **middle** of the piece (section 5) is kept for the owner's code, in reading order, also for functions nothing calls. The bar above the stage marks each of the owner's functions as it plays. In a visitor's city nobody's share is known, so nothing is marked.
6. **Accompaniment** is template code and code nothing calls: held notes, softer (section 7).
7. **Length:** as many periods of 4 bars as fit in 90 seconds at the piece's speed, at least 6 and at most 16, and fewer when the code runs out. A period of theme comes before and after. Code past that does not play. A repo with no code of its own is silent.

## 4. Names spelled as notes

- The letters A to G are the notes with those names. Then the alphabet starts over: H is A, I is B, and so on to Z (`noteOf` in `names.ts`). A letter names a **degree of the piece's scale**, so F in G major is F sharp. Every tune is in the key by construction.
- A letter goes on each note that falls on a beat or is long. The short notes between them carry no letter: they lead from one letter to the next.
- **The theme** spells the repo's name, letter by letter, for three bars, and rests on the key note in the fourth. The first section plays it alone at the start; every section plays it together at the end. Its chords are chosen to fit the letters, not the other way round.
- **A function's tune** spells its name, taking one letter from each of its words in turn, so that `handleSubmitClick` starts H, S, C and not like every other `handle`. A function with no name takes its file's.
- **A letter is a wish, not an order.** The tune takes the note its letter names, in whichever octave is nearest, unless a rule of section 5 forbids it. Then it takes the nearest note that is allowed. In the repos tested about six in ten letters keep their own note.

## 5. Form, phrases and devices

- **Form:** theme, periods of 4 bars, theme. A piece of 6 periods or more has a **middle**, from half way to three quarters: it goes to the key a fourth up and plays softer, like the trio of a march or a waltz.
- A **long** function (more than 12 folded lines) takes a whole period. A **short** one takes half. A short one left alone is answered by an **echo** from the next section.
- **Chords:** periods alternate between one that ends open (a question) and one that ends at home (the answer); the last always ends at home. The function that opens a period decides how far its chords travel: it calls 0 other functions, 1 to 2, 3 to 5, or 6 and more.
- **Building a phrase:** bar 1 spells the name. In a 4-bar phrase, bar 2 repeats that tune from the same place in the new chord, and bar 3 repeats its first part. The last bar plays the first part once more and holds the chord's root.
- **How a tune is found** (`laws.ts`). For each place in a phrase there are up to twelve notes to choose from. Every way through them has a cost: 8 for each step away from the letter, a little for leaps, repeats and notes outside the chord, and 10,000 for breaking a law. The cheapest way of all is found by Viterbi's method (1967), which keeps only the best way to each pair of neighbours. So of all the tunes that break no law, a function gets the one that keeps the most of its name. The laws:
  - a long note, and the last one, is in the chord;
  - a note outside the chord moves on by a step, or leaps a third to a note of the chord if it came by a step; on a strong beat it leans on the note below it;
  - no tune leaps a tritone, a seventh or more than an octave;
  - the leading note goes up to the key note;
  - the tune and the bass never move together in fifths or octaves.
- **The harp's three voices** are led by the same method: each goes to the nearest note of the next chord, and no two move together in fifths or octaves.
- **A canon's second voice** bends where the chord has moved on or where it would grate on the first.
- **Structure you can hear:**

| Code fact                                          | What you hear                                                                                   |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Size: up to 12 lines, or more                      | a phrase of 2 or 4 bars                                                                         |
| Branches: 0, 1 to 2, 3 to 5, 6 or more             | rhythm: on the beat, livelier, off the beat, across it                                          |
| Loops: 1 or more                                   | a small figure goes round and round under the tune, two sections away (ostinato)                |
| Nesting depth: 0, 1, 2, 3 or more                  | the tune sits 0, 2, 3 or 5 steps higher                                                         |
| Calls itself                                       | canon: the next section plays the same tune a moment later                                      |
| In a cycle of calls with other functions           | two sections take turns, bar by bar (a function that also calls itself plays the canon instead) |
| Same syntax shape as other functions (fingerprint) | up to 2 of the other functions' sections double the line; the group plays once                  |
| Reached through an inferred edge                   | quieter than a resolved one                                                                     |

- The rhythm is drawn from a small hand-written set for each level by mulberry32, seeded with the 32-bit FNV-1a hash of the symbol's stable ID (D18). The same function always gets the same rhythm.

## 6. The orchestra

- **A section is a folder** that holds functions. At most five: folders the owner wrote in are named first, then the largest, and the rest share one. When all code is in one folder, its files are the sections. The larger the section, the more musicians sit in it.
- **The kind of code picks the instrument.** What starts in the folder says what kind it is; without a starting point its language does (JavaScript and TypeScript are web code; Python, Ruby and notebooks are scripts; the rest are services). Each kind has a list of instruments, best first:

| Kind of code | Instruments, in order                      | Why                                              |
| ------------ | ------------------------------------------ | ------------------------------------------------ |
| Web          | violin, viola, harp, cello, plucked violin | what people look at: the voice at the front      |
| Services     | cello, violin, harp, viola, plucked violin | what the rest stands on                          |
| Scripts      | harp, violin, cello, plucked violin, viola | they run through data as a hand runs over a harp |
| Tests        | plucked violin, viola, harp, violin, cello | short, exact taps, one after another             |

- A section takes the first instrument that no larger section has. There are as many instruments as sections, so every folder has a sound of its own. The stage seats its players by the same function, so what a visitor sees playing is what they hear.
- **Range:** a section plays its tune in the octave where its instrument sounds best, and never outside what players are asked for.
- **A bass and a harp** play the piece's figure on the chords. The harp lets each chord ring under the opening theme, and both hold the last one. The beat (section 7) has players of its own. None of these come from code, and the hall says so (D29).
- **Loudness** is MIDI velocity: theme 88; tunes 96 (`entry`), 84 (`resolved`), 70 (`inferred` and `unreferenced`), with an arc over the phrase and 4 more on each downbeat; the middle 8 softer; the theme's return 10 louder; answers 12 softer, doublings 8 softer, ostinato 34 softer than its tune, bass 62, harp chords 48.

## 7. Daily layers

- **Fullness** from `commitsInWindow` (anyone's commits on the default branch, last 30 days): 0 commits is level 0, 1 to 4 is 1, 5 to 14 is 2, 15 to 39 is 3, 40 or more is 4. Levels 1 and 2 have one line of held notes, 3 and 4 have two. From level 2 the harp's and bass's chords are full; under a quieter repo they are thin.
- **The beat**, from the first commit in those 30 days (level 1). Each kind of piece has the beat of its own dance (`beat.ts`):

| Piece                      | Beat                                                               |
| -------------------------- | ------------------------------------------------------------------ |
| March                      | the drum on the feet, left and right, with a side drum's rhythm    |
| Waltz                      | the drum on one, a light turn on two and three                     |
| Barcarolle                 | two beats of three, long and short, as an oar goes                 |
| Invention, etude, nocturne | a bossa nova with its own clave, half as fast in the slow nocturne |

Congas join at 5 commits, a triangle at 15. It joins with the first function, thins out in the middle, and leaves the last chord with one stroke. A repo without recent commits plays without it.

- **CI changes no note.** Until version 2 a repo with failing tests played out of tune. That made the music sound wrong rather than the build, so the hall's weather and La Diva say it instead (docs/la-diva.md).
- None of these change a tune.

## 8. What is explained, and where

- The bar above the stage names the function being played, whether the owner wrote it, the letters and notes it spells, its section, and its device.
- The programme lists every reason in this document with the repo's own numbers.
- Evidence Mode lists only what the owner wrote.

## 9. Determinism

- Every array in the score is sorted and the schema checks it; JSON keys are written in sorted order; there are no floats.
- CI compiles the same IR twice in separate processes and compares bytes.
- Property tests (fast-check) on generated IRs: every pitch is in the key or, in the middle, the key a fourth up; every note is inside its phrase; and the same input gives the same output.
- **The music is checked by a second opinion** (`theory.ts`). `faultsIn(score)` knows nothing of how the compiler works. It reads the finished notes, as a teacher reads a student's page, and names each broken rule and its bar. The tests, the site build and `pnpm check:music` all run it, the last at five levels of commits and under seven other names for each repo. One fault fails the run. It checks:

| About       | The rule                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------- |
| Instruments | every note can be played on its instrument, and none is too short to speak                              |
| Key         | every note is in the key, or is the leading note under a cadence                                        |
| Harmony     | every bar has a plain chord; the dominant goes home, never back; every part ends with a cadence         |
| Voices      | no parallel fifths or octaves; no close intervals low down; no two notes a semitone apart held together |
| Tunes       | strong and long notes belong to the chord; others move on by step; no awkward leaps; the last note fits |
| Beat        | the drum is on the first beat, and nothing louder is struck between the strong beats                    |

## 10. The sounds

Every sound is a recording from VSCO 2 Community Edition (CC0): bowed violin, viola, cello and bass, plucked violin, harp, and the percussion of the beat (D42, D52). `packages/player` picks a recording for each note, and recordings of the same note take turns, so a repeated note does not sound like a machine. Every recording's pitch is measured once (`scripts/pitch.ts`) and put right when it is played: the harp's were up to 30 hundredths of a semitone flat.

The staff in the hall shows each player in the clef its instrument is written in: treble, alto, tenor or bass (`sound/notation.ts`).

## 11. Limits, stated plainly

- Most code in a large repo does not play: a piece has room for 4 to 25 functions in the repos tested. The reading order decides which, and the bar above the stage says which one is playing.
- Two repos can share a piece and a key. The theme, the tunes and the sections still differ. Seventy test repos gave seventy different combinations of piece, key, mode, speed and sections.
- The numbers in this document (12 lines, 90 seconds, the mode steps, the velocities, the fullness steps) are first guesses, set in a few tables in the compiler and tuned by listening (the listening test, PLAN 6.2), not by measurement.
- The laws are those of simple tonal music, as taught in a first course in harmony. They keep a piece from sounding wrong; they do not make it a masterpiece.
- Changing a function's structure changes its rhythm level, length or height, not its letters. Renaming it changes its tune; moving it changes its rhythm (D18).
