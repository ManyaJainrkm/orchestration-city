/**
 * The friends in the street, drawn like everybody else (Crowd.tsx), and the bubble over the
 * head of whoever has something to say: white, a "!" for the guide, a heart for Colette and a
 * note for the musician, built of thick pixels, after the storyboard's "Greet and interact
 * with people".
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BoxGeometry, type Mesh, MeshBasicMaterial, NoBlending } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { cast } from "../cast.ts";
import { placement } from "../characters.ts";
import { type Guest, People } from "../Crowd.tsx";
import { paint, place } from "../figureKit.ts";
import { clock } from "../motion.ts";
import { groundAt } from "../walk.ts";
import type { Company, Friend } from "./company.ts";
import { BUBBLE_AT, BUBBLES, friendPose, ridingPose } from "./pose.ts";

/** Where somebody is while they are not to be seen. */
const AWAY = { x: 1e5, z: 1e5 };

const standing = (f: Friend) => ({ x: f.x + f.nudge[0], z: f.z + f.nudge[1] });

function guestsOf({ friends }: Company): Guest[] {
  const onFoot = (f: Friend): Guest => {
    return {
      member: cast(f.who),
      locate: () => (f.rides > 0.5 ? AWAY : standing(f)),
      update: (time, out) => {
        const { x, z } = standing(f);
        placement(x, groundAt(x, z), z, f.heading, 1, out);
        return friendPose(f, time);
      },
    };
  };
  // Beside a visitor on a bicycle they ride one of their own.
  const riding = (f: Friend): Guest => ({
    member: cast(`${f.who}-riding`),
    locate: () => (f.rides > 0.5 ? standing(f) : AWAY),
    update: (time, out) => {
      const { x, z } = standing(f);
      placement(x, groundAt(x, z), z, f.heading, 1, out);
      return ridingPose(f, time);
    },
  });
  return [...friends.map(onFoot), ...friends.map(riding)];
}

/** A pixel of a bubble, in metres, and how thick the bubble is. */
const PIXEL = 0.058;
const THICK = 0.09;
const INKS = { o: "#39203f", ".": "#fffffe", "#": "#d1403f" } as const;

function bubbleGeometry(rows: readonly string[]) {
  const wide = rows[0]?.length ?? 0;
  const boxes = rows.flatMap((row, y) =>
    [...row].flatMap((c, x) => {
      // Outside the edge there is nothing: a "." only counts between two edges.
      const inside = row.slice(0, x).includes("o") && row.slice(x + 1).includes("o");
      if (c === "." && !inside) return [];
      const box = new BoxGeometry(PIXEL, PIXEL, c === "#" ? THICK * 1.25 : THICK);
      const at = [(x - (wide - 1) / 2) * PIXEL, (rows.length / 2 - y) * PIXEL, 0] as const;
      return [paint(place(box, [...at]), INKS[c as keyof typeof INKS])];
    }),
  );
  const all = mergeGeometries(boxes);
  for (const b of boxes) b.dispose();
  return all;
}

const ink = new MeshBasicMaterial({ vertexColors: true, blending: NoBlending, opacity: 0 });

function Bubble({ company, f }: { company: Company; f: Friend }) {
  const geometry = useMemo(() => bubbleGeometry(BUBBLES[f.who]), [f]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const mesh = useRef<Mesh>(null);
  const size = useRef(0);
  useFrame(({ camera }, delta) => {
    const m = mesh.current;
    if (!m) return;
    const { x, z } = standing(f);
    const [dx, dz] = [camera.position.x - x, camera.position.z - z];
    const wants = company.calls(f) && Math.hypot(dx, dz) < 60 ? 1 : 0;
    size.current += (wants - size.current) * (1 - Math.exp(-Math.min(delta, 0.1) * 10));
    m.visible = size.current > 0.02;
    if (!m.visible) return;
    const up = BUBBLE_AT[f.who] + 0.035 * Math.sin(clock.value * 2.6);
    m.position.set(x, groundAt(x, z) + up, z);
    m.rotation.set(0, Math.atan2(dx, dz), 0);
    m.scale.setScalar(size.current);
  });
  return <mesh ref={mesh} geometry={geometry} material={ink} visible={false} />;
}

export function Friends({ company }: { company: Company }) {
  const guests = useMemo(() => guestsOf(company), [company]);
  return (
    <>
      <People guests={guests} />
      {company.friends.map((f) => (
        <Bubble key={f.who} company={company} f={f} />
      ))}
    </>
  );
}
