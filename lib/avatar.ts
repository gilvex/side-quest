/** Loads a picked photo so it can be cropped (client only). Call the returned `release` when done. */
export async function loadPhoto(file: File): Promise<{ img: HTMLImageElement; release: () => void }> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
  return { img, release: () => URL.revokeObjectURL(url) };
}

/** Draws a square of the photo (in its own pixels) into a small JPEG data URL. */
export function cropToAvatar(img: HTMLImageElement, sx: number, sy: number, side: number, size = 160): string {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  // Transparent PNGs would turn black as JPEG.
  ctx.fillStyle = "#232a49";
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  return canvas.toDataURL("image/jpeg", 0.85);
}
