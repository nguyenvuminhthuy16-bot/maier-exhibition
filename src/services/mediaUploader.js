const MAX_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_AUDIO_BYTES = 20 * 1024 * 1024; // 20 MB
const MAX_VIDEO_BYTES = 80 * 1024 * 1024; // 80 MB

const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

const ALLOWED_AUDIO_EXT = /\.(mp3|wav|ogg|m4a|aac|webm|flac)$/i;
const ALLOWED_VIDEO_EXT = /\.(mp4|webm|mov|m4v)$/i;

function readEnvValue(key) {
  const raw = import.meta.env?.[key];
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.startsWith('your-') ||
    trimmed.startsWith('MY_')
  ) {
    return '';
  }
  return trimmed;
}

export function getCloudinaryConfigStatus() {
  const cloudName = readEnvValue('VITE_CLOUDINARY_CLOUD_NAME');
  const uploadPreset = readEnvValue('VITE_CLOUDINARY_UPLOAD_PRESET');
  const configured = Boolean(cloudName && uploadPreset);
  return {
    configured,
    cloudName: cloudName || null,
    uploadPreset: uploadPreset || null,
  };
}

export function isCloudinaryConfigured() {
  return getCloudinaryConfigStatus().configured;
}

/**
 * Inserts f_auto,q_auto (plus safe max-width bounding) into Cloudinary image URLs
 * without double-injecting transformations if already present.
 */
export function optimizeCloudinaryImageUrl(url) {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    const isCloudinary =
      parsed.hostname === 'res.cloudinary.com' ||
      parsed.hostname.endsWith('.cloudinary.com');
    if (!isCloudinary) {
      return trimmed;
    }

    const marker = '/image/upload/';
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) {
      return trimmed;
    }

    const afterMarker = parsed.pathname.slice(idx + marker.length);
    if (
      afterMarker.startsWith('f_auto') ||
      afterMarker.includes(',f_auto') ||
      afterMarker.includes('/f_auto')
    ) {
      return parsed.toString();
    }

    const prefix = parsed.pathname.slice(0, idx + marker.length);
    parsed.pathname = `${prefix}f_auto,q_auto,w_1800,c_limit/${afterMarker}`;
    return parsed.toString();
  } catch {
    return '';
  }
}

export function measureImageAspect(file) {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || 1000;
      const h = img.naturalHeight || 1000;
      URL.revokeObjectURL(objectUrl);
      resolve(w / h);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(1);
    };
    img.src = objectUrl;
  });
}

function validateImageFile(file) {
  if (!(file instanceof File)) {
    throw new Error('Please choose a valid image file.');
  }
  if (file.size <= 0) {
    throw new Error('Selected image file is empty.');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Image exceeds the 25 MB upload limit.');
  }
  const mime = (file.type || '').toLowerCase();
  const extOk = /\.(jpe?g|png|webp|gif|avif)$/i.test(file.name);
  if (!ALLOWED_IMAGE_MIME.has(mime) && !extOk) {
    throw new Error('Unsupported image format. Please use JPG, PNG, WebP, or AVIF.');
  }
}

function validateAudioFile(file) {
  if (!(file instanceof File)) {
    throw new Error('Please choose a valid audio file.');
  }
  if (file.size <= 0) {
    throw new Error('Selected audio file is empty.');
  }
  if (file.size > MAX_AUDIO_BYTES) {
    throw new Error('Audio track exceeds the 20 MB upload limit.');
  }
  const mime = (file.type || '').toLowerCase();
  if (!mime.startsWith('audio/') && !ALLOWED_AUDIO_EXT.test(file.name)) {
    throw new Error('Unsupported audio format. Please use MP3, WAV, OGG, or M4A.');
  }
}

function validateVideoFile(file) {
  if (!(file instanceof File)) {
    throw new Error('Please choose a valid video file.');
  }
  if (file.size <= 0) {
    throw new Error('Selected video file is empty.');
  }
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error('Video exceeds the 80 MB upload limit.');
  }
  const mime = (file.type || '').toLowerCase();
  if (!mime.startsWith('video/') && !ALLOWED_VIDEO_EXT.test(file.name)) {
    throw new Error('Unsupported video format. Please use MP4, WebM, or MOV.');
  }
}

function performUnsignedCloudinaryUpload(
  file,
  resourceType,
  folder,
  onProgress,
) {
  const { configured, cloudName, uploadPreset } = getCloudinaryConfigStatus();
  if (!configured || !cloudName || !uploadPreset) {
    return Promise.reject(
      new Error('Cloudinary environment variables are not configured.'),
    );
  }

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
    cloudName,
  )}/${resourceType}/upload`;

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', uploadPreset);
  if (folder) {
    formData.append('folder', folder);
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);

    if (typeof onProgress === 'function') {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
          onProgress(pct);
        }
      };
    }

    xhr.onload = () => {
      let payload = null;
      try {
        payload = JSON.parse(xhr.responseText || '{}');
      } catch {
        payload = null;
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        const msg =
          payload?.error?.message ||
          `Cloudinary upload failed (${xhr.status}). Check your unsigned upload preset.`;
        reject(new Error(msg));
        return;
      }

      const secureUrl =
        typeof payload?.secure_url === 'string' ? payload.secure_url : '';
      if (!secureUrl.startsWith('https://')) {
        reject(new Error('Cloudinary did not return a valid HTTPS URL.'));
        return;
      }

      if (typeof onProgress === 'function') {
        onProgress(100);
      }

      resolve({
        secureUrl,
        width: typeof payload?.width === 'number' ? payload.width : 0,
        height: typeof payload?.height === 'number' ? payload.height : 0,
        bytes: typeof payload?.bytes === 'number' ? payload.bytes : file.size,
      });
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'Network error while uploading to Cloudinary. Please check your connection and try again.',
        ),
      );
    };

    xhr.send(formData);
  });
}

/**
 * Uploads an artwork image directly to Cloudinary using an unsigned preset
 * and returns the f_auto,q_auto optimized HTTPS URL.
 * Falls back to a local session preview URL when Cloudinary keys are unset.
 */
export async function uploadImageToCloudinary(file, options = {}) {
  validateImageFile(file);
  const measuredAspect = await measureImageAspect(file);

  if (!isCloudinaryConfigured()) {
    const localUrl = URL.createObjectURL(file);
    return {
      url: localUrl,
      optimizedUrl: localUrl,
      aspect: measuredAspect,
      width: 0,
      height: 0,
      bytes: file.size,
      isCloudHosted: false,
    };
  }

  const folder = options.folder || 'prussian-light/artworks';
  const uploaded = await performUnsignedCloudinaryUpload(file, 'image', folder);
  const optimizedUrl = optimizeCloudinaryImageUrl(uploaded.secureUrl) || uploaded.secureUrl;
  const aspect =
    uploaded.width > 0 && uploaded.height > 0
      ? uploaded.width / uploaded.height
      : measuredAspect;

  return {
    url: uploaded.secureUrl,
    optimizedUrl,
    aspect,
    width: uploaded.width,
    height: uploaded.height,
    bytes: uploaded.bytes,
    isCloudHosted: true,
  };
}

/**
 * Uploads custom background audio (.mp3, .wav, .ogg, .m4a) to Cloudinary (/video/upload)
 * and returns the secure HTTPS streaming URL.
 */
export async function uploadAudioToCloudinary(file, options = {}) {
  validateAudioFile(file);

  if (!isCloudinaryConfigured()) {
    const localUrl = URL.createObjectURL(file);
    return {
      url: localUrl,
      fileName: file.name,
      mimeType: file.type || 'audio/mpeg',
      sizeBytes: file.size,
      isCloudHosted: false,
    };
  }

  const folder = options.folder || 'prussian-light/audio';
  const uploaded = await performUnsignedCloudinaryUpload(
    file,
    'video',
    folder,
    options.onProgress,
  );

  return {
    url: uploaded.secureUrl,
    fileName: file.name,
    mimeType: file.type || 'audio/mpeg',
    sizeBytes: uploaded.bytes,
    isCloudHosted: true,
  };
}

/**
 * Uploads an MP4/WebM/MOV video for the 9:16 Instagram Reel LED Video Wall to Cloudinary (/video/upload).
 */
export async function uploadVideoToCloudinary(file, options = {}) {
  validateVideoFile(file);

  if (!isCloudinaryConfigured()) {
    const localUrl = URL.createObjectURL(file);
    return {
      url: localUrl,
      fileName: file.name,
      mimeType: file.type || 'video/mp4',
      sizeBytes: file.size,
      isCloudHosted: false,
    };
  }

  const folder = options.folder || 'prussian-light/led-video';
  const uploaded = await performUnsignedCloudinaryUpload(file, 'video', folder);

  return {
    url: uploaded.secureUrl,
    fileName: file.name,
    mimeType: file.type || 'video/mp4',
    sizeBytes: uploaded.bytes,
    isCloudHosted: true,
  };
}
