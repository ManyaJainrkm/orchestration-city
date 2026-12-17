/**
 * The pixel-art pass (PLAN 4.10, steps 2 to 4). The scene renders into a target the size of
 * the canvas's drawing buffer, which CityView keeps at a low internal resolution and the
 * browser upscales by a whole number with nearest-neighbour sampling. One full-screen
 * shader then:
 *   - paints the sky where nothing was drawn: a sunset gradient with ordered dithering,
 *     the only dithered surface;
 *   - draws a one-pixel outline where depth jumps;
 *   - snaps every pixel to the fixed palette.
 * Bloom is not here yet; lamps and windows glow through emissive palette colours.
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
  Vector3,
  WebGLRenderTarget,
} from "three";
import { hexToRgb, PALETTE, PALETTE_RGB } from "./palette.ts";

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  #define N ${String(PALETTE_RGB.length)}
  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform vec2 size;
  uniform float near;
  uniform float far;
  uniform vec3 palette[N];
  uniform vec3 skyTop;
  uniform vec3 skyMid;
  uniform vec3 skyLow;
  uniform vec3 outline;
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

  // The scene renders in linear colour; the palette and the screen are sRGB.
  vec3 toSrgb(vec3 c) {
    c = clamp(c, 0.0, 1.0);
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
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

  void main() {
    vec2 px = vUv * size;
    float raw = texture2D(tDepth, vUv).x;
    if (raw >= 0.99999) {
      // Sky: low sun glow near the horizon, purple overhead.
      float h = vUv.y;
      vec3 sky = h < 0.55 ? mix(skyLow, skyMid, smoothstep(0.25, 0.55, h))
                          : mix(skyMid, skyTop, smoothstep(0.55, 1.0, h));
      gl_FragColor = vec4(snap(sky + bayer4(px) * 0.12), 1.0);
      return;
    }
    vec2 t = 1.0 / size;
    float d = linearDepth(vUv);
    float edge = 0.0;
    edge = max(edge, linearDepth(vUv + vec2(t.x, 0.0)) - d);
    edge = max(edge, linearDepth(vUv - vec2(t.x, 0.0)) - d);
    edge = max(edge, linearDepth(vUv + vec2(0.0, t.y)) - d);
    edge = max(edge, linearDepth(vUv - vec2(0.0, t.y)) - d);
    // Outline the nearer side of a jump bigger than 6% of the distance.
    if (edge > d * 0.06) { gl_FragColor = vec4(outline, 1.0); return; }
    gl_FragColor = vec4(snap(toSrgb(texture2D(tColor, vUv).rgb)), 1.0);
  }
`;

/** Raw sRGB, untouched by colour management: the shader works in sRGB. */
const rgb = (hex: string) => new Vector3(...hexToRgb(hex));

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
        palette: { value: PALETTE_RGB.map(([r, g, b]) => new Vector3(r, g, b)) },
        skyTop: { value: rgb(PALETTE.purple) },
        skyMid: { value: rgb(PALETTE.pink) },
        skyLow: { value: rgb(PALETTE.peach) },
        outline: { value: rgb(PALETTE.night) },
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
