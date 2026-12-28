/**
 * The posters, the notice and the sign that remember La Diva (folklore.ts): one mesh for every
 * frame and leg, and a lettered sheet in each.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { type Group, Mesh } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { useDispose } from "../dispose.ts";
import { things } from "../kit.tsx";
import { drama } from "./drama.ts";
import type { Stand } from "./folklore.ts";
import { boardStand } from "./memorial.ts";
import { BoardMesh, cast } from "./Memorial.tsx";

export function Folklore({ stands }: { stands: readonly Stand[] }) {
  const frames = useMemo(() => {
    const parts = stands
      .filter((s) => s.legs)
      .map((s) => boardStand(s).rotateY(s.turn).translate(s.x, 0, s.z));
    const all = mergeGeometries(parts);
    if (!all) throw new Error("could not join the posters' frames");
    for (const g of parts) g.dispose();
    return new Mesh(all, cast);
  }, [stands]);
  useDispose(() => frames.geometry.dispose());
  const sheets = useRef<Group>(null);
  // Whatever each sheet is on, among the things she can knock over.
  const on = useRef<number[]>([]);
  useEffect(() => {
    on.current = stands.map((s) =>
      s.legs ? -1 : things.findIndex((t) => Math.hypot(t.x - s.x, t.z - s.z) < 1),
    );
  }, [stands]);
  // A column she has knocked over takes its poster with it.
  useFrame(() => {
    const { p, t } = drama;
    sheets.current?.children.forEach((sheet, i) => {
      const what = on.current[i] ?? -1;
      const hit = what < 0 ? undefined : p?.hits.find((h) => h.i === what);
      sheet.visible = !hit || t < hit.at || t > hit.back + 1.5;
    });
  });
  return (
    <>
      <primitive object={frames} />
      <group ref={sheets}>
        {stands.map((s, i) => (
          <group key={i} position={[s.x, 0, s.z]} rotation={[0, s.turn, 0]}>
            <BoardMesh
              board={s.board}
              at={[0, s.low + s.h / 2, s.legs ? 0.035 : 0]}
              size={[s.w, s.h]}
              bloom={0.08}
            />
          </group>
        ))}
      </group>
    </>
  );
}
