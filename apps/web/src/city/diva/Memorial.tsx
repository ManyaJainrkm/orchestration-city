/**
 * The La Diva Memorial in the plaza (memorial.ts), always there: whole while the city is calm,
 * its pieces in the air or on the ground while an evening is on (drama.ts). One draw call for
 * everything that can break, one for everything that stays, and three lettered boards.
 */
import type { Incident } from "@orchestration-city/schema";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  BatchedMesh,
  DoubleSide,
  type Group,
  type InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  NoBlending,
  Quaternion,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { useDispose } from "../dispose.ts";
import { BALL_GLOW, CYL, glow, hex, textureOf } from "../kit.tsx";
import { clock } from "../motion.ts";
import { caseBoard, plaqueBoard } from "./boards.ts";
import { drama } from "./drama.ts";
import {
  CANDLES,
  CASE,
  displayCase,
  Fall,
  FALLS,
  flowers,
  type Lie,
  matrixOf,
  memorialPieces,
  memorialSteps,
  MENDS,
  offerings,
  pavement,
  PLAQUE,
} from "./memorial.ts";
import { wintry } from "../snow.ts";
import { MEMORIAL } from "./stage.ts";
import { memorialAt } from "./storm.ts";

/** Stone and bronze keep their own colours, lifted a little like the people in the city. */
export const cast = new MeshLambertMaterial({
  vertexColors: true,
  side: DoubleSide,
  blending: NoBlending,
  opacity: 0,
});
cast.customProgramCacheKey = () => "memorial";
cast.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <emissivemap_fragment>",
    "#include <emissivemap_fragment>\n#ifdef USE_COLOR\n  totalEmissiveRadiance += vColor.rgb * 0.16;\n#endif",
  );
};

wintry(cast);

const FLAME = glow("gold", 0.6);

/** A picture drawn in pixels, on a flat board facing +z. */
export function BoardMesh({
  board,
  at,
  size,
  turn = 0,
  tilt = 0,
  bloom = 0.12,
}: {
  board: Parameters<typeof textureOf>[0];
  at: [number, number, number];
  size: [number, number];
  turn?: number;
  tilt?: number;
  bloom?: number;
}) {
  const map = useMemo(() => textureOf(board), [board]);
  useDispose(() => map.dispose());
  return (
    <mesh position={at} rotation={[tilt, turn, 0, "YXZ"]}>
      <planeGeometry args={size} />
      <meshBasicMaterial map={map} fog={false} blending={NoBlending} opacity={bloom} />
    </mesh>
  );
}

export default function Memorial({ last }: { last: Incident | null }) {
  const { batch, ids, fall, stays, names } = useMemo(() => {
    const pieces = memorialPieces();
    const vertices = pieces.reduce((n, p) => n + p.geometry.getAttribute("position").count, 0);
    const batch = new BatchedMesh(pieces.length, vertices, 0, cast);
    batch.sortObjects = false;
    const ids = pieces.map((p) => batch.addInstance(batch.addGeometry(p.geometry)));
    const fall = new Fall(pieces);
    for (const p of pieces) p.geometry.dispose();
    const parts = [
      memorialSteps(),
      pavement(),
      flowers(),
      offerings(),
      displayCase().rotateY(CASE.turn).translate(...CASE.at), // prettier-ignore
    ];
    const all = mergeGeometries(parts);
    if (!all) throw new Error("could not join the memorial's surroundings");
    for (const g of parts) g.dispose();
    return { batch, ids, fall, stays: new Mesh(all, cast), names: pieces.map((p) => p.name) };
  }, []);
  useDispose(() => {
    batch.dispose();
    stays.geometry.dispose();
  });
  const plaque = useMemo(() => plaqueBoard(), []);
  const inscription = useMemo(() => caseBoard(last), [last]);
  const letters = useRef<Group>(null);
  const flames = useRef<InstancedMesh>(null);
  const wax = useRef<InstancedMesh>(null);
  const was = useRef(NaN);
  const work = useMemo(
    () => ({ lie: { at: new Vector3(), turn: new Quaternion() } as Lie, m: new Matrix4() }),
    [],
  );

  useEffect(() => {
    CANDLES.forEach(([x, y, z], i) => {
      const h = 0.1 + 0.05 * (i % 3);
      wax.current?.setMatrixAt(i, work.m.makeScale(0.07, h, 0.07).setPosition(x, y + h / 2, z));
    });
    if (wax.current) wax.current.instanceMatrix.needsUpdate = true;
  }, [work]);

  useFrame(() => {
    const { p, t } = drama;
    const { broken, mending } = p ? memorialAt(p, t) : {};
    // One number for the whole state, so nothing moves while nothing changes.
    const state = mending === undefined ? Math.min(broken ?? -1, FALLS) : 100 + Math.min(mending, MENDS); // prettier-ignore
    if (state !== was.current) {
      was.current = state;
      ids.forEach((id, i) => {
        if (mending === undefined) fall.broken(i, broken ?? 0, work.lie);
        else fall.mended(i, mending, work.lie);
        batch.setMatrixAt(id, matrixOf(work.lie, work.m));
        if (names[i] === "plaque") {
          letters.current?.position.copy(work.lie.at);
          letters.current?.quaternion.copy(work.lie.turn);
        }
      });
      batch.computeBoundingSphere();
    }
    // The candles go out when the memorial does, and are lit again with it.
    const lit = broken === undefined && (mending === undefined || mending > MENDS - 1);
    CANDLES.forEach(([x, y, z], i) => {
      const h = 0.1 + 0.05 * (i % 3);
      const flicker = lit ? 0.85 + 0.15 * Math.sin(clock.value * 7 + i * 2.1) : 0;
      work.m.makeScale(0.07, 0.12 * flicker, 0.07).setPosition(x, y + h + 0.05, z);
      flames.current?.setMatrixAt(i, work.m);
    });
    if (flames.current) flames.current.instanceMatrix.needsUpdate = true;
  });

  const [cx, , cz] = CASE.at;
  const out = 0.04;
  return (
    <group position={[MEMORIAL.x, 0, MEMORIAL.z]} rotation={[0, MEMORIAL.heading, 0]}>
      <primitive object={batch} />
      <primitive object={stays} />
      <group ref={letters}>
        <BoardMesh board={plaque} at={[0, 0, 0.036]} size={[PLAQUE.w, PLAQUE.h]} bloom={0.06} />
      </group>
      <BoardMesh
        board={inscription}
        at={[cx + Math.sin(CASE.turn) * out, CASE.bottom + CASE.h / 2, cz + Math.cos(CASE.turn) * out]} // prettier-ignore
        size={[CASE.w, CASE.h]}
        turn={CASE.turn}
        bloom={0.22}
      />
      <instancedMesh ref={wax} args={[CYL, hex("#fffffe"), CANDLES.length]} />
      <instancedMesh ref={flames} args={[BALL_GLOW, FLAME, CANDLES.length]} frustumCulled={false} />
    </group>
  );
}
