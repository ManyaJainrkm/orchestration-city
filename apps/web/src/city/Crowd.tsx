/**
 * Everyone in the street as 3D figures (characters.ts, cast.ts): the passers-by on their
 * routes, the people in the scenes (café, shops, musician, bench) and the visitor herself.
 * Every piece of every figure is one instance of a few shared shapes (box, cone, cylinder,
 * ball, ground shadow), so the whole crowd is five draw calls. Poses are worked out on the
 * CPU each frame; figures far from the camera are hidden, and those in the middle distance
 * are posed every other frame.
 */
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import {
  type BufferGeometry,
  BoxGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  CylinderGeometry,
  DstColorFactor,
  IcosahedronGeometry,
  type InstancedMesh,
  type Material,
  Matrix4,
  MeshBasicMaterial,
  type Mesh,
  MeshLambertMaterial,
  NoBlending,
  OneFactor,
  ZeroFactor,
  Vector3,
} from "three";
import {
  activityPose,
  type Activity,
  type Model,
  placement,
  Rig,
  type Shape,
} from "./characters.ts";
import { cast, type VisitorState, visitorPose } from "./cast.ts";
import { VISITOR_SKELETON, visitorFigure, visitorShadow } from "./visitorFigure.ts";
import { clock } from "./motion.ts";

type XZ = readonly [number, number];
type V3 = [number, number, number];

/** A passer-by on a straight route, there and back. */
export interface Stroll {
  who: string;
  from: XZ;
  to: XZ;
  speed: number;
  /** Where along the route they start, 0 to 2. */
  start: number;
  /** Metres to the side of the route's line, for walking beside someone. */
  side?: number;
  hand?: "L" | "R";
}

/** Someone who stays in one place doing something. */
export interface Scene {
  who: string;
  at: V3;
  heading: number;
  activity?: Activity;
  /** Seconds, so neighbours do not move in step. */
  offset: number;
}

/** Where the visitor stands and what she is doing; the walk (CityView) writes it each frame. */
export const visitor: {
  x: number;
  z: number;
  ground: number;
  heading: number;
  state: VisitorState | null;
} = {
  x: 0,
  z: 0,
  ground: 0,
  heading: 0,
  state: null,
};

/**
 * Long sunset shadows on the ground: a violet tint that multiplies whatever is beneath, so
 * a shadow reads the same on cobbles, paving and the road, and leaves the bloom alone.
 */
export const shadowMaterial = new MeshBasicMaterial({
  color: new Color(0.62, 0.5, 0.68),
  transparent: true,
  depthWrite: false,
  blending: CustomBlending,
  blendSrc: DstColorFactor,
  blendDst: ZeroFactor,
  blendSrcAlpha: ZeroFactor,
  blendDstAlpha: OneFactor,
  polygonOffset: true,
  polygonOffsetFactor: -2,
});

// Lit like the rest of the city; alpha zero tells the pixel pass nothing here glows.
const cloth = new MeshLambertMaterial({
  color: "#fffffe",
  flatShading: true,
  blending: NoBlending,
  opacity: 0,
});

const SHAPES: Record<Shape, { geo: BufferGeometry; mat: Material }> = {
  box: { geo: new BoxGeometry(1, 1, 1), mat: cloth },
  cone: { geo: new CylinderGeometry(0.4, 0.5, 1, 8), mat: cloth },
  cyl: { geo: new CylinderGeometry(0.5, 0.5, 1, 10), mat: cloth },
  ball: { geo: new IcosahedronGeometry(0.5, 1), mat: cloth },
  shadow: { geo: new CylinderGeometry(0.5, 0.5, 1, 12), mat: shadowMaterial },
};
const ORDER: readonly Shape[] = ["box", "cone", "cyl", "ball", "shadow"];

/**
 * Beyond FAR people are hidden, as they are behind the camera; nearer than NEAR everyone is
 * posed every frame, out to MID every other frame, and beyond that every fourth. Haze hides
 * the far ones anyway, so a city of hundreds costs about what a street of thirty would.
 */
const FAR = 95;
const MID = 50;
const NEAR = 22;

interface Actor {
  model: Model;
  /** Each piece's shape and its instance index in that shape's mesh. */
  slots: [Shape, number][];
  /** Where they are at a time: cheap, so it runs for everyone each frame. */
  locate: (time: number) => { x: number; z: number };
  /** Their placement in `out` and their pose: only for those who are drawn. */
  update: (time: number, out: Matrix4) => ReturnType<typeof activityPose>;
}

const ZERO = new Matrix4().makeScale(0, 0, 0);

export function Crowd({
  strolls,
  scenes,
}: {
  strolls: readonly Stroll[];
  scenes: readonly Scene[];
}) {
  const { actors, counts } = useMemo(() => {
    const counts: Record<Shape, number> = { box: 0, cone: 0, cyl: 0, ball: 0, shadow: 0 };
    const list: Actor[] = [];
    const slots = (model: Model): [Shape, number][] =>
      model.pieces.map((p) => [p.shape, counts[p.shape]++]);
    for (const s of strolls) {
      const member = cast(s.who);
      const [ax, az] = s.from;
      const [bx, bz] = s.to;
      const len = Math.max(Math.hypot(bx - ax, bz - az), 0.01);
      const nx = (bz - az) / len;
      const nz = -(bx - ax) / len;
      const stride = member.activity === "cycle" ? 4.2 : 1.35;
      const where = (time: number) => {
        const run = (time * s.speed) / len + s.start;
        const m = ((run % 2) + 2) % 2;
        const u = 1 - Math.abs(m - 1);
        const back = m > 1;
        const x = ax + (bx - ax) * u + nx * (s.side ?? 0) * (back ? -1 : 1);
        const z = az + (bz - az) * u + nz * (s.side ?? 0) * (back ? -1 : 1);
        return { run, back, x, z };
      };
      list.push({
        model: member.model,
        slots: slots(member.model),
        locate: where,
        update: (time, out) => {
          const { run, back, x, z } = where(time);
          const heading = Math.atan2((bx - ax) * (back ? -1 : 1), (bz - az) * (back ? -1 : 1));
          placement(x, 0, z, heading, member.model.scale, out);
          const phase = ((run * len) / stride) * Math.PI * 2;
          // Going back, the partners swap sides, so the hands they hold swap too.
          const hand = s.hand && back ? (s.hand === "L" ? "R" : "L") : s.hand;
          return activityPose(member.activity, time, phase, hand);
        },
      });
    }
    for (const sc of scenes) {
      const member = cast(sc.who);
      const here = { x: sc.at[0], z: sc.at[2] };
      list.push({
        model: member.model,
        slots: slots(member.model),
        locate: () => here,
        update: (time, out) => {
          placement(sc.at[0], sc.at[1], sc.at[2], sc.heading, member.model.scale, out);
          const t = time + sc.offset;
          return activityPose(sc.activity ?? member.activity, t, t * 3);
        },
      });
    }
    return { actors: list, counts };
  }, [strolls, scenes]);

  const meshes = useRef<Partial<Record<Shape, InstancedMesh | null>>>({});
  const rig = useMemo(() => new Rig(), []);
  const place = useMemo(() => new Matrix4(), []);
  const m = useMemo(() => new Matrix4(), []);
  const frame = useRef(0);
  const look = useMemo(() => new Vector3(), []);
  const hidden = useRef<boolean[]>([]);

  // Colours, once.
  useLayoutEffect(() => {
    const c = new Color();
    for (const a of actors)
      a.model.pieces.forEach((p, i) => {
        const slot = a.slots[i];
        const mesh = slot && meshes.current[slot[0]];
        if (!slot || !mesh) return;
        mesh.setColorAt(slot[1], c.set(p.colour));
        mesh.setMatrixAt(slot[1], ZERO);
      });
    for (const s of ORDER) {
      const mesh = meshes.current[s];
      if (!mesh) continue;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }, [actors]);

  useFrame(({ camera }) => {
    const time = clock.value;
    frame.current++;
    const cx = camera.position.x;
    const cz = camera.position.z;
    camera.getWorldDirection(look);
    const fl = Math.hypot(look.x, look.z) || 1;
    const fx = look.x / fl;
    const fz = look.z / fl;
    actors.forEach((a, i) => {
      const { x, z } = a.locate(time);
      const dx = x - cx;
      const dz = z - cz;
      const d = Math.hypot(dx, dz);
      // Behind the camera (with a margin for the wide lens) or too far to see.
      const behind = d > 4 && (dx * fx + dz * fz) / d < -0.35;
      if (d > FAR || behind) {
        if (!hidden.current[i]) {
          for (const [shape, index] of a.slots) meshes.current[shape]?.setMatrixAt(index, ZERO);
          hidden.current[i] = true;
        }
        return;
      }
      const every = d < NEAR ? 1 : d < MID ? 2 : 4;
      if (!hidden.current[i] && (frame.current + i) % every !== 0) return;
      hidden.current[i] = false;
      const pose = a.update(time, place);
      rig.pose(pose, place);
      a.model.pieces.forEach((p, k) => {
        const slot = a.slots[k];
        if (!slot) return;
        meshes.current[slot[0]]?.setMatrixAt(slot[1], rig.matrix(p, m));
      });
    });
    for (const s of ORDER) {
      const mesh = meshes.current[s];
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <>
      <VisitorFigure />
      {ORDER.map((s) =>
        counts[s] ? (
          <instancedMesh
            key={s}
            ref={(el) => {
              meshes.current[s] = el;
            }}
            args={[SHAPES[s].geo, SHAPES[s].mat, counts[s]]}
            frustumCulled={false}
          />
        ) : null,
      )}
    </>
  );
}

// Her own smooth, rounded figure (visitorFigure.ts): colours in the vertices, lit like the
// city, smooth-shaded so the pixel pass's palette snap turns the light into soft bands.
const skin = new MeshLambertMaterial({
  vertexColors: true,
  side: DoubleSide,
  blending: NoBlending,
  opacity: 0,
});

/** The visitor: one mesh per bone, moved to the bone each frame. */
function VisitorFigure() {
  const parts = useMemo(() => visitorFigure(), []);
  const shadow = useMemo(() => visitorShadow(), []);
  const rig = useMemo(() => new Rig(VISITOR_SKELETON), []);
  const place = useMemo(() => new Matrix4(), []);
  const meshes = useRef<(Mesh | null)[]>([]);
  const shadowMesh = useRef<Mesh>(null);
  useFrame(() => {
    placement(visitor.x, visitor.ground, visitor.z, visitor.heading, 1, place);
    rig.pose(visitor.state ? visitorPose(visitor.state) : activityPose("stand", 0, 0), place);
    parts.forEach((p, i) => {
      const mesh = meshes.current[i];
      const bone = rig.bones.get(p.bone);
      if (!mesh || !bone) return;
      mesh.matrix.copy(bone);
      mesh.matrixWorldNeedsUpdate = true;
    });
    const sh = shadowMesh.current;
    if (sh) {
      sh.matrix.copy(place);
      sh.matrixWorldNeedsUpdate = true;
    }
  });
  return (
    <>
      {parts.map((p, i) => (
        <mesh
          key={p.bone}
          ref={(el) => {
            meshes.current[i] = el;
          }}
          geometry={p.geometry}
          material={skin}
          matrixAutoUpdate={false}
          frustumCulled={false}
        />
      ))}
      <mesh
        ref={shadowMesh}
        geometry={shadow}
        material={shadowMaterial}
        matrixAutoUpdate={false}
        frustumCulled={false}
      />
    </>
  );
}
