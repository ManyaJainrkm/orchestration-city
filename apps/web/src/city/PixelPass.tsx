/**
 * The pixel-art pass (PLAN 4.10, steps 2 to 4; docs/plaza-design.md). The scene renders into
 * a target the size of the canvas's drawing buffer, which CityView keeps at a low internal
 * resolution and the browser upscales by a whole number with nearest-neighbour sampling.
 * One full-screen shader then:
 *   - paints the sky where nothing was drawn, as in the owner's sunset reference (D44): a
 *     pastel gradient from salmon at the skyline through cream and peach to pink and lilac
 *     overhead, crossed by thin streaks; a soft glow where the sun sets; and billowing
 *     clouds, cream on top and salmon beneath, drifting at different speeds. All fixed to
 *     the world, so they stay put as the camera turns;
 *   - hazes the city by distance, so it is revealed as the visitor walks: near things in
 *     full colour, the middle distance a little muted, the far city soft and blue-violet;
 *   - adds bloom: light from glowing pixels (windows, lamps, gold) spread a few pixels
 *     around them, dithered so the halo falls off in steps;
 *   - mirrors the scene and the sunset sky in water, and very faintly in paving, by
 *     marching reflected rays through the depth buffer;
 *   - draws a one-pixel outline where depth jumps;
 *   - snaps every pixel to the fixed palette.
 * While La Diva is in the city, a storm goes over all of it (diva/stormShader.ts).
 * Bloom happens before the snap, so halos land on palette colours like everything else.
 * Which pixels glow comes from the alpha channel: Plaza's glowing materials write their
 * bloom strength there and lit ones write zero.
 */
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
  DepthTexture,
  FloatType,
  Matrix4,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from "three";
import { drama } from "./diva/drama.ts";
import { MEMORIAL } from "./diva/stage.ts";
import { STORM_FUNCTIONS } from "./diva/stormShader.ts";
import { VENUE } from "./layout.ts";
import { clock, MIRROR, OWN_COLOURS } from "./motion.ts";
import { hexToRgb, PALETTE, PALETTE_RGB } from "./palette.ts";

const vec3 = ([r, g, b]: readonly [number, number, number]) =>
  `vec3(${r.toFixed(4)}, ${g.toFixed(4)}, ${b.toFixed(4)})`;
const colour = (hex: string) => vec3(hexToRgb(hex));

/**
 * Bloom samples: three rings of eight, at 1.5, 3 and 5 pixels, each turned a little from the
 * last so the halo has no straight spokes. Weights fall off with distance and sum to one.
 */
const TAPS = [1.5, 3, 5].flatMap((r, ring) =>
  Array.from({ length: 8 }, (_, i) => {
    const a = ((i + ring / 3) / 8) * Math.PI * 2;
    return [r * Math.cos(a), r * Math.sin(a), Math.exp(-(r * r) / 12)] as const;
  }),
);
const TAP_SUM = TAPS.reduce((s, [, , w]) => s + w, 0);

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// The palette and the bloom samples are constants in the source: a fixed palette, and no
// uniform slots used up on small phone GPUs.
const fragmentShader = /* glsl */ `
  #define N ${String(PALETTE_RGB.length)}
  #define TAPS ${String(TAPS.length)}
  const vec3 palette[N] = vec3[N](${PALETTE_RGB.map(vec3).join(", ")});
  const vec3 taps[TAPS] = vec3[TAPS](${TAPS.map(([x, y, w]) => vec3([x, y, w / TAP_SUM])).join(", ")});
  const vec3 outline = ${colour(PALETTE.night)};
  const vec3 hazeWarm = ${colour("#a58c98")};
  const vec3 hazeCool = ${colour("#876e91")};
  // The owner's sunset reference (D44), horizon to zenith: salmon at the skyline, then
  // cream and pale gold, peach, pink, lilac-pink, orchid and lilac overhead.
  const int STOPS = 11;
  const float stopAt[STOPS] = float[STOPS](0.02, 0.07, 0.13, 0.2, 0.26, 0.32, 0.38, 0.44, 0.5, 0.6, 0.78);
  const vec3 stopColour[STOPS] = vec3[STOPS](
    ${colour("#f98e7e")}, ${colour("#f9aca0")}, ${colour("#fce5a6")}, ${colour("#fcddaa")},
    ${colour("#fcc8a3")}, ${colour("#fabbd1")}, ${colour("#f8a3d8")}, ${colour("#ee85df")},
    ${colour("#e874d7")}, ${colour("#c863de")}, ${colour("#ab5fe0")});
  // The puffy clouds, underside to top: salmon, rose-peach, peach, cream, pale cream.
  const vec3 cloudSalmon = ${colour("#f98e7e")};
  const vec3 cloudApricot = ${colour("#f5a377")};
  const vec3 cloudPink = ${colour("#f9aca0")};
  const vec3 cloudPeachy = ${colour("#fcc8a3")};
  const vec3 cloudCream = ${colour("#fcddaa")};
  const vec3 cloudPale = ${colour("#fce7b2")};
  const vec3 cloudTop = ${colour("#fcedc7")};
  const vec3 sunGlow = ${colour("#fcedc7")};
  const vec3 sunHalo = ${colour("#fce7b2")};
  const vec3 sunWhite = ${colour("#fffffe")};
  const vec3 sunGold = ${colour("#fce5a6")};
  const vec3 sunPeach = ${colour("#fcc8a3")};
  const float BLOOM = 1.0;
  const float FAR_OUTLINE = 200.0;
  /** Where the middle distance and the far city begin, in metres. */
  const float MID = 24.0;
  const float FAR = 70.0;

  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform vec2 size;
  uniform float near;
  uniform float far;
  /** Metres from the camera before any haze: a hall is clear air, the city behind it is not. */
  uniform float hazeFrom;
  /** How far the pink and lilac of the upper sky have come down, in radians: later dusk. */
  uniform float dusk;
  uniform mat4 invProjection;
  uniform mat4 cameraWorld;
  uniform mat4 viewProjection;
  /** Screen pixels per radian of view, so clouds and the sun keep their pixel size. */
  uniform float pixelsPerRadian;
  uniform float uTime;
  /** The direction of the sun in the world. */
  uniform vec3 sun;
  varying vec2 vUv;

  float linearDepth(vec2 uv) {
    float z = texture2D(tDepth, uv).x * 2.0 - 1.0;
    return 2.0 * near * far / (far + near - z * (far - near));
  }

  float bayer4(vec2 p) {
    int x = int(mod(p.x, 4.0));
    int y = int(mod(p.y, 4.0));
    int i = x + y * 4;
    int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
    return (float(m[i]) + 0.5) / 16.0 - 0.5;
  }

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }

  // The scene renders in linear colour; the palette, the sky and the screen are sRGB.
  vec3 toSrgb(vec3 c) {
    c = clamp(c, 0.0, 1.0);
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  }

  vec3 toLinear(vec3 c) {
    return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
  }

  ${STORM_FUNCTIONS}

  vec3 snap(vec3 c) {
    vec3 best = palette[0];
    float bestD = 1e9;
    for (int i = 0; i < N; i++) {
      vec3 d = c - palette[i];
      float dist = 0.3 * d.r * d.r + 0.59 * d.g * d.g + 0.11 * d.b * d.b;
      if (dist < bestD) { bestD = dist; best = palette[i]; }
    }
    // The storm brings its own colours.
    if (uStorm.x + uStorm.w + uGlitch.x + uGlitch.y > 0.0) {
      for (int i = 0; i < ACIDS; i++) {
        vec3 d = c - acid[i];
        float dist = 0.3 * d.r * d.r + 0.59 * d.g * d.g + 0.11 * d.b * d.b;
        if (dist < bestD) { bestD = dist; best = acid[i]; }
      }
    }
    return best;
  }

  /** Light from glowing pixels nearby, in linear colour. */
  vec3 bloom(vec2 uv, vec2 t) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < TAPS; i++) {
      vec4 s = texture2D(tColor, uv + taps[i].xy * t);
      // Alphas under 0.05 mark mirrors, not light (see reflection below).
      sum += s.rgb * step(0.05, s.a) * s.a * taps[i].z;
    }
    return sum * BLOOM;
  }

  /** The direction in the world this pixel looks along. */
  vec3 viewRay(vec2 uv) {
    vec4 v = invProjection * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
    return normalize((cameraWorld * vec4(v.xyz / v.w, 0.0)).xyz);
  }

  /** How close a direction is to the sun's, along the horizon: 1 toward it, 0 away. */
  float sunward(vec3 dir) {
    vec2 a = normalize(dir.xz + vec2(1e-5));
    vec2 b = normalize(sun.xz);
    return pow(max(dot(a, b), 0.0), 3.0);
  }

  /**
   * One layer of clouds, in screen pixels: separate billowing clouds as in the reference,
   * a flat underside and a top of rounded heaps, tallest in the middle of each cloud.
   * Returns the pixel's height above the underside (x) and its depth below the top (y),
   * or -1 outside a cloud.
   */
  vec2 cloudLayer(vec2 p, float base, float thick, float seed) {
    float body = smoothstep(0.36, 0.62, noise(vec2(p.x / 120.0, seed + 11.0)));
    if (body < 0.02) return vec2(-1.0);
    float heaps = 0.5 * sqrt(abs(sin(p.x / 13.0 + seed)))
      + 0.3 * sqrt(abs(sin(p.x / 29.0 + seed * 2.0)))
      + 0.2 * sqrt(abs(sin(p.x / 6.0 + seed * 3.0)));
    float top = thick * body * (0.3 + 0.7 * heaps);
    float under = 1.0 + 1.0 * sin(p.x / 37.0 + seed);
    float y = p.y - base;
    if (y < -under || y > top) return vec2(-1.0);
    return vec2(y + under, top - y);
  }

  /** The sky's gradient at a height above the horizon, in radians. */
  vec3 skyBand(float h) {
    vec3 c = stopColour[0];
    for (int i = 1; i < STOPS; i++) {
      c = mix(c, stopColour[i], smoothstep(stopAt[i - 1], stopAt[i], h));
    }
    return c;
  }

  /**
   * The sunset sky along a view direction, in sRGB, before dithering, as in the owner's
   * reference (D44): a pastel gradient from salmon at the skyline through cream and peach
   * to pink and lilac overhead, crossed by thin horizontal streaks, each a row of the band
   * above or below; a soft pale glow where the sun sets behind the city; and billowing
   * clouds, pale cream on top and salmon along their undersides, with long flat bands of
   * peach low down.
   */
  vec3 sky(vec3 dir) {
    float h = asin(clamp(dir.y, -1.0, 1.0));
    float az = atan(dir.x, -dir.z);
    float toSun = sunward(dir);
    float unit = size.y / 270.0;
    vec2 p = vec2(az, h) * pixelsPerRadian / unit;
    // Away from the sun the pink comes down lower.
    float lift = (1.0 - toSun) * 0.05 + dusk;
    // Streaks: rows two pixels tall, some of them shifted to the band above or below.
    float row = floor(p.y / 2.0);
    float n = noise(vec2(p.x / (40.0 + mod(row, 5.0) * 14.0) + uTime * 0.02 + row * 7.31, row * 3.7));
    float shift = smoothstep(0.58, 0.8, n) * (hash(vec2(row, 4.0)) < 0.5 ? -0.045 : 0.04);
    vec3 c = skyBand(h + lift + shift);
    // The setting sun, low over the rooftops in the pastel sky: a wide peach warmth, a
    // cream glow, and a big soft disc, near white at its top and pale gold below, crossed
    // by thin bands of peach haze across its lower half.
    float r = acos(clamp(dot(dir, sun), -1.0, 1.0)) * pixelsPerRadian / unit;
    // The warmth spreads sideways along the skyline more than up.
    float dAz = abs(mod(az - atan(sun.x, -sun.z) + 3.14159, 6.28318) - 3.14159);
    vec2 off = vec2(dAz, h - asin(sun.y)) * pixelsPerRadian / unit;
    float wide = length(off * vec2(0.3, 1.0));
    c = mix(c, sunPeach, exp(-wide / 70.0) * 0.6);
    c = mix(c, sunGlow, exp(-wide / 34.0) * 0.7);
    c = mix(c, sunGlow, exp(-r / 48.0) * 0.8);
    c = mix(c, sunHalo, step(r, 27.0) * 0.85);
    float below = (asin(sun.y) - h) * pixelsPerRadian / unit;
    vec3 disc = mix(sunWhite, sunGold, smoothstep(-16.0, 20.0, below));
    float bandRow = mod(below + 1.0, 6.0);
    disc = mix(disc, sunPeach, step(5.0, below) * step(bandRow, 1.5));
    c = mix(c, disc, step(r, 24.0));
    float glow = exp(-r / 120.0);
    // Clouds, the lower ones nearer and faster: two layers of heaps and two flat bands.
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      bool band = i == 0 || i == 2;
      float base = i == 0 ? 40.0 : i == 1 ? 52.0 : i == 2 ? 68.0 : 92.0;
      vec2 q = vec2(p.x + uTime * (1.0 - fi * 0.18) + fi * 131.0, p.y);
      vec2 k = cloudLayer(q, base, band ? 4.0 : i == 1 ? 48.0 : 34.0, fi * 17.0 + 3.0);
      if (k.x < 0.0) continue;
      float f = k.x / (k.x + k.y) + (noise(q / 7.0) - 0.5) * 0.18;
      vec3 low = mix(cloudSalmon, cloudApricot, toSun);
      vec3 cc;
      if (band) cc = k.x < 1.5 ? low : mix(cloudPink, cloudPeachy, toSun);
      else if (k.y < 1.2) cc = cloudTop;
      else if (f < 0.16) cc = low;
      else if (f < 0.34) cc = mix(cloudPink, cloudPeachy, toSun);
      else if (f < 0.58) cc = mix(cloudPeachy, cloudCream, glow + toSun * 0.5);
      else if (f < 0.82) cc = cloudPale;
      else cc = cloudTop;
      c = cc;
    }
    return c;
  }

  /**
   * What the surface at P mirrors along R, in linear colour. The ray is marched through the
   * depth buffer in growing steps; the step that passes behind something is halved until
   * it is exact, so shapes keep clean edges. A ray that meets nothing, or leaves the
   * screen, takes the plain sky gradient, with no clouds or streaks to speckle the ground.
   */
  vec3 reflection(vec3 P, vec3 R) {
    vec3 camPos = cameraWorld[3].xyz;
    vec3 fwd = -normalize(cameraWorld[2].xyz);
    vec3 open = toLinear(skyBand(asin(clamp(R.y, 0.0, 1.0)) + (1.0 - sunward(R)) * 0.05 + dusk));
    float stepLen = 0.15;
    float along = 0.0;
    for (int i = 0; i < 26; i++) {
      float before = along;
      along += stepLen;
      stepLen *= 1.22;
      vec4 clip = viewProjection * vec4(P + R * along, 1.0);
      if (clip.w <= 0.0) break;
      vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
      if (dot(P + R * along - camPos, fwd) < linearDepth(uv) + 0.03) continue;
      float lo = before;
      float hi = along;
      for (int k = 0; k < 6; k++) {
        float m = (lo + hi) * 0.5;
        clip = viewProjection * vec4(P + R * m, 1.0);
        uv = clip.xy / clip.w * 0.5 + 0.5;
        if (dot(P + R * m - camPos, fwd) > linearDepth(uv) + 0.03) hi = m;
        else lo = m;
      }
      float qd = dot(P + R * hi - camPos, fwd);
      // Passing behind something nearer the camera is not a hit.
      if (qd - linearDepth(uv) > 0.25 + qd * 0.03) continue;
      // Honed stone and moving water, not glass: the image is blurred over a few pixels.
      vec3 seen = vec3(0.0);
      for (int x = -1; x <= 1; x++)
        for (int y = -1; y <= 1; y++)
          seen += texture2D(tColor, uv + vec2(float(x), float(y)) * 3.0 / size).rgb / 9.0;
      vec2 rim = smoothstep(vec2(0.0), vec2(0.08), min(uv, 1.0 - uv));
      return mix(open, seen, rim.x * rim.y);
    }
    return open;
  }

  /** The colour of the haze along a view direction: dusty lilac toward the sun, blue-violet away. */
  vec3 haze(vec3 dir) {
    return mix(hazeCool, hazeWarm, sunward(dir));
  }

  /** Rain and lightning, over whatever is there. */
  vec3 weathered(vec3 c, vec2 px, float lit) {
    if (uStorm.x > 0.2) c = mix(c, ${colour("#c4d92e")}, rain(px) * 0.42);
    return mix(c, ${colour("#f6ff9e")}, uStorm.z * lit);
  }

  void main() {
    vec2 px = vUv * size;
    vec2 t = 1.0 / size;
    float dither = bayer4(px);
    bool wild = uStorm.x + uStorm.w + uGlitch.x + uGlitch.y + uShadow.z > 0.0;
    vec2 at = uGlitch.x > 0.0 ? tear(vUv, px, uGlitch.x) : vUv;
    vec3 light = bloom(at, t) * (1.0 + dither * 0.5);
    float raw = texture2D(tDepth, at).x;
    vec3 ray = viewRay(at);
    if (raw >= 0.99999) {
      vec3 s = sky(ray);
      if (wild) s = stormSky(ray, mix(s, sick(s) * 0.7, uStorm.w));
      vec3 c = toSrgb(toLinear(s) + light);
      if (wild) c = weathered(c, px, 0.3);
      gl_FragColor = vec4(snap(c + dither * 0.06), 1.0);
      return;
    }
    vec4 here = texture2D(tColor, at);
    float d = linearDepth(at);
    // Atmospheric perspective, in three steps with soft edges between them: near things
    // untouched, the middle distance a little muted, the far city soft and hazy. Lights
    // shine through the haze more than walls do.
    float air = max(d - hazeFrom, 0.0);
    float mid = smoothstep(MID * 0.7, FAR, air);
    float far = smoothstep(FAR, FAR * 2.6, air);
    float fade = (0.16 * mid + 0.36 * far) * (here.a > 0.05 ? 0.5 : 1.0);
    float grey = 0.18 * mid + 0.3 * far;
    vec3 tint = toLinear(haze(ray));
    float edge = 0.0;
    edge = max(edge, linearDepth(at + vec2(t.x, 0.0)) - d);
    edge = max(edge, linearDepth(at - vec2(t.x, 0.0)) - d);
    edge = max(edge, linearDepth(at + vec2(0.0, t.y)) - d);
    edge = max(edge, linearDepth(at - vec2(0.0, t.y)) - d);
    // Outline the nearer side of a jump bigger than 6% of the distance. Lights are never
    // outlined (a lamp one pixel wide would vanish), and nor is the far skyline, which
    // should melt into the haze.
    vec3 c = here.rgb;
    // Stone and water mark themselves with a tiny alpha (MIRROR in motion.ts). Paving is
    // honed stone: a faint, soft reflection that never hides its own colour. Water is the
    // real mirror, broken by its ripples. Roads carry no mark and reflect nothing.
    float a8 = here.a * 255.0;
    bool stone = a8 > 0.5 && a8 < 7.5;
    if (a8 > 0.5 && a8 < 10.5 && d < 90.0) {
      bool water = a8 > 7.5;
      vec3 P = cameraWorld[3].xyz + ray * d / dot(ray, -normalize(cameraWorld[2].xyz));
      float fres = pow(1.0 - clamp(-ray.y, 0.0, 1.0), 5.0);
      vec3 R = vec3(ray.x, abs(ray.y), ray.z);
      if (water) R.xz += 0.02 * vec2(sin(P.z * 2.6 + uTime * 1.3), sin(P.x * 2.1 - uTime * 1.1));
      float k = water ? 0.35 + 0.5 * fres : (0.03 + 0.08 * fres) * a8 / ${String(MIRROR.stone)}.0;
      k *= 1.0 - smoothstep(50.0, 90.0, d);
      vec3 seen = reflection(P, normalize(R));
      if (!water) {
        // Stone takes the light and shade of what it mirrors and only a hint of its colour.
        const vec3 luma = vec3(0.3, 0.59, 0.11);
        seen = mix(c * dot(seen, luma) / max(dot(c, luma), 0.01), seen, 0.15);
      } else {
        // The whole sunset lies in the water, over whatever else it shows.
        seen = mix(seen, toLinear(skyBand(0.3 + 0.3 * R.y)), 0.4);
      }
      c = mix(c, seen, k);
    }
    bool own = abs(a8 - ${String(OWN_COLOURS)}.0) < 0.5;
    if (wild) {
      vec3 P = cameraWorld[3].xyz + ray * d / dot(ray, -normalize(cameraWorld[2].xyz));
      if (!own) c = slip(fallen(c, P), P, normalize(cross(dFdx(P), dFdy(P))), d);
    }
    if (edge > d * 0.06 && here.a < 0.05 && d < FAR_OUTLINE) c = toLinear(outline);
    float l = dot(c, vec3(0.3, 0.59, 0.11));
    c = mix(c, vec3(l), grey);
    c = mix(c, tint, fade);
    vec3 seen = toSrgb(c + light);
    if (wild) {
      // Neon keeps its colour in any light, and so does she.
      float neon = smoothstep(0.55, 0.75, max(max(seen.r, seen.g), seen.b) - min(min(seen.r, seen.g), seen.b));
      seen = mix(seen, sick(seen), max(uStorm.x * 0.88, uStorm.w * 0.8) * (own ? 0.0 : 1.0 - neon));
      seen = weathered(seen, px, own ? 0.1 : 0.3);
    }
    gl_FragColor = vec4(snap(seen + (stone ? 0.0 : dither * 0.03 * mid)), 1.0);
  }
`;

/** The sun's direction: low over the far city, between the tower and the hall. */
const SUN = new Vector3(-0.2, 0.3, -0.97).normalize();

/**
 * The pass. A hall sets the sun low enough to shine in through its stage window, and keeps
 * the haze outside the room.
 */
export function PixelPass({
  sun = SUN,
  hazeFrom = 0,
  dusk = 0,
}: {
  sun?: Vector3;
  hazeFrom?: number;
  dusk?: number;
}) {
  const { gl, scene, camera, size } = useThree();
  const buffer = gl.getDrawingBufferSize(new Vector2());

  const target = useMemo(() => {
    const t = new WebGLRenderTarget(1, 1, { minFilter: NearestFilter, magFilter: NearestFilter });
    t.depthTexture = new DepthTexture(1, 1, FloatType);
    return t;
  }, []);

  const quad = useMemo(() => {
    // Kept typed here, so updates below need no lookups by name.
    const uniforms = {
      size: { value: new Vector2(1, 1) },
      near: { value: 1 },
      far: { value: 1000 },
      invProjection: { value: new Matrix4() },
      cameraWorld: { value: new Matrix4() },
      viewProjection: { value: new Matrix4() },
      pixelsPerRadian: { value: 300 },
      uStorm: { value: new Vector4() },
      uGlitch: { value: new Vector4() },
      uHall: { value: new Vector4(0, 0, 1, 1) },
      uShadow: { value: new Vector3() },
    };
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        ...uniforms,
        tColor: { value: target.texture },
        tDepth: { value: target.depthTexture },
        sun: { value: sun },
        hazeFrom: { value: hazeFrom },
        dusk: { value: dusk },
        uTime: clock,
        uCentre: { value: new Vector2(MEMORIAL.x, MEMORIAL.z) },
      },
    });
    const s = new Scene();
    s.add(new Mesh(new PlaneGeometry(2, 2), material));
    return { scene: s, camera: new OrthographicCamera(-1, 1, 1, -1, 0, 1), material, uniforms };
  }, [target, sun, hazeFrom, dusk]);

  useEffect(() => {
    target.setSize(buffer.x, buffer.y);
    quad.uniforms.size.value.set(buffer.x, buffer.y);
  }, [target, quad, buffer.x, buffer.y, size.width, size.height]);

  useEffect(
    () => () => {
      target.dispose();
      quad.material.dispose();
    },
    [target, quad],
  );

  // Priority 1 takes over rendering from the default loop.
  useFrame(() => {
    if (camera instanceof PerspectiveCamera) {
      quad.uniforms.near.value = camera.near;
      quad.uniforms.far.value = camera.far;
      quad.uniforms.pixelsPerRadian.value = buffer.y / ((camera.fov * Math.PI) / 180);
    }
    quad.uniforms.invProjection.value.copy(camera.projectionMatrixInverse);
    quad.uniforms.cameraWorld.value.copy(camera.matrixWorld);
    quad.uniforms.viewProjection.value.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    const { storm: w, p } = drama;
    quad.uniforms.uStorm.value.set(w.storm, w.vortex, w.flash, w.flicker);
    quad.uniforms.uGlitch.value.set(w.glitch, w.hall, w.shock.r, w.shock.force);
    quad.uniforms.uShadow.value.set(w.shadow.x, w.shadow.z, w.shadow.dark);
    if (p) quad.uniforms.uHall.value.set(p.lot.x, p.lot.z, VENUE.w * 0.72, 14);
    gl.setRenderTarget(target);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    gl.render(quad.scene, quad.camera);
  }, 1);

  return null;
}
