const DB_NAME = 'zinhome_docs_db';
const STORE_NAME = 'documents';

function openDocsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveLocalDocImage(key: string, dataUrl: string): Promise<void> {
  try {
    const db = await openDocsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(dataUrl, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('Không thể lưu tệp vào bộ nhớ trình duyệt:', err);
  }
}

export async function getLocalDocImage(key: string): Promise<string | null> {
  if (!key) return null;
  if (key.startsWith('/') || key.startsWith('http://') || key.startsWith('https://') || key.startsWith('data:')) {
    return key;
  }
  if (key.startsWith('sample:')) {
    return buildSampleDocumentPreview(key);
  }
  try {
    const db = await openDocsDb();
    return await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as string) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteLocalFileData(key: string): Promise<void> {
  if (!key || !key.startsWith('idb_')) return;
  try {
    const db = await openDocsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore delete failure
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const MAX_IMAGE_FILE_BYTES = 200 * 1024 * 1024; // 200 MB
export const DEFAULT_SKIP_COMPRESS_BYTES = 180 * 1024; // 180 KB
export const MAX_AVATAR_FILE_BYTES = MAX_IMAGE_FILE_BYTES;

export interface SmartCompressOptions {
  maxLongEdge?: number;
  quality?: number;
  skipIfUnderBytes?: number;
  maxDataUrlChars?: number;
}

export interface SmartCompressResult {
  dataUrl: string;
  mimeType: string;
  originalSize: number;
  outputSize: number;
  width: number;
  height: number;
  skipped: boolean;
}

export function extractDataUrlMime(dataUrl: string, fallback = 'image/jpeg'): string {
  const match = /^data:([^;,]+)/i.exec((dataUrl || '').trim());
  return match && match[1] ? match[1].toLowerCase() : fallback;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const value = (dataUrl || '').trim();
  if (!value) return 0;
  const commaIdx = value.indexOf(',');
  if (commaIdx < 0) return value.length;
  const header = value.slice(0, commaIdx);
  const body = value.slice(commaIdx + 1);
  if (/;base64$/i.test(header)) {
    const padding = body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor((body.length * 3) / 4) - padding);
  }
  try {
    return new Blob([decodeURIComponent(body)]).size;
  } catch {
    return body.length;
  }
}

let cachedWebpSupport: boolean | null = null;

function supportsWebpEncoding(): boolean {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    const probe = canvas.toDataURL('image/webp', 0.8);
    cachedWebpSupport = probe.startsWith('data:image/webp');
  } catch {
    cachedWebpSupport = false;
  }
  return cachedWebpSupport;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Không thể đọc tệp ảnh "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

function isWebSafeRaster(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  if (mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/webp' || mime === 'image/png') {
    return true;
  }
  return /\.(jpe?g|webp|png)$/i.test(file.name);
}

function renderScaledDataUrl(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  maxDim: number,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number
): { dataUrl: string; mimeType: 'image/webp' | 'image/jpeg'; width: number; height: number } {
  let width = Math.max(1, srcWidth);
  let height = Math.max(1, srcHeight);
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.max(1, Math.round((height * maxDim) / width));
      width = maxDim;
    } else {
      width = Math.max(1, Math.round((width * maxDim) / height));
      height = maxDim;
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ xử lý khung ảnh (Canvas).');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);

  let dataUrl = canvas.toDataURL(mimeType, quality);
  let actualMime: 'image/webp' | 'image/jpeg' = mimeType;
  if (mimeType === 'image/webp' && !dataUrl.startsWith('data:image/webp')) {
    cachedWebpSupport = false;
    actualMime = 'image/jpeg';
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  return { dataUrl, mimeType: actualMime, width, height };
}

export async function smartCompressImageFile(
  file: File,
  options: SmartCompressOptions = {}
): Promise<SmartCompressResult> {
  if (!file || file.size <= 0) {
    throw new Error('Tệp ảnh không hợp lệ hoặc bị rỗng.');
  }
  const isImage =
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(file.name);
  if (!isImage) {
    throw new Error(`Tệp "${file.name}" không phải hình ảnh hợp lệ (JPG, PNG, WebP...).`);
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    throw new Error(
      `Ảnh "${file.name}" vượt quá giới hạn tối đa 200 MB (hiện tại ${formatFileSize(file.size)}). Vui lòng chọn ảnh nhỏ hơn.`
    );
  }

  const maxLongEdge = Math.max(320, options.maxLongEdge ?? 1920);
  const quality = Math.min(0.95, Math.max(0.4, options.quality ?? 0.84));
  const skipIfUnderBytes = Math.max(0, options.skipIfUnderBytes ?? DEFAULT_SKIP_COMPRESS_BYTES);
  const maxDataUrlChars = options.maxDataUrlChars;
  const webSafe = isWebSafeRaster(file);

  let bitmap: ImageBitmap | null = null;
  let wasPreResized = false;
  try {
    let source: CanvasImageSource;
    let srcW = 0;
    let srcH = 0;

    if (typeof createImageBitmap === 'function') {
      try {
        if (file.size > 25 * 1024 * 1024) {
          bitmap = await createImageBitmap(file, {
            resizeWidth: maxLongEdge,
            resizeQuality: 'high',
          });
          wasPreResized = true;
        } else {
          bitmap = await createImageBitmap(file);
        }
      } catch {
        if (file.size > 15 * 1024 * 1024) {
          try {
            bitmap = await createImageBitmap(file, {
              resizeWidth: maxLongEdge,
              resizeQuality: 'medium',
            });
            wasPreResized = true;
          } catch {
            bitmap = null;
          }
        } else {
          bitmap = null;
        }
      }
    }

    if (bitmap && bitmap.width > 0 && bitmap.height > 0) {
      source = bitmap;
      srcW = bitmap.width;
      srcH = bitmap.height;
    } else {
      const img = await loadImageFromObjectUrl(file);
      source = img;
      srcW = img.naturalWidth || img.width;
      srcH = img.naturalHeight || img.height;
    }

    const longEdge = Math.max(srcW, srcH);

    // Skip compression when the image is already lightweight & within max dimension
    if (webSafe && !wasPreResized && file.size <= skipIfUnderBytes && longEdge <= maxLongEdge) {
      const rawDataUrl = await readFileAsDataUrl(file);
      if (rawDataUrl && (!maxDataUrlChars || rawDataUrl.length <= maxDataUrlChars)) {
        return {
          dataUrl: rawDataUrl,
          mimeType: extractDataUrlMime(rawDataUrl, file.type || 'image/jpeg'),
          originalSize: file.size,
          outputSize: estimateDataUrlBytes(rawDataUrl),
          width: srcW,
          height: srcH,
          skipped: true,
        };
      }
    }

    const preferredMime: 'image/webp' | 'image/jpeg' = supportsWebpEncoding()
      ? 'image/webp'
      : 'image/jpeg';

    const first = renderScaledDataUrl(source, srcW, srcH, maxLongEdge, preferredMime, quality);
    const firstBytes = estimateDataUrlBytes(first.dataUrl);

    // Keep original if re-encoding didn't shrink an already reasonably sized crisp image
    if (
      webSafe &&
      !wasPreResized &&
      longEdge <= maxLongEdge &&
      file.size <= 350 * 1024 &&
      file.size <= firstBytes
    ) {
      const rawDataUrl = await readFileAsDataUrl(file);
      if (rawDataUrl && (!maxDataUrlChars || rawDataUrl.length <= maxDataUrlChars)) {
        return {
          dataUrl: rawDataUrl,
          mimeType: extractDataUrlMime(rawDataUrl, file.type || 'image/jpeg'),
          originalSize: file.size,
          outputSize: estimateDataUrlBytes(rawDataUrl),
          width: srcW,
          height: srcH,
          skipped: true,
        };
      }
    }

    let best = first;
    if (!maxDataUrlChars || best.dataUrl.length <= maxDataUrlChars) {
      return {
        dataUrl: best.dataUrl,
        mimeType: best.mimeType,
        originalSize: file.size,
        outputSize: estimateDataUrlBytes(best.dataUrl),
        width: best.width,
        height: best.height,
        skipped: false,
      };
    }

    const fallbacks: Array<{ dim: number; q: number }> = [
      { dim: Math.min(maxLongEdge, 1920), q: 0.76 },
      { dim: Math.min(maxLongEdge, 1600), q: 0.78 },
      { dim: Math.min(maxLongEdge, 1600), q: 0.7 },
      { dim: Math.min(maxLongEdge, 1440), q: 0.68 },
      { dim: Math.min(maxLongEdge, 1280), q: 0.66 },
      { dim: Math.min(maxLongEdge, 1080), q: 0.62 },
      { dim: Math.min(maxLongEdge, 900), q: 0.56 },
      { dim: Math.min(maxLongEdge, 760), q: 0.5 },
      { dim: Math.min(maxLongEdge, 640), q: 0.46 },
    ];

    for (const step of fallbacks) {
      const candidate = renderScaledDataUrl(source, srcW, srcH, step.dim, best.mimeType, step.q);
      if (candidate.dataUrl.length < best.dataUrl.length) {
        best = candidate;
      }
      if (best.dataUrl.length <= maxDataUrlChars) {
        break;
      }
    }

    return {
      dataUrl: best.dataUrl,
      mimeType: best.mimeType,
      originalSize: file.size,
      outputSize: estimateDataUrlBytes(best.dataUrl),
      width: best.width,
      height: best.height,
      skipped: false,
    };
  } finally {
    if (bitmap) {
      bitmap.close();
    }
  }
}

export async function compressImageFile(file: File, maxBytes = 165_000): Promise<string> {
  const result = await smartCompressImageFile(file, {
    maxLongEdge: 1920,
    quality: 0.84,
    maxDataUrlChars: maxBytes,
  });
  return result.dataUrl;
}
export const MAX_AVATAR_URL_CHARS = 280_000;

export function sanitizeAvatarUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_AVATAR_URL_CHARS) return '';
  if (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  return '';
}

export const AVATAR_MAX_DIMENSION = 256;
export const AVATAR_TARGET_MAX_BYTES = 120 * 1024; // 120 KB

export interface CompressedAvatarResult {
  dataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
  sizeBytes: number;
  originalSizeBytes: number;
  quality: number;
}

function renderSquareAvatarCanvas(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  maxDim: number
): { canvas: HTMLCanvasElement; width: number; height: number } {
  const safeW = Math.max(1, srcWidth);
  const safeH = Math.max(1, srcHeight);
  const cropSide = Math.min(safeW, safeH);
  const sx = Math.floor((safeW - cropSide) / 2);
  const sy = Math.floor((safeH - cropSide) / 2);
  const targetDim = Math.max(1, Math.min(maxDim, cropSide));

  const canvas = document.createElement('canvas');
  canvas.width = targetDim;
  canvas.height = targetDim;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ xử lý ảnh đại diện (Canvas).');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetDim, targetDim);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, cropSide, cropSide, 0, 0, targetDim, targetDim);
  return { canvas, width: targetDim, height: targetDim };
}

function encodeSquareAvatar(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  maxOutputBytes: number,
  originalSizeBytes: number
): CompressedAvatarResult {
  const safeW = Math.max(1, srcWidth);
  const safeH = Math.max(1, srcHeight);
  const cropSide = Math.min(safeW, safeH);

  const webpSupported = supportsWebpEncoding();
  let activeMime: 'image/webp' | 'image/jpeg' = webpSupported ? 'image/webp' : 'image/jpeg';
  const initialQuality = activeMime === 'image/webp' ? 0.8 : 0.82;
  const qualitySteps = [initialQuality, 0.72, 0.65];

  const primary = renderSquareAvatarCanvas(source, safeW, safeH, AVATAR_MAX_DIMENSION);
  let best: CompressedAvatarResult | null = null;

  for (const q of qualitySteps) {
    let dataUrl = primary.canvas.toDataURL(activeMime, q);
    let actualMime: 'image/webp' | 'image/jpeg' = activeMime;
    if (activeMime === 'image/webp' && !dataUrl.startsWith('data:image/webp')) {
      cachedWebpSupport = false;
      activeMime = 'image/jpeg';
      actualMime = 'image/jpeg';
      const fallbackQuality = q === 0.8 ? 0.82 : q;
      dataUrl = primary.canvas.toDataURL('image/jpeg', fallbackQuality);
    }
    const sizeBytes = estimateDataUrlBytes(dataUrl);
    const candidate: CompressedAvatarResult = {
      dataUrl,
      mimeType: actualMime,
      width: primary.width,
      height: primary.height,
      sizeBytes,
      originalSizeBytes,
      quality: actualMime === 'image/jpeg' && q === 0.8 ? 0.82 : q,
    };
    if (!best || candidate.sizeBytes < best.sizeBytes) {
      best = candidate;
    }
    if (candidate.sizeBytes <= maxOutputBytes && dataUrl.length <= MAX_AVATAR_URL_CHARS) {
      return candidate;
    }
  }

  // Last-resort safety resize only if image is still above hard limit after quality 0.65
  const safetyDims = [192, 144];
  for (const dim of safetyDims) {
    if (dim >= cropSide) continue;
    const resized = renderSquareAvatarCanvas(source, safeW, safeH, dim);
    const dataUrl = resized.canvas.toDataURL(activeMime, 0.65);
    const sizeBytes = estimateDataUrlBytes(dataUrl);
    const candidate: CompressedAvatarResult = {
      dataUrl,
      mimeType: activeMime,
      width: resized.width,
      height: resized.height,
      sizeBytes,
      originalSizeBytes,
      quality: 0.65,
    };
    if (!best || candidate.sizeBytes < best.sizeBytes) {
      best = candidate;
    }
    if (candidate.sizeBytes <= maxOutputBytes && dataUrl.length <= MAX_AVATAR_URL_CHARS) {
      return candidate;
    }
  }

  if (!best) {
    throw new Error('Không thể xử lý ảnh đại diện. Vui lòng chọn ảnh khác.');
  }
  return best;
}

function loadImageFromObjectUrl(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(
        new Error(
          'Ảnh bị lỗi hoặc trình duyệt chưa hỗ trợ định dạng này. Vui lòng chọn ảnh JPG, PNG hoặc WebP.'
        )
      );
    };
    img.src = objectUrl;
  });
}

export async function compressAvatarFile(
  file: File,
  maxOutputBytes = AVATAR_TARGET_MAX_BYTES
): Promise<CompressedAvatarResult> {
  if (!file || file.size <= 0) {
    throw new Error('Tệp ảnh không hợp lệ hoặc bị rỗng.');
  }
  const isImage =
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(file.name);
  if (!isImage) {
    throw new Error('Vui lòng chỉ chọn tệp hình ảnh (JPG, PNG, WebP...).');
  }
  if (file.size > MAX_AVATAR_FILE_BYTES) {
    throw new Error(
      `Ảnh đại diện vượt quá giới hạn tối đa 200 MB (tệp hiện tại ${formatFileSize(file.size)}). Vui lòng chọn ảnh nhỏ hơn.`
    );
  }

  let result: CompressedAvatarResult;
  let bitmap: ImageBitmap | null = null;
  try {
    if (typeof createImageBitmap === 'function') {
      const decodeOptions: ImageBitmapOptions =
        file.size > 15 * 1024 * 1024
          ? { imageOrientation: 'from-image', resizeWidth: 1024, resizeQuality: 'high' }
          : { imageOrientation: 'from-image' };
      try {
        bitmap = await createImageBitmap(file, decodeOptions);
      } catch {
        try {
          bitmap =
            file.size > 15 * 1024 * 1024
              ? await createImageBitmap(file, { resizeWidth: 1024, resizeQuality: 'medium' })
              : await createImageBitmap(file);
        } catch {
          bitmap = null;
        }
      }
    }

    if (bitmap && bitmap.width > 0 && bitmap.height > 0) {
      result = encodeSquareAvatar(bitmap, bitmap.width, bitmap.height, maxOutputBytes, file.size);
    } else {
      const img = await loadImageFromObjectUrl(file);
      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;
      if (natW <= 0 || natH <= 0) {
        throw new Error('Không thể đọc kích thước ảnh. Tệp ảnh có thể đã bị hỏng.');
      }
      result = encodeSquareAvatar(img, natW, natH, maxOutputBytes, file.size);
    }
  } finally {
    if (bitmap) {
      bitmap.close();
    }
  }

  const safeEncoded = sanitizeAvatarUrl(result.dataUrl);
  if (!safeEncoded || safeEncoded.length > MAX_AVATAR_URL_CHARS) {
    throw new Error('Không thể nén ảnh đại diện xuống dung lượng phù hợp. Vui lòng thử ảnh khác.');
  }
  return {
    ...result,
    dataUrl: safeEncoded,
  };
}

export async function compressAvatarImageFile(
  file: File,
  maxOutputBytes = AVATAR_TARGET_MAX_BYTES
): Promise<string> {
  const result = await compressAvatarFile(file, maxOutputBytes);
  return result.dataUrl;
}

export async function readLeaseAttachmentFile(file: File): Promise<{
  dataUrl: string;
  mimeType: string;
  sizeLabel: string;
}> {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (isPdf) {
    if (file.size > 520 * 1024) {
      throw new Error(
        'Tệp PDF lớn hơn 520KB (vượt ngưỡng đồng bộ Firestore 1MB). Vui lòng tải PDF lên Google Drive và dán link chia sẻ.'
      );
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('Không thể đọc tệp PDF'));
      reader.readAsDataURL(file);
    });
    return {
      dataUrl,
      mimeType: 'application/pdf',
      sizeLabel: formatFileSize(file.size),
    };
  }

  const result = await smartCompressImageFile(file, {
    maxLongEdge: 1920,
    quality: 0.84,
    maxDataUrlChars: 200_000,
  });
  return {
    dataUrl: result.dataUrl,
    mimeType: result.mimeType,
    sizeLabel: formatFileSize(result.outputSize),
  };
}

export async function readArchiveUploadFile(
  file: File,
  archiveId: string
): Promise<{
  mimeType: string;
  mediaKind: 'image' | 'video' | 'document';
  fileSize: number;
  inlineDataUrl?: string;
  localFileKey?: string;
  syncedToCloudContent: boolean;
}> {
  const lowerName = file.name.toLowerCase();
  const mime = file.type || '';
  const isImage =
    mime.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|heic|svg)$/i.test(lowerName);
  const isVideo =
    mime.startsWith('video/') ||
    /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(lowerName);

  const readAsDataUrl = (f: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error(`Không thể đọc tệp ${f.name}`));
      reader.readAsDataURL(f);
    });

  if (isImage && !lowerName.endsWith('.svg')) {
    try {
      const compressed = await compressImageFile(file, 280_000);
      if (compressed.length <= 650_000) {
        return {
          mimeType: extractDataUrlMime(compressed, 'image/jpeg'),
          mediaKind: 'image',
          fileSize: estimateDataUrlBytes(compressed),
          inlineDataUrl: compressed,
          syncedToCloudContent: true,
        };
      }
    } catch {
      // Fallback below if browser cannot decode image (e.g. HEIC)
    }
  }

  const rawDataUrl = await readAsDataUrl(file);
  const resolvedMime =
    mime ||
    (lowerName.endsWith('.pdf')
      ? 'application/pdf'
      : lowerName.endsWith('.docx')
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : lowerName.endsWith('.doc')
          ? 'application/msword'
          : lowerName.endsWith('.xlsx')
            ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            : isVideo
              ? 'video/mp4'
              : 'application/octet-stream');

  const mediaKind: 'image' | 'video' | 'document' = isVideo
    ? 'video'
    : isImage
      ? 'image'
      : 'document';

  // Sync directly inside Firestore document if <= 620KB (safely below 1MB Firestore cap)
  if (rawDataUrl.length <= 620_000) {
    return {
      mimeType: resolvedMime,
      mediaKind,
      fileSize: file.size,
      inlineDataUrl: rawDataUrl,
      syncedToCloudContent: true,
    };
  }

  // Larger videos / PDFs / Word / Excel files are stored in IndexedDB locally while metadata syncs via Firestore
  const localKey = `idb_arch_${archiveId}`;
  await saveLocalDocImage(localKey, rawDataUrl);
  return {
    mimeType: resolvedMime,
    mediaKind,
    fileSize: file.size,
    localFileKey: localKey,
    syncedToCloudContent: false,
  };
}

export async function triggerBrowserDownload(
  source: string,
  fileName: string
): Promise<boolean> {
  if (!source) return false;
  try {
    let hrefToDownload = source;
    let revokeUrl: string | null = null;

    if (source.startsWith('data:')) {
      const res = await fetch(source);
      const blob = await res.blob();
      revokeUrl = URL.createObjectURL(blob);
      hrefToDownload = revokeUrl;
    } else if (source.startsWith('/')) {
      const res = await fetch(source);
      const blob = await res.blob();
      revokeUrl = URL.createObjectURL(blob);
      hrefToDownload = revokeUrl;
    }

    const link = document.createElement('a');
    link.href = hrefToDownload;
    link.download = fileName || 'tai-lieu-zinhome';
    link.rel = 'noopener noreferrer';
    if (!revokeUrl && (source.startsWith('http://') || source.startsWith('https://'))) {
      link.target = '_blank';
    }
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    if (revokeUrl) {
      setTimeout(() => URL.revokeObjectURL(revokeUrl!), 4000);
    }
    return true;
  } catch {
    return false;
  }
}

function buildSampleDocumentPreview(sampleKey: string): string {
  const [, kind, label, code] = sampleKey.split(':');
  const safeLabel = decodeURIComponent(label || 'Hồ sơ mẫu');
  const safeCode = decodeURIComponent(code || 'P.101');

  if (kind === 'building-lease') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="680" height="900" viewBox="0 0 680 900">
      <rect width="680" height="900" rx="14" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="2"/>
      <rect x="0" y="0" width="680" height="12" fill="#0FA9B3"/>
      <text x="340" y="64" text-anchor="middle" font-family="sans-serif" font-size="15" font-weight="700" fill="#0F292E">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</text>
      <text x="340" y="90" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#475569">Độc lập - Tự do - Hạnh phúc</text>
      <line x1="230" y1="106" x2="450" y2="106" stroke="#94A3B8" stroke-width="1.5"/>
      <text x="340" y="156" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="700" fill="#0FA9B3">HỢP ĐỒNG THUÊ NHÀ NGUYÊN CĂN</text>
      <text x="340" y="182" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#64748B">Cơ sở: ${safeLabel}</text>
      <text x="52" y="236" font-family="sans-serif" font-size="15" font-weight="700" fill="#0F292E">BÊN CHO THUÊ (CHỦ NHÀ): ${safeCode}</text>
      <text x="52" y="266" font-family="sans-serif" font-size="14" fill="#475569">Chủ sở hữu hợp pháp bất động sản cho thuê khai thác căn hộ dịch vụ.</text>
      <text x="52" y="316" font-family="sans-serif" font-size="15" font-weight="700" fill="#0F292E">BÊN THUÊ VẬN HÀNH: Hệ thống Zin Home</text>
      <text x="52" y="346" font-family="sans-serif" font-size="14" fill="#475569">Được toàn quyền cải tạo, vận hành và cho thuê lại các phòng trong tòa nhà.</text>
      <rect x="52" y="384" width="576" height="250" rx="10" fill="#F4FAFB" stroke="#D9EFF1"/>
      <text x="74" y="420" font-family="sans-serif" font-size="14" font-weight="700" fill="#0F292E">Điều khoản trọng yếu:</text>
      <text x="74" y="454" font-family="sans-serif" font-size="13" fill="#334155">1. Thời hạn thuê nguyên căn: 36 tháng, ưu tiên gia hạn trước 60 ngày.</text>
      <text x="74" y="486" font-family="sans-serif" font-size="13" fill="#334155">2. Tiền thuê nguyên căn thanh toán định kỳ vào ngày 05 hàng tháng.</text>
      <text x="74" y="518" font-family="sans-serif" font-size="13" fill="#334155">3. Bên thuê chịu trách nhiệm bảo dưỡng PCCC, an ninh và khai báo lưu trú.</text>
      <text x="74" y="550" font-family="sans-serif" font-size="13" fill="#334155">4. Đặt cọc 02 tháng tiền thuê nguyên căn, hoàn trả khi thanh lý hợp đồng.</text>
      <text x="74" y="582" font-family="sans-serif" font-size="13" fill="#334155">5. Hai bên phối hợp kiểm tra hiện trạng kết cấu tòa nhà định kỳ 06 tháng/lần.</text>
      <text x="170" y="706" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#0F292E">ĐẠI DIỆN CHỦ NHÀ</text>
      <text x="170" y="760" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="600" fill="#0F292E">${safeCode}</text>
      <text x="500" y="706" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#0F292E">ĐẠI DIỆN ZIN HOME</text>
      <text x="500" y="760" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="600" fill="#0FA9B3">(Đã ký & đóng dấu)</text>
      <rect x="52" y="812" width="576" height="46" rx="8" fill="#F1F5F9"/>
      <text x="340" y="840" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#64748B">Bản scan mẫu · Bạn có thể tải tệp PDF hoặc ảnh chụp hợp đồng thật lên bất cứ lúc nào.</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  if (kind === 'cccd-front') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
      <rect width="640" height="400" rx="18" fill="#F4FAFB" stroke="#CBD5E1" stroke-width="2"/>
      <rect x="0" y="0" width="640" height="64" rx="18" fill="#0FA9B3"/>
      <rect x="0" y="40" width="640" height="24" fill="#0FA9B3"/>
      <text x="28" y="39" font-family="sans-serif" font-size="18" font-weight="700" fill="#FFFFFF">CĂN CƯỚC CÔNG DÂN · MẶT TRƯỚC (BẢN MẪU)</text>
      <rect x="28" y="96" width="136" height="176" rx="10" fill="#D9EFF1"/>
      <circle cx="96" cy="156" r="28" fill="#94A3B8"/>
      <path d="M52 246 C52 212, 140 212, 140 246" fill="#94A3B8"/>
      <text x="192" y="124" font-family="sans-serif" font-size="14" fill="#64748B">Họ và tên người thuê</text>
      <text x="192" y="152" font-family="sans-serif" font-size="22" font-weight="700" fill="#0F292E">${safeLabel}</text>
      <text x="192" y="192" font-family="sans-serif" font-size="14" fill="#64748B">Phòng lưu trú</text>
      <text x="192" y="218" font-family="monospace" font-size="18" font-weight="600" fill="#0FA9B3">${safeCode}</text>
      <text x="192" y="260" font-family="sans-serif" font-size="14" fill="#64748B">Số định danh cá nhân: 079098******</text>
      <rect x="28" y="308" width="584" height="58" rx="10" fill="#F1F5F9"/>
      <text x="44" y="343" font-family="sans-serif" font-size="13" fill="#475569">Tài liệu minh họa mặc định · Bạn có thể tải ảnh CCCD thật lên để thay thế.</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  if (kind === 'cccd-back') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
      <rect width="640" height="400" rx="18" fill="#F4FAFB" stroke="#CBD5E1" stroke-width="2"/>
      <rect x="28" y="28" width="584" height="48" rx="8" fill="#0F292E"/>
      <text x="48" y="58" font-family="sans-serif" font-size="16" font-weight="600" fill="#FFFFFF">CĂN CƯỚC CÔNG DÂN · MẶT SAU (BẢN MẪU)</text>
      <rect x="28" y="104" width="120" height="120" rx="8" fill="#D9EFF1"/>
      <text x="58" y="170" font-family="monospace" font-size="16" fill="#475569">QR</text>
      <text x="174" y="132" font-family="sans-serif" font-size="15" font-weight="600" fill="#0F292E">Chủ thể: ${safeLabel}</text>
      <text x="174" y="164" font-family="sans-serif" font-size="14" fill="#475569">Phòng: ${safeCode} · Đặc điểm nhận dạng đã đối chiếu</text>
      <text x="174" y="196" font-family="sans-serif" font-size="14" fill="#475569">Cục Cảnh sát QLHC về TTXH</text>
      <rect x="28" y="264" width="584" height="96" rx="10" fill="#F1F5F9"/>
      <text x="44" y="302" font-family="monospace" font-size="14" fill="#334155">IDVNM079098001234&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;</text>
      <text x="44" y="332" font-family="monospace" font-size="14" fill="#334155">9805121M2905124VNM&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;4</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="820" viewBox="0 0 640 820">
    <rect width="640" height="820" rx="14" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="2"/>
    <text x="320" y="58" text-anchor="middle" font-family="sans-serif" font-size="15" font-weight="700" fill="#0F292E">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</text>
    <text x="320" y="82" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#475569">Độc lập - Tự do - Hạnh phúc</text>
    <line x1="220" y1="96" x2="420" y2="96" stroke="#94A3B8" stroke-width="1.5"/>
    <text x="320" y="142" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="700" fill="#0FA9B3">HỢP ĐỒNG THUÊ PHÒNG TRỌ</text>
    <text x="48" y="196" font-family="sans-serif" font-size="15" font-weight="700" fill="#0F292E">BÊN A (BÊN CHO THUÊ): Hệ thống Zin Home</text>
    <text x="48" y="226" font-family="sans-serif" font-size="14" fill="#475569">Đại diện quản lý tòa nhà và bàn giao phòng đạt chuẩn.</text>
    <text x="48" y="274" font-family="sans-serif" font-size="15" font-weight="700" fill="#0F292E">BÊN B (BÊN THUÊ): ${safeLabel}</text>
    <text x="48" y="304" font-family="sans-serif" font-size="14" fill="#475569">Thuê căn phòng: ${safeCode} · Thời hạn hợp đồng 12 tháng.</text>
    <rect x="48" y="338" width="544" height="210" rx="10" fill="#F4FAFB" stroke="#D9EFF1"/>
    <text x="68" y="374" font-family="sans-serif" font-size="14" font-weight="600" fill="#0F292E">Điều khoản tóm tắt đã ký kết:</text>
    <text x="68" y="408" font-family="sans-serif" font-size="13" fill="#334155">1. Tiền thuê thanh toán từ ngày 01 - 05 hàng tháng.</text>
    <text x="68" y="438" font-family="sans-serif" font-size="13" fill="#334155">2. Tiền điện, nước tính theo chỉ số đồng hồ thực tế hàng tháng.</text>
    <text x="68" y="468" font-family="sans-serif" font-size="13" fill="#334155">3. Bên B tuân thủ quy định PCCC và khai báo tạm trú đúng hạn.</text>
    <text x="68" y="498" font-family="sans-serif" font-size="13" fill="#334155">4. Đặt cọc 01 tháng tiền phòng, hoàn trả khi bàn giao nguyên trạng.</text>
    <text x="150" y="630" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#0F292E">ĐẠI DIỆN BÊN A</text>
    <text x="150" y="690" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="600" fill="#0FA9B3">(Đã ký xác nhận)</text>
    <text x="480" y="630" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#0F292E">ĐẠI DIỆN BÊN B</text>
    <text x="480" y="690" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="600" fill="#0F292E">${safeLabel}</text>
    <rect x="48" y="742" width="544" height="44" rx="8" fill="#F1F5F9"/>
    <text x="320" y="769" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#64748B">Bản hợp đồng mẫu · Nhấn "Tải hợp đồng" để đính kèm ảnh chụp hoặc bản scan thật.</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
