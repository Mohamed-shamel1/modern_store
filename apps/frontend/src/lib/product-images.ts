import { apiRequest, getLocalApiBaseUrl } from '@/lib/api-client';

/**
 * Returns the local backend URL serving the product's image stored in
 * `runtime-data/product-images/` and indexed in PostgreSQL `product_images`.
 */
export function getProductImageUrl(productId: string, version?: number): string {
  const base = `${getLocalApiBaseUrl()}/catalog/products/${encodeURIComponent(productId)}/image`;
  return version !== undefined ? `${base}?v=${version}` : base;
}

/**
 * Uploads a compressed Base64 data URL image to the local backend API.
 */
export async function uploadProductImage(
  productId: string,
  dataUrl: string,
  token: string | null,
): Promise<{ saved: boolean; relativePath: string; sizeBytes: number }> {
  return apiRequest<{ saved: boolean; relativePath: string; sizeBytes: number }>(
    `/catalog/products/${encodeURIComponent(productId)}/image`,
    {
      method: 'POST',
      token,
      body: JSON.stringify({ dataUrl }),
    },
  );
}

/**
 * Compresses an uploaded image file locally in the browser using Canvas
 * into a small Base64 JPEG data URL (max 420px side) before uploading to backend.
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
