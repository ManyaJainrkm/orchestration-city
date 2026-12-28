/**
 * Snow on whatever stands in the city (season.ts): it lies where a surface looks up, thick on
 * ledges and flat roofs, a dusting on the steep slates, in patches on the paving, hardly any
 * where the cars drive. It is drawn in the material, so nothing is added to the scene, and
 * people and cars, which move, carry none. The materials are shared with the halls, where the
 * season is always zero.
 */
import type { Material, WebGLProgramParametersWithUniforms } from "three";
import { season } from "./season.ts";

const VERTEX = /* glsl */ `
  vec4 snowAt = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    snowAt = instanceMatrix * snowAt;
  #endif
  vSnow = (modelMatrix * snowAt).xyz;
`;

const HEAD = /* glsl */ `
  uniform float uSnow;
  uniform float uShower;
  varying vec3 vSnow;
  float snowHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float snowNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(snowHash(i), snowHash(i + vec2(1.0, 0.0)), f.x),
               mix(snowHash(i + vec2(0.0, 1.0)), snowHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
`;

/**
 * `hold`: how much of the snow stays there, 0 to 1. The light of this sunset would turn white
 * to salmon, so the snow brings some blue of its own: white where it lies thick, lilac at its
 * edges.
 */
const FRAGMENT = (hold: number, ground: boolean) => /* glsl */ `
  if (uSnow > 0.0) {
    float up = normalize(cross(dFdx(vSnow), dFdy(vSnow))).y;
    float far = distance(cameraPosition, vSnow);
    float lump = 0.62 * snowNoise(vSnow.xz * 0.45) + 0.38 * snowNoise(vSnow.xz * 1.9 + 7.0);
    // Its edge crumbles in small squares that stay where they are as the camera moves.
    if (far < 40.0) lump += (snowHash(floor(vSnow.xz / 0.1)) - 0.5) * 0.12;
    float lies = uSnow * ${hold.toFixed(2)} * smoothstep(0.2, 0.6, up) - lump * 0.92;
    if (lies > 0.0) {
      float thick = step(0.07, lies);
      diffuseColor.rgb = mix(vec3(0.62, 0.55, 0.72), vec3(1.0), thick);
      diffuseColor.a = 0.0;
      totalEmissiveRadiance = mix(vec3(0.03, 0.16, 0.36), vec3(0.03, 0.34, 0.44), thick);
    }
  }
  ${ground ? "diffuseColor.rgb *= mix(vec3(1.0), vec3(0.82, 0.8, 0.94), uShower);" : ""}
`;

const done = new WeakSet<Material>();

/** Lets snow lie on a lit material. `ground` also darkens a little while a shower wets it. */
export function wintry(material: Material, hold = 1, ground = false): void {
  if (done.has(material)) return;
  done.add(material);
  const key = `${material.customProgramCacheKey()}+snow ${String(hold)} ${String(ground)}`;
  const before = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before(shader, renderer);
    shader.uniforms.uSnow = season.snow;
    shader.uniforms.uShower = season.shower;
    shader.vertexShader = `varying vec3 vSnow;\n${shader.vertexShader.replace(
      "#include <project_vertex>",
      `#include <project_vertex>\n${VERTEX}`,
    )}`;
    // After whatever the material draws on itself: tiles, slates, bricks.
    shader.fragmentShader = `${HEAD}\n${shader.fragmentShader.replace(
      "#include <alphamap_fragment>",
      `${FRAGMENT(hold, ground)}\n#include <alphamap_fragment>`,
    )}`;
  };
  material.customProgramCacheKey = () => key;
  material.needsUpdate = true;
}
