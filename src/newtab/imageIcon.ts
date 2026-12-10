/** Turn an image (an uploaded file or a fetched site icon) into a small PNG data URI for a custom icon (≤64×64). */
export const ICON_SIZE = 64;

export async function blobToIconDataUri(blob: Blob): Promise<string> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = objectUrl;
    await img.decode();
    // An SVG without its own width/height has no natural size: draw it at full size.
    const natW = img.naturalWidth || ICON_SIZE;
    const natH = img.naturalHeight || ICON_SIZE;
    const scale = Math.min(1, ICON_SIZE / Math.max(natW, natH));
    const w = Math.max(1, Math.round(natW * scale));
    const h = Math.max(1, Math.round(natH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = ICON_SIZE;
    canvas.height = ICON_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D canvas');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (ICON_SIZE - w) / 2, (ICON_SIZE - h) / 2, w, h);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
