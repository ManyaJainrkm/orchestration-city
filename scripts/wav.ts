/** Reads and writes WAV files, for the offline renderer and the sound encoder. */
import { readFileSync, writeFileSync } from "node:fs";

export const RATE = 44100;

export interface Stereo {
  left: Float32Array;
  right: Float32Array;
}

export function peak(s: Stereo): number {
  let p = 0;
  for (const ch of [s.left, s.right]) for (const v of ch) p = Math.max(p, Math.abs(v));
  return p || 1;
}

/** Reads 16- or 24-bit PCM WAV (mono or stereo, 44.1 kHz) into floats. */
export function readWav(path: string): Stereo {
  const b = readFileSync(path);
  if (b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WAVE")
    throw new Error(`not WAV: ${path}`);
  let channels = 0;
  let bits = 0;
  let rate = 0;
  for (let off = 12; off + 8 <= b.length;) {
    const id = b.toString("ascii", off, off + 4);
    const size = b.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === "fmt ") {
      channels = b.readUInt16LE(body + 2);
      rate = b.readUInt32LE(body + 4);
      bits = b.readUInt16LE(body + 14);
    } else if (id === "data") {
      if (rate !== RATE || (bits !== 16 && bits !== 24) || channels < 1 || channels > 2) {
        throw new Error(
          `unsupported WAV format in ${path}: ${String(channels)} ch, ${String(bits)} bit, ${String(rate)} Hz`,
        );
      }
      const step = (bits / 8) * channels;
      const frames = Math.floor(Math.min(size, b.length - body) / step);
      const left = new Float32Array(frames);
      const right = new Float32Array(frames);
      const read = (o: number) =>
        bits === 16 ? b.readInt16LE(o) / 32768 : b.readIntLE(o, 3) / 8388608;
      for (let f = 0; f < frames; f++) {
        const o = body + f * step;
        left[f] = read(o);
        right[f] = channels === 2 ? read(o + bits / 8) : (left[f] ?? 0);
      }
      return { left, right };
    }
    off = body + size + (size % 2);
  }
  throw new Error(`no data chunk in ${path}`);
}

/** Writes 16-bit stereo PCM at 44.1 kHz. */
export function writeWav(path: string, s: Stereo, gain: number): void {
  const frames = s.left.length;
  const b = Buffer.alloc(44 + frames * 4);
  b.write("RIFF", 0, "ascii");
  b.writeUInt32LE(36 + frames * 4, 4);
  b.write("WAVEfmt ", 8, "ascii");
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36, "ascii");
  b.writeUInt32LE(frames * 4, 40);
  const int = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v * gain * 32767)));
  for (let f = 0; f < frames; f++) {
    b.writeInt16LE(int(s.left[f] ?? 0), 44 + f * 4);
    b.writeInt16LE(int(s.right[f] ?? 0), 46 + f * 4);
  }
  writeFileSync(path, b);
}
