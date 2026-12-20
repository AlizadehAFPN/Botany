/**
 * Gets an image ready for the phones, in the browser, before it is sent: big photos are
 * shrunk (phones never need more than about 2400 pixels a side, and every byte is downloaded
 * by everyone), and photos are re-saved, which turns them upright and drops what the camera
 * hid in them, such as where the photo was taken.
 */
const MAX_SIDE = 2400;
/** Under what a Server Action on Vercel accepts (4.5 MB), with room for the form around it. */
const MAX_BYTES = 3_900_000;

export class ImageError extends Error {}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new ImageError("مرورگر نتوانست عکس را آماده کند."))), type, quality),
  );
}

export async function prepareImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ImageError(`«${file.name}» عکس نیست، یا مرورگر نمی‌تواند بازش کند (مثل HEIC در کروم). JPG، PNG یا WebP بفرست.`);
  }
  const { width, height } = bitmap;
  const longest = Math.max(width, height);
  const lossless = file.type === "image/png" || file.type === "image/webp" || file.type === "image/gif";
  // Drawings, screenshots and small pictures stay exactly as they are.
  if (lossless && file.size <= MAX_BYTES && longest <= MAX_SIDE) {
    bitmap.close();
    return file;
  }
  if (file.type === "image/gif") {
    bitmap.close();
    throw new ImageError(`«${file.name}» بزرگ‌تر از حد مجاز است.`);
  }
  const scale = Math.min(1, MAX_SIDE / longest);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const draw = (background: boolean) => {
    const context = canvas.getContext("2d");
    if (!context) throw new ImageError("مرورگر نتوانست عکس را آماده کند.");
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (background) {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  };
  try {
    if (file.type === "image/png") {
      draw(false);
      const png = await toBlob(canvas, "image/png");
      if (png.size <= MAX_BYTES) return png;
    }
    draw(true);
    for (const quality of [0.9, 0.82, 0.72]) {
      const jpeg = await toBlob(canvas, "image/jpeg", quality);
      if (jpeg.size <= MAX_BYTES) return jpeg;
    }
  } finally {
    bitmap.close();
  }
  throw new ImageError(`«${file.name}» حتی بعد از کوچک شدن بزرگ‌تر از حد مجاز است.`);
}
