/**
 * The city giving way to La Diva (docs/la-diva.md): trees and lamps going over, kiosks going
 * flat, chairs in the air, dust and leaves and water, her cracked footprints, the mark over the
 * hall that is failing, and a street of houses hanging from the sky. The city's own pieces are
 * the ones that move, so nothing appears or vanishes, and all of it is worked out from the time
 * alone (havoc.ts): it can be paused, stepped and played backwards, and it always ends with
 * every piece exactly where it was.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  BoxGeometry,
  Color,
  DynamicDrawUsage,
  type Group,
  type InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NoBlending,
  PlaneGeometry,
  Quaternion,
  Shape,
  ExtrudeGeometry,
  Vector3,
} from "three";
import { Batch, drawnBy, Instances, textureOf, things } from "../kit.tsx";
import { fromLocal, VENUE } from "../layout.ts";
import { OWN_COLOURS } from "../motion.ts";
import { block } from "../Plaza.tsx";
import { useDispose } from "../dispose.ts";
import { footprint } from "./boards.ts";
import { drama } from "./drama.ts";
import { ease } from "./figure.ts";
import { type Hit, latestHit, lieOf } from "./havoc.ts";
import type { Happening, Programme } from "./show.ts";
import { toCity } from "./stage.ts";

const { sin, cos, PI, floor, max } = Math;
const chance = (i: number, k: number) => {
  const v = sin(i * 91.7 + k * 47.3) * 24634.6345;
  return v - floor(v);
};

/** Moves the parts of whatever she has hit, and puts them back. */
function Fallen({ p }: { p: Programme }) {
  const struck = useMemo(() => {
    const by = new Map<number, Hit[]>();
    for (const h of p.hits) by.set(h.i, [...(by.get(h.i) ?? []), h]);
    return [...by].map(([i, hits]) => ({ i, hits, was: "" }));
  }, [p]);
  const work = useMemo(() => ({ lie: new Matrix4(), part: new Matrix4() }), []);
  const flat = useMemo(() => new Matrix4().makeScale(0, 0, 0), []);
  const move = useMemo(
    () => (i: number, lie: Matrix4 | null) => {
      for (const { list, index, flat: onGround } of things[i]?.parts ?? []) {
        const mesh = drawnBy.get(list);
        const at = list[index];
        if (!mesh || !at) continue;
        // Its light and shadow on the ground go with it.
        const m = !lie ? at : onGround ? flat : work.part.multiplyMatrices(lie, at);
        mesh.setMatrixAt(index, m);
        mesh.instanceMatrix.addUpdateRange(index * 16, 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
    [flat, work],
  );
  useFrame(() => {
    const { t } = drama;
    for (const s of struck) {
      const thing = things[s.i];
      const hit = latestHit(s.hits, t);
      if (!thing) continue;
      const lies = hit !== null && lieOf(hit, thing, t, work.lie);
      // Lying still until it gets up again: nothing to do.
      const still = !lies ? "up" : t > hit.at + 3 && t < hit.back ? `${String(hit.at)} down` : "";
      if (still && still === s.was) continue;
      s.was = still;
      move(s.i, lies ? work.lie : null);
    }
  });
  // However the evening ends, everything is put back.
  useEffect(
    () => () => {
      for (const s of struck) move(s.i, null);
    },
    [struck, move],
  );
  return null;
}

// ------------------------------------------------------------------------------ bits

const BIT = new BoxGeometry(1, 1, 1);
const bits = new MeshLambertMaterial({ blending: NoBlending, opacity: 0 });
const MOST = 700;

interface Burst {
  at: number;
  x: number;
  z: number;
  /** How many, how wide and how high they fly, how big they are and how long they last. */
  n: number;
  wide: number;
  high: number;
  size: number;
  lasts: number;
  colours: readonly string[];
}

const DUST = ["#dbc2c5", "#c0a6a8", "#a58c98", "#fce3ba"];
const WATER = ["#fffffe", "#7aa0c8", "#b9d4e8", "#3a5a8a"];
const WOOD = ["#934e30", "#6e3c2f", "#c88843", "#39302d"];
const LEAVES = ["#5a7a3a", "#8aa84a", "#34502e", "#f2a6c4"];
const SPARKS = ["#ff3fc8", "#3fe8ff", "#e2f04a", "#fffffe"];

/** What flies up when something happens. */
function burstsOf(p: Programme): Burst[] {
  const of = ({ kind, at, x, z, size }: Happening): Burst[] => {
    const here = { at, x, z };
    switch (kind) {
      case "splash":
        return [{ ...here, n: 60, wide: 5 * size + 2, high: 11 * size, size: 0.7, lasts: 1.9, colours: WATER }]; // prettier-ignore
      case "stomp":
        return [
          { ...here, n: 90, wide: 13, high: 6, size: 0.75, lasts: 2, colours: DUST },
          { ...here, n: 40, wide: 17, high: 9, size: 0.4, lasts: 1.8, colours: SPARKS },
        ];
      case "foot":
        return [{ ...here, n: 22, wide: 4.6, high: 1.6, size: 0.55, lasts: 1, colours: DUST }];
      case "crash":
        return [
          { ...here, n: 20, wide: 4 + 3 * size, high: 3 + 3 * size, size: 0.45, lasts: 1.4, colours: size > 0.8 ? LEAVES : WOOD }, // prettier-ignore
          { ...here, n: 12, wide: 3 + 3 * size, high: 1.6, size: 0.6, lasts: 1.1, colours: DUST },
        ];
      case "plant":
      case "tap":
        return [];
    }
  };
  return p.happenings.flatMap(of);
}

/** Dust, water, leaves and splinters: small cubes thrown up and falling, never remembered. */
function Bits({ p }: { p: Programme }) {
  const mesh = useRef<InstancedMesh>(null);
  const bursts = useMemo(() => burstsOf(p), [p]);
  const work = useMemo(
    () => ({ m: new Matrix4(), at: new Vector3(), turn: new Quaternion(), axis: new Vector3(), size: new Vector3(), ink: new Map<string, Color>() }), // prettier-ignore
    [],
  );
  useLayoutEffect(() => {
    mesh.current?.instanceMatrix.setUsage(DynamicDrawUsage);
    // Gives the mesh its colours before it is first drawn.
    mesh.current?.setColorAt(0, new Color());
  }, []);
  useFrame(() => {
    const it = mesh.current;
    if (!it) return;
    const { t } = drama;
    let n = 0;
    bursts.forEach((b, k) => {
      const s = t - b.at;
      if (s <= 0 || s >= b.lasts) return;
      for (let i = 0; i < b.n && n < MOST; i++) {
        const seed = k * 101 + i;
        const lives = b.lasts * (0.55 + 0.45 * chance(seed, 1));
        const u = s / lives;
        if (u >= 1) continue;
        const a = chance(seed, 2) * 2 * PI;
        const out = b.wide * (0.25 + 0.75 * chance(seed, 3)) * (1 - (1 - u) ** 2);
        const up = b.high * (0.35 + 0.65 * chance(seed, 4));
        work.at.set(b.x + cos(a) * out, 0.2 + 4 * up * u * (1 - u), b.z + sin(a) * out);
        work.axis.set(cos(a), 0.3, sin(a)).normalize();
        work.turn.setFromAxisAngle(work.axis, u * 9 * (chance(seed, 5) - 0.5));
        const size = b.size * (0.5 + chance(seed, 6)) * (1 - u * u);
        it.setMatrixAt(n, work.m.compose(work.at, work.turn, work.size.setScalar(size)));
        const hex = b.colours[floor(chance(seed, 7) * b.colours.length)] ?? "#fffffe";
        let ink = work.ink.get(hex);
        if (!ink) work.ink.set(hex, (ink = new Color(hex)));
        it.setColorAt(n, ink);
        n++;
      }
    });
    it.count = n;
    it.visible = n > 0;
    it.instanceMatrix.needsUpdate = true;
    if (it.instanceColor) it.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[BIT, bits, MOST]} frustumCulled={false} />;
}

// ------------------------------------------------------------------------ footprints

/** Where she has trodden the paving is cracked, with something bright underneath. */
function Footprints({ p }: { p: Programme }) {
  const mesh = useRef<InstancedMesh>(null);
  const shape = useMemo(() => new PlaneGeometry(1, 1).rotateX(-PI / 2), []);
  const ink = useMemo(() => {
    const map = textureOf(footprint());
    return new MeshBasicMaterial({ map, alphaTest: 0.02, fog: false, blending: NoBlending, polygonOffset: true, polygonOffsetFactor: -4 }); // prettier-ignore
  }, []);
  useDispose(() => {
    shape.dispose();
    ink.map?.dispose();
    ink.dispose();
  });
  const prints = useMemo(
    () =>
      p.steps
        .filter((s) => s.to.at[1] >= 0 && s.land <= p.from.serenade && !s.shake)
        .map(({ land, to: { at, yaw } }) => ({ land, at: toCity(at[0], at[2]), yaw })),
    [p],
  );
  const work = useMemo(() => ({ m: new Matrix4(), at: new Vector3(), turn: new Quaternion(), size: new Vector3(), up: new Vector3(0, 1, 0) }), []); // prettier-ignore
  useFrame(() => {
    const { t } = drama;
    prints.forEach(({ land, at: [x, z], yaw }, i) => {
      const heals = p.from.mending + 0.6 + (prints.length - i) * 0.25;
      const k = ease(land, land + 0.08, t) * (1 - ease(heals, heals + 0.6, t));
      work.turn.setFromAxisAngle(work.up, yaw);
      work.at.set(x, 0.07 + i * 0.0015, z);
      work.size.set(5.2 * k, 1, 7 * k);
      mesh.current?.setMatrixAt(i, work.m.compose(work.at, work.turn, work.size));
    });
    if (mesh.current) mesh.current.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[shape, ink, max(1, prints.length)]} frustumCulled={false} />; // prettier-ignore
}

// -------------------------------------------------------------------- the failing hall

const red = new MeshLambertMaterial({ color: "#d8263a", emissive: "#a01428", blending: NoBlending, opacity: OWN_COLOURS / 255 }); // prettier-ignore
const pale = new MeshLambertMaterial({ color: "#fffffe", emissive: "#a09090", blending: NoBlending, opacity: OWN_COLOURS / 255 }); // prettier-ignore
const dark = new MeshLambertMaterial({ color: "#17132a", blending: NoBlending, opacity: OWN_COLOURS / 255 }); // prettier-ignore

/** A warning sign as big as a house over the doors of the hall, so nobody loses sight of it. */
function Warning({ p }: { p: Programme }) {
  const sign = useRef<Group>(null);
  const { outer, inner } = useMemo(() => {
    const triangle = (r: number) => {
      const s = new Shape();
      for (let i = 0; i < 3; i++) {
        const a = PI / 2 + (i * 2 * PI) / 3;
        if (i === 0) s.moveTo(cos(a) * r, sin(a) * r);
        else s.lineTo(cos(a) * r, sin(a) * r);
      }
      s.closePath();
      return s;
    };
    const solid = (r: number, depth: number) =>
      new ExtrudeGeometry(triangle(r), { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
    return { outer: solid(2.7, 0.7), inner: solid(1.85, 0.86) };
  }, []);
  useDispose(() => {
    outer.dispose();
    inner.dispose();
  });
  const [x, z] = fromLocal(p.lot, 0, VENUE.d / 2 + 1.5);
  useFrame(() => {
    const { t, storm } = drama;
    const g = sign.current;
    if (!g) return;
    const k = ease(0.4, 1, t) * (1 - ease(p.from.mending, p.from.mending + 1, t));
    g.visible = k > 0.01;
    // It jumps when the glitches do.
    const tick = floor(t * 6);
    const off = storm.hall * (chance(tick, 1) > 0.75 ? 1 : 0);
    g.position.set(x + off * (chance(tick, 2) - 0.5), 15.5 + sin(t * 2) * 0.3, z + off * 0.4);
    g.rotation.y = p.lot.rotY + sin(t * 0.9) * 0.5;
    g.scale.setScalar(k * (1 + 0.06 * sin(t * 6)));
  });
  return (
    <group ref={sign} visible={false}>
      <mesh geometry={outer} material={red} />
      <mesh geometry={inner} material={pale} />
      {[
        { y: 0.35, h: 1.15 },
        { y: -0.6, h: 0.34 },
      ].map(({ y, h }) => (
        <mesh key={y} geometry={BIT} material={dark} position={[0, y, 0]} scale={[0.36, h, 0.98]} />
      ))}
    </group>
  );
}

// ------------------------------------------------------------------- houses in the sky

/** A few streets of the city hanging upside down over the hall, round the spiral. */
function Hanging({ p }: { p: Programme }) {
  const group = useRef<Group>(null);
  const parts = useMemo(() => {
    const b = new Batch();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 2 * PI + chance(i, 11) * 0.5;
      const r = 17 + 24 * chance(i, 12);
      block(
        b,
        { x: cos(a) * r, z: sin(a) * r, rotY: chance(i, 13) * 2 * PI, storeys: 3 + (i % 3), repo: null }, // prettier-ignore
        900 + i,
      );
    }
    return [...b.parts].flatMap(([geo, byMat]) =>
      [...byMat].map(([mat, matrices]) => ({ geo, mat, matrices })),
    );
  }, []);
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const { falling } = drama.storm;
    g.visible = falling > 0.01;
    g.position.y = 47 + (1 - falling) * 60 + sin(drama.t * 0.7) * 0.8;
    g.rotation.set(PI + sin(drama.t * 0.4) * 0.02, drama.t * 0.035, 0);
  });
  return (
    <group ref={group} position={[p.lot.x, 150, p.lot.z]} visible={false}>
      {parts.map(({ geo, mat, matrices }) => (
        <Instances key={`${geo.uuid}:${mat.uuid}`} geo={geo} mat={mat} matrices={matrices} />
      ))}
    </group>
  );
}

export default function Havoc({ p }: { p: Programme }) {
  return (
    <>
      <Fallen p={p} />
      <Bits p={p} />
      <Footprints p={p} />
      <Warning p={p} />
      <Hanging p={p} />
    </>
  );
}
