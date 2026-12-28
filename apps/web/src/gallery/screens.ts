/**
 * The pictures as textures. A film plays in a hidden video and is copied, small, onto a
 * canvas about twelve times a second: the pixel pass draws it larger than life anyway, and a
 * small copy costs a phone almost nothing. Only films someone could be looking at play.
 */
import {
  CanvasTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  RGBAFormat,
  SRGBColorSpace,
  type Texture,
} from "three";
import type { Board } from "../city/lettering.ts";
import loopList from "./loops/loops.json" with { type: "json" };
import { framed, type Loop, type Print } from "./pictures.ts";
import printList from "./prints/prints.json" with { type: "json" };
import type { Found } from "./search.ts";

export const LOOPS: Readonly<Record<string, Loop>> = loopList;
export const PRINTS: Readonly<Record<string, Print>> = printList;

const files = import.meta.glob<string>("./loops/*.{mp4,jpg}", {
  eager: true,
  query: "?url",
  import: "default",
});
const fileOf = (key: string, kind: "mp4" | "jpg") =>
  files[`./loops/${key.replace("/", "__")}.${kind}`] ?? "";
export const filmUrl = (key: string) => fileOf(key, "mp4");
export const stillUrl = (key: string) => fileOf(key, "jpg");

const printFiles = import.meta.glob<string>("./prints/*.png", {
  eager: true,
  query: "?url",
  import: "default",
});
export const printUrl = (key: string) => printFiles[`./prints/${key.replace("/", "__")}.png`] ?? "";

/** The copy's size, and the time between copies in seconds. */
const COPY = { w: 320, h: 200, every: 1 / 12 };

/** For the far end of a hall: smaller still, and a dark page is lit up. */
const FAR = { w: 160, h: 100 };
/** How light a page is on average, 0 to 1, below which its text is lost from afar. */
const DARK = 0.22;

/**
 * Shrunk this far, thin light text on a dark page averages out to mud. Laid over itself as
 * light, twice, its words and shapes come back.
 */
function lightUp(pen: CanvasRenderingContext2D, times = 2) {
  pen.globalCompositeOperation = "screen";
  for (let k = 0; k < times; k++) pen.drawImage(pen.canvas, 0, 0);
  pen.globalCompositeOperation = "source-over";
}

function isDark(pen: CanvasRenderingContext2D): boolean {
  const { width, height } = pen.canvas;
  const { data } = pen.getImageData(0, 0, width, height);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4)
    sum += 0.2126 * (data[i] ?? 0) + 0.7152 * (data[i + 1] ?? 0) + 0.0722 * (data[i + 2] ?? 0);
  return sum / (255 * (data.length / 4)) < DARK;
}

/** A picture that moves while someone could be looking at it. */
export interface Moving {
  readonly texture: Texture;
  play(): void;
  pause(): void;
  /** Where it is, in seconds, so the sharp view carries on from there. */
  readonly time: number;
  update(dt: number): void;
  dispose(): void;
}

/** One film on the wall: its first frame until it is asked to play. */
export class Screen implements Moving {
  readonly texture: CanvasTexture;
  private readonly pen: CanvasRenderingContext2D | null;
  private video: HTMLVideoElement | null = null;
  private since = 0;
  private gone = false;
  private dark = false;

  /** `far`: it is seen from the other end of a hall, not from in front of it. */
  constructor(
    readonly key: string,
    onReady: () => void,
    private readonly far = false,
  ) {
    const canvas = document.createElement("canvas");
    canvas.width = far ? FAR.w : COPY.w;
    canvas.height = far ? FAR.h : COPY.h;
    this.pen = canvas.getContext("2d");
    if (this.pen) this.pen.imageSmoothingQuality = "high";
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.magFilter = LinearFilter;
    const still = new Image();
    still.onload = () => {
      if (this.gone || this.video) return;
      this.copy(still);
      onReady();
    };
    still.src = stillUrl(key);
  }

  private copy(from: CanvasImageSource) {
    const { pen } = this;
    if (!pen) return;
    pen.drawImage(from, 0, 0, pen.canvas.width, pen.canvas.height);
    // The still says how dark the page is, and the film keeps to that.
    if (this.far && !this.video) this.dark = isDark(pen);
    if (this.dark) lightUp(pen);
    this.texture.needsUpdate = true;
  }

  play() {
    if (this.gone) return;
    if (!this.video) {
      const v = document.createElement("video");
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.src = filmUrl(this.key);
      this.video = v;
    }
    // A browser may refuse to play by itself, to save power: the still stays up.
    if (this.video.paused) this.video.play().catch(() => undefined);
  }

  pause() {
    this.video?.pause();
  }

  get time() {
    return this.video?.currentTime ?? 0;
  }

  /** Copies the film's frame when it is time for a new one. */
  update(dt: number) {
    this.since += dt;
    if (!this.video || this.video.paused || this.video.readyState < 2 || this.since < COPY.every)
      return;
    this.since = 0;
    this.copy(this.video);
  }

  dispose() {
    this.gone = true;
    this.video?.pause();
    this.video?.removeAttribute("src");
    this.video?.load();
    this.video = null;
    this.texture.dispose();
  }
}

/** Seconds a long page rests at its top and its end, and takes for each screen in between. */
const REST = 2.5;
const GLIDE = 4.5;

/** Where a gliding page is after `t` seconds: 0 at its top, 1 at its end, and back again. */
export function glideAt(t: number, screens: number): number {
  const way = Math.max(0.5, screens) * GLIDE;
  const round = (REST + way) * 2;
  const now = ((t % round) + round) % round;
  const there = Math.min(1, Math.max(0, (now - REST) / way));
  const back = Math.min(1, Math.max(0, (now - REST * 2 - way) / way));
  const u = there - back;
  return u * u * (3 - 2 * u);
}

/**
 * A picture the search found: a long page glides up and down in its frame, and an animation
 * plays, where the browser can read its frames.
 */
export class Hung implements Moving {
  readonly texture: CanvasTexture;
  private readonly part: number;
  private readonly canvas: HTMLCanvasElement;
  private playing = false;
  private at = 0;
  private film: ImageDecoder | null = null;
  private frame = 0;
  private wait = 0;
  private busy = false;
  private gone = false;

  private readonly dark: boolean;

  constructor(
    private readonly found: Found,
    from: CanvasImageSource,
    far = false,
  ) {
    const { part } = framed(found);
    this.part = part;
    this.canvas = document.createElement("canvas");
    const wide = Math.min(640, found.width);
    this.canvas.width = wide;
    this.canvas.height = Math.max(1, Math.round((wide * found.height) / found.width));
    const pen = this.canvas.getContext("2d");
    if (pen) pen.imageSmoothingQuality = "high";
    pen?.drawImage(from, 0, 0, this.canvas.width, this.canvas.height);
    this.dark = far && pen !== null && isDark(pen);
    if (this.dark && pen) lightUp(pen);
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.repeat.y = part;
    this.texture.offset.y = 1 - part;
  }

  play() {
    this.playing = true;
    const { moving } = this.found;
    if (!moving || this.film || !("ImageDecoder" in globalThis)) return;
    this.film = new ImageDecoder({ data: moving.stream(), type: "image/gif" });
  }

  pause() {
    this.playing = false;
  }

  get time() {
    return this.at;
  }

  update(dt: number) {
    if (!this.playing) return;
    this.at += dt;
    if (this.part < 0.95) {
      const down = glideAt(this.at, 1 / this.part - 1);
      this.texture.offset.y = (1 - this.part) * (1 - down);
    }
    this.wait -= dt;
    if (!this.film || this.busy || this.wait > 0) return;
    this.busy = true;
    void this.next(this.film).finally(() => (this.busy = false));
  }

  private async next(film: ImageDecoder) {
    try {
      await film.tracks.ready;
      const count = film.tracks.selectedTrack?.frameCount ?? 1;
      if (count < 2) this.wait = Infinity;
      const { image } = await film.decode({ frameIndex: this.frame });
      this.frame = (this.frame + 1) % count;
      if (!this.gone) {
        const pen = this.canvas.getContext("2d");
        pen?.drawImage(image, 0, 0, this.canvas.width, this.canvas.height);
        if (this.dark && pen) lightUp(pen);
        this.texture.needsUpdate = true;
        this.wait = Math.max(
          this.wait === Infinity ? Infinity : COPY.every,
          (image.duration ?? 0) / 1e6,
        );
      }
      image.close();
    } catch {
      this.wait = Infinity; // not an animation after all: its first frame stays up
    }
  }

  dispose() {
    this.gone = true;
    this.film?.close();
    this.film = null;
    this.texture.dispose();
  }
}

/** A project's own poster as a texture: a small copy, since the wall shows it as pixel art. */
export function printTexture(key: string, print: Print, onReady: () => void): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = Math.round((320 * print.height) / print.width);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.minFilter = LinearMipmapLinearFilter;
  const image = new Image();
  image.onload = () => {
    const pen = canvas.getContext("2d");
    if (!pen) return;
    pen.imageSmoothingQuality = "high";
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    lightUp(pen, 1);
    map.needsUpdate = true;
    onReady();
  };
  image.src = printUrl(key);
  return map;
}

/** A painted poster's pixels as a texture, bottom row first, as the graphics card reads them. */
export function posterTexture(art: Board): Texture {
  const rows = new Uint8Array(art.data.length);
  const stride = art.width * 4;
  for (let y = 0; y < art.height; y++)
    rows.set(art.data.subarray(y * stride, (y + 1) * stride), (art.height - 1 - y) * stride);
  const map = new DataTexture(rows, art.width, art.height, RGBAFormat);
  map.magFilter = NearestFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.colorSpace = SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}
