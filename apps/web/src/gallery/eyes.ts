/** Looks at images in the browser for search.ts: whether each is worth a frame. */
import { drawPage, loaded } from "./page.ts";
import type { Eyes, Seen } from "./search.ts";

/** Smaller than this is an icon; flatter or taller than this is a strip. */
const SMALLEST = { w: 280, h: 160 };
const SHAPE = { flat: 4, tall: 0.12 };
/** The longest side of the copy for the wall, which shows it as pixel art anyway. */
const COPY = 1024;

const canvasOf = (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
};

/** Whether there is something to see: not all one colour, and not mostly see-through. */
export function shows(pixels: Uint8ClampedArray): boolean {
  let [sum, squares, clear] = [0, 0, 0];
  const n = pixels.length / 4;
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = (pixels[i + 3] ?? 0) / 255;
    const light =
      (0.3 * (pixels[i] ?? 0) + 0.59 * (pixels[i + 1] ?? 0) + 0.11 * (pixels[i + 2] ?? 0)) * alpha +
      255 * (1 - alpha);
    sum += light;
    squares += light * light;
    if (alpha < 0.1) clear++;
  }
  return clear / n < 0.75 && squares / n - (sum / n) ** 2 > 12;
}

const fits = (w: number, h: number) =>
  w >= SMALLEST.w && h >= SMALLEST.h && w / h <= SHAPE.flat && w / h >= SHAPE.tall;

function copyOf(image: CanvasImageSource, w: number, h: number): HTMLCanvasElement | null {
  const small = canvasOf(48, 48);
  const pen = small.getContext("2d", { willReadFrequently: true });
  if (!pen) return null;
  pen.drawImage(image, 0, 0, 48, 48);
  if (!shows(pen.getImageData(0, 0, 48, 48).data)) return null;
  const scale = Math.min(1, COPY / Math.max(w, Math.min(h, w * 2)));
  const copy = canvasOf(w * scale, h * scale);
  const brush = copy.getContext("2d");
  if (!brush) return null;
  // See-through charts were made for white paper.
  brush.fillStyle = "white";
  brush.fillRect(0, 0, copy.width, copy.height);
  brush.imageSmoothingQuality = "high";
  brush.drawImage(image, 0, 0, copy.width, copy.height);
  return copy;
}

async function see(file: Blob): Promise<Seen | null> {
  // GitHub's raw host calls some images plain text; what they are is in their first bytes.
  const start = await file.slice(0, 300).text();
  const svg = /<svg[\s>]/i.test(start) || file.type.includes("svg");
  const src = URL.createObjectURL(svg ? new Blob([file], { type: "image/svg+xml" }) : file);
  const image = await loaded(src);
  let [w, h] = [image?.naturalWidth ?? 0, image?.naturalHeight ?? 0];
  // A drawing has no size of its own: it is drawn as large as it is needed.
  if (svg && w > 0 && h > 0 && w < 900) [w, h] = [900, (900 * h) / w];
  const copy = image && fits(w, h) ? copyOf(image, w, h) : null;
  if (!copy) {
    URL.revokeObjectURL(src);
    return null;
  }
  return { src, width: w, height: h, copy };
}

async function glimpse(address: string): Promise<Seen | null> {
  const image = await loaded(address);
  if (!image || !fits(image.naturalWidth, image.naturalHeight)) return null;
  return { src: address, width: image.naturalWidth, height: image.naturalHeight, copy: null };
}

async function keep(canvas: HTMLCanvasElement): Promise<Seen | null> {
  const copy = copyOf(canvas, canvas.width, canvas.height);
  if (!copy) return null;
  const file = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.86));
  if (!file) return null;
  return { src: URL.createObjectURL(file), width: canvas.width, height: canvas.height, copy };
}

export const EYES: Eyes = { see, glimpse, draw: drawPage, keep };
