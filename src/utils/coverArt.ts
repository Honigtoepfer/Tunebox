export const MUSICAL_KEYS = [
  'C',
  'Cm',
  'C#',
  'C#m',
  'Db',
  'D',
  'Dm',
  'Eb',
  'Ebm',
  'E',
  'Em',
  'F',
  'Fm',
  'F#',
  'F#m',
  'G',
  'Gm',
  'Ab',
  'G#m',
  'A',
  'Am',
  'Bb',
  'Bbm',
  'B',
  'Bm',
] as const;

export function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(file.name);
}

/**
 * Resizes and square-crops raster cover art client-side so Google Drive storage
 * and thumbnail rendering stay fast and lightweight.
 */
export async function resizeCoverImage(file: File, targetSize = 640): Promise<Blob> {
  if (file.type === 'image/svg+xml' || file.size < 120_000) {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    const minSide = Math.min(bitmap.width, bitmap.height);
    const sx = (bitmap.width - minSide) / 2;
    const sy = (bitmap.height - minSide) / 2;

    ctx.drawImage(bitmap, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);
    bitmap.close();

    return await new Promise<Blob>((resolve) => {
      canvas.toBlob(
        (blob) => resolve(blob ?? file),
        'image/webp',
        0.86
      );
    });
  } catch {
    return file;
  }
}

/**
 * Creates a clean minimalist studio release cover artwork blob for the demo track.
 */
export async function createDemoReleaseCoverBlob(): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return new Blob([], { type: 'image/png' });
  }

  const bg = ctx.createLinearGradient(0, 0, 512, 512);
  bg.addColorStop(0, '#0f172a');
  bg.addColorStop(0.55, '#1e293b');
  bg.addColorStop(1, '#090d16');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle concentric studio rings
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.28)';
  ctx.lineWidth = 2;
  for (let r = 70; r <= 210; r += 35) {
    ctx.beginPath();
    ctx.arc(256, 232, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const orb = ctx.createRadialGradient(256, 232, 10, 256, 232, 120);
  orb.addColorStop(0, 'rgba(96, 165, 250, 0.6)');
  orb.addColorStop(1, 'rgba(37, 99, 235, 0)');
  ctx.fillStyle = orb;
  ctx.beginPath();
  ctx.arc(256, 232, 120, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 32px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NEON ECHOES', 256, 422);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 16px monospace';
  ctx.fillText('RADIO MIX · 118 BPM', 256, 454);

  return new Promise<Blob>((resolve) => {
    canvas.toBlob((blob) => resolve(blob ?? new Blob()), 'image/png');
  });
}
