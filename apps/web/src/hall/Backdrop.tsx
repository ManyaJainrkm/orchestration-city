/**
 * What the music is about, behind the orchestra: the project's front page in a gold frame,
 * hung on two cords before the middle window. The sunset stays round it and in the windows on
 * both sides. A project with no picture of itself keeps the whole window.
 *
 * The picture is the gallery's (gallery/pictures.ts), and it moves for as long as the music
 * plays: pausing the one pauses the other.
 */
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import { Color, NoBlending, type Texture } from "three";
import { Batch, BOX, CYL, Instances, listed } from "../city/kit.tsx";
import { framed, PAGE, type Picture } from "../gallery/pictures.ts";
import { Hung, type Moving, printTexture, Screen } from "../gallery/screens.ts";
import { GLOBE, M, scroll } from "./furnish.ts";
import { STAGE } from "./room.ts";

/** The most room there is: between the side windows, over the players' heads. */
export const HANGS = { w: 5.7, h: 3.56, bottom: 4.15, z: STAGE.back + 0.3, cords: 10.3 } as const;

/** A picture's width over its height, or null when there is none to hang. */
export function shapeOf({ loop, print, found }: Picture): number | null {
  if (loop) return PAGE;
  if (print) return print.width / print.height;
  return found?.copy ? framed(found).shape : null;
}

/** As large as fits, and in the middle of the room there is. */
export function hangs(shape: number): { w: number; h: number; y: number } {
  const w = Math.min(HANGS.w, HANGS.h * shape);
  return { w, h: w / shape, y: HANGS.bottom + HANGS.h / 2 };
}

/** The stage's light on the page: white paper glows, and is no lamp. */
const LIT = new Color("#f3e4d8");

function frame({ w, h, y }: ReturnType<typeof hangs>) {
  const b = new Batch();
  b.within([0, y, HANGS.z], 0, () => {
    b.part(BOX, M.woodDark, [0, 0, -0.05], [w + 0.1, h + 0.1, 0.05]);
    for (const [out, thick, deep, mat] of [
      [0.16, 0.13, 0.14, M.gold],
      [0.21, 0.05, 0.08, M.goldLight],
    ] as const)
      for (const k of [-1, 1]) {
        b.part(BOX, mat, [0, k * (h / 2 + out - thick / 2), 0], [w + out * 2, thick, deep]);
        b.part(BOX, mat, [k * (w / 2 + out - thick / 2), 0, 0], [thick, h + out * 2, deep]);
      }
    for (const x of [-1, 1]) {
      for (const k of [-1, 1])
        b.part(GLOBE, M.goldLight, [x * (w / 2 + 0.1), k * (h / 2 + 0.1), 0.08], [0.24, 0.24, 0.1]);
      // The cords go up into the dark over the stage.
      const top = h / 2 + 0.16;
      const long = HANGS.cords - y - top;
      b.part(CYL, M.gold, [x * w * 0.36, top + long / 2, 0], [0.05, long, 0.05]);
      b.part(GLOBE, M.gold, [x * w * 0.36, top + 0.06, 0.02], [0.16, 0.16, 0.12]);
    }
    scroll(b, [0, h / 2 + 0.3, 0.04], 0.36);
  });
  return listed(b);
}

export function Backdrop({
  picture,
  moves,
}: {
  picture: Picture;
  /** The music plays, and nobody asked for less motion. */
  moves: boolean;
}) {
  const { invalidate } = useThree();
  const shape = shapeOf(picture);
  const place = useMemo(() => (shape === null ? null : hangs(shape)), [shape]);
  const gold = useMemo(() => (place ? frame(place) : []), [place]);
  // Made in an effect, not while rendering, so it is thrown away exactly once.
  const [hung, setHung] = useState<{ art: Texture; moving: Moving | null } | null>(null);
  useEffect(() => {
    const { key, loop, print, found } = picture;
    const moving = loop
      ? new Screen(key, invalidate, true)
      : found?.copy
        ? new Hung(found, found.copy, true)
        : null;
    const art = moving?.texture ?? (print ? printTexture(key, print, invalidate) : null);
    setHung(art && { art, moving });
    invalidate();
    return () => {
      if (moving) moving.dispose();
      else art?.dispose();
    };
  }, [picture, invalidate]);
  useEffect(() => {
    if (moves) hung?.moving?.play();
    else hung?.moving?.pause();
  }, [hung, moves]);
  useFrame((_, dt) => hung?.moving?.update(Math.min(dt, 0.1)));
  if (!place || !hung) return null;
  return (
    <>
      <mesh position={[0, place.y, HANGS.z + 0.02]}>
        <planeGeometry args={[place.w, place.h]} />
        <meshBasicMaterial map={hung.art} color={LIT} blending={NoBlending} opacity={0} />
      </mesh>
      {gold.map(([geo, mat, matrices]) => (
        <Instances key={`${geo.uuid}:${mat.uuid}`} geo={geo} mat={mat} matrices={matrices} />
      ))}
    </>
  );
}
