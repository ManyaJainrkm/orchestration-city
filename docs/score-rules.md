# Score compiler rules

Status: decided Dec 15, reviewed by the owner (D26 to D29). Built in `packages/compiler`.

The compiler turns one repo's IR into the score its section plays in the hall. It is a pure function: `compile(ir, context) -> score`. No clock, no I/O, no `Math.random`. The only randomness is a PRNG seeded from stable symbol IDs. The score format is `packages/schema/src/score.ts`.

The music comes from the static structure of the code. It is a reading of that structure, never a trace of the code running.

## 1. Input and output

- **IR** (D20): symbols, call edges, entry points, metrics, authorship, all for one commit.
- **Context** (`ScoreContext`): the hall's key and tempo, commits on the default branch in the last 30 days, and the CI state. These change daily without a commit, so they stay out of the IR.
- **Score**: players (seats), phrases (which symbol plays when, and why it sounds as it does) and notes. Integers only. Canonical JSON: sorted keys, sorted arrays, no timestamps.

## 2. Time and pitch

- One tick is a sixteenth note; a bar is 16 ticks. 120 BPM in half-time feel: the strong beats are beats 1 and 3 (ticks 0 and 8 of each bar). A bar lasts 2 seconds.
- Pitches are MIDI numbers in E natural minor (E F# G A B C D). Every note is in the key; there are no sharpened leading tones. A hall in another key moves every pitch by the same interval.
- Chords are the triads of the key: i (E G B), iv (A C E), v (B D F#), VI (C E G).

## 3. Which code plays, in what order

1. **Playable symbols** are named functions and methods. An anonymous function (`<anon:k>`) folds into its nearest named ancestor: its lines, branches and loops are added to the ancestor's, the ancestor's nesting is the deeper of the two, and its call edges count as the ancestor's. An anonymous function with no named function around it (a top-level callback, such as a test block) plays on its own. Modules and classes do not play; their edges are followed.
2. **Reading order** is a breadth-first walk over the call graph. It starts from the entry points, ordered by kind (script, package-entry, worker-handler, durable-object, route, cli-command, ui-component, test), then by ID, and walks from one entry point at a time, so each entry point is followed by the code it calls. The methods of an entry class count as entry points: the runtime calls them. From each symbol it follows resolved edges, then inferred candidates, each in ID order. Then it starts again from each node nothing calls (unreferenced code, and module-level code), in ID order, and finally from code that is called only inside its own unreached cycle, so every playable symbol has a place.
3. **Reach** is how the walk first got to a symbol: `entry` (always, for an entry point), `resolved`, `inferred` (only through a guessed edge) or `unreferenced`.
4. **Melody** is the owner's code: blame credits the owner with more than half of the symbol's lines (folded), it is not template code (D19), and it is not unreferenced. Melody plays in reading order.
5. **Accompaniment** is everything else that plays: teammates' code, template code and unreferenced code, in reading order. Teammates' code never plays the melody.
6. **Budget:** a section lasts at most 8 periods (32 bars, 64 seconds). The melody line fills periods in reading order until the budget is used or the melody runs out. Code past the budget does not play; Evidence Mode lists exactly what did. A repo with none of the owner's code reached has an empty section.

## 4. Form

- The section is a row of **periods** of 4 bars. A **long** symbol (more than 12 folded lines) takes a whole period. A **short** one takes half a period (2 bars).
- If a long phrase comes next while a period is half full, the short phrase before it is answered by an **echo**: the second violin plays its opening bar over the next chord, then a cadence. Call and response at the scale of two bars. The last period is completed the same way.
- Chords per bar. Period type A: `i VI iv v`, which ends open (a question). Type B: `i iv v i`, which ends closed (the answer). Periods alternate A, B, A, B; the last period is always B, so the section ends on E.
- **Phrase arc and cadence:** loudness rises toward the middle of a phrase and falls at its end, and every phrase ends with a held note on the root of its last chord.

## 5. Motifs

Each symbol has a motif: a one-bar rhythm cell plus a melodic contour, chosen from small hand-written libraries.

- **Identity:** the PRNG (mulberry32) is seeded with the 32-bit FNV-1a hash of the full stable ID (D18). It draws, in this order: the rhythm cell, the contour, the starting chord tone. The same function in the same place always gets the same motif. The same name in two repos gets two motifs.
- **Variation from structure** (from the folded metrics and the edges):

| Code fact                                          | What you hear                                                                                                  |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Size: up to 12 lines, or more                      | 2-bar or 4-bar phrase                                                                                          |
| Branches: 0, 1 to 2, 3 to 5, 6 or more             | rhythm cell from syncopation level 0, 1, 2 or 3                                                                |
| Loops: 1 or more                                   | viola ostinato (root and fifth of each chord) under the phrase                                                 |
| Nesting depth 0, 1, 2, 3 or more                   | register centred on E4, G4, B4 or E5                                                                           |
| Calls itself                                       | canon: the second violin enters half a bar later, an octave lower                                              |
| In a cycle of calls with other functions           | trade: violins I and II take turns, bar by bar (a function that also calls itself plays the canon instead)     |
| Same syntax shape as other functions (fingerprint) | unison: up to 2 of the other functions' files double the line. The group plays once, seeded by its smallest ID |
| Reached through an inferred edge                   | quieter than a resolved one                                                                                    |
| Unreferenced                                       | accompaniment, softly, in the background                                                                       |

- **Building a phrase:** bar 1 states the motif from the chosen chord tone; each contour step moves along the scale; notes on the strong beats snap to the nearest tone of the bar's chord. In a 4-bar phrase, bar 2 repeats the motif from the same chord tone of the new chord (a sequence), and bar 3 repeats the first half-bar twice (fragmentation). The last bar plays the first half-bar and then holds the chord root (the cadence).

## 6. Loudness

MIDI velocity. Melody: `entry` 96, `resolved` 84, `inferred` 70, plus a phrase arc (+0 to +8) and +4 on the first note of each bar. Second violin devices: melody minus 12. Unison players: melody minus 8. Ostinato: 56. Accompaniment: 44 to 60 by fullness. Continuo: 60.

## 7. Players and voices

- **Voices:** violin I (melody), violin II (canon, trade, echo), viola (ostinato or accompaniment), cello (accompaniment), bass (continuo). Within a voice, one player's notes never overlap. The most notes sounding at once is 7 (melody plus 2 unison players, then one note each on violin II, viola, cello and bass), under the hall's cap of 8.
- **Players** are files. Each note is played by the file of the symbol it comes from (a unison note by the file of the duplicate). The first 12 files to play get seats on stage; later files play from one back desk. When files on the back desk play the same note at the same time, the desk plays it once.
- **Continuo:** the bass plays the root of each bar's chord, near G2 (E2, A2, B2, C3). It is the hall's fixed progression and does not come from code. It is the same for every repo, and the UI says so.

## 8. Daily layers

- **Fullness** from `commitsInWindow` (anyone's commits on the default branch, last 30 days): 0 commits is level 0, 1 to 4 is 1, 5 to 14 is 2, 15 to 39 is 3, 40 or more is 4. Level 0: melody and continuo only. Levels 1 and 2: one accompaniment line (viola, or cello when the viola plays an ostinato). Levels 3 and 4: two lines (viola and cello). From level 2 the continuo plays two half notes per bar instead of one whole note. Fullness never changes the melody.
- **Tuning** from CI: only `failing` detunes. Each file player (and the back desk) is out of tune by 10 cents, plus 5 for each consecutive failure after the first, capped at 30, alternating sharp and flat by seat. The continuo stays in tune, so the section is audibly out of tune against it. Passing, in progress, no CI configured and stale or unknown are always in tune; the schema rejects a detuned player otherwise.

## 9. Determinism

- Every array in the score is sorted and the schema checks it; JSON keys are written in sorted order; there are no floats.
- CI compiles the same IR twice in separate processes and compares bytes.
- Property tests (fast-check) on generated IRs: every pitch is in the key, every note is inside its phrase, no player overlaps itself within a voice, at most 8 notes sound at once, no player is detuned unless CI is failing, and the same input gives the same output.

## 10. The hall

The hall plays its repos in config order, one bar of rest between sections. Each section is its own score, so a repo's music does not change when another repo changes.

## 11. Limits, stated plainly

- Most code in a large repo does not play: a section has room for 8 to 16 melody phrases. The reading order decides which, and Evidence Mode lists exactly what played.
- The numbers in this document (12 lines, 8 periods, 12 seats, the velocities, the fullness steps, the cents) are first guesses, set in one table in the compiler and tuned by listening (the listening test, PLAN 6.2), not by measurement.
- Changing a function's structure changes its variation, not its identity; renaming or moving it changes its identity (D18).
