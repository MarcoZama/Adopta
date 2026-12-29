/**
 * Keep uploaded images within the Teams Adaptive Card payload budget.
 */
export const MAX_IMAGE_CHARS = 14000;
export const MAX_BRANDING_IMAGE_CHARS = 6000;

const WIDTHS = [600, 480, 360, 280, 200];
const QUALITIES = [0.8, 0.65, 0.5, 0.4];

export const isEmbeddedImage = (value: string) => value.startsWith("data:image/");

/** Code apps' default CSP allows `data:` images but blocks `blob:` URLs. */
export function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function compressImage(file: Blob, maxChars = MAX_IMAGE_CHARS): Promise<string | undefined> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return undefined;
  }
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  try {
    for (const width of WIDTHS) {
      const scale = Math.min(1, width / bitmap.width, width / bitmap.height);
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of QUALITIES) {
        const url = canvas.toDataURL("image/jpeg", quality);
        if (url.length <= maxChars) return url;
      }
    }
    return undefined;
  } finally {
    bitmap.close();
  }
}
