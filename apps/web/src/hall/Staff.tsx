/**
 * The tune being played, written on a strip of paper over the stage as the words are at the
 * opera: its clef, key and time, and under the notes the letters of the name that they spell.
 * What stands where is worked out in sound/notation.ts; this only draws it.
 */
import { secondsPerTick } from "@orchestration-city/player";
import type { Score } from "@orchestration-city/schema";
import { useEffect, useMemo, useRef } from "react";
import { type Clef, type Page, pageOf, type Sign } from "../sound/notation.ts";
import type { Performance } from "../sound/performance.ts";

/** Everything is drawn in staff spaces: the distance from one line to the next is 1. */
const TICK = 0.62;
const TOP = 4; // the bottom line's height on the page, measured from the top line
/** Steps over the bottom line to a height; up is less. */
const y = (place: number) => TOP - place / 2;

/** The clefs, drawn round the line they name: G, C and F. */
const CLEFS: Record<Clef, { line: number; path: string; dots?: [number, number][] }> = {
  treble: {
    line: 2,
    path: "M.1.38C-.5.3-.5-.62.16-.64.95-.64 1.05.55.26.78-.8 1.02-1.35.02-.95-.85-.55-1.7.55-2.3.6-3.55.6-4.3.32-4.85.06-4.76-.5-4.5-.46-3.3-.3-2.5L.36 1.9C.46 2.62-.1 2.9-.5 2.62",
    dots: [[-0.45, 2.42]],
  },
  alto: { line: 4, path: "" },
  tenor: { line: 6, path: "" },
  bass: {
    line: 6,
    path: "M-.75.05C-.75-1.15 1-1.2.98.25.96 1.55-.2 2.35-.95 2.75",
    dots: [
      [-0.55, 0.05],
      [1.5, -0.5],
      [1.5, 0.5],
    ],
  },
};
/** The C clef: a thick bar, a thin one, and two curls that meet at middle C. */
const C_CLEF =
  "M-.85-2V2M-.4-2V2M-.3 0C.1-.2.15-.6.2-.95M-.3 0C.1.2.15.6.2.95M.25-1.35C.3-2.2 1.35-2.2 1.3-1.15 1.25-.3.4-.35.2-.8M.25 1.35C.3 2.2 1.35 2.2 1.3 1.15 1.25.3.4.35.2.8";

const ACCIDENTAL: Record<string, string> = {
  "1": "M-.18-.95V1.05M.18-1.05V.95M-.42-.22.42-.48M-.42.48.42.22",
  "-1": "M-.25-1.5V.5C.3.25.45-.1.3-.3.15-.5-.1-.4-.25-.1",
  "0": "M-.22-1.15V.45L.22.3M.22 1.15V-.45L-.22-.3",
};

const HOLLOW = 8; // half notes and longer have an empty head
const isShort = (s: Sign) => s.length <= 3;
const dotted = (s: Sign) => [12, 6, 3].includes(s.length);

/** Short notes of one beat share a beam, as they are bowed or plucked in one breath. */
function beams(page: Page, ticksInBeat: number): Sign[][] {
  const groups: Sign[][] = [];
  for (const s of page.signs) {
    if (s.place === null || !isShort(s)) continue;
    const last = groups.at(-1);
    const before = last?.at(-1);
    const same = before && Math.floor(before.at / ticksInBeat) === Math.floor(s.at / ticksInBeat);
    if (last && same && before.at + before.length === s.at) last.push(s);
    else groups.push([s]);
  }
  return groups;
}

export function Staff({
  score,
  phrase,
  performance,
}: {
  score: Score;
  phrase: number;
  performance: Performance;
}) {
  const page = useMemo(() => pageOf(score, phrase), [score, phrase]);
  const notes = useRef<SVGGElement>(null);
  const start = score.phrases[phrase]?.start ?? 0;

  // The note that sounds is lit, by the same clock that plays it.
  useEffect(() => {
    const tick = secondsPerTick(score);
    const look = () => {
      const now = performance.time() / tick - start;
      for (const g of notes.current?.children ?? []) {
        const [from, to] = [Number(g.getAttribute("data-from")), Number(g.getAttribute("data-to"))];
        g.classList.toggle("sounds", now >= from && now < to);
      }
    };
    const timer = window.setInterval(look, 50);
    return () => window.clearInterval(timer);
  }, [score, start, performance]);

  if (!page) return null;
  const ticksInBeat = page.time === "6/8" ? 6 : 4;
  const barTicks = page.ticks / page.bars;
  const head = 4.6 + 0.75 * page.key.places.length;
  /** A little air after each bar line. */
  const x = (at: number) => head + 2.2 + at * TICK + Math.floor(at / barTicks) * 1.3;
  const width = x(page.ticks) - 0.6;
  const clef = CLEFS[page.clef];
  const sharp = page.key.sharp ? 1 : -1;

  // Stems: one direction for all the notes under a beam, away from the middle line.
  const stems = new Map<Sign, { up: boolean; end: number }>();
  const groups = beams(page, ticksInBeat);
  for (const s of page.signs)
    if (s.place !== null && s.length < 16) {
      const up = s.place < 4;
      stems.set(s, { up, end: y(s.place) + (up ? -3.3 : 3.3) });
    }
  for (const g of groups) {
    if (g.length < 2) continue;
    const places = g.map((s) => s.place ?? 4);
    const up = places.reduce((a, b) => a + b, 0) / places.length < 4;
    const end = up ? y(Math.max(...places)) - 2.9 : y(Math.min(...places)) + 2.9;
    for (const s of g) stems.set(s, { up, end });
  }
  const stemX = (s: Sign) => x(s.at) + (stems.get(s)?.up ? 0.56 : -0.56);

  return (
    <svg
      className="staff"
      viewBox={`0 -4.4 ${String(width)} 14.6`}
      role="img"
      aria-label={`Written in the ${page.clef} clef, ${page.time}: ${page.spoken}`}
    >
      <path
        className="lines"
        d={[0, 1, 2, 3, 4].map((l) => `M.6 ${String(l)}H${String(width - 0.6)}`).join("")}
      />
      {Array.from({ length: page.bars }, (_, b) => (
        <path key={b} className="lines" d={`M${String(x((b + 1) * barTicks) - 1.2)} 0V4`} />
      ))}
      <g transform={`translate(2.3 ${String(y(clef.line))})`} className="clef">
        <path d={clef.path || C_CLEF} />
        {clef.dots?.map(([cx, cy], i) => (
          <circle key={i} cx={cx} cy={cy} r={i === 0 ? 0.32 : 0.2} />
        ))}
      </g>
      {page.key.places.map((p, i) => (
        <path
          key={i}
          className="mark"
          d={ACCIDENTAL[String(sharp)]}
          transform={`translate(${String(4.5 + 0.75 * i)} ${String(y(p))})`}
        />
      ))}
      <text className="time" x={head + 0.4} y={1.93}>
        {page.time.split("/")[0]}
      </text>
      <text className="time" x={head + 0.4} y={3.93}>
        {page.time.split("/")[1]}
      </text>
      <g ref={notes}>
        {page.signs.map((s) => {
          const [cx, stem] = [x(s.at), stems.get(s)];
          if (s.place === null) return <Rest key={s.at} sign={s} x={cx} />;
          const cy = y(s.place);
          const alone = groups.some((g) => g.length === 1 && g[0] === s);
          const next = page.signs.find((n) => n.at === s.at + s.length);
          return (
            <g key={s.at} data-from={s.sounds} data-to={s.at + s.length} className="note">
              <ellipse
                cx={cx}
                cy={cy}
                rx={s.length === 16 ? 0.75 : 0.62}
                ry={0.45}
                transform={`rotate(-18 ${String(cx)} ${String(cy)})`}
                className={s.length >= HOLLOW ? "hollow" : undefined}
              />
              {/* The short lines of notes over and under the staff. */}
              {ledgers(s.place).map((l) => (
                <path key={l} className="lines" d={`M${String(cx - 1)} ${String(y(l))}h2`} />
              ))}
              {stem && (
                <path
                  className="stem"
                  d={`M${String(stemX(s))} ${String(cy)}V${String(stem.end)}`}
                />
              )}
              {alone && stem && (
                <path
                  className="flag"
                  d={flags(s.length === 1 ? 2 : 1, stem.up)}
                  transform={`translate(${String(stemX(s))} ${String(stem.end)})`}
                />
              )}
              {dotted(s) && (
                <circle cx={cx + 1.05} cy={cy - (s.place % 2 === 0 ? 0.5 : 0)} r={0.17} />
              )}
              {s.accidental !== null && (
                <path
                  className="mark"
                  d={ACCIDENTAL[String(Math.sign(s.accidental))]}
                  transform={`translate(${String(cx - 1.25)} ${String(cy)})`}
                />
              )}
              {s.tied && next && (
                <path
                  className="tie"
                  d={`M${String(cx + 0.5)} ${String(cy + 0.7)}Q${String((cx + x(next.at)) / 2)} ${String(cy + 1.5)} ${String(x(next.at) - 0.5)} ${String(cy + 0.7)}`}
                />
              )}
              {s.letter && (
                <text className={s.letter.kept ? "letter" : "letter moved"} x={cx} y={9.6}>
                  {s.letter.text.toUpperCase()}
                </text>
              )}
            </g>
          );
        })}
      </g>
      {groups
        .filter((g) => g.length > 1)
        .map((g) => {
          const [first, last] = [g[0], g.at(-1)];
          if (!first || !last) return null;
          const { up = true, end = 0 } = stems.get(first) ?? {};
          return (
            <g key={first.at} className="beam">
              <path
                d={`M${String(stemX(first) - 0.07)} ${String(end)}H${String(stemX(last) + 0.07)}`}
              />
              {/* A sixteenth has a second, short beam towards its neighbour. */}
              {g.map((s, i) =>
                s.length === 1 ? (
                  <path
                    key={s.at}
                    d={`M${String(stemX(s))} ${String(end + (up ? 0.75 : -0.75))}h${i === 0 ? "1" : "-1"}`}
                  />
                ) : null,
              )}
            </g>
          );
        })}
    </svg>
  );
}

/** Which short lines a note over or under the staff needs. */
function ledgers(place: number): number[] {
  const out: number[] = [];
  for (let l = -2; l >= place; l -= 2) out.push(l);
  for (let l = 10; l <= place; l += 2) out.push(l);
  return out;
}

const flags = (count: number, up: boolean) =>
  Array.from({ length: count }, (_, i) => {
    const s = up ? 1 : -1;
    return `M0 ${String(s * i * 0.8)}q.1 ${String(s * 0.7)} .75 ${String(s * 1.1)}t.1 ${String(s * 1.1)}`;
  }).join("");

function Rest({ sign, x }: { sign: Sign; x: number }) {
  const { length } = sign;
  return (
    <g className="rest" transform={`translate(${String(x)} 2)`}>
      {length >= 12 ? (
        <rect x={-0.65} y={-1} width={1.3} height={0.5} />
      ) : length >= 8 ? (
        <rect x={-0.65} y={-0.5} width={1.3} height={0.5} />
      ) : length >= 4 ? (
        <path d="M-.3-1.4.3-.6-.2 0 .35.75C-.2.5-.5.9 0 1.4" />
      ) : (
        <>
          <circle cx={-0.35} cy={-0.5} r={0.24} />
          <path d="M-.35-.4Q.1-.2.45-.65L0 1" />
          {length === 1 && <path d="M-.55.35Q-.1.5.2.1" />}
        </>
      )}
      {dotted(sign) && <circle cx={0.9} cy={-0.5} r={0.17} />}
    </g>
  );
}
