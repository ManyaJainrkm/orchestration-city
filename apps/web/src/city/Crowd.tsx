/**
 * Everyone in the street as rounded 3D figures (people.ts, cast.ts): the passers-by on their
 * routes, the people in the scenes (café, shops, musician, bench) and the visitor herself.
 * Every person's every part (head, coat, sleeves, legs, what they carry) is one instance in a
 * single batch, so the whole crowd is one draw call, plus one for their shadows. Poses are
 * worked out on the CPU each frame; people far from the camera are hidden, those in the
 * middle distance are posed every other frame, and beyond a few metres a simpler version of
 * each part, with fewer faces, stands in.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  BatchedMesh,
  type BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  DstColorFactor,
  type InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  type Mesh,
  MeshLambertMaterial,
  NoBlending,
  OneFactor,
  ZeroFactor,
  Vector3,
} from "three";
import { activityPose, type Activity, type Bone, placement, type Pose, Rig } from "./characters.ts";
import { cast, type CastMember, type VisitorState, visitorPose } from "./cast.ts";
import {
  type Build,
  hipHeight,
  partGeometry,
  personParts,
  personShadow,
  SEAT,
  carryPose,
  skeletonFor,
} from "./people.ts";
import { VISITOR_SKELETON, visitorFigure, visitorShadow } from "./visitorFigure.ts";
import { useLook } from "./visitorLook.ts";
import { useDispose } from "./dispose.ts";
import { clock } from "./motion.ts";
import { drama } from "./diva/drama.ts";
import { type Flight, fleeing, flightOf } from "./diva/havoc.ts";
import type { Programme } from "./diva/show.ts";
import { MEMORIAL } from "./diva/stage.ts";
import { scenery } from "./sight.ts";
import { dry, groundAt } from "./walk.ts";
import { aside, giveWay, PERSON_ROOM, type Ride } from "./ride.ts";
import { between, riderPose, rolling, type Spot } from "./riderPose.ts";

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
  /** Who it is, when they are not in the cast by name (the orchestra). */
  member?: CastMember;
  /** Changes their pose at a time, such as to play an instrument. */
  arrange?: (pose: Pose, time: number) => Pose;
}

/** Somebody who goes where they like: a friend of the visitor's (friends/). */
export interface Guest {
  member: CastMember;
  /** Where they are; far away while they are not to be seen. */
  locate: () => { x: number; z: number };
  update: (time: number, out: Matrix4) => Pose;
}

/** Where the visitor stands and what she is doing; the walk (CityView) writes it each frame. */
export const visitor: {
  x: number;
  z: number;
  ground: number;
  heading: number;
  state: VisitorState | null;
  /** The visitor's bicycle, ridden or waiting where it was left; null when there is none. */
  bicycle: (Spot & { ride: Ride; slope: number; stands: boolean }) | null;
  /** How far onto the saddle they are: 0 on their feet, 1 riding. */
  mounted: number;
  /** Where their feet are, or were before they got on. */
  feet: Spot;
} = {
  x: 0,
  z: 0,
  ground: 0,
  heading: 0,
  state: null,
  bicycle: null,
  mounted: 0,
  feet: { x: 0, z: 0, ground: 0, heading: 0 },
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

/**
 * Beyond FAR people are hidden, as they are behind the camera; nearer than NEAR everyone is
 * posed every frame, out to MID every other frame, and beyond that every fourth. Haze hides
 * the far ones anyway, so a city of hundreds costs about what a street of thirty would.
 * Nearer than CLOSE a person is drawn at full detail, further away with fewer faces.
 */
const FAR = 95;
const MID = 50;
const NEAR = 22;
const CLOSE = 14;
const LOW = 0.35;

/** Poses that sit on a chair: the hips go to the seat whatever the person's build. */
/** Only people this near the camera look out for the visitor, in metres. */
const MAKE_WAY = 24;
const SEATED: ReadonlySet<Activity> = new Set(["sit", "read", "sip"]);

interface Actor {
  build: Build;
  /** Who it is, if they are somebody who would run; the orchestra plays on. */
  member: CastMember | null;
  /** Each part's bone, its geometry near and far, and its instance in the batch. */
  parts: { bone: Bone; near: number; far: number; id: number }[];
  /** Steps out of the visitor's way, once a frame for those nearby; nobody in a scene does. */
  yield?: ((time: number, dt: number) => void) | undefined;
  /** Where they are at a time: cheap, so it runs for everyone each frame. */
  locate: (time: number) => { x: number; z: number };
  /** Their placement in `out` and their pose: only for those who are drawn. */
  update: (time: number, out: Matrix4) => Pose;
}

/** The most open way out of La Diva's reach from a place, if she comes near it. */
export function escape(p: Programme, x: number, z: number, ends: number, seed: number) {
  const sight = scenery.sight();
  // Tables and benches are run round; walls, trees and the like stop anybody, and so does water.
  const open = (px: number, pz: number) =>
    dry(px, pz) && sight.at(px, groundAt(px, pz) + 1.7, pz) < 2;
  const free = ([wx, wz]: readonly [number, number]) => {
    let far = 1;
    while (far < 26 && open(x + wx * far, z + wz * far)) far += 1;
    return far - 1;
  };
  const stomp = { at: p.breaks, x: MEMORIAL.x, z: MEMORIAL.z };
  return flightOf([x, z], p.treads, stomp, ends, free, seed);
}

/** Everyone's way out while La Diva is in the city, worked out once for each evening. */
class Panic {
  private p: Programme | null = null;
  private flights: (Flight | null | undefined)[] = [];
  /** How somebody runs at this moment, if they do. */
  of(i: number, x: number, z: number) {
    const { p, t } = drama;
    if (p !== this.p) [this.p, this.flights] = [p, []];
    if (!p) return null;
    let flight = this.flights[i];
    if (flight === undefined) {
      flight = escape(p, x, z, p.from.sinking + 1.5, i);
      this.flights[i] = flight;
    }
    if (!flight) return null;
    const now = fleeing(flight, t);
    if (now.off <= 0) return null;
    const { way, far } = flight;
    return { x: way[0] * now.off, z: way[1] * now.off, way, far, ...now };
  }
}

/** Running for it, arms in the air. */
function running(time: number, seed: number): Pose {
  const pose = activityPose("walk", time, time * 15 + seed);
  const s = Math.sin(time * 15 + seed);
  pose.angles.armL = [-2.75 + 0.25 * s, 0, 0.3];
  pose.angles.armR = [-2.75 - 0.25 * s, 0, -0.3];
  pose.angles.foreL = [-0.35, 0, 0.1];
  pose.angles.foreR = [-0.35, 0, -0.1];
  pose.angles.chest = [0.16, 0.12 * s, 0];
  pose.lift += 0.05 * Math.abs(s);
  return pose;
}

const ZERO = new Matrix4().makeScale(0, 0, 0);

/** The whole crowd, and everyone's parts, in one batch: one draw call. */
function buildCrowd(
  strolls: readonly Stroll[],
  scenes: readonly Scene[],
  guests: readonly Guest[],
) {
  interface Plan {
    member: CastMember;
    locate: Actor["locate"];
    update: Actor["update"];
    yield?: Actor["yield"];
    runs?: boolean;
  }
  // Guests see to their own running away.
  const plans: Plan[] = guests.map((g) => ({ ...g, runs: false }));
  for (const s of strolls) {
    const member = cast(s.who);
    const [ax, az] = s.from;
    const [bx, bz] = s.to;
    const len = Math.max(Math.hypot(bx - ax, bz - az), 0.01);
    const nx = (bz - az) / len;
    const nz = -(bx - ax) / len;
    const stride = member.activity === "cycle" ? 4.2 : 1.1;
    /** How far to the right of their line they have stepped, to let the visitor pass. */
    let stepped = 0;
    const where = (time: number) => {
      const run = (time * s.speed) / len + s.start;
      const m = ((run % 2) + 2) % 2;
      const u = 1 - Math.abs(m - 1);
      const back = m > 1;
      // `n` is to their left going out, to their right coming back.
      const way = back ? -1 : 1;
      const x = ax + (bx - ax) * u + nx * ((s.side ?? 0) - stepped) * way;
      const z = az + (bz - az) * u + nz * ((s.side ?? 0) - stepped) * way;
      return { run, back, way, x, z };
    };
    plans.push({
      member,
      yield: (time, dt) => {
        const { way, x, z } = where(time);
        // From their own line, not from where they have stepped to.
        const dx = visitor.x - (x + nx * stepped * way);
        const dz = visitor.z - (z + nz * stepped * way);
        const ahead = (dx * (bx - ax) + dz * (bz - az)) * (way / len);
        const side = -(dx * nx + dz * nz) * way;
        stepped = giveWay(stepped, aside(ahead, side, stepped, PERSON_ROOM), dt);
      },
      locate: where,
      update: (time, out) => {
        const { run, back, x, z } = where(time);
        const heading = Math.atan2((bx - ax) * (back ? -1 : 1), (bz - az) * (back ? -1 : 1));
        placement(x, 0, z, heading, 1, out);
        const phase = ((run * len) / stride) * Math.PI * 2;
        // Going back, the partners swap sides, so the hands they hold swap too.
        const hand = s.hand && back ? (s.hand === "L" ? "R" : "L") : s.hand;
        return carryPose(
          member.spec,
          member.activity,
          activityPose(member.activity, time, phase, hand),
        );
      },
    });
  }
  for (const sc of scenes) {
    const member = sc.member ?? cast(sc.who);
    const here = { x: sc.at[0], z: sc.at[2] };
    const activity = sc.activity ?? member.activity;
    const seat = SEATED.has(activity) ? SEAT - hipHeight(member.spec.build) + 0.39 : 0;
    plans.push({
      member,
      runs: !sc.member,
      locate: () => here,
      update: (time, out) => {
        placement(sc.at[0], sc.at[1], sc.at[2], sc.heading, 1, out);
        const t = time + sc.offset;
        const pose = carryPose(member.spec, activity, activityPose(activity, t, t * 3));
        pose.lift += seat;
        return sc.arrange ? sc.arrange(pose, t) : pose;
      },
    });
  }

  // Every distinct part once, near and far; people who share a part share its geometry.
  const library = new Map<string, { near: BufferGeometry; far: BufferGeometry } | null>();
  const recipes = plans.map((p) => {
    const list = personParts(p.member.spec, p.member.extra);
    for (const r of list) {
      if (library.has(r.key)) continue;
      const near = partGeometry(r, 1);
      const far = partGeometry(r, LOW);
      library.set(r.key, near && far ? { near, far } : null);
    }
    return list;
  });
  let vertices = 0;
  let indices = 0;
  let instances = 0;
  for (const g of library.values())
    if (g)
      for (const geo of [g.near, g.far]) {
        vertices += geo.getAttribute("position").count;
        indices += geo.index?.count ?? 0;
      }
  for (const list of recipes) instances += list.filter((r) => library.get(r.key)).length;

  const batch = new BatchedMesh(
    Math.max(1, instances),
    Math.max(1, vertices),
    Math.max(1, indices),
    crowdSkin,
  );
  batch.frustumCulled = false;
  batch.perObjectFrustumCulled = false;
  batch.sortObjects = false;
  const ids = new Map<string, { near: number; far: number }>();
  for (const [key, g] of library)
    if (g) ids.set(key, { near: batch.addGeometry(g.near), far: batch.addGeometry(g.far) });
  for (const g of library.values()) {
    g?.near.dispose();
    g?.far.dispose();
  }

  const actors: Actor[] = plans.map((p, i) => ({
    build: p.member.spec.build,
    member: p.runs === false ? null : p.member,
    locate: p.locate,
    update: p.update,
    yield: p.yield,
    parts: (recipes[i] ?? []).flatMap((r) => {
      const g = ids.get(r.key);
      if (!g) return [];
      const id = batch.addInstance(g.far);
      batch.setMatrixAt(id, ZERO);
      batch.setVisibleAt(id, false);
      return [{ bone: r.bone, near: g.near, far: g.far, id }];
    }),
  }));
  return { batch, actors };
}

const NOBODY: readonly never[] = [];

/** People in one batch, without the visitor. */
export function People({
  strolls = NOBODY,
  scenes = NOBODY,
  guests = NOBODY,
}: {
  strolls?: readonly Stroll[];
  scenes?: readonly Scene[];
  guests?: readonly Guest[];
}) {
  const { batch, actors } = useMemo(
    () => buildCrowd(strolls, scenes, guests),
    [strolls, scenes, guests],
  );
  // A new crowd takes the place of the old one: free that at once, and the last when it goes.
  const drawn = useRef(batch);
  useEffect(() => {
    if (drawn.current !== batch) drawn.current.dispose();
    drawn.current = batch;
  }, [batch]);
  useDispose(() => batch.dispose());
  const shadows = useMemo(() => personShadow(), []);
  const shadowMesh = useRef<InstancedMesh>(null);
  const rigs = useMemo(() => new Map<Build, Rig>(), []);
  const rigFor = (build: Build) => {
    let rig = rigs.get(build);
    if (!rig) rigs.set(build, (rig = new Rig(skeletonFor(build))));
    return rig;
  };
  const place = useMemo(() => new Matrix4(), []);
  const panic = useMemo(() => new Panic(), []);
  const frame = useRef(0);
  const look = useMemo(() => new Vector3(), []);
  /** Each person: hidden, or drawn near (1) or far (0). */
  const shown = useRef<(-1 | 0 | 1)[]>([]);

  useLayoutEffect(() => {
    shown.current = actors.map(() => -1);
    const sh = shadowMesh.current;
    if (!sh) return;
    for (let i = 0; i < actors.length; i++) sh.setMatrixAt(i, ZERO);
    sh.instanceMatrix.needsUpdate = true;
  }, [actors]);

  useFrame(({ camera }, delta) => {
    const time = clock.value;
    const dt = Math.min(delta, 0.1);
    frame.current++;
    const cx = camera.position.x;
    const cz = camera.position.z;
    camera.getWorldDirection(look);
    const fl = Math.hypot(look.x, look.z) || 1;
    const fx = look.x / fl;
    const fz = look.z / fl;
    const sh = shadowMesh.current;
    actors.forEach((a, i) => {
      let { x, z } = a.locate(time);
      const flees = a.member ? panic.of(i, x, z) : null;
      if (flees) [x, z] = [x + flees.x, z + flees.z];
      const dx = x - cx;
      const dz = z - cz;
      const d = Math.hypot(dx, dz);
      // Behind the camera (with a margin for the wide lens) or too far to see.
      const behind = d > 4 && (dx * fx + dz * fz) / d < -0.35;
      const was = shown.current[i] ?? -1;
      if (d < MAKE_WAY) a.yield?.(time, dt);
      if (d > FAR || behind) {
        if (was !== -1) {
          for (const p of a.parts) batch.setVisibleAt(p.id, false);
          sh?.setMatrixAt(i, ZERO);
          shown.current[i] = -1;
        }
        return;
      }
      const every = d < NEAR ? 1 : d < MID ? 2 : 4;
      const now = d < CLOSE ? 1 : 0;
      if (was === now && (frame.current + i) % every !== 0) return;
      const rig = rigFor(a.build);
      let pose = a.update(time, place);
      if (flees && a.member) {
        const [wx, wz] = flees.way;
        // Away from her, then turned to watch her; and home again when it is over.
        const facing = Math.atan2(wx, wz) + (flees.runs && !flees.home ? 0 : Math.PI);
        placement(x, groundAt(x, z), z, facing, 1, place);
        pose = flees.runs
          ? flees.home
            ? activityPose("walk", time, time * 9 + i)
            : running(time, i)
          : activityPose("stand", time, 0);
        pose = carryPose(a.member.spec, "walk", pose);
      }
      rig.pose(pose, place);
      for (const p of a.parts) {
        const bone = rig.bones.get(p.bone);
        if (bone) batch.setMatrixAt(p.id, bone);
        if (was !== now) batch.setGeometryIdAt(p.id, now ? p.near : p.far);
        if (was === -1) batch.setVisibleAt(p.id, true);
      }
      sh?.setMatrixAt(i, place);
      shown.current[i] = now;
    });
    if (sh) sh.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <primitive object={batch} />
      <instancedMesh
        ref={shadowMesh}
        args={[shadows, shadowMaterial, Math.max(1, actors.length)]}
        frustumCulled={false}
      />
    </>
  );
}

/** The whole street: everybody in it, and the visitor. */
export function Crowd(all: { strolls: readonly Stroll[]; scenes: readonly Scene[] }) {
  return (
    <>
      <VisitorFigure />
      <People {...all} />
    </>
  );
}

// Her own smooth, rounded figure (visitorFigure.ts): colours in the vertices, lit like the
// city, smooth-shaded so the pixel pass's palette snap turns the light into soft bands.
export const skin = new MeshLambertMaterial({
  vertexColors: true,
  side: DoubleSide,
  blending: NoBlending,
  opacity: 0,
});
// As in the guide she reads clearly from every side: part of her own colour glows, so her
// face never sinks into shadow with the sun behind her.
skin.customProgramCacheKey = () => "visitor-lift";
skin.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <emissivemap_fragment>",
    "#include <emissivemap_fragment>\n#ifdef USE_COLOR\n  totalEmissiveRadiance += vColor.rgb * 0.32;\n#endif",
  );
};

// Everyone else in the same way, a little less lifted so the visitor stands out.
const crowdSkin = new MeshLambertMaterial({
  vertexColors: true,
  side: DoubleSide,
  blending: NoBlending,
  opacity: 0,
});
crowdSkin.customProgramCacheKey = () => "crowd-lift";
crowdSkin.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <emissivemap_fragment>",
    "#include <emissivemap_fragment>\n#ifdef USE_COLOR\n  totalEmissiveRadiance += vColor.rgb * 0.24;\n#endif",
  );
};

/** The visitor: one mesh per bone, moved to the bone each frame. */
function VisitorFigure() {
  const look = useLook();
  const parts = useMemo(() => visitorFigure(look), [look]);
  useEffect(() => () => parts.forEach((p) => p.geometry.dispose()), [parts]);
  const shadow = useMemo(() => visitorShadow(), []);
  const rig = useMemo(() => new Rig(VISITOR_SKELETON), []);
  const place = useMemo(() => new Matrix4(), []);
  const meshes = useRef<(Mesh | null)[]>([]);
  const shadowMesh = useRef<Mesh>(null);
  useFrame(() => {
    const { bicycle, mounted, state } = visitor;
    placement(visitor.x, visitor.ground, visitor.z, visitor.heading, 1, place);
    const standing = state ? visitorPose(state) : activityPose("stand", 0, 0);
    if (bicycle && mounted > 0) {
      // Getting on or off: a small hop between the ground and the saddle.
      const k = mounted * mounted * (3 - 2 * mounted);
      const { feet } = visitor;
      const hop = 0.22 * Math.sin(Math.PI * k);
      const mid = (a: number, b: number) => a + (b - a) * k;
      const round = Math.atan2(
        Math.sin(bicycle.heading - feet.heading),
        Math.cos(bicycle.heading - feet.heading),
      );
      const at = {
        x: mid(feet.x, bicycle.x),
        z: mid(feet.z, bicycle.z),
        ground: mid(feet.ground, bicycle.ground) + hop,
        heading: feet.heading + round * k,
      };
      rolling(at, bicycle.ride.lean * k, bicycle.slope * k, place);
      rig.pose(between(standing, riderPose(bicycle.ride, state?.time ?? 0), k), place);
    } else rig.pose(standing, place);
    parts.forEach((p, i) => {
      const mesh = meshes.current[i];
      const bone = rig.bones.get(p.bone);
      if (!mesh || !bone) return;
      mesh.matrix.copy(bone);
      mesh.matrixWorldNeedsUpdate = true;
    });
    const sh = shadowMesh.current;
    if (sh) {
      // On the bicycle, its shadow is theirs too.
      sh.visible = mounted < 0.5;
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
