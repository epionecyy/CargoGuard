export function compressCanvasToDataUrl(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  maxDimension = 280,
  quality = 0.74
): string {
  const width =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
        ? source.naturalWidth
        : source.width;
  const height =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
        ? source.naturalHeight
        : source.height;

  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const scale = Math.min(1, maxDimension / Math.max(safeW, safeH));
  const targetW = Math.max(1, Math.round(safeW * scale));
  const targetH = Math.max(1, Math.round(safeH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for image compression.');
  }
  ctx.drawImage(source, 0, 0, targetW, targetH);
  return canvas.toDataURL('image/jpeg', quality);
}

export function compressFileToDataUrl(file: File, maxDimension = 280, quality = 0.74): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          resolve(compressCanvasToDataUrl(img, maxDimension, quality));
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function createSamplePortraitBadge(initials: string, bgHex: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 240;
  canvas.height = 240;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 240, 240);

  // Clean geometric silhouette for sample seeding only
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.arc(120, 86, 42, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(120, 224, 82, Math.PI, 0);
  ctx.fill();

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '600 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials.slice(0, 2).toUpperCase(), 120, 120);

  return canvas.toDataURL('image/jpeg', 0.8);
}
