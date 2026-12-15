import { Score, TICKS_PER_BAR, type Note } from "@orchestration-city/schema";

/**
 * Listening test clips (PLAN 6.2).
 */

/** The first `bars` bars of a score: later notes and phrases are dropped, long ones cut. */
export function excerpt(score: Score, bars: number): Score {
  const end = Math.min(score.lengthTicks, bars * TICKS_PER_BAR);
  const keep = score.phrases.map((p, i) => ({ p, i })).filter(({ p }) => p.start < end);
  const index = new Map(keep.map(({ i }, j) => [i, j]));
  return Score.parse({
    ...score,
    lengthTicks: end,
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
 * The control clip: the same notes in every way except pitch order. Within each voice the
 * pitches of the code-derived notes are shuffled (a seeded shuffle), so the instruments,
 * tempo, length, note count, durations, register range and velocities all match; only the
 * pitch sequence loses its structure. Notes sounding together on one voice in unison stay
 * together. The continuo is the same in both clips (D29).
 */
export function control(score: Score, seed: number): Score {
  const rng = mulberry32(seed);
  // One event per voice, start and pitch: unison doublings move together.
  const key = (n: Note) => `${n.voice} ${String(n.start)} ${String(n.pitch)}`;
  const voices = new Map<Note["voice"], Set<string>>();
  for (const n of score.notes) {
    if (n.phrase === null) continue;
    voices.set(n.voice, (voices.get(n.voice) ?? new Set<string>()).add(key(n)));
  }
  const newPitch = new Map<string, number>();
  for (const set of voices.values()) {
    const events = [...set];
    const pitches = events.map((e) => Number(e.split(" ")[2]));
    for (let i = pitches.length - 1; i > 0; i--) {
      const j = rng() % (i + 1);
      [pitches[i], pitches[j]] = [pitches[j] ?? 0, pitches[i] ?? 0];
    }
    events.forEach((e, i) => newPitch.set(e, pitches[i] ?? 0));
  }
  const voiceOrder: Note["voice"][] = ["violin1", "violin2", "viola", "cello", "bass"];
  const notes = score.notes
    .map((n) => (n.phrase === null ? n : { ...n, pitch: newPitch.get(key(n)) ?? n.pitch }))
    .sort(
      (a, b) =>
        a.start - b.start ||
        voiceOrder.indexOf(a.voice) - voiceOrder.indexOf(b.voice) ||
        a.pitch - b.pitch ||
        a.player - b.player,
    );
  // Times are unchanged, so no player overlaps itself; the schema re-checks the order.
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
