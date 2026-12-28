import { Score, type Note } from "@orchestration-city/schema";

/**
 * Listening test clips (PLAN 6.2).
 */

/** The first `bars` bars of a score: later notes and phrases are dropped, long ones cut. */
export function excerpt(score: Score, bars: number): Score {
  const end = Math.min(score.lengthTicks, bars * score.barTicks);
  const keep = score.phrases.map((p, i) => ({ p, i })).filter(({ p }) => p.start < end);
  const index = new Map(keep.map(({ i }, j) => [i, j]));
  const { middle } = score;
  return Score.parse({
    ...score,
    lengthTicks: end,
    middle:
      middle && middle.start < end
        ? { ...middle, length: Math.min(middle.length, end - middle.start) }
        : null,
    phrases: keep.map(({ p }) => ({ ...p, length: Math.min(p.length, end - p.start) })),
    notes: score.notes
      .filter((n) => n.start < end)
      .map((n) => ({
        ...n,
        length: Math.min(n.length, end - n.start),
        phrase: n.phrase === null ? null : (index.get(n.phrase) ?? null),
      })),
  });
}

/**
 * The control clip: the same notes in every way except pitch order. Within each section the
 * pitches of the code-derived notes are shuffled (a seeded shuffle), so the instruments,
 * tempo, length, note count, durations, register range and velocities all match; only the
 * pitch sequence loses its structure. The continuo is the same in both clips (D29).
 */
export function control(score: Score, seed: number): Score {
  const rng = mulberry32(seed);
  const pitches = new Map<number, number[]>();
  for (const n of score.notes)
    if (n.phrase !== null) pitches.set(n.player, [...(pitches.get(n.player) ?? []), n.pitch]);
  for (const list of pitches.values())
    for (let i = list.length - 1; i > 0; i--) {
      const j = rng() % (i + 1);
      [list[i], list[j]] = [list[j] ?? 0, list[i] ?? 0];
    }
  const notes: Note[] = score.notes
    .map((n) => (n.phrase === null ? n : { ...n, pitch: pitches.get(n.player)?.pop() ?? n.pitch }))
    .sort((a, b) => a.start - b.start || a.player - b.player || a.pitch - b.pitch);
  // Two notes of a section that now start together on one pitch would be one note: move the
  // second to an octave where nobody of the section starts.
  const taken = new Set<string>();
  for (const n of notes) {
    const key = () => [n.start, n.player, n.pitch].join(" ");
    while (taken.has(key())) n.pitch += n.pitch < 72 ? 12 : -12;
    taken.add(key());
  }
  notes.sort((a, b) => a.start - b.start || a.player - b.player || a.pitch - b.pitch);
  return Score.parse({ ...score, notes });
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}
