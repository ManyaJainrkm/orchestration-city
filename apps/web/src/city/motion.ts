/**
 * What moves in the plaza (D38): one clock, and small shader changes that read it. Nothing
 * here moves an object on the CPU: a material reads the time in its shader, so the batched
 * scene stays a few dozen draw calls and a frame costs the same with motion as without.
 *   - sway: leaves move with the wind, more at the top of a tree than at the trunk;
 *   - flicker: lamps breathe a little, each on its own phase;
 *   - ripple: the canal's water moves in bands, with gold glints from the lamps;
 *   - shimmer: a lamp's reflection on the water stretches and wobbles;
 *   - near: not a motion; tree wood thins out when the camera is right up against it;
 *   - tiles, rings: not motions; stone paving in straight courses, or in rings round the
 *     square's centre, marked for the pixel pass to mirror faintly;
 *   - fountain: the basin's water, in rings from the falling drops, twinkling gold;
 *   - ashlar, rustic, brick, slates, flutes, panes, railing: not motions; what walls, roofs,
 *     columns, windows and balconies are made of, drawn on their plain shapes from close by;
 *   - lattice, arch: not motions; the far tower's iron, cut into cross-braced openwork,
 *     with an arch under each face of its lowest stage.
 * The fountain's spray and the falling blossom are particles placed entirely by their
 * shader, from the time and the particle's number; the cars are driven one by one (Plaza.tsx)
 * and only drawn here.
 * With reduced motion the clock stays at zero and the page draws only when it must.
 */
import type { Material, WebGLProgramParametersWithUniforms } from "three";

/** Seconds since the plaza opened, shared by every moving material. */
export const clock = { value: 0 };

export type Motion =
  | "sway"
  | "flicker"
  | "ripple"
  | "shimmer"
  | "tiles"
  | "rings"
  | "planks"
  | "fountain"
  | "near"
  | "lattice"
  | "arch"
  | Surface;

/** What the buildings are made of (docs/plaza-design.md, the facade kit). */
export type Surface = "ashlar" | "rustic" | "brick" | "slates" | "flutes" | "panes" | "railing";

// The tower's openwork. Its stages are four-sided tapers with faces square to the world
// axes; each face is braced in crosses between horizontal girders, its corners stay solid,
// and the sky shows through the rest. A few openings glow amber, like the reference's
// lit lattice. With "arch", each face of the stage is open below a round arch.
const LATTICE = (arch: boolean) => `
    float across = abs(vNormalW.x) > abs(vNormalW.z) ? vWorld.z : vWorld.x;
    float side = abs(vNormalW.x) > abs(vNormalW.z) ? vLocal.z : vLocal.x;
    float halfW = (0.25 + 0.25 * (0.5 - vLocal.y)) * 0.7071;
    float edge = abs(side) / halfW;
    float cellW = 5.0;
    float a = fract((across + vWorld.y * 0.9) / cellW);
    float b = fract((across - vWorld.y * 0.9) / cellW);
    float g = fract(vWorld.y / 9.0);
    float bar = min(min(min(a, 1.0 - a), min(b, 1.0 - b)) * cellW, min(g, 1.0 - g) * 9.0);
    bool solid = edge > 0.84 || bar < 0.55;
    ${arch ? "if (abs(side / halfW) < 0.8 && vLocal.y < -0.5 + 0.62 * sqrt(max(1.0 - pow(side / (halfW * 0.8), 2.0), 0.0))) discard;" : ""}
    if (!solid) {
      float lit = fract(sin(dot(floor(vec2(across, vWorld.y) / vec2(cellW, 4.5)), vec2(12.9898, 78.233))) * 43758.5453);
      if (lit < 0.9) discard;
      diffuseColor.rgb = vec3(1.0, 0.55, 0.2) * 2.2;
      diffuseColor.a = 0.6;
    }
`;

// Anything right in front of the camera thins out in a pixel checker, as in many 3D games,
// so walking under a low cherry never fills the screen with branches or pink.
const NEAR_FADE = (at: string) => `
    float near = smoothstep(1.5, 3.5, distance(cameraPosition, ${at}));
    vec2 px = mod(floor(gl_FragCoord.xy), 2.0);
    if (near < 0.99 && (near < 0.4 || px.x == px.y)) discard;
`;

/** The alpha a surface writes to be mirrored by the pixel pass (PixelPass reads the same). */
export const MIRROR = { joint: 2, stone: 5, water: 10 } as const;
/** The same way, a surface that keeps its own colours when the city's light turns green. */
export const OWN_COLOURS = 12;
const mirror = (how: keyof typeof MIRROR) => `${String(MIRROR[how])}.0 / 255.0`;

// Paris paving: smooth, even slabs of pale stone about a metre long, each course shifted by
// half a slab, with thin joints and barely a change of tone from slab to slab. The joints
// stop at a distance, so the far ground stays calm. In rings, the courses circle the
// square's centre, each with as many slabs as fit it.
const TILES = (rings: boolean) => `
    // Measured here, not at the corners: the city's ground is one slab half a kilometre wide.
    // On or off, not faded: a half-faded joint would snap to its slab's own colour.
    float close = step(distance(cameraPosition, vWorld), 24.0);
    float deep = ${rings ? "0.75" : "0.6"};
    float across = ${rings ? "length(vWorld.xz)" : "vWorld.z"};
    float row = floor(across / deep);
    float half_ = 0.5 * mod(row, 2.0);
    ${
      rings
        ? `float slabs = max(floor(6.28318 * (row + 0.5) * deep / 1.1), 6.0);
    float slabLen = 6.28318 * across / slabs;
    float x = (atan(vWorld.z, vWorld.x) / 6.28318 + 0.5) * slabs + half_;
    float col = mod(floor(x), slabs);`
        : `float slabLen = 1.0;
    float x = vWorld.x / slabLen + half_;
    float col = floor(x);`
    }
    float y = fract(across / deep);
    float fx = fract(x);
    // A joint is six centimetres wide and never thinner than a pixel, or low view angles
    // would lose it between two pixels; where a pixel is wider than that allows, it goes.
    vec2 gap = vec2(min(fx, 1.0 - fx) * slabLen, min(y, 1.0 - y) * deep);
    vec2 pixel = vec2(${rings ? "length(fwidth(vWorld.xz))" : "fwidth(vWorld.x)"}, fwidth(across));
    vec2 line = step(gap, max(vec2(0.03), pixel * 0.5)) * step(pixel, vec2(0.3, 0.22));
    float joint = max(line.x, line.y);
    float tone = fract(sin(dot(vec2(col, row), vec2(12.9898, 78.233))) * 43758.5453);
    diffuseColor.rgb *= 1.0 - close * (0.3 * joint + 0.07 * step(0.7, tone));
    diffuseColor.a = joint * close > 0.5 ? ${mirror("joint")} : ${mirror("stone")};
`;

// Walls and roofs in courses, each shifted by half a stone: how high a course is, how long a
// stone, how wide the joint, and how dark. The pattern runs round corners along each face. A
// joint is never thinner than a pixel, and goes where a pixel is wider than a joint allows,
// so far walls stay calm. A few stones are a shade darker or lighter than their neighbours.
const COURSES = (high: number, long: number, joint: number, dark: number, tone: number) => `
    vec3 face = normalize(vNormalW);
    if (abs(face.y) < 0.92) {
      vec2 way = normalize(vec2(-face.z, face.x));
      float u = dot(vWorld.xz, way);
      float row = floor(vWorld.y / ${high.toFixed(3)});
      float x = u / ${long.toFixed(3)} + 0.5 * mod(row, 2.0);
      float y = fract(vWorld.y / ${high.toFixed(3)});
      vec2 gap = vec2(min(fract(x), 1.0 - fract(x)) * ${long.toFixed(3)}, min(y, 1.0 - y) * ${high.toFixed(3)});
      vec2 pixel = vec2(fwidth(u), fwidth(vWorld.y));
      vec2 line = step(gap, max(vec2(${joint.toFixed(3)}), pixel * 0.5)) * step(pixel, vec2(${(high * 0.34).toFixed(3)}));
      float one = fract(sin(dot(vec2(floor(x), row), vec2(12.9898, 78.233))) * 43758.5453);
      float shade = 1.0 - ${dark.toFixed(2)} * max(line.x, line.y)
        - ${tone.toFixed(2)} * step(0.74, one) * step(pixel.y, ${(high * 0.5).toFixed(3)});
      diffuseColor.rgb *= shade;
      totalEmissiveRadiance *= shade;
    }
`;

// Stage boards and parquet: long planks running away from the audience, each course's ends
// staggered, honed enough to hold a faint reflection like the paving.
const PLANKS = `
    float x = vWorld.x / 0.32;
    float lane = floor(x);
    float shift = fract(sin(lane * 91.7) * 4375.85);
    float y = vWorld.z / 2.6 + shift;
    vec2 gap = vec2(min(fract(x), 1.0 - fract(x)) * 0.32, min(fract(y), 1.0 - fract(y)) * 2.6);
    vec2 pixel = vec2(fwidth(vWorld.x), fwidth(vWorld.z));
    vec2 line = step(gap, max(vec2(0.012), pixel * 0.5)) * step(pixel, vec2(0.12, 0.6));
    float joint = max(line.x, line.y);
    float tone = fract(sin(dot(vec2(lane, floor(y)), vec2(12.9898, 78.233))) * 43758.5453);
    diffuseColor.rgb *= 1.0 - 0.26 * joint - 0.12 * step(0.66, tone);
    diffuseColor.a = joint > 0.5 ? ${mirror("joint")} : ${mirror("stone")};
`;

// Each instance's world position, and a phase from it, so neighbours never move in step.
const WORLD = /* glsl */ `
  vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vec4 origin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float phase = fract(sin(dot(origin.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
`;

const PAVED = `${WORLD}
    vWorld = world.xyz;
  `;
const FACED = `${WORLD}
    vWorld = world.xyz;
    vNormalW = mat3(modelMatrix * instanceMatrix) * normal;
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
  lattice: `${WORLD}
    vWorld = world.xyz;
    vLocal = position;
    vNormalW = mat3(modelMatrix * instanceMatrix) * normal;
  `,
  arch: `${WORLD}
    vWorld = world.xyz;
    vLocal = position;
    vNormalW = mat3(modelMatrix * instanceMatrix) * normal;
  `,
  // Not motions: paving, for whoever stands close enough to see its joints.
  tiles: PAVED,
  rings: PAVED,
  planks: PAVED,
  fountain: `${WORLD}
    vWorld = world.xyz;
  `,
  ashlar: FACED,
  rustic: FACED,
  brick: FACED,
  slates: FACED,
  railing: `${FACED}
    vHigh = position.y + 0.5;
  `,
  flutes: `vLocal = position;`,
  panes: `${WORLD}
    vPane = uv;
    vRoom = fract(sin(dot(origin.xyz, vec3(12.9898, 39.346, 78.233))) * 43758.5453);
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
  lattice: LATTICE(false),
  arch: LATTICE(true),
  shimmer: "",
  flicker: `diffuseColor.rgb *= vFlicker;`,
  tiles: TILES(false),
  rings: TILES(true),
  planks: PLANKS,
  ashlar: COURSES(0.42, 0.96, 0.02, 0.24, 0.04),
  rustic: COURSES(0.66, 1.3, 0.035, 0.36, 0.05),
  brick: COURSES(0.17, 0.42, 0.014, 0.22, 0.16),
  slates: COURSES(0.3, 0.44, 0.02, 0.24, 0.14),
  // A column's flutes: dark grooves up the shaft, as long as they are wider than a pixel.
  flutes: `
    float turn = atan(vLocal.z, vLocal.x) / 6.28318 * 16.0;
    float groove = step(0.33, abs(fract(turn) - 0.5)) * step(fwidth(turn), 0.55);
    diffuseColor.rgb *= 1.0 - 0.2 * groove;
    totalEmissiveRadiance *= 1.0 - 0.2 * groove;
  `,
  // A tall French window: a frame, two leaves and two crossbars. Against the light they are
  // dark; on a dark window they catch the dusk. The room is brighter low down, by its lamps.
  panes: `
    vec2 wide = fwidth(vPane);
    vec2 side = min(vPane, 1.0 - vPane);
    float bars = max(
      max(step(side.x, max(0.075, wide.x * 0.6)), step(side.y, max(0.04, wide.y * 0.6))),
      max(step(abs(vPane.x - 0.5), max(0.035, wide.x * 0.5)),
        max(step(abs(vPane.y - 0.36), max(0.016, wide.y * 0.5)), step(abs(vPane.y - 0.68), max(0.016, wide.y * 0.5)))));
    bars *= step(wide.x, 0.14);
    float lit = step(0.6, diffuseColor.r);
    float lamp = 1.14 - 0.45 * distance(vPane, vec2(0.5, 0.3)) - 0.12 * step(0.6, vRoom);
    diffuseColor.rgb *= mix(1.0, lamp, lit);
    // Curtains, drawn back further at the foot, in cream, rose or plum; some have none.
    float drawn = (0.14 + 0.12 * fract(vRoom * 7.0)) * (0.75 + 0.5 * vPane.y);
    float cloth = lit * step(vRoom, 0.8) * max(step(side.x, drawn), step(0.9, vPane.y));
    vec3 dye = vRoom < 0.35 ? vec3(0.95, 0.72, 0.42) : vRoom < 0.6 ? vec3(0.75, 0.25, 0.22) : vec3(0.42, 0.1, 0.17);
    diffuseColor.rgb = mix(diffuseColor.rgb, dye * (0.86 + 0.14 * step(0.5, fract(vPane.x * 14.0))), cloth);
    diffuseColor.a *= 1.0 - cloth * step(0.35, vRoom);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.38, 0.26, 0.3), vec3(0.16, 0.05, 0.03), lit), bars);
    diffuseColor.a *= 1.0 - bars;
  `,
  // Wrought iron: a rail above and below, upright bars, and a curl between every two. What is
  // between them is open. Where a bar is thinner than a pixel, every other pixel stands in.
  railing: `
    vec3 face = normalize(vNormalW);
    if (abs(face.y) < 0.5) {
      float u = dot(vWorld.xz, normalize(vec2(-face.z, face.x)));
      float pixel = fwidth(u);
      vec2 cell = vec2(fract(u / 0.26) - 0.5, vHigh - 0.5);
      float bar = step(0.5 - max(0.09, 0.5 * pixel / 0.26), abs(cell.x));
      float curl = step(abs(length(vec2(cell.x * 0.26, cell.y * 0.7)) - 0.085), max(0.018, pixel * 0.4));
      float rail = max(step(vHigh, 0.12), step(0.88, vHigh));
      vec2 px = mod(floor(gl_FragCoord.xy), 2.0);
      float solid = pixel > 0.16 ? step(px.x, 0.5) : max(bar, curl);
      if (max(rail, solid) < 0.5) discard;
    }
  `,
  // Rings spread from where the drops fall; small cells twinkle gold and near white, each
  // in its own time, as the low sun catches the ripples.
  fountain: `
    float r = length(vWorld.xz);
    float ring = sin(r * 7.0 - uTime * 4.0) * 0.6 + sin(vWorld.x * 3.1 + vWorld.z * 2.3 + uTime * 1.9) * 0.4;
    diffuseColor.rgb *= 0.9 + 0.16 * smoothstep(0.1, 0.8, ring);
    vec2 cell = floor(vWorld.xz / 0.13);
    float seed = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
    float twinkle = sin(uTime * (1.6 + seed * 2.4) + seed * 91.0);
    float spark = step(0.7, seed) * step(0.72, twinkle) * step(-0.1, ring);
    vec3 gold = mix(vec3(1.0, 0.62, 0.2), vec3(1.0, 0.9, 0.62), step(0.92, twinkle));
    diffuseColor.rgb = mix(diffuseColor.rgb, gold, spark);
    diffuseColor.a = spark > 0.5 ? 0.6 : ${mirror("water")};
  `,
  // Two crossing wave trains make moving bands; where both crest, a gold glint.
  ripple: `
    float wa = sin(vWorld.x * 0.9 + vWorld.z * 0.4 + uTime * 1.6);
    float wb = sin(vWorld.z * 1.3 - vWorld.x * 0.3 - uTime * 1.1);
    float band = wa * wb;
    diffuseColor.rgb *= 0.82 + 0.32 * smoothstep(-0.2, 0.9, band);
    float glint = step(0.93, band) * step(0.6, sin(vWorld.x * 3.1 + uTime * 2.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.68, 0.25), glint * 0.8);
    // Water mirrors the sky in the pixel pass; the glints glow instead.
    diffuseColor.a = glint > 0.5 ? 0.7 : ${mirror("water")};
  `,
};

const VARYING: Record<Motion, string> = {
  sway: "varying vec3 vLeaf;",
  shimmer: "",
  flicker: "varying float vFlicker;",
  ripple: "varying vec3 vWorld;",
  near: "varying vec3 vWorld;",
  tiles: "varying vec3 vWorld;",
  rings: "varying vec3 vWorld;",
  planks: "varying vec3 vWorld;",
  fountain: "varying vec3 vWorld;",
  lattice: "varying vec3 vWorld;\nvarying vec3 vLocal;\nvarying vec3 vNormalW;",
  arch: "varying vec3 vWorld;\nvarying vec3 vLocal;\nvarying vec3 vNormalW;",
  ashlar: "varying vec3 vWorld;\nvarying vec3 vNormalW;",
  rustic: "varying vec3 vWorld;\nvarying vec3 vNormalW;",
  brick: "varying vec3 vWorld;\nvarying vec3 vNormalW;",
  slates: "varying vec3 vWorld;\nvarying vec3 vNormalW;",
  railing: "varying vec3 vWorld;\nvarying vec3 vNormalW;\nvarying float vHigh;",
  flutes: "varying vec3 vLocal;",
  panes: "varying vec2 vPane;\nvarying float vRoom;",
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
 * The fountain's spiral: nozzles turn slowly round the spout and round the bowl's rim, two
 * of each, and every drop flies on its own arc from where its nozzle pointed when it left.
 * So each stream winds down in a spiral, as from a real turning nozzle. Streams leave
 * tight and loosen as they fall, and a few drops hop where the lower ones meet the water.
 * All placed by the shader from the time and the drop's number.
 */
export const SPRAY_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCentre;
  varying float vTone;
  float rand(float n) { return fract(sin(n * 78.233) * 43758.5453); }
  void main() {
    const float TURN = 7.2;
    float id = float(gl_InstanceID);
    float kind = mod(id, 6.0);
    float arm = mod(floor(id / 6.0), 2.0);
    // Of every six drops, two rise from the spout, three leave the rim, one is a splash.
    bool jet = kind < 2.0;
    bool splash = kind > 4.5;
    float life = splash ? 0.28 : 0.74;
    float t = fract(uTime / life + rand(id)) * life;
    float left = uTime - t - (splash ? 0.74 : 0.0);
    float angle = arm * 3.14159 + (jet ? 1.2 : 0.0) + left * TURN;
    float r = jet ? 0.2 + 2.0 * t : 1.8 + 1.4 * t;
    float y = jet ? 4.5 + 2.5 * t - 4.9 * t * t : 3.3 + 0.3 * t - 4.9 * t * t;
    float loose = 0.015 + 0.09 * t;
    if (splash) {
      r = 2.84;
      y = 0.86 + (0.7 + 0.7 * rand(id + 3.0)) * t - 4.9 * t * t;
      loose = 0.08 + 0.7 * t;
    }
    vec3 at = uCentre + vec3(cos(angle) * r, y, sin(angle) * r);
    at += (vec3(rand(id + 11.0), rand(id + 23.0), rand(id + 37.0)) - 0.5) * 2.0 * loose;
    float drop = splash ? 0.55 : 1.05 - 0.55 * t;
    vTone = rand(id + 51.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(at + position * drop, 1.0);
  }
`;

/** Drops, all faintly alight so none gets an outline: mostly pale water, some in blue shade, some catching the sun and glowing gold. */
export const SPRAY_FRAGMENT = /* glsl */ `
  uniform vec3 uPale;
  uniform vec3 uShade;
  uniform vec3 uGold;
  varying float vTone;
  void main() {
    gl_FragColor = vTone < 0.3 ? vec4(uShade, 0.06) : vTone < 0.72 ? vec4(uPale, 0.12) : vec4(uGold, 0.4);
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
 * Cars. Plaza.tsx drives each one along its lane (ride.ts, lanes.ts) and says where it is:
 * aPlace is its x, z and the direction its nose points; aState is how hard it brakes (below
 * zero: how flat it has been trodden, diva/havoc.ts), its
 * colour's number and its own rhythm. Every vertex carries the part it belongs to (aPart):
 * 0 wheels, 1 the body, in the car's colour, 2 trim, 3 windows, 4 headlights, 5 tail lights.
 */
export const CAR_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCoats[8];
  uniform vec3 uParts[6];
  attribute vec4 aPlace;
  attribute vec3 aState;
  attribute float aPart;
  varying vec3 vColour;
  varying float vBloom;
  void main() {
    vec2 f = aPlace.zw;
    vec3 p = position;
    // Old springs: each car rocks a little on its own rhythm, and dips its nose as it brakes.
    p.y += sin(uTime * 7.0 + aState.z * 50.0) * 0.02 * p.y;
    float brakes = max(0.0, aState.x);
    if (aPart > 0.5) p.y -= p.z * 0.03 * brakes;
    float flattened = max(0.0, -aState.x);
    p.y *= 1.0 - 0.86 * flattened;
    p.xz *= 1.0 + 0.28 * flattened;
    // Local +z turns to face the way of travel.
    vec3 world = vec3(aPlace.x + p.x * f.y + p.z * f.x, p.y, aPlace.y - p.x * f.x + p.z * f.y);
    int part = int(aPart + 0.5);
    vColour = part == 1 ? uCoats[int(aState.y + 0.5)] : uParts[part];
    vColour *= 0.8 + 0.2 * normal.y + 0.1 * normal.x;
    vBloom = part >= 4 ? 0.8 : 0.0;
    // Tail lights are dim until it brakes.
    if (part == 5) {
      vColour *= 0.6 + 0.8 * brakes;
      vBloom = 0.25 + 0.75 * brakes;
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

export const CAR_FRAGMENT = /* glsl */ `
  varying vec3 vColour;
  varying float vBloom;
  void main() {
    gl_FragColor = vec4(vColour, vBloom);
  }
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
  /** How big a clump of leaves is, in metres. */
  uniform float uCell;
  uniform vec3 uKey;
  uniform vec3 uSun;
  /** Snow on the crowns (season.ts): white on top, lilac where it thins out. */
  uniform float uSnow;
  uniform vec3 uWhite;
  uniform vec3 uLilac;
  varying vec3 vWorld;
  varying vec3 vNormal;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(cameraPosition - vWorld);
    float key = dot(n, uKey) * 0.5 + 0.5;
    float up = n.y * 0.5 + 0.5;
    float l = key * 0.55 + up * 0.45;
    vec3 cell = floor(vWorld / uCell);
    float h = hash(cell);
    l += (h - 0.5) * 0.3;
    float facing = max(dot(n, v), 0.0);
    l -= (1.0 - facing) * (1.0 - facing) * 0.55;
    float band = clamp(floor(l * 5.0 - 0.6), 0.0, 4.0);
    vec3 c = uRamp[int(band)];
    if (dot(n, uSun) > 0.55 && facing > 0.25 && band >= 2.0) c = uRim;
    if (hash(cell + 7.0) > 1.0 - uAccentRate && band >= 2.0) c = uAccent;
    float lies = uSnow * smoothstep(0.05, 0.75, n.y) - 0.28 - 0.5 * hash(cell + 3.0);
    if (lies > 0.0) c = lies > 0.12 && band >= 2.0 ? uWhite : uLilac;
    gl_FragColor = vec4(c, 0.0);
  }
`;
