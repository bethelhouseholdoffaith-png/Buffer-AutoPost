const DB_NAME = 'autobuffer_wallpaper_cache_v1';
const STORE_NAME = 'wallpapers';
const DB_VERSION = 1;
export const MAX_WALLPAPER_BYTES = 1024 * 1024; // 1 MB Turso BLOB cap
const MAX_DIMENSION = 1920;

export interface CachedWallpaperEntry {
  userId: string;
  version: string;
  mimeType: string;
  blob: Blob;
  updatedAt: number;
}

function openWallpaperDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'userId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getCachedWallpaper(userId: string): Promise<CachedWallpaperEntry | null> {
  if (!userId) return null;
  const db = await openWallpaperDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(userId);
      req.onsuccess = () => resolve((req.result as CachedWallpaperEntry) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    } finally {
      db.close();
    }
  });
}

export async function putCachedWallpaper(entry: CachedWallpaperEntry): Promise<void> {
  if (!entry.userId || !entry.version) return;
  const db = await openWallpaperDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    } finally {
      db.close();
    }
  });
}

export async function deleteCachedWallpaper(userId: string): Promise<void> {
  if (!userId) return;
  const db = await openWallpaperDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(userId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    } finally {
      db.close();
    }
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

/**
 * Resize and compress any user-uploaded PNG/JPEG/WebP image to max 1920px dimension and <= 1 MB.
 */
export async function compressWallpaperImage(file: File): Promise<{
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  originalBytes: number;
}> {
  const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/webp']);
  const lowerName = (file.name || '').toLowerCase();
  const hasAllowedExt = /\.(png|jpe?g|webp)$/i.test(lowerName);
  if (!allowedMimes.has(file.type) && !hasAllowedExt) {
    throw new Error('Please upload a PNG, JPEG, or WebP wallpaper image.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode that image file.'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('Selected image has invalid dimensions.');
    }

    const scaleRatio = Math.min(1, MAX_DIMENSION / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scaleRatio));
    const targetH = Math.max(1, Math.round(srcH * scaleRatio));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas rendering is unavailable.');
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Try original type cleanly if already small, else progressively optimize WebP -> JPEG
    const preferredMimes: string[] =
      file.type === 'image/png' && file.size <= MAX_WALLPAPER_BYTES && scaleRatio === 1
        ? ['image/png', 'image/webp', 'image/jpeg']
        : ['image/webp', 'image/jpeg'];

    for (const mime of preferredMimes) {
      const qualities = mime === 'image/png' ? [1] : [0.86, 0.78, 0.68, 0.58, 0.48];
      for (const q of qualities) {
        const blob = await canvasToBlob(canvas, mime, q);
        if (blob && blob.size > 0 && blob.size <= MAX_WALLPAPER_BYTES) {
          return {
            blob,
            mimeType: blob.type || mime,
            width: targetW,
            height: targetH,
            originalBytes: file.size,
          };
        }
      }
    }

    throw new Error(
      'Image remains larger than 1 MB after resizing to 1920px. Please choose a less complex image.'
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
