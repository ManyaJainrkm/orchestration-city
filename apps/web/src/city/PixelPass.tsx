/**
 * The pixel-art pass (PLAN 4.10, steps 2 to 4; docs/plaza-design.md). The scene renders into
 * a target the size of the canvas's drawing buffer, which CityView keeps at a low internal
 * resolution and the browser upscales by a whole number with nearest-neighbour sampling.
 * One full-screen shader then:
 *   - paints the sky where nothing was drawn: a sunset in bands from honey gold at the
 *     horizon through apricot, peach, coral, dusty rose and violet to plum overhead; a low
 *     sun with a golden core, a peach ring and a coral halo; and layers of flat-bottomed
 *     clouds lit from below, drifting at different speeds. All fixed to the world, so they
 *     stay put as the camera turns;
 *   - hazes the city by distance, so it is revealed as the visitor walks: near things in
 *     full colour, the middle distance a little muted, the far city soft, warm toward the
 *     sun and violet away from it;
 *   - adds bloom: light from glowing pixels (windows, lamps, gold) spread a few pixels
 *     around them, dithered so the halo falls off in steps;
 *   - draws a one-pixel outline where depth jumps;
 *   - snaps every pixel to the fixed palette.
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
  WebGLRenderTarget,
} from "three";
import { clock } from "./motion.ts";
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
  const vec3 honey = ${colour("#f7cd83")};
  const vec3 apricot = ${colour("#f5b669")};
  const vec3 peach = ${colour("#f79a7a")};
  const vec3 coral = ${colour("#ee828a")};
  const vec3 dustyRose = ${colour("#c4729a")};
  const vec3 lavender = ${colour("#916e7d")};
  const vec3 violet = ${colour("#7e5b70")};
  const vec3 plum = ${colour("#5e2c56")};
  const vec3 sunCore = ${colour("#fff1b8")};
  const vec3 sunDisc = ${colour("#ffe08a")};
  const vec3 sunRing = ${colour("#f7cd83")};
  const vec3 cloudRim = ${colour("#fce3ba")};
  const vec3 cloudGold = ${colour("#f5b669")};
  const vec3 cloudPeach = ${colour("#f79a7a")};
  const vec3 cloudRose = ${colour("#c4729a")};
  const vec3 cloudShade = ${colour("#ac5a6e")};
  const vec3 cloudHigh = ${colour("#dbc2c5")};
  const vec3 hazeWarm = ${colour("#e3a775")};
  const vec3 hazeCool = ${colour("#a58c98")};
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
  uniform mat4 invProjection;
  uniform mat4 cameraWorld;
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

  vec3 snap(vec3 c) {
    vec3 best = palette[0];
    float bestD = 1e9;
    for (int i = 0; i < N; i++) {
      vec3 d = c - palette[i];
      float dist = 0.3 * d.r * d.r + 0.59 * d.g * d.g + 0.11 * d.b * d.b;
      if (dist < bestD) { bestD = dist; best = palette[i]; }
    }
    return best;
  }

  /** Light from glowing pixels nearby, in linear colour. */
  vec3 bloom(vec2 t) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < TAPS; i++) {
      vec4 s = texture2D(tColor, vUv + taps[i].xy * t);
      sum += s.rgb * s.a * taps[i].z;
    }
    return sum * BLOOM;
  }

  /** The direction in the world this pixel looks along. */
  vec3 viewRay() {
    vec4 v = invProjection * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    return normalize((cameraWorld * vec4(v.xyz / v.w, 0.0)).xyz);
  }

  /** How close a direction is to the sun's, along the horizon: 1 toward it, 0 away. */
  float sunward(vec3 dir) {
    vec2 a = normalize(dir.xz + vec2(1e-5));
    vec2 b = normalize(sun.xz);
    return pow(max(dot(a, b), 0.0), 3.0);
  }

  /**
   * One layer of clouds, in screen pixels: long flat-bottomed shapes with lumpy tops,
   * broken into separate clouds. Returns how far up the cloud this pixel is, from 0 at its
   * lit underside to 1 at its top, or -1 outside it.
   */
  float cloudLayer(vec2 p, float base, float thick, float seed) {
    float lumps = 0.55 * noise(vec2(p.x / 22.0, seed)) + 0.3 * noise(vec2(p.x / 9.0, seed + 3.0))
      + 0.15 * noise(vec2(p.x / 4.0, seed + 7.0));
    float body = smoothstep(0.35, 0.55, noise(vec2(p.x / 110.0, seed + 11.0)));
    float top = thick * body * (0.35 + 0.9 * lumps);
    float under = 2.0 + 2.0 * noise(vec2(p.x / 30.0, seed + 5.0));
    float y = p.y - base;
    if (body < 0.05 || y < -under || y > top) return -1.0;
    return clamp((y + under) / (top + under), 0.0, 1.0);
  }

  /** The sunset sky along a view direction, in sRGB, before dithering. */
  vec3 sky(vec3 dir) {
    float h = asin(clamp(dir.y, -1.0, 1.0));
    float az = atan(dir.x, -dir.z);
    float toSun = sunward(dir);
    // Bands from the horizon up, warmest under the sun.
    vec3 low = mix(apricot, honey, toSun);
    vec3 c = mix(low, peach, smoothstep(0.02, 0.09, h - toSun * 0.03));
    c = mix(c, coral, smoothstep(0.08, 0.16, h - toSun * 0.04));
    c = mix(c, dustyRose, smoothstep(0.16, 0.27, h));
    c = mix(c, lavender, smoothstep(0.27, 0.4, h));
    c = mix(c, violet, smoothstep(0.38, 0.55, h));
    c = mix(c, plum, smoothstep(0.6, 0.95, h));
    float unit = size.y / 270.0;
    // The sun: a coral halo, an apricot glow, a ring and a golden disc with a pale core.
    float r = acos(clamp(dot(dir, sun), -1.0, 1.0)) * pixelsPerRadian / unit;
    c = mix(c, coral, exp(-r / 60.0) * 0.45);
    c = mix(c, apricot, exp(-r / 26.0) * 0.7);
    c = mix(c, sunRing, step(r, 12.0) * 0.85);
    c = mix(c, sunDisc, step(r, 9.0));
    c = mix(c, sunCore, step(r, 5.5));
    // Clouds in layers, the lower ones nearer and faster, lit gold and peach from below,
    // rose in their bodies; the highest a thin pale wisp. They pass in front of the sun.
    vec2 p = vec2(az, h) * pixelsPerRadian / unit;
    float glow = exp(-r / 70.0);
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      float base = 34.0 + fi * 20.0 + fi * fi * 4.0;
      vec2 q = vec2(p.x + uTime * (1.4 - fi * 0.3) + fi * 97.0, p.y);
      float k = cloudLayer(q, base, i == 3 ? 5.0 : 13.0 - fi * 2.0, fi * 17.0);
      if (k < 0.0) continue;
      vec3 rim = mix(mix(cloudGold, cloudRim, glow), cloudPeach, fi / 3.0);
      vec3 bodyC = i == 3 ? cloudHigh : mix(cloudRose, cloudPeach, toSun * 0.6);
      vec3 topC = i == 3 ? cloudHigh : mix(cloudShade, cloudRose, toSun * 0.5);
      vec3 cc = k < 0.2 ? rim : k < 0.62 ? bodyC : topC;
      c = i == 3 ? mix(c, cc, 0.6) : cc;
    }
    return c;
  }

  /** The colour of the haze along a view direction: warm toward the sun, violet away. */
  vec3 haze(vec3 dir) {
    return mix(hazeCool, hazeWarm, sunward(dir));
  }

  void main() {
    vec2 px = vUv * size;
    vec2 t = 1.0 / size;
    float dither = bayer4(px);
    vec3 light = bloom(t) * (1.0 + dither * 0.5);
    float raw = texture2D(tDepth, vUv).x;
    vec3 ray = viewRay();
    if (raw >= 0.99999) {
      vec3 c = toSrgb(toLinear(sky(ray)) + light);
      gl_FragColor = vec4(snap(c + dither * 0.06), 1.0);
      return;
    }
    vec4 here = texture2D(tColor, vUv);
    float d = linearDepth(vUv);
    // Atmospheric perspective, in three steps with soft edges between them: near things
    // untouched, the middle distance a little muted, the far city soft and hazy. Lights
    // shine through the haze more than walls do.
    float mid = smoothstep(MID * 0.7, FAR, d);
    float far = smoothstep(FAR, FAR * 2.6, d);
    float fade = (0.16 * mid + 0.5 * far) * (here.a > 0.05 ? 0.5 : 1.0);
    float grey = 0.18 * mid + 0.3 * far;
    vec3 tint = toLinear(haze(ray));
    float edge = 0.0;
    edge = max(edge, linearDepth(vUv + vec2(t.x, 0.0)) - d);
    edge = max(edge, linearDepth(vUv - vec2(t.x, 0.0)) - d);
    edge = max(edge, linearDepth(vUv + vec2(0.0, t.y)) - d);
    edge = max(edge, linearDepth(vUv - vec2(0.0, t.y)) - d);
    // Outline the nearer side of a jump bigger than 6% of the distance. Lights are never
    // outlined (a lamp one pixel wide would vanish), and nor is the far skyline, which
    // should melt into the haze.
    vec3 c = here.rgb;
    if (edge > d * 0.06 && here.a < 0.05 && d < FAR_OUTLINE) c = toLinear(outline);
    float l = dot(c, vec3(0.3, 0.59, 0.11));
    c = mix(c, vec3(l), grey);
    c = mix(c, tint, fade);
    gl_FragColor = vec4(snap(toSrgb(c + light) + dither * 0.03 * mid), 1.0);
  }
`;

/** The sun's direction: low over the far city, between the tower and the hall. */
const SUN = new Vector3(-0.2, 0.16, -0.97).normalize();

export function PixelPass() {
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
      pixelsPerRadian: { value: 300 },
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
        sun: { value: SUN },
        uTime: clock,
      },
    });
    const s = new Scene();
    s.add(new Mesh(new PlaneGeometry(2, 2), material));
    return { scene: s, camera: new OrthographicCamera(-1, 1, 1, -1, 0, 1), material, uniforms };
  }, [target]);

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
    gl.setRenderTarget(target);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    gl.render(quad.scene, quad.camera);
  }, 1);

  return null;
}
