# La Diva

> The city remembers La Diva. La Diva does not respect the city.

A giant, deadpan performer who comes when a project's tests really fail. The brief is the
owner's, of Dec 23, 2026; this page says how it is built and which rules it keeps. The code is
in `apps/web/src/city/diva/`, the incident rules in `packages/pipeline/src/incidents.ts`.

## 1. What counts as an incident

A commit cannot fail; a workflow run can. An incident is a streak of finished runs of one
workflow on one branch that GitHub calls `failure`, `timed_out` or `startup_failure`. It ends
with the first run that passes. Cancelled, skipped and unfinished runs say nothing.

| Kind     | What failed                                                           | Does she come by herself? |
| -------- | --------------------------------------------------------------------- | ------------------------- |
| `tests`  | The tests of the default branch                                       | Yes, see below            |
| `job`    | Another workflow on the default branch, such as publishing with Pages | No, Flashback only        |
| `branch` | A run the city's owner started on another branch                      | No, Flashback only        |

- She comes by herself only for `tests` that still fail after `laDiva.failingDays` days (3), in
  a repo that `laDiva.excused` does not name. One at a time, the oldest first.
- Never: draft or open pull requests, a stranger's run from a fork, repos without tests, or a
  commit that looks suspicious. No rule for suspicious commits is configured, so none is used.
- **Severity** is only how long the default branch stayed broken: under the configured days is
  `brief`, over them `serious`, five times as long `severe`. Another branch is always `brief`.
- The record is kept in the site data, each incident once, by its first failing run. It is
  merged from day to day, because GitHub's own list of runs forgets old ones.
- Detection is the daily snapshot, not live. A visitor's city is read when it is opened.

## 2. What the visitor sees

- **She comes** once. This browser remembers having seen it, so a refresh finds the memorial
  broken and her at the hall, not a second arrival. "Not tonight" sends her away.
- **She stays** by the hall while the build fails, and is silent. She sings once, on the
  evening she comes. After that she only waits, a hand on her hip, tapping one heel and stamping
  now and then; the storm draws back to the hall, and the city has its sunset and its own music
  again. On a later visit she is there and silent.
- **She can be paused** at any moment of it ("Pause her", P), which stops her, her band and the
  storm where they are, and "Skip her song" (L) goes straight to the waiting.
- **She leaves** when the build passes: two lines in major, a slow bow, the river. The memorial puts
  itself together, and its case shows the new date.
- **Flashback** plays any incident on record, in anybody's city, with its real date over it.
  If nothing on record failed, the panel says so and why. A failure nobody has fixed has no
  recovery to show, so its flashback ends while she is still waiting.
- The visitor can walk about during all of it, or watch it filmed (V). When she comes by herself
  the film is shown only to somebody who has not touched anything for four seconds. Any key or
  drag ends it, and it ends by itself once she has sung and waited a few seconds.
- With reduced motion the evening is up to nine still pictures, with a button for the next one.

## 3. The memorial and the folklore

Always in the plaza: a bronze of her with the microphone, a plaque, music in the paving,
flowers, candles, and a lit case with the last recorded appearance. Coming up to it opens a card
with the date and time, the repo, the workflow, the commit and the run on GitHub.

Elsewhere, a little: a poster by up to three halls she has been to, her past season on the two
theatre columns, the city's notice on the quay, a small sign by the fountain. Every word on them
comes from the record. With nothing on record there is only the notice, "Nothing to report", and
the case says "No recorded appearances yet."

## 4. The evening

One clock (`drama.ts`) and one programme (`show.ts`) say everything about every moment, so the
evening can be paused, stepped and tested. In order: the hall glitches; the city's music goes out
of true; the sunset flickers; clouds in sour green and yellow, against the city's own colours; a
shadow crosses the plaza; she rises from the canal; walks past the memorial, stops, comes back;
looks; lifts one heel; breaks it, looking elsewhere; sings; walks to the failing hall, taking
trees, kiosks and lamps with her; sings the hall the end of her tune. Her guitarist has eight bars, and
she comes in over the end of them with one very long note. That is all: about 36 seconds at the
hall, once. Then she waits. She walks a step to the beat, 100 a minute.

The ground shakes a little under every heel, less the further away it is, and once a lot
(`tremor.ts`). The picture never tips by more than about two degrees.

She never walks through a building. What she knocks over gets up again when she leaves.

## 5. Sound

- The accordion, the guitar and the halls all play through one "tape" (`sound/tape.ts`). While
  the hall glitches the pitch wanders and dulls. When she rises the tape stops: the music sinks
  in one second and is gone. It returns, exactly in tune, as soon as she has nothing left to
  sing, or after her bow.
- Heels, breaking stone and wood, water, thunder and rain are worked out as samples
  (`sound/noises.ts`) and play from where they happen, at the moment in the programme.
- Her band plays from the moment she rises until she has bowed, never together with the city's
  own music. It is metal: two electric guitars, a bass guitar and drums, all recordings of real
  ones (D60). Nothing is synthesized. The guitars were recorded without an amplifier, so the site
  has one (`sound/amp.ts`): two valves and a loudspeaker's box that lets nothing shrill through.
  The riffs stay under the notes she sings and the band has almost nothing above 4 kHz: hers is
  the high voice. Whenever she sings, the band plays softer.
- What they play (`sound/band.ts`) is worked out for each evening, and each part has a reason:
  - The key is the failing repo's own, turned minor.
  - A drum falls under every step she takes to the hall. When the heel is in the air the band is
    silent, and it comes back with the heel. Bars are counted from that moment.
  - Under her song each half bar gets the chord that best fits the notes she sings then. All of
    them are chosen together, so they also lead to one another (Viterbi's algorithm).
  - Nothing they play is taken from the repo's own music. Only the key is.
  - The worse the failure, the busier the drums and the harder the amplifiers are driven, most of
    all as she comes near. Once the build passes, the distortion goes out of the strings.
- **Her tune** (`city/diva/song.ts`) is the owner's, hummed into a phone in eight phrases, one for
  each of her lines, and put on the band's beat and into the failing repo's key.
  - It leans on the fifth and the flat sixth over it, climbs to the tonic, and comes down 8, flat
    7, flat 6, 5. At least two lines are sung by the memorial, then as many as the way is long.
  - At the hall she sings its last couplet, and after the solo one note of seven seconds.
  - She never quotes the failing repo (D68). Until Dec 28 she sang its theme at the hall, note for
    note, so the orchestra inside, which ends on that theme, seemed to be playing her song.
  - She sings without words, on open vowels. The words on the screen are what an opera house shows
    over the stage.
- **The solo** (`sound/solo.ts`) is eight bars, between her last couplet and her long note. It is
  written once, and played in the key of the repo that failed.
  - It is built on the end of her tune: a long bent note, two quick ones, a lower long one, four
    times over. Between them are runs, sweeps over two octaves and a half with a tapped note on
    top, and at the end fours up the harmonic minor, 13 notes a second.
  - Its chords are i, VII, VI, V, i, iv, VI, flat II, V. On every beat there is a note of the
    chord, or one that leans on it from a step away.
  - It stops on the leading note, the one that has to go up to the tonic, and she sings that tonic.
    Under her note the guitar plays a second voice, a third to a sixth lower.
  - A test looks for a fingering: five frets to a hand, a hand no faster than a hand, no string
    jumped at speed. There is one in all twelve keys.
  - The highest note recorded is the B flat under middle C. Higher ones are made from that string
    by laying the cycles of its wave closer together (`packages/player/src/cycles.ts`), so the
    stroke of the pick keeps its speed. Bends and vibrato are done while it plays.
- **Her voice** (`sound/voice.ts`) is the owner's own, hummed into a phone. Nothing in it is
  synthesized. Sixteen seconds of held notes are cut out of that recording
  (`scripts/encode-voice.ts`), and for each note of a song the nearest one is taken and its cycles
  are laid out again at the right pitch. The breath and the wobble are the recording's. She
  slides from one note to the next, scoops up into the first and waits before the vibrato. It all
  goes through an old microphone with one valve.
- She is at most a fifth of a semitone off, more the worse the failure, and exactly in tune once
  the build passes.
- The band follows the evening's clock, so pausing or stepping the evening does the same to it
  (`sound/metal.ts`). It plays once and is heard all over the city. While she waits nobody plays,
  and only somebody standing near her hears the heel.
- With reduced motion the evening is still pictures, and nobody plays or sings.

## 6. Incident Replay, for developers

Add `?replay` to the address before the `#`. Nothing in the site links to it. It plays:

- an incident on record;
- a real repo and full commit SHA: one read-only request asks GitHub for that commit's runs, and
  only a finished, failed run can be played;
- a made-up test event, labelled "Test event, not real" everywhere, dated the year 2000.

Play, pause, restart, move to any moment, go to the hall, see the restoration, reset the city,
and compare the memorial's inscription with the record. While it is open she never comes by
herself. It writes nothing: not to GitHub, not to the record, not to what the browser remembers.

## 7. What is checked

- `packages/pipeline/test/incidents.test.ts`: the three kinds, streaks, severity, merging.
- `apps/web/test/diva.test.ts`: one arrival per incident, one farewell, the check of a commit,
  posters only where the record says, everything on dry ground.
- `apps/web/test/arrival.test.ts`: in cities of 3, 11 and 30 halls, that her way never touches a
  wall, that no foot jumps, that everything she knocks over stands again and every piece of the
  memorial is back where it was, that the storm begins and ends at nothing and never flashes more
  than three times in a second, how far the ground may shake, who is shown the film, that she sings
  once however long she stays, that a pause holds her, and how many triangles she costs.
- `apps/web/test/evening.test.ts`: when the city's music stops and returns, each sound once.
- `apps/web/test/band.test.ts`: every stroke on the beat, a drum under every step, silence before
  the stomp, no clashing chords, riffs under her voice, room when she sings, everything
  played once, and not a note while she waits.
- `apps/web/test/solo.test.ts`: chord notes on the beat, the key, the leading
  note, the figure from her tune, whether two hands could play it.
- `apps/web/test/voice.test.ts` and `packages/player/test/cycles.test.ts`: the pitch of what comes
  out, one breath a line, slides and vibrato.
- `apps/web/test/visit.test.ts`: visitors' cities, teammates' failures, repos shared by a team.
