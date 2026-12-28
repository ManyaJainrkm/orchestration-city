/**
 * La Diva herself (docs/la-diva.md), loaded only when an evening is on: her body, moved each
 * frame to the moment the programme is at, and her microphone. Drawn through the same pixel
 * pass and palette as the city, so she belongs in it; only the storm's green light leaves her
 * own colours alone.
 */
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import {
  Color,
  DetachedBindMode,
  DoubleSide,
  type Group,
  Matrix4,
  type Mesh,
  MeshLambertMaterial,
  NoBlending,
  SkinnedMesh,
} from "three";
import { useDispose } from "../dispose.ts";
import { clock, OWN_COLOURS } from "../motion.ts";
import { divaBody, microphone, SCALE } from "./figure.ts";
import { DivaRig } from "./pose.ts";
import { drama } from "./drama.ts";
import { show } from "./show.ts";
import { MEMORIAL, toCity } from "./stage.ts";

/** A palette colour as the shader wants it. */
const glsl = (hex: string) => {
  const c = new Color(hex);
  return `vec3(${[c.r, c.g, c.b].map((v) => v.toFixed(4)).join(", ")})`;
};

/**
 * Her skin, hair, gloves and shoes by their own colours, lifted a little like everyone's in
 * the city; and the dress in sequins, each a small square with its own shade, some of which
 * catch the light for a moment as time goes by.
 */
const material = new MeshLambertMaterial({
  vertexColors: true,
  side: DoubleSide,
  blending: NoBlending,
  // Tells PixelPass that these are her own colours, whatever the light.
  opacity: OWN_COLOURS / 255,
});
material.customProgramCacheKey = () => "la-diva";
material.onBeforeCompile = (shader) => {
  shader.uniforms.time = clock;
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      "#include <common>\nattribute vec2 sequin;\nvarying vec2 vSequin;",
    )
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSequin = sequin;");
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
      uniform float time;
      varying vec2 vSequin;
      float chance(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`,
    )
    .replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      vec2 sequinId = vec2(-1.0);
      if (vSequin.x >= 0.0) {
        vec2 cell = vSequin * vec2(74.0, 76.0);
        cell.x += 0.5 * mod(floor(cell.y), 2.0);
        sequinId = floor(cell);
        float shade = chance(sequinId);
        diffuseColor.rgb = shade < 0.34 ? ${glsl("#1e234a")}
          : shade < 0.7 ? ${glsl("#2f3271")}
          : shade < 0.88 ? ${glsl("#345198")}
          : ${glsl("#4d3d9c")};
      }`,
    )
    .replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * 0.34;
      if (sequinId.x >= 0.0) {
        float luck = chance(sequinId + 17.3);
        float turn = sin(time * (0.7 + 2.2 * luck) + 40.0 * chance(sequinId + 5.1));
        // More of them catch it where the dress turns toward the viewer and the sun.
        float lit = 0.05 + 0.11 * pow(clamp(dot(normal, normalize(vec3(0.35, 0.3, 0.85))), 0.0, 1.0), 3.0);
        if (luck < lit && turn > -0.25) {
          bool warm = chance(sequinId + 31.7) < 0.2;
          totalEmissiveRadiance += warm ? ${glsl("#f5a377")} * 0.8 : ${glsl("#dbe4ff")} * (turn > 0.75 ? 1.1 : 0.55);
          if (turn > 0.85) diffuseColor.a = 0.45;
        }
      }`,
    );
};

/** Her body and her microphone, at the moment the evening has reached (drama.ts). */
export default function Diva() {
  const { rig, body, stand } = useMemo(() => {
    const rig = new DivaRig();
    const body = new SkinnedMesh(divaBody(), material);
    // Her bones are placed on the stage itself, not on the mesh.
    body.bindMode = DetachedBindMode;
    body.bind(rig.skeleton, new Matrix4());
    body.frustumCulled = false;
    return { rig, body, stand: microphone() };
  }, []);
  useDispose(() => {
    body.geometry.dispose();
    rig.skeleton.dispose();
    stand.dispose();
  });
  const stage = useRef<Group>(null);
  const mic = useRef<Mesh>(null);

  useFrame(() => {
    const { p, t } = drama;
    // Until she rises, and once she has gone, there is nobody to draw.
    const here = p !== null && t > p.from.rising - 0.5 && t < p.from.sinking + 7;
    if (stage.current) stage.current.visible = here;
    drama.soles = [];
    if (!here) return;
    const now = show(p, t);
    drama.soles = [now.pose.footL, now.pose.footR].map(({ at: [x, y, z] }) => {
      const [cx, cz] = toCity(x, z);
      return [cx, y * SCALE, cz] as const;
    });
    rig.pose(now.pose);
    mic.current?.position.set(...now.stand);
  });

  return (
    <group ref={stage} position={[MEMORIAL.x, 0, MEMORIAL.z]} scale={SCALE} visible={false}>
      <primitive object={body} />
      <mesh
        ref={mic}
        geometry={stand}
        material={material}
        frustumCulled={false}
        rotation={[0, 0.35, 0]}
      />
    </group>
  );
}
