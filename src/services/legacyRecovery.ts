import { initializeApp, getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { ArtworkItem } from '../components/ArtworkDisplays';
import { ExhibitionMeta } from '../components/GalleryManagerModal';
import { StoredAudioState, StoredLedVideoState } from './galleryService';

const LEGACY_DB_NAME = 'prussian_light_gallery_db';
const LEGACY_STORE_ARTWORKS = 'artworks';
const LEGACY_STORE_SETTINGS = 'settings';
const MAX_AUDIO_CHUNKS = 16;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export interface RecoveredArtworkAsset {
  slotId: string;
  pieceNumber: string;
  title: string;
  date?: string;
  series?: string;
  medium?: string;
  curatorialStory?: string;
  applyCyanotypeFilter?: boolean;
  imageAspect?: number;
  file: File | null;
  previewUrl: string | null;
}

export interface RecoveredAudioAsset {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  volume: number;
  useCustomAudio: boolean;
  file: File;
  previewUrl: string;
}

export interface RecoveredVideoAsset {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  volume: number;
  muted: boolean;
  playing: boolean;
  useCustomVideo: boolean;
  title: string;
  subtitle: string;
  file: File;
  previewUrl: string;
}

export interface LegacyRecoveryBundle {
  source: 'indexeddb' | 'firebase';
  exhibitionPatch: Partial<ExhibitionMeta> | null;
  artworks: RecoveredArtworkAsset[];
  audio: RecoveredAudioAsset | null;
  ledVideo: RecoveredVideoAsset | null;
  photoCount: number;
  editedSlotCount: number;
  quotaExceeded?: boolean;
  quotaUpgradeUrl?: string;
  message: string;
}

function getFirebaseServices() {
  const existing = getApps();
  const app = existing.length > 0 ? existing[0] : initializeApp(firebaseConfig);
  const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  const auth = getAuth(app);
  return { db, auth };
}

function isQuotaError(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return msg.includes('quota') || msg.includes('resource-exhausted');
}

function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  if (isQuotaError(error)) {
    throw new Error(error instanceof Error ? error.message : String(error));
  }
  const { auth } = getFirebaseServices();
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function dataUrlToFile(dataUrl: string, baseFileName: string): File | null {
  const match = /^data:([^;,]+)?(?:;base64)?,(.+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const mime = (match[1] || 'image/jpeg').toLowerCase();
  const raw = match[2];
  try {
    const binary = atob(raw.replace(/\s+/g, ''));
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const ext = mime.includes('png')
      ? '.png'
      : mime.includes('webp')
        ? '.webp'
        : mime.includes('mpeg') || mime.includes('mp3')
          ? '.mp3'
          : mime.includes('wav')
            ? '.wav'
            : mime.includes('ogg')
              ? '.ogg'
              : mime.includes('mp4')
                ? '.mp4'
                : '.jpg';
    const fileName = baseFileName.includes('.') ? baseFileName : `${baseFileName}${ext}`;
    return new File([bytes], fileName, { type: mime });
  } catch {
    return null;
  }
}

function blobToFile(blob: Blob, baseName: string, explicitMime?: string | null): File {
  const mime = blob.type || explicitMime || 'application/octet-stream';
  const ext = mime.includes('png')
    ? '.png'
    : mime.includes('webp')
      ? '.webp'
      : mime.includes('jpeg') || mime.includes('jpg')
        ? '.jpg'
        : mime.includes('mp4')
          ? '.mp4'
          : mime.includes('webm')
            ? '.webm'
            : mime.includes('quicktime')
              ? '.mov'
              : mime.includes('mpeg') || mime.includes('mp3')
                ? '.mp3'
                : mime.includes('wav')
                  ? '.wav'
                  : '';
  const name = baseName.includes('.') ? baseName : `${baseName}${ext}`;
  return new File([blob], name, { type: mime });
}

export function disposeRecoveryBundle(bundle: LegacyRecoveryBundle | null): void {
  if (!bundle) return;
  bundle.artworks.forEach((a) => {
    if (a.previewUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(a.previewUrl);
    }
  });
  if (bundle.audio?.previewUrl?.startsWith('blob:')) {
    URL.revokeObjectURL(bundle.audio.previewUrl);
  }
  if (bundle.ledVideo?.previewUrl?.startsWith('blob:')) {
    URL.revokeObjectURL(bundle.ledVideo.previewUrl);
  }
}

/**
 * Non-destructively checks if the legacy IndexedDB (`prussian_light_gallery_db`)
 * exists in the current browser and extracts any photos, audio, LED video, and texts.
 */
export async function recoverFromIndexedDB(
  baseArtworks: ArtworkItem[],
): Promise<LegacyRecoveryBundle> {
  if (typeof indexedDB === 'undefined') {
    return {
      source: 'indexeddb',
      exhibitionPatch: null,
      artworks: [],
      audio: null,
      ledVideo: null,
      photoCount: 0,
      editedSlotCount: 0,
      message: 'IndexedDB is not available in this browser.',
    };
  }

  // Use indexedDB.databases() if supported so we don't create an empty DB accidentally
  if (typeof indexedDB.databases === 'function') {
    const dbs = await indexedDB.databases();
    const exists = dbs.some((d) => d.name === LEGACY_DB_NAME);
    if (!exists) {
      return {
        source: 'indexeddb',
        exhibitionPatch: null,
        artworks: [],
        audio: null,
        ledVideo: null,
        photoCount: 0,
        editedSlotCount: 0,
        message:
          'No previous browser storage (prussian_light_gallery_db) found on this browser/device.',
      };
    }
  }

  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(LEGACY_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains(LEGACY_STORE_ARTWORKS)) {
        database.createObjectStore(LEGACY_STORE_ARTWORKS, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(LEGACY_STORE_SETTINGS)) {
        database.createObjectStore(LEGACY_STORE_SETTINGS, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open IndexedDB.'));
  });

  try {
    const readAllFromStore = (storeName: string): Promise<Record<string, unknown>[]> =>
      new Promise((resolve) => {
        if (!db.objectStoreNames.contains(storeName)) {
          resolve([]);
          return;
        }
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.getAll();
        req.onsuccess = () =>
          resolve(Array.isArray(req.result) ? (req.result as Record<string, unknown>[]) : []);
        req.onerror = () => resolve([]);
      });

    const [rawArtworks, rawSettings] = await Promise.all([
      readAllFromStore(LEGACY_STORE_ARTWORKS),
      readAllFromStore(LEGACY_STORE_SETTINGS),
    ]);

    const baseMap = new Map(baseArtworks.map((a) => [String(a.id), a]));
    const recoveredArtworks: RecoveredArtworkAsset[] = [];
    let photoCount = 0;

    for (const rec of rawArtworks) {
      const slotId = String(rec.id ?? '');
      if (!slotId) continue;
      const base = baseMap.get(slotId);
      const blob = rec.imageBlob instanceof Blob ? rec.imageBlob : null;
      const padded = slotId.padStart(2, '0');
      const file = blob ? blobToFile(blob, `slot-${padded}`) : null;
      const previewUrl = file ? URL.createObjectURL(file) : null;
      if (file) photoCount += 1;

      recoveredArtworks.push({
        slotId,
        pieceNumber: base?.pieceNumber || `${padded} / 27`,
        title: typeof rec.title === 'string' ? rec.title : base?.title || `Slot ${padded}`,
        date: typeof rec.date === 'string' ? rec.date : base?.date,
        series: typeof rec.series === 'string' ? rec.series : base?.series,
        medium: typeof rec.medium === 'string' ? rec.medium : base?.medium,
        curatorialStory:
          typeof rec.curatorialStory === 'string'
            ? rec.curatorialStory
            : base?.curatorialStory,
        applyCyanotypeFilter:
          typeof rec.applyCyanotypeFilter === 'boolean'
            ? rec.applyCyanotypeFilter
            : false,
        imageAspect: typeof rec.imageAspect === 'number' ? rec.imageAspect : undefined,
        file,
        previewUrl,
      });
    }

    recoveredArtworks.sort((a, b) => Number(a.slotId) - Number(b.slotId));

    const settingsMap = new Map<string, Record<string, unknown>>();
    for (const item of rawSettings) {
      if (typeof item.key === 'string' && item.value && typeof item.value === 'object') {
        settingsMap.set(item.key, item.value as Record<string, unknown>);
      }
    }

    const ex = settingsMap.get('exhibitionInfo');
    const exhibitionPatch: Partial<ExhibitionMeta> | null = ex
      ? {
          title: typeof ex.title === 'string' ? ex.title : undefined,
          subtitle: typeof ex.subtitle === 'string' ? ex.subtitle : undefined,
          artist: typeof ex.artist === 'string' ? ex.artist : undefined,
          curatorName: typeof ex.curatorName === 'string' ? ex.curatorName : undefined,
          mirrorQuote: typeof ex.mirrorQuote === 'string' ? ex.mirrorQuote : undefined,
          dedication: typeof ex.dedication === 'string' ? ex.dedication : undefined,
          dedicationLetter:
            typeof ex.dedicationLetter === 'string' ? ex.dedicationLetter : undefined,
          institution: typeof ex.institution === 'string' ? ex.institution : undefined,
          dates: typeof ex.dates === 'string' ? ex.dates : undefined,
        }
      : null;

    let audio: RecoveredAudioAsset | null = null;
    const rawAudio = settingsMap.get('audioConfig');
    if (rawAudio && rawAudio.audioBlob instanceof Blob) {
      const audioName =
        typeof rawAudio.fileName === 'string' && rawAudio.fileName
          ? rawAudio.fileName
          : 'recovered-gallery-audio.mp3';
      const audioFile = blobToFile(
        rawAudio.audioBlob,
        audioName,
        typeof rawAudio.mimeType === 'string' ? rawAudio.mimeType : 'audio/mpeg',
      );
      audio = {
        fileName: audioFile.name,
        mimeType: audioFile.type || 'audio/mpeg',
        sizeBytes: audioFile.size,
        volume: typeof rawAudio.volume === 'number' ? rawAudio.volume : 0.65,
        useCustomAudio: Boolean(rawAudio.useCustomAudio ?? true),
        file: audioFile,
        previewUrl: URL.createObjectURL(audioFile),
      };
    }

    let ledVideo: RecoveredVideoAsset | null = null;
    const rawLed = settingsMap.get('ledVideoConfig');
    if (rawLed && rawLed.videoBlob instanceof Blob) {
      const vidName =
        typeof rawLed.fileName === 'string' && rawLed.fileName
          ? rawLed.fileName
          : 'recovered-led-video.mp4';
      const vidFile = blobToFile(
        rawLed.videoBlob,
        vidName,
        typeof rawLed.mimeType === 'string' ? rawLed.mimeType : 'video/mp4',
      );
      ledVideo = {
        fileName: vidFile.name,
        mimeType: vidFile.type || 'video/mp4',
        sizeBytes: vidFile.size,
        volume: typeof rawLed.volume === 'number' ? rawLed.volume : 0.6,
        muted: typeof rawLed.muted === 'boolean' ? rawLed.muted : true,
        playing: typeof rawLed.playing === 'boolean' ? rawLed.playing : true,
        useCustomVideo: Boolean(rawLed.useCustomVideo ?? true),
        title: typeof rawLed.title === 'string' ? rawLed.title : 'Traces of Sun & Tide',
        subtitle:
          typeof rawLed.subtitle === 'string'
            ? rawLed.subtitle
            : 'Looping Cyanotype Film Study',
        file: vidFile,
        previewUrl: URL.createObjectURL(vidFile),
      };
    }

    const foundAnything =
      photoCount > 0 || recoveredArtworks.length > 0 || Boolean(audio) || Boolean(ledVideo) || Boolean(exhibitionPatch);

    return {
      source: 'indexeddb',
      exhibitionPatch,
      artworks: recoveredArtworks,
      audio,
      ledVideo,
      photoCount,
      editedSlotCount: recoveredArtworks.length,
      message: foundAnything
        ? `Found ${photoCount} photo(s)${ledVideo ? ', 1 LED video' : ''}${audio ? ', 1 audio track' : ''} in this browser's IndexedDB.`
        : 'No previous uploads found in IndexedDB on this browser.',
    };
  } finally {
    db.close();
  }
}

/**
 * Reads previously saved exhibition photos, stories, and audio from Firebase Firestore
 * (`settings/exhibition`, `artworks`, `settings/audio`, `audio_chunks`).
 * Only invoked manually by the curator so visitor traffic consumes zero Firestore quota.
 */
export async function recoverFromFirebaseFirestore(
  baseArtworks: ArtworkItem[],
): Promise<LegacyRecoveryBundle> {
  const { db } = getFirebaseServices();
  const quotaUpgradeUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;

  try {
    let exhibitionSnap;
    try {
      exhibitionSnap = await getDoc(doc(db, 'settings', 'exhibition'));
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, 'settings/exhibition');
    }

    let artworksSnap;
    try {
      artworksSnap = await getDocs(collection(db, 'artworks'));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'artworks');
    }

    let audioSnap;
    try {
      audioSnap = await getDoc(doc(db, 'settings', 'audio'));
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, 'settings/audio');
    }

    let exhibitionPatch: Partial<ExhibitionMeta> | null = null;
    if (exhibitionSnap.exists()) {
      const d = exhibitionSnap.data();
      exhibitionPatch = {
        title: typeof d.title === 'string' ? d.title : undefined,
        subtitle: typeof d.subtitle === 'string' ? d.subtitle : undefined,
        artist: typeof d.artist === 'string' ? d.artist : undefined,
        curatorName: typeof d.curatorName === 'string' ? d.curatorName : undefined,
        mirrorQuote: typeof d.mirrorQuote === 'string' ? d.mirrorQuote : undefined,
        dedication: typeof d.dedication === 'string' ? d.dedication : undefined,
        dedicationLetter:
          typeof d.dedicationLetter === 'string' ? d.dedicationLetter : undefined,
        institution: typeof d.institution === 'string' ? d.institution : undefined,
        dates: typeof d.dates === 'string' ? d.dates : undefined,
      };
    }

    const baseMap = new Map(baseArtworks.map((a) => [String(a.id), a]));
    const recoveredArtworks: RecoveredArtworkAsset[] = [];
    let photoCount = 0;

    artworksSnap.forEach((docSnap) => {
      const d = docSnap.data();
      const slotId = String(d.slotId || docSnap.id);
      const base = baseMap.get(slotId);
      const padded = slotId.padStart(2, '0');
      const dataUrl = typeof d.imageDataUrl === 'string' ? d.imageDataUrl : '';
      const file = dataUrl ? dataUrlToFile(dataUrl, `slot-${padded}`) : null;
      const previewUrl = file ? URL.createObjectURL(file) : null;
      if (file) photoCount += 1;

      recoveredArtworks.push({
        slotId,
        pieceNumber: base?.pieceNumber || `${padded} / 27`,
        title: typeof d.title === 'string' ? d.title : base?.title || `Slot ${padded}`,
        date: typeof d.date === 'string' ? d.date : base?.date,
        series: typeof d.series === 'string' ? d.series : base?.series,
        medium: typeof d.medium === 'string' ? d.medium : base?.medium,
        curatorialStory:
          typeof d.curatorialStory === 'string'
            ? d.curatorialStory
            : base?.curatorialStory,
        applyCyanotypeFilter:
          typeof d.applyCyanotypeFilter === 'boolean'
            ? d.applyCyanotypeFilter
            : false,
        imageAspect: typeof d.imageAspect === 'number' ? d.imageAspect : undefined,
        file,
        previewUrl,
      });
    });

    recoveredArtworks.sort((a, b) => Number(a.slotId) - Number(b.slotId));

    let audio: RecoveredAudioAsset | null = null;
    if (audioSnap.exists()) {
      const a = audioSnap.data();
      const chunkCount = typeof a.chunkCount === 'number' ? a.chunkCount : 0;
      const useCustomAudio = Boolean(a.useCustomAudio);
      if (useCustomAudio && chunkCount > 0 && chunkCount <= MAX_AUDIO_CHUNKS) {
        const chunkPromises = Array.from({ length: chunkCount }, (_, idx) =>
          getDoc(doc(db, 'audio_chunks', String(idx))).catch((error) =>
            handleFirestoreError(error, OperationType.GET, `audio_chunks/${idx}`),
          ),
        );
        const chunkSnaps = await Promise.all(chunkPromises);
        const parts: string[] = [];
        let allPresent = true;
        for (const snap of chunkSnaps) {
          if (!snap.exists() || typeof snap.data()?.data !== 'string') {
            allPresent = false;
            break;
          }
          parts.push(snap.data().data);
        }
        if (allPresent && parts.length === chunkCount) {
          const audioFileName =
            typeof a.fileName === 'string' && a.fileName
              ? a.fileName
              : 'recovered-gallery-audio.mp3';
          const audioFile = dataUrlToFile(parts.join(''), audioFileName);
          if (audioFile) {
            audio = {
              fileName: audioFile.name,
              mimeType: audioFile.type || 'audio/mpeg',
              sizeBytes: audioFile.size,
              volume: typeof a.volume === 'number' ? a.volume : 0.65,
              useCustomAudio: true,
              file: audioFile,
              previewUrl: URL.createObjectURL(audioFile),
            };
          }
        }
      }
    }

    return {
      source: 'firebase',
      exhibitionPatch,
      artworks: recoveredArtworks,
      audio,
      ledVideo: null,
      photoCount,
      editedSlotCount: recoveredArtworks.length,
      message:
        photoCount > 0 || recoveredArtworks.length > 0 || audio || exhibitionPatch
          ? `Recovered ${photoCount} photo(s)${audio ? ', 1 audio track' : ''}${exhibitionPatch ? ', and exhibition texts' : ''} from Firebase Firestore!`
          : 'Firebase Firestore returned 0 saved custom artworks.',
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const isQuota =
      rawMsg.toLowerCase().includes('quota') ||
      rawMsg.toLowerCase().includes('resource-exhausted');

    if (isQuota) {
      return {
        source: 'firebase',
        exhibitionPatch: null,
        artworks: [],
        audio: null,
        ledVideo: null,
        photoCount: 0,
        editedSlotCount: 0,
        quotaExceeded: true,
        quotaUpgradeUrl,
        message:
          'Firebase Firestore free daily read quota is still exceeded right now. Quota resets the next day, or you can open the browser where you originally uploaded the files and click "Recover from Browser Storage (IndexedDB)" below.',
      };
    }

    throw err;
  }
}

export function mergeRecoveredBundleIntoState(
  bundle: LegacyRecoveryBundle,
  currentExhibition: ExhibitionMeta,
  currentArtworks: ArtworkItem[],
  currentAudio: StoredAudioState,
  currentLed: StoredLedVideoState,
): {
  exhibitionInfo: ExhibitionMeta;
  artworks: ArtworkItem[];
  audioState: StoredAudioState;
  ledVideoState: StoredLedVideoState;
} {
  const nextExhibition: ExhibitionMeta = bundle.exhibitionPatch
    ? {
        ...currentExhibition,
        ...Object.fromEntries(
          Object.entries(bundle.exhibitionPatch).filter(([, v]) => v !== undefined),
        ),
      }
    : currentExhibition;

  const recMap = new Map(bundle.artworks.map((r) => [String(r.slotId), r]));
  const nextArtworks = currentArtworks.map((art) => {
    const rec = recMap.get(String(art.id));
    if (!rec) return art;
    return {
      ...art,
      title: rec.title || art.title,
      date: rec.date ?? art.date,
      series: rec.series ?? art.series,
      medium: rec.medium ?? art.medium,
      curatorialStory: rec.curatorialStory ?? art.curatorialStory,
      applyCyanotypeFilter:
        rec.applyCyanotypeFilter ?? art.applyCyanotypeFilter,
      imageAspect: rec.imageAspect ?? art.imageAspect,
    };
  });

  return {
    exhibitionInfo: nextExhibition,
    artworks: nextArtworks,
    audioState: currentAudio,
    ledVideoState: currentLed,
  };
}
