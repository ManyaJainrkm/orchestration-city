/**
 * Reads the small subset of SFZ the string samples use (DECISIONS D7): one region per
 * sample, with its key range, velocity range, root key, volume and round-robin position.
 */

export interface Region {
  sample: string;
  lokey: number;
  hikey: number;
  keycenter: number;
  lovel: number;
  hivel: number;
  /** Region volume in decibels. */
  volumeDb: number;
  /** Round-robin position, 1-based; 0 when the region always plays. */
  seq: number;
  /** How sharp the recording itself is, in cents (scripts/tune-sounds.ts); the player undoes it. */
  cents?: number;
}

/** One instrument's recordings. */
export interface Samples {
  /** Folder of the samples, "/"-separated, relative to the library root. */
  folder: string;
  /** Seconds the note takes to fade after it ends. */
  release: number;
  /** Round-robin length; 1 when there is none. */
  seqLength: number;
  regions: Region[];
}

export function parseSfz(text: string): Samples {
  const instrument: Samples = { folder: "", release: 0.5, seqLength: 1, regions: [] };
  let seq = 0;
  let region: Region | null = null;
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\/\/.*$/, "").trim());
  for (const line of lines) {
    if (line === "<region>") {
      region = {
        sample: "",
        lokey: 0,
        hikey: 127,
        keycenter: 60,
        lovel: 0,
        hivel: 127,
        volumeDb: 0,
        seq,
      };
      instrument.regions.push(region);
      continue;
    }
    if (line.startsWith("<group>")) region = null;
    const m = /^([a-z_]+)=(.+)$/.exec(line);
    if (m === null) continue;
    const key = m[1] ?? "";
    const value = (m[2] ?? "").trim();
    const num = Number(value);
    if (key === "default_path") instrument.folder = value.replaceAll("\\", "/").replace(/\/$/, "");
    else if (key === "ampeg_release") instrument.release = num;
    else if (key === "seq_length") instrument.seqLength = num;
    else if (key === "seq_position") seq = num;
    else if (region !== null) {
      if (key === "sample") region.sample = value;
      else if (key === "lokey") region.lokey = num;
      else if (key === "hikey") region.hikey = num;
      else if (key === "pitch_keycenter") region.keycenter = num;
      else if (key === "lovel") region.lovel = num;
      else if (key === "hivel") region.hivel = num;
      else if (key === "volume") region.volumeDb = num;
    }
  }
  return instrument;
}
