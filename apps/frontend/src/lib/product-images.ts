const STORAGE_KEY = 'modern-store-product-images-v1';

type ImageMap = Record<string, string>;

function readMap(): ImageMap {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as ImageMap) : {};
  } catch {
    return {};
  }
}

function writeMap(map: ImageMap): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function getProductImageBase64(productIdOrCode: string): string | null {
  if (!productIdOrCode) return null;
  const map = readMap();
  return map[productIdOrCode] ?? null;
}

export function saveProductImageBase64(keys: string[], dataUrl: string | null): void {
  const map = readMap();
  keys.filter(Boolean).forEach((key) => {
    if (dataUrl) {
      map[key] = dataUrl;
    } else {
      delete map[key];
    }
  });
  writeMap(map);
}

/**
 * Compresses an uploaded image file locally in the browser using Canvas
 * into a small Base64 JPEG data URL (max 420px side) suitable for offline storage.
 */
export function fileToCompressedBase64(file: File, maxSize = 420): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.onload = () => {
      const src = String(reader.result ?? '');
      if (typeof Image === 'undefined') {
        resolve(src);
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('ملف الصورة غير صالح'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.75));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
