// Pictures as files: encoding, and making one small enough to upload.

export async function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, type, quality));
  if (!blob) {
    throw new Error('this browser could not make a picture file');
  }
  return blob;
}

/** Decodes a picture; `scale` is the share of its width and height. */
export async function toCanvas(picture: Blob, scale = 1): Promise<HTMLCanvasElement> {
  const image = await createImageBitmap(picture);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas;
}

/** What is tried to make a picture smaller, best first: the share of its size, and the JPEG quality. */
const STEPS = [
  [1, 0.9],
  [1, 0.82],
  [0.8, 0.85],
  [0.8, 0.75],
  [0.6, 0.75],
  [0.4, 0.7],
] as const;

/** The picture as a JPEG of at most `most` bytes, as good as that allows. */
export async function within(
  picture: Blob,
  most: number,
  smaller: (scale: number, quality: number) => Promise<Blob> = async (scale, quality) =>
    toBlob(await toCanvas(picture, scale), 'image/jpeg', quality),
): Promise<Blob> {
  let blob = picture;
  for (const [scale, quality] of STEPS) {
    if (blob.size <= most) {
      return blob;
    }
    blob = await smaller(scale, quality);
  }
  if (blob.size > most) {
    throw new Error('the picture is too big');
  }
  return blob;
}
