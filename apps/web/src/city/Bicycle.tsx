/**
 * The visitor's own bicycle: a burgundy town bicycle with a wicker basket of roses. Its
 * wheels, pedals and handlebars are separate parts, so they turn as it is ridden (ride.ts).
 * When the visitor gets off, it waits where it was left.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { type BufferGeometry, Matrix4, type Mesh } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { shadowMaterial, skin, visitor } from "./Crowd.tsx";
import { blob, leaf, limb, pack, place, ring, type V3 } from "./figureKit.ts";
import { visitorShadow } from "./visitorFigure.ts";
import { WHEEL_RADIUS } from "./ride.ts";
import { BARS, CRANK, CRANK_LENGTH, rolling, SADDLE } from "./riderPose.ts";

const FRAME = "#a8324a";
const TYRE = "#17132a";
const STEEL = "#c0a6a8";
const LEATHER = "#7a4a2b";
const BACK: V3 = [0, WHEEL_RADIUS, -0.4];
const FRONT: V3 = [0, WHEEL_RADIUS, 0.44];
/** Where the fork turns: the top of the head tube. */
const HEAD: V3 = [0, 0.68, 0.33];

/** A wheel round the origin, its axle across: tyre, rim, hub and spokes, so it is seen to turn. */
function wheel(): BufferGeometry[] {
  const parts = [
    ring([0, 0, 0], WHEEL_RADIUS - 0.018, 0.02, TYRE, 1, [0, 0, Math.PI / 2]),
    ring([0, 0, 0], WHEEL_RADIUS - 0.045, 0.009, STEEL, 1, [0, 0, Math.PI / 2]),
    blob([0, 0, 0], [0.035, 0.03, 0.03], STEEL, undefined, 8),
  ];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const r = WHEEL_RADIUS - 0.045;
    parts.push(limb([0, 0, 0], [0, Math.cos(a) * r, Math.sin(a) * r], 0.005, 0.005, STEEL));
  }
  // The valve light: one bright spot that goes round.
  parts.push(blob([0, WHEEL_RADIUS - 0.08, 0], [0.012, 0.018, 0.012], "#ffe08a", undefined, 6));
  return parts;
}

function frame(): BufferGeometry[] {
  const seat: V3 = [0, SADDLE[1] - 0.04, SADDLE[2]];
  const crank: V3 = [0, CRANK[1], CRANK[2]];
  const neck: V3 = [0, 0.52, 0.365];
  return [
    // A low step-through frame, so nobody has to swing a leg over it.
    limb(neck, crank, 0.022, 0.022, FRAME),
    limb([0, 0.62, 0.345], [0, 0.4, -0.1], 0.018, 0.018, FRAME),
    limb(crank, seat, 0.02, 0.018, FRAME),
    limb(BACK, crank, 0.014, 0.018, FRAME),
    limb(BACK, [0, 0.5, -0.17], 0.013, 0.014, FRAME),
    // The saddle, the rack behind it and a mudguard.
    blob([0, SADDLE[1], SADDLE[2]], [0.075, 0.028, 0.12], LEATHER, undefined, 12),
    pack([0, 0.545, -0.4], [0.13, 0.018, 0.26], 0.008, STEEL),
    limb([0, 0.54, -0.5], [0.0, WHEEL_RADIUS, -0.41], 0.008, 0.008, STEEL),
    blob([0, 0.5, -0.545], [0.03, 0.025, 0.02], "#ff8f6b", undefined, 8),
  ];
}

/** What turns with the handlebars, about the top of the head tube: fork, bars, basket. */
function steering(): BufferGeometry[] {
  const rel = ([x, y, z]: V3): V3 => [x - HEAD[0], y - HEAD[1], z - HEAD[2]];
  const top = BARS[1];
  const parts = [limb(rel([0, top - 0.02, 0.29]), rel([0, 0.5, 0.375]), 0.018, 0.018, STEEL)];
  for (const x of [-0.045, 0.045])
    parts.push(limb(rel([x, 0.5, 0.375]), rel([x, FRONT[1], FRONT[2]]), 0.013, 0.012, FRAME));
  // The bars sweep back to the hands.
  for (const s of [-1, 1]) {
    parts.push(limb(rel([0, top, 0.3]), rel([s * 0.13, top + 0.02, 0.31]), 0.012, 0.012, STEEL));
    parts.push(
      limb(
        rel([s * 0.13, top + 0.02, 0.31]),
        rel([s * BARS[0], top, BARS[2]]),
        0.012,
        0.012,
        STEEL,
      ),
      limb(
        rel([s * BARS[0], top, BARS[2]]),
        rel([s * (BARS[0] + 0.01), top - 0.005, BARS[2] - 0.08]),
        0.02,
        0.02,
        LEATHER,
      ),
    );
  }
  // The bell, the lamp, and the basket heaped with roses.
  parts.push(blob(rel([0.09, top + 0.035, 0.3]), [0.026, 0.022, 0.026], "#ffc45a", undefined, 10));
  parts.push(blob(rel([0, 0.56, 0.44]), [0.035, 0.035, 0.03], "#fff1b8", undefined, 10));
  parts.push(pack(rel([0, 0.7, 0.5]), [0.27, 0.16, 0.19], 0.035, "#c88843"));
  parts.push(ring(rel([0, 0.78, 0.5]), 0.125, 0.013, "#a47926", 0.72));
  const roses = ["#f2a6c4", "#ee628e", "#fce3ba", "#ee828a"];
  for (let k = 0; k < 9; k++) {
    const at: V3 = [
      -0.085 + (k % 3) * 0.085,
      0.81 + (k % 2) * 0.02,
      0.44 + Math.floor(k / 3) * 0.06,
    ];
    parts.push(
      blob(rel(at), [0.045, 0.04, 0.045], roses[k % roses.length] ?? "#f2a6c4", undefined, 8),
    );
  }
  for (const s of [-1, 1])
    parts.push(
      place(leaf(0.09, 0.05, "#5a7a3a"), rel([s * 0.12, 0.81, 0.46]), [1, 1, 1], [0, s * -0.6, 0]),
    );
  return parts;
}

/** Cranks and pedals, about the axle between them. */
function pedals(): BufferGeometry[] {
  const parts = [ring([0.03, 0, 0], 0.055, 0.008, STEEL, 1, [0, 0, Math.PI / 2])];
  for (const s of [-1, 1]) {
    // Opposite each other: the left one is down when the right one is up.
    const y = -s * CRANK_LENGTH;
    parts.push(limb([s * 0.04, 0, 0], [s * 0.05, y, 0], 0.011, 0.01, STEEL));
    parts.push(pack([s * 0.085, y, 0], [0.07, 0.018, 0.06], 0.006, "#39302d"));
  }
  return parts;
}

function merge(parts: BufferGeometry[]): BufferGeometry {
  const out = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
  if (!out) throw new Error("the bicycle's parts do not fit together");
  return out;
}

const PARTS = [
  { name: "frame", make: frame },
  { name: "steering", make: steering },
  { name: "front", make: wheel },
  { name: "back", make: wheel },
  { name: "pedals", make: pedals },
] as const;

export function Bicycle() {
  const parts = useMemo(() => PARTS.map((p) => ({ name: p.name, geometry: merge(p.make()) })), []);
  useEffect(() => () => parts.forEach((p) => p.geometry.dispose()), [parts]);
  const shadow = useMemo(() => visitorShadow().scale(0.9, 1, 1.7), []);
  const meshes = useRef<(Mesh | null)[]>([]);
  const shadowMesh = useRef<Mesh>(null);
  const work = useMemo(
    () => ({ place: new Matrix4(), local: new Matrix4(), turn: new Matrix4() }),
    [],
  );
  useFrame(() => {
    const { bicycle } = visitor;
    const { place: base, local, turn } = work;
    const sh = shadowMesh.current;
    if (sh) sh.visible = bicycle !== null;
    if (!bicycle) {
      for (const m of meshes.current) if (m) m.visible = false;
      return;
    }
    const { ride: r, stands } = bicycle;
    // On its stand it leans a little to the left.
    rolling(bicycle, stands ? 0.12 : r.lean, bicycle.slope, base);
    const set = (i: number, m: Matrix4) => {
      const mesh = meshes.current[i];
      if (!mesh) return;
      mesh.visible = true;
      mesh.matrix.copy(m);
      mesh.matrixWorldNeedsUpdate = true;
    };
    set(0, base);
    const steer = stands ? 0.45 : r.steer;
    local.makeTranslation(...HEAD).multiply(turn.makeRotationY(steer));
    const bars = local.premultiply(base);
    set(1, bars);
    // The front wheel hangs in the fork.
    const front = new Matrix4()
      .makeTranslation(FRONT[0] - HEAD[0], FRONT[1] - HEAD[1], FRONT[2] - HEAD[2])
      .multiply(turn.makeRotationX(r.wheel));
    set(2, front.premultiply(bars));
    const back = new Matrix4().makeTranslation(...BACK).multiply(turn.makeRotationX(r.wheel));
    set(3, back.premultiply(base));
    const crank = new Matrix4()
      .makeTranslation(0, CRANK[1], CRANK[2])
      .multiply(turn.makeRotationX(r.crank));
    set(4, crank.premultiply(base));
    if (sh) {
      rolling(bicycle, 0, bicycle.slope, sh.matrix);
      sh.matrixWorldNeedsUpdate = true;
    }
  });
  return (
    <>
      {parts.map((p, i) => (
        <mesh
          key={p.name}
          ref={(el) => {
            meshes.current[i] = el;
          }}
          geometry={p.geometry}
          material={skin}
          matrixAutoUpdate={false}
          frustumCulled={false}
          visible={false}
        />
      ))}
      <mesh
        ref={shadowMesh}
        geometry={shadow}
        material={shadowMaterial}
        matrixAutoUpdate={false}
        frustumCulled={false}
        visible={false}
      />
    </>
  );
}
