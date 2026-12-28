/**
 * The orchestra on the stage: every seat with its player, chair and music stand, and at the
 * back the three who play the light beat, when the repo has one, with their congas. The
 * other instruments are held (city/instruments.ts). Players move to the music through
 * hall/playing.ts: they hold still, ready, until their section plays.
 */
import { musician } from "../city/cast.ts";
import type { Scene } from "../city/Crowd.tsx";
import { BEATERS, CONGA, playPose, type Playing, sitsToPlay } from "../city/instruments.ts";
import { type Batch, BOX, CYL, type V3 } from "../city/kit.tsx";
import { bodyOf } from "../city/people.ts";
import { M, TORUS } from "./furnish.ts";
import { moves } from "./playing.ts";
import { BEAT_STAND, CONTINUO, PODIUM, type Seat, STAGE } from "./room.ts";

/** Everyone on stage and what stands by them. `beat`: the repo had commits lately. */
export function orchestra(b: Batch, seats: readonly Seat[], beat: boolean, people: Scene[]) {
  // The bass and the harp are the score's first two players; the sections follow.
  const all = [
    ...CONTINUO.map((seat, i) => ({ ...seat, plays: seat.instrument as Playing, player: i })),
    ...seats.map((seat) => ({
      ...seat,
      plays: seat.instrument as Playing,
      player: CONTINUO.length + seat.section,
    })),
    ...(beat ? BEATERS : []).map((plays, i) => ({
      plays,
      player: plays,
      row: 0,
      heading: BEAT_STAND.heading,
      at: [BEAT_STAND.x + BEAT_STAND.apart * (i - 1), STAGE.h + BEAT_STAND.h, BEAT_STAND.z] as V3,
    })),
  ];
  all.forEach(({ plays, player, at, heading, row }, i) => {
    const member = musician(plays, i * 3 + (row === 1 ? 1 : 0));
    const sits = sitsToPlay(plays);
    const body = bodyOf(member.spec.build, sits);
    people.push({
      who: member.name,
      member,
      at,
      heading,
      offset: i * 1.7,
      arrange: (pose, t) => {
        const { bow, sway } = moves(player, i, t - i * 1.7);
        return playPose(plays, body, pose, bow, sway);
      },
    });
    b.within(at, heading, () => {
      if (sits) chair(b);
      if (plays === "congas") congas(b);
      else if (typeof player === "number") stand(b, ...standFor(plays));
    });
  });
  if (beat) {
    const { x, z, h, apart } = BEAT_STAND;
    b.part(BOX, M.riser, [x, STAGE.h + h / 2, z + 0.1], [apart * 2 + 1.1, h, 1.35]);
    b.part(BOX, M.gold, [x, STAGE.h + h - 0.03, z + 0.79], [apart * 2 + 1.14, 0.05, 0.05]);
  }
  const conductor = musician("baton", 0);
  const body = bodyOf(conductor.spec.build, false);
  people.push({
    who: conductor.name,
    member: conductor,
    at: [PODIUM.x, STAGE.h + PODIUM.h, PODIUM.z],
    heading: Math.PI,
    offset: 0,
    arrange: (pose, t) => {
      const { bow, sway } = moves("conductor", 0, t);
      return playPose("baton", body, pose, bow, sway);
    },
  });
}

/** Where a player's stand goes, and its height: low enough that faces show over it. */
function standFor(plays: Playing): [at: V3, h: number] {
  if (plays === "bass") return [[-0.62, 0, 0.8], 0.95];
  if (plays === "harp") return [[0.44, 0, 0.8], 0.6];
  if (plays === "cello") return [[-0.52, 0, 0.95], 0.56];
  return [[-0.5, 0, 0.82], 0.56];
}

function chair(b: Batch) {
  b.part(BOX, M.velvetDeep, [0, 0.38, -0.06], [0.44, 0.08, 0.42]);
  b.part(BOX, M.velvetDeep, [0, 0.74, -0.3], [0.4, 0.42, 0.06], [-0.1, 0, 0]);
  b.part(BOX, M.gold, [0, 0.97, -0.33], [0.44, 0.05, 0.07], [-0.1, 0, 0]);
  for (const [x, z] of [
    [-0.19, 0.12],
    [0.19, 0.12],
    [-0.19, -0.27],
    [0.19, -0.27],
  ] as const)
    b.part(BOX, M.gold, [x, 0.18, z], [0.045, 0.36, 0.045]);
}

/** A music stand with its page lit, facing back toward the player. */
function stand(b: Batch, at: V3, h: number) {
  b.within(at, 0.45, () => {
    b.part(CYL, M.goldDark, [0, h / 2, 0], [0.03, h, 0.03]);
    b.part(CYL, M.goldDark, [0, 0.02, 0], [0.24, 0.035, 0.24]);
    b.part(BOX, M.woodDark, [0, h + 0.07, 0], [0.38, 0.24, 0.025], [0.5, 0, 0]);
    b.part(BOX, M.gold, [0, h - 0.03, -0.045], [0.4, 0.025, 0.06], [0.5, 0, 0]);
    b.part(BOX, M.paper, [0, h + 0.085, -0.02], [0.32, 0.19, 0.02], [0.5, 0, 0]);
  });
}

/** A pair of congas: red barrels with gold hoops and pale skins, on a low stand. */
function congas(b: Batch) {
  for (const side of [-1, 1]) {
    const x = side * 0.17;
    const drum = (y: number, high: number, wide: number) => {
      b.part(CYL, M.velvet, [x, y, CONGA.z], [wide, high, wide]);
    };
    drum(CONGA.top - 0.1, 0.18, 0.31);
    drum(CONGA.top - 0.28, 0.2, 0.34);
    drum(CONGA.top - 0.46, 0.18, 0.31);
    drum(CONGA.top - 0.62, 0.16, 0.26);
    b.part(CYL, M.cream, [x, CONGA.top - 0.005, CONGA.z], [0.29, 0.02, 0.29]);
    b.part(TORUS, M.gold, [x, CONGA.top - 0.02, CONGA.z], [0.155, 0.5, 0.155]);
    b.part(TORUS, M.goldDark, [x, CONGA.top - 0.37, CONGA.z], [0.165, 0.4, 0.165]);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.5;
      const [dx, dz] = [Math.cos(a) * 0.12, Math.sin(a) * 0.12];
      b.part(BOX, M.goldDark, [x + dx, 0.08, CONGA.z + dz], [0.03, 0.18, 0.03]);
    }
  }
}
