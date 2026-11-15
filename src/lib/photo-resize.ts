// A photo picked in the browser (gallery or camera), cut from the middle to the passport shape
// (3:4) and made small (450 × 600 JPEG, ~60 KB) before it goes anywhere: a 4 MB phone photo
// would be slow on a village connection and too big for a form. The server cleans it again.
// Browser only (canvas).
const WIDTH = 450;
const HEIGHT = 600;

/** The picture, cut from the middle to 3:4 and shrunk, as a JPEG data URL; null if the browser can't read it. */
export async function passport(file: File): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.max(WIDTH / bitmap.width, HEIGHT / bitmap.height);
    const w = WIDTH / scale;
    const h = HEIGHT / scale;
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.drawImage(bitmap, (bitmap.width - w) / 2, (bitmap.height - h) / 2, w, h, 0, 0, WIDTH, HEIGHT);
    bitmap.close();
    return canvas.toDataURL("image/jpeg", 0.85);
  } catch {
    return null;
  }
}

