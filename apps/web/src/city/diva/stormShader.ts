/**
 * The glitching city, as the pixel pass draws it (PixelPass.tsx; docs/la-diva.md): against the
 * natural pink and gold of the evening, a sick green and yellow light; clouds winding into a
 * spiral over the failing hall; rain; lightning, never twice within four seconds; neon steps
 * where the walls have slipped; whole strips of the picture out of place. Everything is worked
 * out from places in the world, so it stays put as the visitor walks round it, and all of it
 * hangs on amounts from storm.ts: at zero, the picture is exactly the calm city's.
 */
import { hexToRgb } from "../palette.ts";

/** What the storm adds to the city's palette: greens and yellows, and three neons. */
export const ACID = [
  "#10180f", "#1c2a1a", "#2b3f1f", "#3f5a22", "#587a24", "#7a9a24", "#9fbb28", "#c4d92e",
  "#e2f04a", "#f6ff9e", "#3a3a12", "#6a6618", "#a39a1e", "#241a3a", "#3a2560",
  "#ff3fc8", "#3fe8ff", "#ff4a3d",
] as const; // prettier-ignore

const vec3 = (hex: string) =>
  `vec3(${hexToRgb(hex)
    .map((v) => v.toFixed(4))
    .join(", ")})`;

/** Uniforms and functions; needs hash, noise and the pass's own uniforms before it. */
export const STORM_FUNCTIONS = /* glsl */ `
  #define ACIDS ${String(ACID.length)}
  const vec3 acid[ACIDS] = vec3[ACIDS](${ACID.map(vec3).join(", ")});
  const vec3 neonPink = ${vec3("#ff3fc8")};
  const vec3 neonCyan = ${vec3("#3fe8ff")};
  const vec3 neonRed = ${vec3("#ff4a3d")};
  const vec3 neonLime = ${vec3("#e2f04a")};
  /** Storm light, spiral, lightning, and the sunset failing. */
  uniform vec4 uStorm;
  /** Glitches everywhere, at the hall, and the ring from the memorial: how far, how strong. */
  uniform vec4 uGlitch;
  /** The failing hall: x, z, half its size, its height. */
  uniform vec4 uHall;
  /** Something large passing over: x, z, how dark. */
  uniform vec3 uShadow;
  uniform vec2 uCentre;

  /** A colour in the storm's light: by how bright it was, from black green to pale yellow. */
  vec3 sick(vec3 c) {
    float l = dot(c, vec3(0.3, 0.59, 0.11)) * 0.86;
    vec3 g = mix(${vec3("#10180f")}, ${vec3("#2b3f1f")}, smoothstep(0.0, 0.2, l));
    g = mix(g, ${vec3("#587a24")}, smoothstep(0.18, 0.42, l));
    g = mix(g, ${vec3("#9fbb28")}, smoothstep(0.4, 0.62, l));
    g = mix(g, ${vec3("#e2f04a")}, smoothstep(0.62, 0.84, l));
    // A little of its own colour is left, so roses are not leaves.
    return mix(g, c * 0.8, 0.24);
  }

  /** Strips and blocks of the picture that have slipped sideways, a few times a second. */
  vec2 tear(vec2 uv, vec2 px, float amount) {
    float tick = floor(uTime * 3.0);
    float strip = floor(px.y / 7.0);
    float luck = hash(vec2(strip, tick));
    if (luck < amount * 0.09) uv.x += (hash(vec2(tick, strip)) - 0.5) * 0.12 * amount;
    vec2 block = floor(px / vec2(26.0, 13.0));
    if (hash(block + tick * 1.7) < amount * 0.035)
      uv += (vec2(hash(block + 3.1), hash(block + 7.7)) - 0.5) * 0.16 * amount;
    return clamp(uv, 0.001, 0.999);
  }

  /** The storm's sky: yellow at the skyline, moss above, winding round over the hall. */
  vec3 stormSky(vec3 dir, vec3 calm) {
    float h = asin(clamp(dir.y, -1.0, 1.0));
    float az = atan(dir.x, -dir.z);
    // High over the hall, but never so high that it is out of the picture from the doors.
    vec2 way = uHall.xy - cameraWorld[3].xz;
    float off = max(length(way), 1.0);
    float high = min(atan(105.0, off), 0.6);
    vec3 eye = normalize(vec3(way.x / off * cos(high), sin(high), way.y / off * cos(high)));
    vec3 right = normalize(vec3(eye.z, 0.0, -eye.x));
    vec3 up = cross(eye, right);
    float front = dot(dir, eye);
    vec2 v = vec2(dot(dir, right), dot(dir, up) * 1.45) / max(front, 0.08);
    float rad = length(v) + (front < 0.08 ? 9.0 : 0.0);
    float ang = atan(v.y, v.x);
    float spin = log(rad + 0.03) * 4.4 - uTime * 0.7;

    vec3 c = mix(${vec3("#e2f04a")}, ${vec3("#c4d92e")}, smoothstep(0.0, 0.09, h));
    c = mix(c, ${vec3("#7a9a24")}, smoothstep(0.07, 0.24, h));
    c = mix(c, ${vec3("#3f5a22")}, smoothstep(0.22, 0.45, h));
    c = mix(c, ${vec3("#1c2a1a")}, smoothstep(0.42, 0.85, h));
    // Rolls of cloud, dark above and lit from the city below, drawn round toward the spiral.
    float pull = uStorm.y * exp(-rad * 1.1);
    vec2 q = vec2(az * 2.6 + pull * sin(spin) * 0.5, h * 6.0 - pull * cos(spin) * 0.5);
    float n = noise(q * 1.7 + vec2(uTime * 0.05, 0.0)) * 0.62 + noise(q * 4.6 - vec2(uTime * 0.08, 3.0)) * 0.38;
    float below = noise(q * 1.7 + vec2(uTime * 0.05, -0.28)) * 0.62 + noise(q * 4.6 - vec2(uTime * 0.08, 3.28)) * 0.38;
    float cloud = smoothstep(0.46, 0.5, n) * smoothstep(0.03, 0.14, h);
    vec3 roll = n > 0.68 ? ${vec3("#10180f")} : n > 0.58 ? ${vec3("#1c2a1a")} : ${vec3("#2b3f1f")};
    if (below < 0.47) roll = h < 0.3 ? ${vec3("#c4d92e")} : ${vec3("#7a9a24")};
    c = mix(c, roll, cloud);
    // The spiral: arms of light and dark round a white eye.
    float size = 0.15 + 0.85 * uStorm.y;
    if (rad < size) {
      float arm = sin(ang * 2.0 + spin * 1.5) + 0.35 * sin(ang * 5.0 + spin * 2.2 + 1.0);
      arm += (noise(vec2(ang * 3.0 + spin, rad * 9.0)) - 0.5) * 0.9;
      vec3 s = arm > 0.75 ? ${vec3("#f6ff9e")} : arm > 0.35 ? ${vec3("#c4d92e")} : arm > -0.05
        ? ${vec3("#7a9a24")} : arm > -0.5 ? ${vec3("#3a2560")} : ${vec3("#241a3a")};
      if (arm < -0.95) s = neonPink * 0.8;
      float core = rad / size;
      if (core < 0.13) s = vec3(1.0);
      else if (core < 0.2) s = ${vec3("#f6ff9e")};
      float hold = 1.0 - smoothstep(0.62, 1.0, core + (noise(vec2(ang * 4.0, 2.0)) - 0.5) * 0.3);
      c = mix(c, s, step(0.5, hold) * step(0.02, uStorm.y));
    }
    // Lightning, somewhere along the skyline, once in a while.
    if (uStorm.z > 0.12) {
      float strike = floor(uTime / 2.35);
      float at = (hash(vec2(strike, 5.0)) - 0.5) * 5.0;
      float bend = (noise(vec2(h * 22.0, strike)) - 0.5) * 0.24 + (noise(vec2(h * 70.0, strike)) - 0.5) * 0.06;
      float away = abs(mod(az - at - bend + 3.14159, 6.28318) - 3.14159);
      if (away < 1.4 / pixelsPerRadian && h < 0.75) c = vec3(1.0);
      else if (away < 4.0 / pixelsPerRadian && h < 0.75) c = ${vec3("#f6ff9e")};
    }
    return mix(calm, c, smoothstep(0.05, 0.75, uStorm.x));
  }

  /** Whether a square of a wall has slipped, at this moment. */
  float slipped(vec2 id, float amount, float tick) {
    return step(1.0 - amount * 0.62, noise(id * 0.31 + vec2(tick * 7.3, tick * 3.1)));
  }

  /**
   * Neon steps: the outline of every patch of wall that has slipped, one square at a time,
   * and the wall inside it in the wrong colours. linear in, linear out.
   */
  vec3 slip(vec3 c, vec3 P, vec3 n, float d) {
    float byHall = uGlitch.y * (1.0 - smoothstep(uHall.z, uHall.z + 2.0, distance(P.xz, uHall.xy)));
    float level = step(0.7, abs(n.y));
    float amount = max(uGlitch.x * (level > 0.5 ? 0.45 : 0.8), byHall * (level > 0.5 ? 0.35 : 0.85));
    if (amount < 0.03 || d > 170.0) return c;
    vec2 at = level > 0.5 ? P.xz : vec2(abs(n.x) > abs(n.z) ? P.z : P.x, P.y);
    float cell = d > 60.0 ? 2.4 : 1.2;
    vec2 id = floor(at / cell);
    vec2 f = at / cell - id;
    float tick = floor(uTime * 1.4 + 0.5 * hash(floor(P.xz / 14.0)));
    float here = slipped(id, amount, tick);
    float line = clamp(1.5 * d / (pixelsPerRadian * cell), 0.09, 0.45);
    vec2 to = step(0.5, f) * 2.0 - 1.0;
    vec2 rim = min(f, 1.0 - f);
    bool edge = (rim.x < line && slipped(id + vec2(to.x, 0.0), amount, tick) != here)
      || (rim.y < line && slipped(id + vec2(0.0, to.y), amount, tick) != here);
    float pick = hash(floor(id / 5.0) + tick);
    if (edge) return byHall > 0.2 && pick < 0.4 ? neonRed : pick < 0.62 ? neonPink : pick < 0.86 ? neonCyan : neonLime;
    if (here > 0.5) return mix(c, c.brg * vec3(0.7, 1.15, 0.6), 0.65);
    // And single squares gone astray, small and bright.
    if (hash(id * 1.3 + tick) < amount * 0.018) return pick < 0.5 ? neonPink : neonCyan;
    return c;
  }

  /** What falls on the ground: her shadow going over, and the ring from under her heel. */
  vec3 fallen(vec3 c, vec3 P) {
    if (uShadow.z > 0.0) {
      vec2 q = P.xz - uShadow.xy;
      float body = length(q / vec2(6.5, 13.0));
      float head = length((q - vec2(0.0, -16.5)) / vec2(5.4, 5.4));
      float bun = length((q - vec2(1.6, -23.0)) / vec2(3.2, 3.0));
      float s = 1.0 - smoothstep(0.86, 1.0, min(body, min(head, bun)));
      c *= 1.0 - 0.72 * s * uShadow.z;
    }
    if (uGlitch.w > 0.0 && P.y < 9.0) {
      float off = distance(P.xz, uCentre) - uGlitch.z;
      if (off < 0.6 && off > -2.6) {
        float k = (off > -0.7 ? 1.0 : 0.45) * uGlitch.w;
        c = mix(c, off > -0.7 ? vec3(0.95, 1.0, 0.55) : neonLime * 0.7, k * step(P.y, 9.0 * uGlitch.w));
      }
    }
    return c;
  }

  /** Rain in front of everything: a share of the columns, each falling at its own speed. */
  float rain(vec2 px) {
    float unit = max(1.0, floor(size.y / 270.0));
    vec2 p = floor(px / unit);
    p.x += floor(p.y * 0.2);
    float col = floor(p.x);
    float luck = hash(vec2(col, 1.0));
    if (luck > 0.3 * uStorm.x) return 0.0;
    float gap = 70.0 + 90.0 * hash(vec2(col, 2.0));
    float y = mod(p.y + uTime * (190.0 + 120.0 * hash(vec2(col, 3.0))), gap);
    return step(y, 6.0 + 8.0 * hash(vec2(col, 4.0)));
  }
`;
