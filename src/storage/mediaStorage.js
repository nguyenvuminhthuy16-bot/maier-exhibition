const DB_NAME = 'prussian_light_gallery_db';
const DB_VERSION = 1;
const STORE_ARTWORKS = 'artworks';
const STORE_SETTINGS = 'settings';
const LEGACY_LOCAL_STORAGE_KEY = 'prussian_light_curator_config_v2';

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_ARTWORKS)) {
        db.createObjectStore(STORE_ARTWORKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB.'));
  });
}

function runTx(storeName, mode, operation) {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        let resultValue;
        try {
          const req = operation(store);
          if (req && typeof req === 'object' && 'onsuccess' in req) {
            req.onsuccess = () => {
              resultValue = req.result;
            };
            req.onerror = () => reject(req.error);
          }
        } catch (err) {
          reject(err);
          return;
        }
        tx.oncomplete = () => {
          db.close();
          resolve(resultValue);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error || new Error('IndexedDB transaction failed.'));
        };
      }),
  );
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to convert Blob to Data URL.'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(dataUrl) {
  const res = await fetch(dataUrl);
  return res.blob();
}

/**
 * Optimizes an uploaded image file to <= 1600px longest edge so IndexedDB and
 * downloadable JSON backups stay nimble without sacrificing 3D gallery clarity.
 */
export function processImageFileToBlob(file) {
  return new Promise((resolve, reject) => {
    const objectPreviewUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(objectPreviewUrl);
      reject(new Error('Invalid image file.'));
    };
    img.onload = () => {
      const natW = img.naturalWidth || 1000;
      const natH = img.naturalHeight || 1000;
      const aspect = natW / natH;
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(natW, natH));
      const w = Math.max(64, Math.round(natW * scale));
      const h = Math.max(64, Math.round(natH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(objectPreviewUrl);
        resolve({ blob: file, objectUrl: URL.createObjectURL(file), aspect });
        return;
      }

      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(objectPreviewUrl);

      const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
      canvas.toBlob(
        (outBlob) => {
          if (!outBlob) {
            reject(new Error('Could not encode image.'));
            return;
          }
          resolve({
            blob: outBlob,
            objectUrl: URL.createObjectURL(outBlob),
            aspect,
          });
        },
        mime,
        0.88,
      );
    };
    img.src = objectPreviewUrl;
  });
}

export async function saveArtworkSlotRecord(artwork) {
  const key = String(artwork.id);
  const existing = await runTx(STORE_ARTWORKS, 'readonly', (store) => store.get(key));
  const record = {
    id: key,
    title: artwork.title,
    date: artwork.date,
    series: artwork.series,
    medium: artwork.medium,
    curatorialStory: artwork.curatorialStory,
    applyCyanotypeFilter: Boolean(artwork.applyCyanotypeFilter),
    imageAspect: artwork.imageAspect,
    imageBlob:
      artwork.imageBlob !== undefined
        ? artwork.imageBlob
        : existing?.imageBlob ?? null,
  };
  await runTx(STORE_ARTWORKS, 'readwrite', (store) => store.put(record));
}

export async function deleteArtworkSlotRecord(id) {
  await runTx(STORE_ARTWORKS, 'readwrite', (store) => store.delete(String(id)));
}

export async function saveExhibitionInfoRecord(info) {
  await runTx(STORE_SETTINGS, 'readwrite', (store) =>
    store.put({ key: 'exhibitionInfo', value: info }),
  );
}

export async function saveAudioConfigRecord(audioConfig) {
  const existing = await runTx(STORE_SETTINGS, 'readonly', (store) =>
    store.get('audioConfig'),
  );
  const nextVal = {
    fileName: audioConfig.fileName ?? null,
    mimeType: audioConfig.mimeType ?? null,
    sizeBytes: audioConfig.sizeBytes ?? 0,
    volume: typeof audioConfig.volume === 'number' ? audioConfig.volume : 0.65,
    useCustomAudio: Boolean(audioConfig.useCustomAudio),
    audioBlob:
      audioConfig.audioBlob !== undefined
        ? audioConfig.audioBlob
        : existing?.value?.audioBlob ?? null,
  };
  await runTx(STORE_SETTINGS, 'readwrite', (store) =>
    store.put({ key: 'audioConfig', value: nextVal }),
  );
}

export async function clearAllGalleryStorage() {
  await runTx(STORE_ARTWORKS, 'readwrite', (store) => store.clear());
  await runTx(STORE_SETTINGS, 'readwrite', (store) => store.clear());
  try {
    localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
  } catch {
    // Ignore storage access issues
  }
}

export async function fetchPublishedPreset() {
  try {
    const res = await fetch('/gallery-preset/manifest.json', { cache: 'no-store' });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return null;
    const data = await res.json();
    if (!data || typeof data !== 'object') return null;
    return data;
  } catch {
    return null;
  }
}

export async function fetchPresetStatus() {
  try {
    const res = await fetch('/api/preset/status', { cache: 'no-store' });
    if (!res.ok) {
      return { writable: false, updatedAt: null, customArtworkCount: 0 };
    }
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return { writable: false, updatedAt: null, customArtworkCount: 0 };
    }
    const data = await res.json();
    return {
      writable: Boolean(data?.writable),
      updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : null,
      customArtworkCount: Number(data?.customArtworkCount || 0),
    };
  } catch {
    return { writable: false, updatedAt: null, customArtworkCount: 0 };
  }
}

function cacheBustPresetUrl(url, versionTag) {
  if (!url || !versionTag) return url;
  if (url.startsWith('blob:') || url.startsWith('data:')) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}v=${encodeURIComponent(versionTag)}`;
}

/**
 * Hydrates artworks, exhibition metadata, and custom audio from:
 * 1) Local IndexedDB overrides (highest priority)
 * 2) Published preset (/gallery-preset/manifest.json)
 * 3) Built-in exhibition defaults
 */
export async function loadGalleryFromIndexedDB(baseExhibition, baseArtworks) {
  const [artworkRecords, exhibitionSetting, audioSetting, publishedPreset] =
    await Promise.all([
      runTx(STORE_ARTWORKS, 'readonly', (store) => store.getAll()).then(
        (res) => res || [],
      ),
      runTx(STORE_SETTINGS, 'readonly', (store) => store.get('exhibitionInfo')),
      runTx(STORE_SETTINGS, 'readonly', (store) => store.get('audioConfig')),
      fetchPublishedPreset(),
    ]);

  const hasPublishedPreset = Boolean(
    publishedPreset &&
      (publishedPreset.updatedAt ||
        publishedPreset.exhibitionInfo ||
        (Array.isArray(publishedPreset.artworks) &&
          publishedPreset.artworks.length > 0) ||
        publishedPreset.audio?.audioUrl),
  );
  const presetVersion = publishedPreset?.updatedAt || '';

  // One-time migration from legacy localStorage if IndexedDB has no records yet
  if (artworkRecords.length === 0 && !exhibitionSetting) {
    try {
      const legacyRaw = localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        const migratedInfo = {
          ...baseExhibition,
          ...(publishedPreset?.exhibitionInfo || {}),
          ...(parsed.exhibitionInfo || {}),
        };
        await saveExhibitionInfoRecord(migratedInfo);

        const patchMap = new Map(
          (parsed.artworks || []).map((item) => [String(item.id), item]),
        );
        const migratedArtworks = [];
        for (const base of baseArtworks) {
          const patch = patchMap.get(String(base.id));
          if (patch) {
            let imageBlob = null;
            let customImageUrl;
            if (patch.customImageUrl && String(patch.customImageUrl).startsWith('data:')) {
              imageBlob = await dataUrlToBlob(patch.customImageUrl);
              customImageUrl = URL.createObjectURL(imageBlob);
            }
            const merged = {
              ...base,
              ...patch,
              placement: base.placement,
              customImageUrl,
            };
            await saveArtworkSlotRecord({ ...merged, imageBlob });
            migratedArtworks.push(merged);
          } else {
            migratedArtworks.push({ ...base });
          }
        }
        return {
          exhibitionInfo: migratedInfo,
          artworks: migratedArtworks,
          audioState: {
            fileName: null,
            mimeType: null,
            sizeBytes: 0,
            volume: 0.65,
            useCustomAudio: false,
            audioUrl: null,
          },
          hasLocalOverrides: true,
          hasPublishedPreset,
        };
      }
    } catch {
      // Ignore legacy migration errors and fall back to preset/defaults
    }
  }

  const exhibitionInfo = {
    ...baseExhibition,
    ...(publishedPreset?.exhibitionInfo || {}),
    ...(exhibitionSetting?.value || {}),
  };

  const presetMap = new Map(
    (Array.isArray(publishedPreset?.artworks) ? publishedPreset.artworks : []).map(
      (item) => [String(item.id), item],
    ),
  );
  const recordMap = new Map(artworkRecords.map((rec) => [String(rec.id), rec]));

  const artworks = baseArtworks.map((base) => {
    const presetRec = presetMap.get(String(base.id));
    const localRec = recordMap.get(String(base.id));

    if (!presetRec && !localRec) return { ...base };

    const presetImageUrl = presetRec?.imageUrl
      ? cacheBustPresetUrl(presetRec.imageUrl, presetVersion)
      : undefined;
    const localImageUrl =
      localRec?.imageBlob instanceof Blob
        ? URL.createObjectURL(localRec.imageBlob)
        : undefined;

    return {
      ...base,
      title: localRec?.title ?? presetRec?.title ?? base.title,
      date: localRec?.date ?? presetRec?.date ?? base.date,
      series: localRec?.series ?? presetRec?.series ?? base.series,
      medium: localRec?.medium ?? presetRec?.medium ?? base.medium,
      curatorialStory:
        localRec?.curatorialStory ?? presetRec?.curatorialStory ?? base.curatorialStory,
      applyCyanotypeFilter:
        localRec?.applyCyanotypeFilter !== undefined
          ? Boolean(localRec.applyCyanotypeFilter)
          : presetRec?.applyCyanotypeFilter !== undefined
            ? Boolean(presetRec.applyCyanotypeFilter)
            : base.applyCyanotypeFilter,
      imageAspect:
        localRec?.imageAspect ?? presetRec?.imageAspect ?? base.imageAspect,
      customImageUrl: localImageUrl ?? presetImageUrl,
    };
  });

  const localAudio = audioSetting?.value;
  const presetAudio = publishedPreset?.audio;
  const hasLocalAudioRecord = Boolean(audioSetting && localAudio);

  let audioUrl = null;
  if (localAudio?.audioBlob instanceof Blob) {
    audioUrl = URL.createObjectURL(localAudio.audioBlob);
  } else if (presetAudio?.audioUrl) {
    audioUrl = cacheBustPresetUrl(presetAudio.audioUrl, presetVersion);
  }

  const fileName = hasLocalAudioRecord
    ? (localAudio.fileName ?? presetAudio?.fileName ?? null)
    : (presetAudio?.fileName ?? null);
  const mimeType = hasLocalAudioRecord
    ? (localAudio.mimeType ?? presetAudio?.mimeType ?? null)
    : (presetAudio?.mimeType ?? null);
  const sizeBytes = hasLocalAudioRecord
    ? (localAudio.sizeBytes ?? presetAudio?.sizeBytes ?? 0)
    : (presetAudio?.sizeBytes ?? 0);
  const volume =
    typeof localAudio?.volume === 'number'
      ? localAudio.volume
      : typeof presetAudio?.volume === 'number'
        ? presetAudio.volume
        : 0.65;
  const useCustomAudio = hasLocalAudioRecord
    ? Boolean(localAudio.useCustomAudio && audioUrl)
    : Boolean(presetAudio?.useCustomAudio && audioUrl);

  const hasLocalOverrides = Boolean(
    artworkRecords.length > 0 || exhibitionSetting || audioSetting,
  );

  return {
    exhibitionInfo,
    artworks,
    audioState: {
      fileName,
      mimeType,
      sizeBytes,
      volume,
      useCustomAudio,
      audioUrl,
    },
    hasLocalOverrides,
    hasPublishedPreset,
  };
}

export async function syncArtworkSlotToServer(artwork, imageBlob) {
  let imageDataUrl;
  if (imageBlob instanceof Blob) {
    imageDataUrl = await blobToDataUrl(imageBlob);
  } else if (artwork.customImageUrl && artwork.customImageUrl.startsWith('data:')) {
    imageDataUrl = artwork.customImageUrl;
  } else if (artwork.customImageUrl && artwork.customImageUrl.startsWith('blob:')) {
    const b = await dataUrlToBlob(artwork.customImageUrl);
    imageDataUrl = await blobToDataUrl(b);
  }

  const res = await fetch(`/api/preset/slot/${encodeURIComponent(String(artwork.id))}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: artwork.title,
      date: artwork.date,
      series: artwork.series,
      medium: artwork.medium,
      curatorialStory: artwork.curatorialStory,
      applyCyanotypeFilter: Boolean(artwork.applyCyanotypeFilter),
      imageAspect: artwork.imageAspect,
      ...(imageDataUrl ? { imageDataUrl } : {}),
    }),
  });
  return res.ok;
}

export async function deleteArtworkSlotFromServer(id) {
  const res = await fetch(`/api/preset/slot/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
  return res.ok;
}

export async function syncExhibitionInfoToServer(exhibitionInfo) {
  const res = await fetch('/api/preset/exhibition', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ exhibitionInfo }),
  });
  return res.ok;
}

export async function syncAudioConfigToServer(audioConfig) {
  let audioDataUrl;
  if (audioConfig.audioBlob instanceof Blob) {
    audioDataUrl = await blobToDataUrl(audioConfig.audioBlob);
  }
  const res = await fetch('/api/preset/audio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: audioConfig.fileName ?? null,
      mimeType: audioConfig.mimeType ?? null,
      sizeBytes: audioConfig.sizeBytes ?? 0,
      volume: typeof audioConfig.volume === 'number' ? audioConfig.volume : 0.65,
      useCustomAudio: Boolean(audioConfig.useCustomAudio),
      ...(audioDataUrl ? { audioDataUrl } : {}),
    }),
  });
  return res.ok;
}

export async function clearPublishedPresetOnServer() {
  const res = await fetch('/api/preset/all', { method: 'DELETE' });
  return res.ok;
}

export async function syncFullGalleryToServer(exhibitionInfo, artworks, audioState) {
  const artworkRecords =
    (await runTx(STORE_ARTWORKS, 'readonly', (store) => store.getAll())) || [];
  const recordMap = new Map(artworkRecords.map((r) => [String(r.id), r]));

  const serializedArtworks = await Promise.all(
    artworks.map(async (art) => {
      const rec = recordMap.get(String(art.id));
      let imageDataUrl;
      let keepExistingImage = false;

      if (rec?.imageBlob instanceof Blob) {
        imageDataUrl = await blobToDataUrl(rec.imageBlob);
      } else if (art.customImageUrl && art.customImageUrl.startsWith('data:')) {
        imageDataUrl = art.customImageUrl;
      } else if (art.customImageUrl && art.customImageUrl.startsWith('blob:')) {
        const b = await dataUrlToBlob(art.customImageUrl);
        imageDataUrl = await blobToDataUrl(b);
      } else if (art.customImageUrl && art.customImageUrl.startsWith('/gallery-preset/')) {
        keepExistingImage = true;
      }

      return {
        id: art.id,
        title: art.title,
        date: art.date,
        series: art.series,
        medium: art.medium,
        curatorialStory: art.curatorialStory,
        applyCyanotypeFilter: Boolean(art.applyCyanotypeFilter),
        imageAspect: art.imageAspect,
        imageDataUrl,
        keepExistingImage,
      };
    }),
  );

  const audioSetting = await runTx(STORE_SETTINGS, 'readonly', (store) =>
    store.get('audioConfig'),
  );
  const audioVal = audioSetting?.value || {};
  let audioDataUrl;
  if (audioVal.audioBlob instanceof Blob) {
    audioDataUrl = await blobToDataUrl(audioVal.audioBlob);
  } else if (audioState?.audioUrl && audioState.audioUrl.startsWith('blob:')) {
    const b = await dataUrlToBlob(audioState.audioUrl);
    audioDataUrl = await blobToDataUrl(b);
  }

  const res = await fetch('/api/preset/sync-all', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      exhibitionInfo,
      artworks: serializedArtworks,
      audio: {
        fileName: audioState?.fileName ?? audioVal.fileName ?? null,
        mimeType: audioState?.mimeType ?? audioVal.mimeType ?? null,
        sizeBytes: audioState?.sizeBytes ?? audioVal.sizeBytes ?? 0,
        volume:
          typeof audioState?.volume === 'number'
            ? audioState.volume
            : typeof audioVal.volume === 'number'
              ? audioVal.volume
              : 0.65,
        useCustomAudio: Boolean(audioState?.useCustomAudio ?? audioVal.useCustomAudio),
        ...(audioDataUrl ? { audioDataUrl } : {}),
      },
    }),
  });

  if (!res.ok) {
    throw new Error('Failed to sync gallery to publish bundle.');
  }
  return res.json();
}

/**
 * Bundles all 21 artwork customizations/images, exhibition/dedication info, and
 * custom audio track into one portable JSON backup payload.
 */
export async function buildFullBackupPayload(exhibitionInfo, artworks) {
  const artworkRecords =
    (await runTx(STORE_ARTWORKS, 'readonly', (store) => store.getAll())) || [];
  const recordMap = new Map(artworkRecords.map((r) => [String(r.id), r]));

  const serializedArtworks = await Promise.all(
    artworks.map(async (art) => {
      const rec = recordMap.get(String(art.id));
      let customImageDataUrl;
      if (rec?.imageBlob instanceof Blob) {
        customImageDataUrl = await blobToDataUrl(rec.imageBlob);
      } else if (art.customImageUrl && art.customImageUrl.startsWith('data:')) {
        customImageDataUrl = art.customImageUrl;
      } else if (art.customImageUrl) {
        const blob = await dataUrlToBlob(art.customImageUrl);
        customImageDataUrl = await blobToDataUrl(blob);
      }

      return {
        id: art.id,
        title: art.title,
        date: art.date,
        series: art.series,
        medium: art.medium,
        curatorialStory: art.curatorialStory,
        applyCyanotypeFilter: Boolean(art.applyCyanotypeFilter),
        imageAspect: art.imageAspect,
        customImageUrl: customImageDataUrl,
      };
    }),
  );

  const audioSetting = await runTx(STORE_SETTINGS, 'readonly', (store) =>
    store.get('audioConfig'),
  );
  const audioVal = audioSetting?.value || {};
  let audioDataUrl = null;
  if (audioVal.audioBlob instanceof Blob) {
    audioDataUrl = await blobToDataUrl(audioVal.audioBlob);
  } else {
    const preset = await fetchPublishedPreset();
    if (preset?.audio?.audioUrl) {
      try {
        const blob = await dataUrlToBlob(preset.audio.audioUrl);
        audioDataUrl = await blobToDataUrl(blob);
      } catch {
        audioDataUrl = null;
      }
    }
  }

  return {
    schema: 'prussian-light-gallery-backup',
    version: 2,
    exportedAt: new Date().toISOString(),
    exhibitionInfo,
    artworks: serializedArtworks,
    audio: {
      fileName: audioVal.fileName ?? null,
      mimeType: audioVal.mimeType ?? null,
      sizeBytes: audioVal.sizeBytes ?? 0,
      volume: typeof audioVal.volume === 'number' ? audioVal.volume : 0.65,
      useCustomAudio: Boolean(audioVal.useCustomAudio && audioDataUrl),
      audioDataUrl,
    },
  };
}

/**
 * Restores a full JSON backup directly into IndexedDB and returns hydrated
 * exhibitionInfo, artworks, and audioState for immediate 3D gallery updates.
 */
export async function restoreFullBackupPayload(rawJson, baseExhibition, baseArtworks) {
  const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.artworks)) {
    throw new Error('Invalid backup file format.');
  }

  await clearAllGalleryStorage();

  const mergedExhibition = {
    ...baseExhibition,
    ...(parsed.exhibitionInfo || {}),
  };
  await saveExhibitionInfoRecord(mergedExhibition);

  const patchMap = new Map(parsed.artworks.map((a) => [String(a.id), a]));
  const restoredArtworks = [];

  for (const base of baseArtworks) {
    const patch = patchMap.get(String(base.id));
    if (!patch) {
      restoredArtworks.push({ ...base });
      continue;
    }

    let imageBlob = null;
    let customImageUrl;
    if (patch.customImageUrl && typeof patch.customImageUrl === 'string') {
      imageBlob = await dataUrlToBlob(patch.customImageUrl);
      customImageUrl = URL.createObjectURL(imageBlob);
    }

    const merged = {
      ...base,
      title: patch.title ?? base.title,
      date: patch.date ?? base.date,
      series: patch.series ?? base.series,
      medium: patch.medium ?? base.medium,
      curatorialStory: patch.curatorialStory ?? base.curatorialStory,
      applyCyanotypeFilter:
        patch.applyCyanotypeFilter !== undefined
          ? Boolean(patch.applyCyanotypeFilter)
          : base.applyCyanotypeFilter,
      imageAspect: patch.imageAspect ?? base.imageAspect,
      customImageUrl,
    };

    await saveArtworkSlotRecord({ ...merged, imageBlob });
    restoredArtworks.push(merged);
  }

  const audioInput = parsed.audio || {};
  let audioBlob = null;
  let audioUrl = null;
  if (audioInput.audioDataUrl && typeof audioInput.audioDataUrl === 'string') {
    audioBlob = await dataUrlToBlob(audioInput.audioDataUrl);
    audioUrl = URL.createObjectURL(audioBlob);
  }

  const audioState = {
    fileName: audioInput.fileName ?? null,
    mimeType: audioInput.mimeType ?? null,
    sizeBytes: audioInput.sizeBytes ?? (audioBlob ? audioBlob.size : 0),
    volume: typeof audioInput.volume === 'number' ? audioInput.volume : 0.65,
    useCustomAudio: Boolean(audioInput.useCustomAudio && audioUrl),
    audioUrl,
  };

  await saveAudioConfigRecord({
    fileName: audioState.fileName,
    mimeType: audioState.mimeType,
    sizeBytes: audioState.sizeBytes,
    volume: audioState.volume,
    useCustomAudio: audioState.useCustomAudio,
    audioBlob,
  });

  return {
    exhibitionInfo: mergedExhibition,
    artworks: restoredArtworks,
    audioState,
  };
}
