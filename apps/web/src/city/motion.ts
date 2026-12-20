/**
 * What moves in the plaza (D38): one clock, and small shader changes that read it. Nothing
 * here moves an object on the CPU: a material reads the time in its shader, so the batched
 * scene stays a few dozen draw calls and a frame costs the same with motion as without.
 *   - sway: leaves move with the wind, more at the top of a tree than at the trunk;
 *   - flicker: lamps breathe a little, each on its own phase;
 *   - ripple: the canal's water moves in bands, with gold glints from the lamps;
 *   - shimmer: a lamp's reflection on the water stretches and wobbles;
 *   - near: not a motion; tree wood thins out when the camera is right up against it.
 * The fountain's spray and the falling blossom are particles placed entirely by their
 * shader, from the time and the particle's number; so are the people walking and the cars
 * on the roads, each on its own straight route.
 * With reduced motion the clock stays at zero and the page draws only when it must.
 */
import type { Material, WebGLProgramParametersWithUniforms } from "three";

/** Seconds since the plaza opened, shared by every moving material. */
export const clock = { value: 0 };

export type Motion = "sway" | "flicker" | "ripple" | "shimmer" | "cobbles" | "near";

// Anything right in front of the camera thins out in a pixel checker, as in many 3D games,
// so walking under a low cherry never fills the screen with branches or pink.
const NEAR_FADE = (at: string) => `
    float near = smoothstep(1.5, 3.5, distance(cameraPosition, ${at}));
    vec2 px = mod(floor(gl_FragCoord.xy), 2.0);
    if (near < 0.99 && (near < 0.4 || px.x == px.y)) discard;
`;

// Each instance's world position, and a phase from it, so neighbours never move in step.
const WORLD = /* glsl */ `
  vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vec4 origin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float phase = fract(sin(dot(origin.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
`;

const VERTEX: Record<Motion, string> = {
  // Leaves above head height lean with a slow gust and a faster flutter.
  sway: `${WORLD}
    vLeaf = world.xyz;
    float lift = max(world.y - 2.5, 0.0);
    float gust = sin(uTime * 0.9 + phase) * 0.6 + sin(uTime * 2.3 + phase * 1.7) * 0.25;
    transformed.x += gust * lift * 0.03;
    transformed.z += cos(uTime * 0.7 + phase) * lift * 0.015;
  `,
  flicker: `${WORLD}
    vFlicker = 0.93 + 0.07 * sin(uTime * 5.3 + phase) * sin(uTime * 2.9 + phase * 2.0);
  `,
  ripple: `${WORLD}
    vWorld = world.xyz;
  `,
  // Tree trunks and limbs: still, but they fade when the camera comes close.
  near: `${WORLD}
    vWorld = world.xyz;
  `,
  // Not a motion: stones laid in the ground, for whoever stands close enough to see them.
  cobbles: `${WORLD}
    vWorld = world.xyz;
    vNear = 1.0 - smoothstep(14.0, 38.0, distance(cameraPosition, world.xyz));
  `,
  // A reflection streak narrows and widens, and slides a little side to side.
  shimmer: `${WORLD}
    transformed.x *= 0.55 + 0.45 * abs(sin(uTime * 2.1 + phase + position.z * 3.0));
    transformed.x += sin(uTime * 3.7 + phase + position.z * 5.0) * 0.18;
  `,
};

const FRAGMENT: Record<Motion, string> = {
  // Leaves, not facets: a speckle of lighter and darker clusters, a hand's width each.
  sway: `
    vec3 cell = floor(vLeaf * 3.2);
    float leaf = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float clump = fract(sin(dot(floor(vLeaf * 0.9), vec3(39.3, 11.1, 83.7))) * 9631.17);
    diffuseColor.rgb *= 0.62 + 0.5 * leaf + 0.18 * clump - 0.25 * step(leaf, 0.12);
    ${NEAR_FADE("vLeaf")}
  `,
  near: NEAR_FADE("vWorld"),
  shimmer: "",
  flicker: `diffuseColor.rgb *= vFlicker;`,
  // Irregular setts: rows of slightly different heights, each row shifted by a random
  // amount and its stones of different lengths; rounded tops lit on the side facing the
  // sun, dark joints, a tone per stone, the odd cracked or sunken stone, and broad damp
  // patches that darken the ground and take a little of the sky. All of it fades with
  // distance so the far ground stays calm.
  cobbles: `
    float rowH = 0.3;
    float row = floor(vWorld.z / rowH);
    float rowSeed = fract(sin(row * 91.17) * 4375.85);
    float y = fract(vWorld.z / rowH);
    float x = vWorld.x / (0.36 + 0.1 * rowSeed) + rowSeed * 7.0;
    float col = floor(x);
    float stoneSeed = fract(sin(dot(vec2(col, row), vec2(12.9898, 78.233))) * 43758.5453);
    // Stretch every other stone a little, by bending the joint inside the stone.
    float fx = fract(x + (stoneSeed - 0.5) * 0.18 * step(0.5, fract(col * 0.5)));
    float edge = min(min(fx, 1.0 - fx) * 2.4, min(y, 1.0 - y) * 2.0);
    float joint = 1.0 - smoothstep(0.06, 0.16, edge);
    float dome = smoothstep(0.1, 0.7, edge);
    float lit = (0.5 - y) * 0.5 + (fx - 0.5) * -0.25;
    float odd = step(0.94, stoneSeed);
    float damp = smoothstep(0.55, 0.8, sin(vWorld.x * 0.21 + sin(vWorld.z * 0.17) * 2.0) * sin(vWorld.z * 0.13 + 1.7));
    float shade = 0.24 * joint - 0.13 * (stoneSeed - 0.5) - 0.07 * dome * lit + 0.1 * odd;
    diffuseColor.rgb *= 1.0 - vNear * shade;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.72, 0.86) + vec3(0.03, 0.02, 0.06), damp * (0.35 + 0.35 * vNear));
  `,
  // Two crossing wave trains make moving bands; where both crest, a gold glint.
  ripple: `
    float wa = sin(vWorld.x * 0.9 + vWorld.z * 0.4 + uTime * 1.6);
    float wb = sin(vWorld.z * 1.3 - vWorld.x * 0.3 - uTime * 1.1);
    float band = wa * wb;
    diffuseColor.rgb *= 0.82 + 0.32 * smoothstep(-0.2, 0.9, band);
    float glint = step(0.93, band) * step(0.6, sin(vWorld.x * 3.1 + uTime * 2.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.68, 0.25), glint * 0.8);
  `,
};

const VARYING: Record<Motion, string> = {
  sway: "varying vec3 vLeaf;",
  shimmer: "",
  flicker: "varying float vFlicker;",
  ripple: "varying vec3 vWorld;",
  near: "varying vec3 vWorld;",
  cobbles: "varying vec3 vWorld;\nvarying float vNear;",
};

/** Makes an instanced material move, reading `clock`. Returns the same material. */
export function animate<M extends Material>(material: M, motion: Motion): M {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uTime = clock;
    const head = `uniform float uTime;\n${VARYING[motion]}\n`;
    shader.vertexShader =
      head +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>\n${VERTEX[motion]}`,
      );
    shader.fragmentShader =
      head +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>\n${FRAGMENT[motion]}`,
      );
  };
  // Shares one compiled program between materials with the same motion.
  material.customProgramCacheKey = () => motion;
  return material;
}

/**
 * The fountain's spray: each drop flies on its own arc, placed by the shader from the time
 * and its number. Half leave the spout and land in the upper bowl; half spill from the
 * bowl's rim into the basin.
 */
export const SPRAY_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCentre;
  void main() {
    float id = float(gl_InstanceID);
    float angle = id * 2.39996;
    float life = 0.75;
    float t = fract(uTime / life + fract(id * 0.618)) * life;
    bool jet = mod(id, 2.0) < 1.0;
    float r = jet ? 0.2 + 2.0 * t : 1.8 + 1.4 * t;
    float y = jet ? 4.5 + 2.5 * t - 4.9 * t * t : 3.3 + 0.3 * t - 4.9 * t * t;
    vec3 at = uCentre + vec3(cos(angle) * r, y, sin(angle) * r);
    gl_Position = projectionMatrix * viewMatrix * vec4(at + position, 1.0);
  }
`;

/**
 * Falling blossom: each petal belongs to one blossom tree (its seed attribute holds the
 * canopy's centre and a random number), falls from the canopy to the ground over about
 * nine seconds, and drifts and turns on the way.
 */
export const PETAL_VERTEX = /* glsl */ `
  uniform float uTime;
  attribute vec4 aSeed;
  void main() {
    float r = aSeed.w;
    float fall = fract(uTime / (8.0 + r * 3.0) + r * 7.31);
    float a = r * 40.0;
    vec3 start = aSeed.xyz + vec3(cos(a), 0.0, sin(a)) * (0.5 + 2.2 * fract(r * 13.7));
    vec3 drift = vec3(sin(uTime * 0.8 + r * 20.0) * 0.8 + fall * 3.0, -fall * aSeed.y,
                      cos(uTime * 0.6 + r * 11.0) * 0.6 + fall * 1.5);
    float spin = uTime * 3.0 + r * 9.0;
    vec3 p = vec3(position.x * cos(spin), position.y, position.x * sin(spin));
    gl_Position = projectionMatrix * viewMatrix * vec4(start + drift + p, 1.0);
  }
`;

/** A flat colour for particles: linear colour in, bloom strength in alpha (PixelPass). */
export const PARTICLE_FRAGMENT = /* glsl */ `
  uniform vec3 uColour;
  uniform float uBloom;
  void main() { gl_FragColor = vec4(uColour, uBloom); }
`;

/**
 * People and cars. Each instance travels a straight route on the ground (aRoute: from x, z
 * to x, z) at its own speed and starting point (aTrip: metres a second, start as a fraction,
 * colour number, kind). Kind 0 walks to the end and back, legs swinging; kind 1 drives one
 * way and starts again, growing in and shrinking out at the ends so it never pops.
 * Every vertex carries the part it belongs to (aPart): 0 legs or wheels, 1 the coat or
 * body, in the instance's colour, 2 face, 3 hair or windows, 4 headlights, 5 tail lights.
 */
export const TRAVELLER_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCoats[8];
  uniform vec3 uParts[6];
  attribute vec4 aRoute;
  attribute vec4 aTrip;
  attribute float aPart;
  varying vec3 vColour;
  varying float vBloom;
  void main() {
    vec2 a = aRoute.xy;
    vec2 b = aRoute.zw;
    float len = max(length(b - a), 0.01);
    float run = (uTime * aTrip.x) / len + aTrip.y;
    bool walker = aTrip.w < 0.5;
    float u = walker ? 1.0 - abs(mod(run, 2.0) - 1.0) : fract(run);
    float dir = walker && mod(run, 2.0) > 1.0 ? -1.0 : 1.0;
    vec2 f = normalize(b - a) * dir;
    vec3 p = position;
    if (walker) {
      // Legs swing from the hip; the body bobs on each step.
      float step = uTime * aTrip.x * 4.2 + aTrip.y * 40.0;
      if (aPart < 0.5) p.z += sign(p.x) * sin(step) * (0.85 - p.y) * 0.35;
      else p.y += abs(sin(step)) * 0.04;
    } else {
      p *= smoothstep(0.0, 2.5, u * len) * smoothstep(0.0, 2.5, (1.0 - u) * len);
      // Old springs: each car rocks a little on its own rhythm.
      p.y += sin(uTime * 7.0 + aTrip.y * 50.0) * 0.02 * p.y;
    }
    vec2 at = mix(a, b, u);
    // Local +z turns to face the way of travel.
    vec3 world = vec3(at.x + p.x * f.y + p.z * f.x, p.y, at.y - p.x * f.x + p.z * f.y);
    int part = int(aPart + 0.5);
    vColour = part == 1 ? uCoats[int(aTrip.z + 0.5)] : uParts[part];
    vColour *= 0.8 + 0.2 * normal.y + 0.1 * normal.x;
    vBloom = part >= 4 ? 0.8 : 0.0;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

export const TRAVELLER_FRAGMENT = /* glsl */ `
  varying vec3 vColour;
  varying float vBloom;
  void main() { gl_FragColor = vec4(vColour, vBloom); }
`;

/**
 * Tree foliage (Plaza.tsx): real 3D clusters of leaves or blossom, shaded in a few flat
 * palette bands like hand-drawn pixel art. The light from the street and the low sun picks
 * the band; small world-fixed cells nudge it up or down, so each cluster reads as many
 * little clumps of leaves that stay put as the camera moves; edges turned away from the
 * viewer darken into seams between clusters; faces toward the sunset get a warm rim. The
 * whole crown sways a little in the wind, more toward its top.
 */
export const FOLIAGE_VERTEX = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorld;
  varying vec3 vNormal;
  void main() {
    mat4 m = modelMatrix * instanceMatrix;
    vec4 w = m * vec4(position, 1.0);
    vec3 centre = (m * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float reach = max(centre.y - 2.0, 0.0) * 0.03;
    w.x += sin(uTime * 0.9 + centre.x * 0.31 + centre.z * 0.17) * reach;
    w.z += cos(uTime * 0.7 + centre.x * 0.23) * reach * 0.6;
    vWorld = w.xyz;
    vNormal = normalize(mat3(m) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

export const FOLIAGE_FRAGMENT = /* glsl */ `
  uniform vec3 uRamp[5];
  uniform vec3 uRim;
  uniform vec3 uAccent;
  uniform float uAccentRate;
  uniform vec3 uKey;
  uniform vec3 uSun;
  varying vec3 vWorld;
  varying vec3 vNormal;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(cameraPosition - vWorld);
    float key = dot(n, uKey) * 0.5 + 0.5;
    float up = n.y * 0.5 + 0.5;
    float l = key * 0.55 + up * 0.45;
    vec3 cell = floor(vWorld / 0.24);
    float h = hash(cell);
    l += (h - 0.5) * 0.3;
    float facing = max(dot(n, v), 0.0);
    l -= (1.0 - facing) * (1.0 - facing) * 0.55;
    float band = clamp(floor(l * 5.0 - 0.6), 0.0, 4.0);
    vec3 c = uRamp[int(band)];
    if (dot(n, uSun) > 0.55 && facing > 0.25 && band >= 2.0) c = uRim;
    if (hash(cell + 7.0) > 1.0 - uAccentRate && band >= 2.0) c = uAccent;
    gl_FragColor = vec4(c, 0.0);
  }
`;
