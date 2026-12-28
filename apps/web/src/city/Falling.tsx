/**
 * What falls on the city in its season (season.ts): slow snowflakes, or the thin bright rain
 * of a spring shower with the sun still out. Everything is placed by its shader from the time
 * and a random number, in a box that goes along with the camera. With reduced motion nothing
 * falls; the snow that lies stays.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  type LineSegments,
  NoBlending,
  type Points,
  ShaderMaterial,
} from "three";
import { drama } from "./diva/drama.ts";
import { clock, PARTICLE_FRAGMENT } from "./motion.ts";
import { chosen, season, seasonAt } from "./season.ts";

const FLAKES = 900;
const DROPS = 1000;
const SPLASHES = 160;

/** A point of the box round the camera that stays put in the world as the camera moves. */
const ROUND = /* glsl */ `
  uniform float uTime;
  attribute vec4 aSeed;
  vec3 round_(vec3 p, vec3 box) {
    vec3 low = vec3(cameraPosition.x, 0.0, cameraPosition.z) - vec3(box.x, 0.0, box.z) * 0.5;
    return low + mod(p - low, box);
  }
`;
const FLAKE_VERTEX = /* glsl */ `
  ${ROUND}
  void main() {
    const vec3 BOX = vec3(44.0, 16.0, 44.0);
    float w = aSeed.w * 6.28318;
    vec3 p = aSeed.xyz * BOX;
    p.y -= uTime * (0.7 + 0.5 * aSeed.w);
    p.x += uTime * 0.35 + sin(uTime * 0.7 + w) * 0.5;
    p.z += cos(uTime * 0.5 + w * 3.0) * 0.5;
    vec4 at = viewMatrix * vec4(round_(p, BOX), 1.0);
    gl_Position = projectionMatrix * at;
    // One pixel, two when it is near.
    gl_PointSize = -at.z < 11.0 ? 2.0 : 1.0;
  }
`;
const DROP_VERTEX = /* glsl */ `
  ${ROUND}
  attribute float aEnd;
  void main() {
    const vec3 BOX = vec3(34.0, 13.0, 34.0);
    const vec3 FALLS = vec3(-1.3, -11.0, 0.5);
    vec3 p = round_(aSeed.xyz * BOX + FALLS * (1.0 + 0.25 * aSeed.w) * uTime, BOX);
    p -= FALLS * aEnd * (0.024 + 0.02 * aSeed.w);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;
/** Where a drop meets the stones: it hops up and is gone, each time somewhere else. */
const SPLASH_VERTEX = /* glsl */ `
  ${ROUND}
  float rand(float n) { return fract(sin(n * 78.233) * 43758.5453); }
  void main() {
    const vec3 BOX = vec3(22.0, 9.0, 22.0);
    float turns = uTime / 0.34 + aSeed.w * 9.0;
    float n = floor(turns);
    float t = fract(turns);
    vec3 p = round_(vec3(rand(n + aSeed.x * 91.0), 0.0, rand(n + aSeed.z * 57.0)) * BOX, BOX);
    p.y = 0.2 + 0.5 * t * (1.0 - t);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    gl_PointSize = 1.0;
  }
`;

/** Numbers that look random and are the same on every visit. */
function seeds(count: number, each: number): Float32Array {
  const out = new Float32Array(count * each * 4);
  let s = 7;
  for (let i = 0; i < count; i++) {
    const own = Array.from({ length: 4 }, () => (s = (s * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < each; k++) out.set(own, (i * each + k) * 4);
  }
  return out;
}

function cloudOf(count: number, each: number): BufferGeometry {
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(new Float32Array(count * each * 3), 3));
  geo.setAttribute("aSeed", new Float32BufferAttribute(seeds(count, each), 4));
  if (each === 2)
    geo.setAttribute("aEnd", new Float32BufferAttribute(Float32Array.from({ length: count * 2 }, (_, i) => i % 2), 1)); // prettier-ignore
  return geo;
}

/** Faintly alight, like the fountain's drops, so that none gets an outline (PixelPass). */
const falls = (vertexShader: string, colour: string) =>
  new ShaderMaterial({
    vertexShader,
    fragmentShader: PARTICLE_FRAGMENT,
    blending: NoBlending,
    uniforms: {
      uTime: clock,
      uColour: { value: new Color(colour) },
      uBloom: { value: 0.06 },
    },
  });

export function Falling({ still }: { still: boolean }) {
  const flakes = useRef<Points>(null);
  const drops = useRef<LineSegments>(null);
  const splashes = useRef<Points>(null);
  const made = useMemo(
    () => ({
      flakes: [cloudOf(FLAKES, 1), falls(FLAKE_VERTEX, "#f5e9ec")] as const,
      drops: [cloudOf(DROPS, 2), falls(DROP_VERTEX, "#d2b0d4")] as const,
      splashes: [cloudOf(SPLASHES, 1), falls(SPLASH_VERTEX, "#f5e9ec")] as const,
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const [geo, mat] of Object.values(made)) {
        geo.dispose();
        mat.dispose();
      }
    },
    [made],
  );

  const look = useMemo(() => chosen(location.search), []);
  const next = useRef(0);
  const refresh = () => {
    const now = look ?? seasonAt(new Date());
    // La Diva brings her own weather.
    const calm = 1 - Math.min(1, drama.storm.storm);
    season.snow.value = now.snow;
    season.flakes.value = still ? 0 : now.flakes * calm;
    season.shower.value = still ? 0 : now.shower * calm;
  };
  useEffect(() => {
    refresh();
    return () => {
      for (const u of Object.values(season)) u.value = 0;
    };
  });
  useFrame((_, dt) => {
    if ((next.current -= dt) < 0) {
      next.current = 0.5;
      refresh();
    }
    const show = (o: Points | LineSegments | null, count: number, amount: number) => {
      if (!o) return;
      o.visible = amount > 0.01;
      o.geometry.setDrawRange(0, 2 * Math.round((count * amount) / 2));
    };
    show(flakes.current, FLAKES, season.flakes.value);
    show(drops.current, DROPS * 2, season.shower.value);
    show(splashes.current, SPLASHES, season.shower.value);
  });

  return (
    <>
      <points ref={flakes} args={[...made.flakes]} frustumCulled={false} visible={false} />
      <lineSegments ref={drops} args={[...made.drops]} frustumCulled={false} visible={false} />
      <points ref={splashes} args={[...made.splashes]} frustumCulled={false} visible={false} />
    </>
  );
}
