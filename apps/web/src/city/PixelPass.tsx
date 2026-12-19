/**
 * The pixel-art pass (PLAN 4.10, steps 2 to 4; docs/plaza-design.md). The scene renders into
 * a target the size of the canvas's drawing buffer, which CityView keeps at a low internal
 * resolution and the browser upscales by a whole number with nearest-neighbour sampling.
 * One full-screen shader then:
 *   - paints the sky where nothing was drawn: a sunset gradient, bands of small clouds and
 *     a low sun, with ordered dithering;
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
  Mesh,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
} from "three";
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
  const vec3 skyLow = ${colour(PALETTE.dusk)};
  const vec3 skyMid = ${colour(PALETTE.rose)};
  const vec3 skyTop = ${colour(PALETTE.mauve)};
  const vec3 skyCorner = ${colour(PALETTE.violet)};
  const vec3 sunGlow = ${colour(PALETTE.horizon)};
  const vec3 sunDisc = ${colour(PALETTE.sun)};
  const vec3 sunCore = ${colour(PALETTE.white)};
  const vec3 cloudLow = ${colour(PALETTE.sand)};
  const vec3 cloudHigh = ${colour(PALETTE.blossom)};
  const float BLOOM = 1.6;
  const float FAR_OUTLINE = 200.0;

  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform vec2 size;
  uniform float near;
  uniform float far;
  /** Where the sun sits on screen, 0 to 1 across and up. */
  uniform vec2 sun;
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

  /** The sunset sky, in sRGB, before dithering. Tuned for the plaza camera's top band. */
  vec3 sky(vec2 px) {
    float h = vUv.y;
    vec3 c = mix(skyLow, skyMid, smoothstep(0.84, 0.93, h));
    c = mix(c, skyTop, smoothstep(0.92, 1.0, h));
    // The far corners darken toward violet.
    c = mix(c, skyCorner, smoothstep(0.35, 0.6, abs(vUv.x - 0.5)) * smoothstep(0.9, 1.0, h) * 0.8);
    // Bands of small clouds: long thin streaks, gold low down and pink higher up.
    float n = 0.65 * noise(vec2(px.x / 26.0, px.y / 3.0)) + 0.35 * noise(vec2(px.x / 9.0 + 7.0, px.y / 1.5));
    float band = 0.5 + 0.5 * sin(px.y * 0.55);
    float cloud = smoothstep(0.58, 0.78, n * (0.75 + 0.35 * band));
    c = mix(c, mix(cloudLow, cloudHigh, smoothstep(0.86, 0.98, h)), cloud * 0.75);
    // The low sun: a wide warm glow, a disc and a white core.
    float r = length(px - sun * size);
    float unit = size.y / 270.0;
    c = mix(c, sunGlow, exp(-r / (34.0 * unit)) * 0.85);
    c = mix(c, sunDisc, step(r, 7.0 * unit));
    c = mix(c, sunCore, step(r, 4.0 * unit));
    return c;
  }

  void main() {
    vec2 px = vUv * size;
    vec2 t = 1.0 / size;
    float dither = bayer4(px);
    vec3 light = bloom(t) * (1.0 + dither * 0.9);
    float raw = texture2D(tDepth, vUv).x;
    if (raw >= 0.99999) {
      vec3 c = toSrgb(toLinear(sky(px)) + light);
      gl_FragColor = vec4(snap(c + dither * 0.1), 1.0);
      return;
    }
    vec4 here = texture2D(tColor, vUv);
    float d = linearDepth(vUv);
    float edge = 0.0;
    edge = max(edge, linearDepth(vUv + vec2(t.x, 0.0)) - d);
    edge = max(edge, linearDepth(vUv - vec2(t.x, 0.0)) - d);
    edge = max(edge, linearDepth(vUv + vec2(0.0, t.y)) - d);
    edge = max(edge, linearDepth(vUv - vec2(0.0, t.y)) - d);
    // Outline the nearer side of a jump bigger than 6% of the distance. Lights are never
    // outlined (a lamp one pixel wide would vanish), and nor is the far skyline, which
    // should melt into the haze.
    if (edge > d * 0.06 && here.a < 0.05 && d < FAR_OUTLINE) {
      gl_FragColor = vec4(snap(toSrgb(toLinear(outline) + light)), 1.0);
      return;
    }
    gl_FragColor = vec4(snap(toSrgb(here.rgb + light)), 1.0);
  }
`;

/** Where the sun sits on the plaza's screen: low, between the skyline's roofs. */
const SUN = new Vector2(0.42, 0.885);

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
    if ("near" in camera && "far" in camera) {
      quad.uniforms.near.value = camera.near;
      quad.uniforms.far.value = camera.far;
    }
    gl.setRenderTarget(target);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    gl.render(quad.scene, quad.camera);
  }, 1);

  return null;
}
