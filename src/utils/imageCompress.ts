/**
 * Browser-side image resizing and JPEG compression for grocery receipts & Hema screenshots.
 * Produces compact `data:image/jpeg;base64,...` payloads suitable for Cloudflare Workers.
 */

const MAX_RAW_FILE_BYTES = 20 * 1024 * 1024; // 20 MB hard guard
const TARGET_MAX_DATA_URL_LENGTH = 1_400_000; // ~1 MB binary payload after base64

function isLikelyImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) {
    return true;
  }
  return /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(file.name);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('无法解析该图片文件，请尝试更换 JPG 或 PNG 格式图片'));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('读取图片数据失败'));
      }
    };
    reader.onerror = () => reject(new Error('读取图片文件失败，请重试'));
    reader.readAsDataURL(file);
  });
}

export async function compressImageToDataUrl(
  file: File,
  maxDimension = 1280,
  quality = 0.82
): Promise<string> {
  if (!file) {
    throw new Error('未选择图片文件');
  }

  if (!isLikelyImageFile(file)) {
    throw new Error('请选择有效的图片文件（支持 JPG、PNG、WebP 截图或照片）');
  }

  if (file.size === 0) {
    throw new Error('图片文件为空，请重新选择或粘贴截图');
  }

  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('原始图片超过 20MB，请裁剪或缩小后再上传');
  }

  const safeMaxDim = Math.max(256, Math.round(maxDimension));
  const clampedQuality = Math.min(0.95, Math.max(0.3, quality));

  let objectUrl: string | null = null;
  let img: HTMLImageElement;

  try {
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      objectUrl = URL.createObjectURL(file);
      img = await loadImageElement(objectUrl);
    } else {
      const rawUrl = await readFileAsDataUrl(file);
      img = await loadImageElement(rawUrl);
    }
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }

  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  if (!naturalWidth || !naturalHeight) {
    throw new Error('无法读取图片尺寸，请检查图片是否损坏');
  }

  let targetWidth = naturalWidth;
  let targetHeight = naturalHeight;
  const longestSide = Math.max(naturalWidth, naturalHeight);

  if (longestSide > safeMaxDim) {
    const scale = safeMaxDim / longestSide;
    targetWidth = Math.max(1, Math.round(naturalWidth * scale));
    targetHeight = Math.max(1, Math.round(naturalHeight * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('当前浏览器不支持 Canvas 图片压缩');
  }

  // Paint white backdrop first so transparent PNG screenshots don't turn black in JPEG
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  let dataUrl = canvas.toDataURL('image/jpeg', clampedQuality);

  // Secondary gentle step-down for very dense/tall grocery screenshots
  if (dataUrl.length > TARGET_MAX_DATA_URL_LENGTH && clampedQuality > 0.65) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.65);
  }

  if (!dataUrl.startsWith('data:image/jpeg;base64,')) {
    throw new Error('图片压缩失败，请重试');
  }

  return dataUrl;
}
