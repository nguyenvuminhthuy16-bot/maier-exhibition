import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  CAMERA_PRESETS,
  EXHIBITION_INFO,
  INITIAL_WELCOME_CAMERA,
  artworksData,
} from './data/artworksData';
import { GalleryScene } from './components/GalleryScene';
import { CameraPreset, GalleryUI } from './components/GalleryUI';
import { ArtworkItem, getEffectiveDimensions } from './components/ArtworkDisplays';
import { CameraPoseSnapshot, CameraTarget } from './components/GalleryController';
import { DestinationRipple } from './components/FloorWaypoints';
import { ExhibitionMeta } from './components/GalleryManagerModal';
import { JoystickVector } from './components/MobileJoystick';
import { ambientSoundscape } from './audio/ambientSoundscape';
import {
  CloudSyncStatus,
  StoredAudioState,
  StoredLedVideoState,
  buildBackupPayload,
  fetchExhibitionConfig,
  getDefaultStaticImageUrl,
  getPublicVisitorUrl,
  hasConfiguredAdminKey,
  isSupabaseConfigured,
  lockAdminSession,
  parseBackupPayload,
  publishExhibitionConfig,
  resetExhibitionConfig,
  resolveInitialAdminMode,
  saveExhibitionConfig,
} from './services/galleryService';
import {
  isCloudinaryConfigured,
  uploadAudioToCloudinary,
  uploadImageToCloudinary,
  uploadVideoToCloudinary,
} from './services/mediaUploader';
import {
  LegacyRecoveryBundle,
  mergeRecoveredBundleIntoState,
} from './services/legacyRecovery';
import {
  CURVED_WALL_CONFIG,
  LED_VIDEO_WALL_CONFIG,
  getCurvedWallNormal,
  getCurvedWallPoint,
  resolvePlayerCollision,
} from './three/galleryGeometry';

const BASE_EXHIBITION = EXHIBITION_INFO as ExhibitionMeta;
const BASE_ARTWORKS: ArtworkItem[] = (artworksData as ArtworkItem[]).map((art) => ({
  ...art,
  defaultImageUrl: art.defaultImageUrl || getDefaultStaticImageUrl(art.id),
}));

const DEFAULT_AUDIO_STATE: StoredAudioState = {
  fileName: null,
  mimeType: null,
  sizeBytes: 0,
  volume: 0.65,
  useCustomAudio: false,
  audioUrl: null,
};

const DEFAULT_LED_VIDEO_STATE: StoredLedVideoState = {
  fileName: null,
  mimeType: null,
  sizeBytes: 0,
  volume: 0.6,
  muted: true,
  playing: true,
  useCustomVideo: false,
  videoUrl: null,
  title: 'Traces of Sun & Tide',
  subtitle: 'Looping Cyanotype Film Study · Upload MP4 / WebM in Gallery Manager',
};

function computeArtworkFocusView(
  artwork: ArtworkItem,
  currentCamPos: [number, number, number],
): {
  position: [number, number, number];
  lookAt: [number, number, number];
} {
  const { widthM, heightM } = getEffectiveDimensions(artwork);
  const viewDist = Math.max(1.55, Math.max(widthM, heightM) * 1.48);

  if (artwork.placement.kind === 'curved') {
    const pt = getCurvedWallPoint(artwork.placement.t, new THREE.Vector3());
    const n = getCurvedWallNormal(
      artwork.placement.t,
      artwork.placement.side,
      new THREE.Vector3(),
    );
    const surfaceOffset = CURVED_WALL_CONFIG.thickness / 2 + 0.08;
    const wallDist = surfaceOffset + viewDist;
    const [rx, rz] = resolvePlayerCollision(
      pt.x + n.x * wallDist,
      pt.z + n.z * wallDist,
      0.42,
    );
    return {
      position: [rx, artwork.placement.y, rz],
      lookAt: [
        pt.x + n.x * surfaceOffset,
        artwork.placement.y,
        pt.z + n.z * surfaceOffset,
      ],
    };
  }

  if (artwork.placement.kind === 'wall') {
    const [wx, wy, wz] = artwork.placement.position;
    const nx = Math.sin(artwork.placement.rotationY);
    const nz = Math.cos(artwork.placement.rotationY);
    const [rx, rz] = resolvePlayerCollision(wx + nx * viewDist, wz + nz * viewDist, 0.42);
    return {
      position: [rx, wy, rz],
      lookAt: [wx + nx * 0.08, wy, wz + nz * 0.08],
    };
  }

  const [fx, fy, fz] = artwork.placement.position;
  const frontNx = Math.sin(artwork.placement.rotationY);
  const frontNz = Math.cos(artwork.placement.rotationY);
  const toCamX = currentCamPos[0] - fx;
  const toCamZ = currentCamPos[2] - fz;
  const dot = toCamX * frontNx + toCamZ * frontNz;
  const sideSign = dot >= 0 ? 1 : -1;

  const targetCamX = fx + frontNx * sideSign * viewDist;
  const targetCamZ = fz + frontNz * sideSign * viewDist;
  const [rx, rz] = resolvePlayerCollision(targetCamX, targetCamZ, 0.42);
  const focusY = THREE.MathUtils.clamp(fy, 1.25, 3.25);

  return {
    position: [rx, focusY, rz],
    lookAt: [fx, fy, fz],
  };
}

export default function App() {
  const [exhibitionInfo, setExhibitionInfo] = useState<ExhibitionMeta>(() => ({
    ...BASE_EXHIBITION,
  }));
  const [artworks, setArtworks] = useState<ArtworkItem[]>(() =>
    BASE_ARTWORKS.map((a) => ({ ...a })),
  );
  const [audioState, setAudioState] = useState<StoredAudioState>(DEFAULT_AUDIO_STATE);
  const [ledVideoState, setLedVideoState] =
    useState<StoredLedVideoState>(DEFAULT_LED_VIDEO_STATE);

  const [isAdmin, setIsAdmin] = useState<boolean>(() => resolveInitialAdminMode());
  const adminLockAvailable = useMemo(() => hasConfiguredAdminKey(), []);
  const visitorUrl = useMemo(() => getPublicVisitorUrl(), []);

  const [entered, setEntered] = useState(false);
  const [activePreset, setActivePreset] = useState<string | null>('entrance');
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [selectedArtworkId, setSelectedArtworkId] = useState<number | string | null>(null);
  const [ledFocused, setLedFocused] = useState(false);
  const [managerOpen, setManagerOpen] = useState(false);
  const [managerTab, setManagerTab] = useState<'artworks' | 'exhibition' | 'audio' | 'led'>(
    'artworks',
  );
  const [presentationMode, setPresentationMode] = useState(false);
  const [soundPlaying, setSoundPlaying] = useState(false);
  const [showJoystick, setShowJoystick] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.innerWidth < 768 ||
      window.matchMedia('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0
    );
  });
  const [cameraTarget, setCameraTarget] = useState<CameraTarget | null>(null);
  const [activeRipple, setActiveRipple] = useState<DestinationRipple | null>(null);

  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>(() => ({
    supabaseConfigured: isSupabaseConfigured(),
    cloudinaryConfigured: isCloudinaryConfigured(),
    cloudReady: false,
    tableMissing: false,
    schemaFixNeeded: false,
    hasCloudData: false,
    hasPublishedData: false,
    hasUnpublishedChanges: false,
    cloudCustomCount: 0,
    lastSyncedAt: null,
    publishedAt: null,
    syncing: false,
    publishing: false,
    error: null,
  }));

  const targetCounterRef = useRef(1);
  const joystickRef = useRef<JoystickVector>({ x: 0, y: 0 });
  const supabaseSyncTimerRef = useRef<number | null>(null);

  const latestStateRef = useRef({
    exhibitionInfo,
    artworks,
    audioState,
    ledVideoState,
  });
  latestStateRef.current = {
    exhibitionInfo,
    artworks,
    audioState,
    ledVideoState,
  };

  const cameraPoseRef = useRef<CameraPoseSnapshot>({
    position: INITIAL_WELCOME_CAMERA.position as [number, number, number],
    lookAt: INITIAL_WELCOME_CAMERA.lookAt as [number, number, number],
  });

  const returnRoomPoseRef = useRef<CameraPoseSnapshot | null>(null);

  const selectedArtwork =
    selectedArtworkId !== null
      ? artworks.find((a) => String(a.id) === String(selectedArtworkId)) ?? null
      : null;

  // Automatically fetch `exhibition_config` from Supabase on load or role switch:
  // - Visitor View-Only Mode strictly reads `'published'` (never `'draft'`).
  // - Admin Mode reads `'draft'` (falling back to `'published'`/`'main'`).
  useEffect(() => {
    let active = true;

    void fetchExhibitionConfig(
      BASE_EXHIBITION,
      BASE_ARTWORKS,
      DEFAULT_AUDIO_STATE,
      DEFAULT_LED_VIDEO_STATE,
      { targetRole: isAdmin ? 'admin' : 'visitor' },
    ).then((snapshot) => {
      if (!active) return;
      latestStateRef.current = {
        exhibitionInfo: snapshot.exhibitionInfo,
        artworks: snapshot.artworks,
        audioState: snapshot.audioState,
        ledVideoState: snapshot.ledVideoState,
      };
      setExhibitionInfo(snapshot.exhibitionInfo);
      setArtworks(snapshot.artworks);
      setAudioState(snapshot.audioState);
      setLedVideoState(snapshot.ledVideoState);
      setCloudStatus(snapshot.status);

      ambientSoundscape.setVolume(snapshot.audioState.volume);
      ambientSoundscape.setCustomAudio(
        snapshot.audioState.audioUrl,
        snapshot.audioState.useCustomAudio,
      );
    });

    return () => {
      active = false;
    };
  }, [isAdmin]);

  useEffect(() => {
    const unsub = ambientSoundscape.subscribe((playing) => {
      setSoundPlaying(playing);
    });
    return () => {
      unsub();
      ambientSoundscape.dispose();
    };
  }, []);

  const persistSnapshotToSupabase = useCallback(
    async (snapshot?: {
      exhibitionInfo: ExhibitionMeta;
      artworks: ArtworkItem[];
      audioState: StoredAudioState;
      ledVideoState: StoredLedVideoState;
    }) => {
      if (!isAdmin || !isSupabaseConfigured()) return;
      const target = snapshot ?? latestStateRef.current;

      setCloudStatus((prev) => ({ ...prev, syncing: true, error: null }));
      try {
        const res = await saveExhibitionConfig({
          ...target,
          baseArtworks: BASE_ARTWORKS,
        });
        setCloudStatus((prev) => ({
          ...prev,
          supabaseConfigured: true,
          cloudinaryConfigured: isCloudinaryConfigured(),
          cloudReady: true,
          tableMissing: false,
          schemaFixNeeded: false,
          hasCloudData: true,
          hasUnpublishedChanges: true,
          cloudCustomCount: res.customArtworkCount,
          lastSyncedAt: res.updatedAt,
          syncing: false,
          error: null,
        }));
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Could not save exhibition_config draft to Supabase.';
        setCloudStatus((prev) => ({
          ...prev,
          syncing: false,
          tableMissing: msg.includes('does not exist'),
          schemaFixNeeded:
            msg.includes('does not exist') ||
            msg.includes('schema') ||
            msg.includes('column') ||
            msg.includes('RLS'),
          error: msg,
        }));
      }
    },
    [isAdmin],
  );

  const scheduleSupabaseSync = useCallback(
    (delayMs = 500) => {
      if (!isAdmin || !isSupabaseConfigured()) return;
      if (supabaseSyncTimerRef.current !== null) {
        window.clearTimeout(supabaseSyncTimerRef.current);
      }
      supabaseSyncTimerRef.current = window.setTimeout(() => {
        supabaseSyncTimerRef.current = null;
        void persistSnapshotToSupabase();
      }, delayMs);
    },
    [isAdmin, persistSnapshotToSupabase],
  );

  const issueCameraTarget = useCallback(
    (
      position: [number, number, number],
      lookAt?: [number, number, number],
      preserveLook = false,
    ) => {
      targetCounterRef.current += 1;
      setCameraTarget({
        position,
        lookAt,
        preserveLook,
        id: targetCounterRef.current,
      });
    },
    [],
  );

  const handleEnter = useCallback(() => {
    setEntered(true);
    const entrance = CAMERA_PRESETS[0] as CameraPreset;
    setActivePreset(entrance.id);
    issueCameraTarget(entrance.position, entrance.lookAt, false);
  }, [issueCameraTarget]);

  const handleSelectPreset = useCallback(
    (preset: CameraPreset) => {
      setSelectedArtworkId(null);
      setLedFocused(preset.id === 'ledwall');
      returnRoomPoseRef.current = null;
      setActivePreset(preset.id);
      issueCameraTarget(preset.position, preset.lookAt, false);
    },
    [issueCameraTarget],
  );

  const handleFloorTap = useCallback(
    (x: number, z: number) => {
      if (!entered || managerOpen) return;
      const [rx, rz] = resolvePlayerCollision(x, z, 0.48);
      setActivePreset(null);
      setSelectedArtworkId(null);
      setLedFocused(false);
      returnRoomPoseRef.current = null;
      setActiveRipple({ x: rx, z: rz, startedAt: performance.now() });
      issueCameraTarget([rx, 1.65, rz], undefined, true);
    },
    [entered, managerOpen, issueCameraTarget],
  );

  const handleSelectArtwork = useCallback(
    (artwork: ArtworkItem) => {
      if (selectedArtworkId === null) {
        returnRoomPoseRef.current = {
          position: [...cameraPoseRef.current.position],
          lookAt: [...cameraPoseRef.current.lookAt],
        };
      }
      setSelectedArtworkId(artwork.id);
      setLedFocused(false);
      setActivePreset(null);
      const focusView = computeArtworkFocusView(artwork, cameraPoseRef.current.position);
      issueCameraTarget(focusView.position, focusView.lookAt, false);
    },
    [selectedArtworkId, issueCameraTarget],
  );

  const handleFocusArtworkFromManager = useCallback(
    (artwork: ArtworkItem) => {
      setManagerOpen(false);
      handleSelectArtwork(artwork);
    },
    [handleSelectArtwork],
  );

  const handleFocusDedication = useCallback(() => {
    setSelectedArtworkId(null);
    setLedFocused(false);
    setActivePreset(null);
    const [rx, rz] = resolvePlayerCollision(-3.5, 12.85, 0.42);
    issueCameraTarget([rx, 1.84, rz], [-3.5, 1.86, 10.14], false);
  }, [issueCameraTarget]);

  const handleSelectLedWall = useCallback(() => {
    setSelectedArtworkId(null);
    setLedFocused(true);
    setActivePreset('ledwall');
    const [lx, ly, lz] = LED_VIDEO_WALL_CONFIG.position;
    const [rx, rz] = resolvePlayerCollision(2.6, lz, 0.45);
    issueCameraTarget([rx, 1.84, rz], [lx, ly, lz], false);
  }, [issueCameraTarget]);

  const handleStepArtwork = useCallback(
    (direction: -1 | 1) => {
      if (selectedArtworkId === null) return;
      const idx = artworks.findIndex((a) => String(a.id) === String(selectedArtworkId));
      const nextIdx = (idx + direction + artworks.length) % artworks.length;
      const nextArt = artworks[nextIdx];
      setSelectedArtworkId(nextArt.id);
      setLedFocused(false);
      setActivePreset(null);
      const focusView = computeArtworkFocusView(nextArt, cameraPoseRef.current.position);
      issueCameraTarget(focusView.position, focusView.lookAt, false);
    },
    [selectedArtworkId, artworks, issueCameraTarget],
  );

  const handleReturnToRoom = useCallback(() => {
    setSelectedArtworkId(null);
    setLedFocused(false);
    if (returnRoomPoseRef.current) {
      const saved = returnRoomPoseRef.current;
      returnRoomPoseRef.current = null;
      const [rx, rz] = resolvePlayerCollision(saved.position[0], saved.position[2], 0.48);
      issueCameraTarget([rx, 1.65, rz], [saved.lookAt[0], 1.65, saved.lookAt[2]], false);
    } else {
      const [rx, rz] = resolvePlayerCollision(
        cameraPoseRef.current.position[0],
        cameraPoseRef.current.position[2],
        0.48,
      );
      issueCameraTarget(
        [rx, 1.65, rz],
        [cameraPoseRef.current.lookAt[0], 1.65, cameraPoseRef.current.lookAt[2]],
        false,
      );
    }
  }, [issueCameraTarget]);

  const handleSyncToSupabase = useCallback(async () => {
    if (!isAdmin) return;
    await persistSnapshotToSupabase(latestStateRef.current);
  }, [isAdmin, persistSnapshotToSupabase]);

  const handlePublishLive = useCallback(async () => {
    if (!isAdmin) {
      throw new Error('Visitor View-Only mode cannot publish changes.');
    }
    if (!isSupabaseConfigured()) {
      throw new Error(
        'Supabase is not configured. Add VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY to publish live for visitors.',
      );
    }
    if (supabaseSyncTimerRef.current !== null) {
      window.clearTimeout(supabaseSyncTimerRef.current);
      supabaseSyncTimerRef.current = null;
    }

    setCloudStatus((prev) => ({ ...prev, publishing: true, error: null }));
    try {
      const res = await publishExhibitionConfig({
        ...latestStateRef.current,
        baseArtworks: BASE_ARTWORKS,
      });
      setCloudStatus((prev) => ({
        ...prev,
        supabaseConfigured: true,
        cloudinaryConfigured: isCloudinaryConfigured(),
        cloudReady: true,
        tableMissing: false,
        schemaFixNeeded: false,
        hasCloudData: true,
        hasPublishedData: true,
        hasUnpublishedChanges: false,
        cloudCustomCount: res.customArtworkCount,
        lastSyncedAt: res.publishedAt,
        publishedAt: res.publishedAt,
        syncing: false,
        publishing: false,
        error: null,
      }));
      return res;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to publish exhibition to Supabase.';
      setCloudStatus((prev) => ({
        ...prev,
        publishing: false,
        tableMissing: msg.includes('does not exist'),
        schemaFixNeeded:
          msg.includes('does not exist') ||
          msg.includes('schema') ||
          msg.includes('column') ||
          msg.includes('RLS'),
        error: msg,
      }));
      throw err;
    }
  }, [isAdmin]);

  const handleLockAdmin = useCallback(() => {
    if (!adminLockAvailable) return;
    setManagerOpen(false);
    setPresentationMode(false);
    lockAdminSession();
    setIsAdmin(false);
  }, [adminLockAvailable]);

  const handleUpdateExhibitionInfo = useCallback(
    (patch: Partial<ExhibitionMeta>) => {
      if (!isAdmin) return;
      const next = { ...latestStateRef.current.exhibitionInfo, ...patch };
      latestStateRef.current = { ...latestStateRef.current, exhibitionInfo: next };
      setExhibitionInfo(next);
      scheduleSupabaseSync(550);
    },
    [isAdmin, scheduleSupabaseSync],
  );

  const handleUpdateArtwork = useCallback(
    (id: number | string, patch: Partial<ArtworkItem>) => {
      if (!isAdmin) return;
      const nextArtworks = latestStateRef.current.artworks.map((art) =>
        String(art.id) === String(id) ? { ...art, ...patch } : art,
      );
      latestStateRef.current = { ...latestStateRef.current, artworks: nextArtworks };
      setArtworks(nextArtworks);
      scheduleSupabaseSync(550);
    },
    [isAdmin, scheduleSupabaseSync],
  );

  const handleReplaceArtworkPhoto = useCallback(
    async (id: number | string, file: File) => {
      if (!isAdmin) return;
      const uploaded = await uploadImageToCloudinary(file, {
        folder: 'prussian-light/artworks',
      });

      const nextArtworks = latestStateRef.current.artworks.map((art) => {
        if (String(art.id) !== String(id)) return art;
        if (art.customImageUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(art.customImageUrl);
        }
        return {
          ...art,
          customImageUrl: uploaded.optimizedUrl,
          imageAspect: uploaded.aspect,
          applyCyanotypeFilter: art.applyCyanotypeFilter ?? false,
        };
      });

      const nextSnapshot = {
        ...latestStateRef.current,
        artworks: nextArtworks,
      };
      latestStateRef.current = nextSnapshot;
      setArtworks(nextArtworks);

      await persistSnapshotToSupabase(nextSnapshot);
    },
    [isAdmin, persistSnapshotToSupabase],
  );

  const handleBatchUploadPhotos = useCallback(
    async (files: FileList, startSlotId: number | string) => {
      if (!isAdmin) return { count: 0 };
      const currentArtworks = latestStateRef.current.artworks;
      const fileArr = Array.from(files).sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true }),
      );
      const startIndex = Math.max(
        0,
        currentArtworks.findIndex((a) => String(a.id) === String(startSlotId)),
      );

      const usedSlotIndices = new Set<number>();
      const assignments = new Map<number, File>();
      const unnumbered: File[] = [];

      for (const file of fileArr) {
        const match = file.name.match(/^0*(\d{1,2})(?:\b|_|-|\.)/);
        const num = match ? Number(match[1]) : NaN;
        if (!Number.isNaN(num) && num >= 1 && num <= currentArtworks.length) {
          const targetIdx = currentArtworks.findIndex((a) => Number(a.id) === num);
          if (targetIdx >= 0 && !usedSlotIndices.has(targetIdx)) {
            usedSlotIndices.add(targetIdx);
            assignments.set(targetIdx, file);
            continue;
          }
        }
        unnumbered.push(file);
      }

      let cursor = startIndex;
      for (const file of unnumbered) {
        while (usedSlotIndices.has(cursor) && cursor < currentArtworks.length) {
          cursor += 1;
        }
        if (cursor >= currentArtworks.length) break;
        usedSlotIndices.add(cursor);
        assignments.set(cursor, file);
        cursor += 1;
      }

      const uploadedMap = new Map<string, { url: string; aspect: number }>();
      for (const [idx, file] of assignments.entries()) {
        const uploaded = await uploadImageToCloudinary(file, {
          folder: 'prussian-light/artworks',
        });
        uploadedMap.set(String(currentArtworks[idx].id), {
          url: uploaded.optimizedUrl,
          aspect: uploaded.aspect,
        });
      }

      const nextArtworks = currentArtworks.map((art) => {
        const up = uploadedMap.get(String(art.id));
        if (!up) return art;
        if (art.customImageUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(art.customImageUrl);
        }
        return {
          ...art,
          customImageUrl: up.url,
          imageAspect: up.aspect,
          applyCyanotypeFilter: art.applyCyanotypeFilter ?? false,
        };
      });

      const nextSnapshot = {
        ...latestStateRef.current,
        artworks: nextArtworks,
      };
      latestStateRef.current = nextSnapshot;
      setArtworks(nextArtworks);

      if (uploadedMap.size > 0) {
        await persistSnapshotToSupabase(nextSnapshot);
      }

      return { count: uploadedMap.size };
    },
    [isAdmin, persistSnapshotToSupabase],
  );

  const handleResetArtworkSlot = useCallback(
    (id: number | string) => {
      if (!isAdmin) return;
      const base = BASE_ARTWORKS.find((a) => String(a.id) === String(id));
      if (!base) return;

      const nextArtworks = latestStateRef.current.artworks.map((art) => {
        if (String(art.id) !== String(id)) return art;
        if (art.customImageUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(art.customImageUrl);
        }
        return { ...base };
      });

      const nextSnapshot = {
        ...latestStateRef.current,
        artworks: nextArtworks,
      };
      latestStateRef.current = nextSnapshot;
      setArtworks(nextArtworks);

      void persistSnapshotToSupabase(nextSnapshot);
    },
    [isAdmin, persistSnapshotToSupabase],
  );

  const handleUploadAudioTrack = useCallback(
    async (file: File, onProgress?: (percent: number) => void) => {
      if (!isAdmin) return;
      const uploaded = await uploadAudioToCloudinary(file, {
        folder: 'prussian-light/audio',
        onProgress,
      });

      const prevAudio = latestStateRef.current.audioState;
      if (prevAudio.audioUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(prevAudio.audioUrl);
      }

      const nextAudio: StoredAudioState = {
        fileName: uploaded.fileName,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
        volume: prevAudio.volume,
        useCustomAudio: true,
        audioUrl: uploaded.url,
      };

      ambientSoundscape.setCustomAudio(nextAudio.audioUrl, true);
      ambientSoundscape.setVolume(nextAudio.volume);

      const nextSnapshot = {
        ...latestStateRef.current,
        audioState: nextAudio,
      };
      latestStateRef.current = nextSnapshot;
      setAudioState(nextAudio);

      await persistSnapshotToSupabase(nextSnapshot);
    },
    [isAdmin, persistSnapshotToSupabase],
  );

  const handleChangeAudioVolume = useCallback(
    (volume: number) => {
      ambientSoundscape.setVolume(volume);
      if (!isAdmin) return;
      const nextAudio = { ...latestStateRef.current.audioState, volume };
      latestStateRef.current = { ...latestStateRef.current, audioState: nextAudio };
      setAudioState(nextAudio);
      scheduleSupabaseSync(450);
    },
    [isAdmin, scheduleSupabaseSync],
  );

  const handleUseDefaultAmbientAudio = useCallback(() => {
    if (!isAdmin) return;
    const prev = latestStateRef.current.audioState;
    const nextAudio: StoredAudioState = { ...prev, useCustomAudio: false };
    ambientSoundscape.setCustomAudio(prev.audioUrl, false);

    const nextSnapshot = {
      ...latestStateRef.current,
      audioState: nextAudio,
    };
    latestStateRef.current = nextSnapshot;
    setAudioState(nextAudio);

    void persistSnapshotToSupabase(nextSnapshot);
  }, [isAdmin, persistSnapshotToSupabase]);

  const handleUploadLedVideo = useCallback(
    async (file: File) => {
      if (!isAdmin) return;
      const uploaded = await uploadVideoToCloudinary(file, {
        folder: 'prussian-light/led-video',
      });

      const prevLed = latestStateRef.current.ledVideoState;
      if (prevLed.videoUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(prevLed.videoUrl);
      }

      const nextLed: StoredLedVideoState = {
        ...prevLed,
        fileName: uploaded.fileName,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
        useCustomVideo: true,
        playing: true,
        videoUrl: uploaded.url,
        title:
          prevLed.title === DEFAULT_LED_VIDEO_STATE.title
            ? file.name.replace(/\.[^.]+$/, '')
            : prevLed.title,
      };

      const nextSnapshot = {
        ...latestStateRef.current,
        ledVideoState: nextLed,
      };
      latestStateRef.current = nextSnapshot;
      setLedVideoState(nextLed);

      await persistSnapshotToSupabase(nextSnapshot);
    },
    [isAdmin, persistSnapshotToSupabase],
  );

  const handleUpdateLedVideoConfig = useCallback(
    (patch: Partial<StoredLedVideoState>) => {
      if (!isAdmin) {
        // Visitors may only toggle local playback/mute without touching Supabase
        const visitorPatch: Partial<StoredLedVideoState> = {};
        if (typeof patch.playing === 'boolean') visitorPatch.playing = patch.playing;
        if (typeof patch.muted === 'boolean') visitorPatch.muted = patch.muted;
        if (typeof patch.volume === 'number') visitorPatch.volume = patch.volume;
        const nextLed = { ...latestStateRef.current.ledVideoState, ...visitorPatch };
        latestStateRef.current = { ...latestStateRef.current, ledVideoState: nextLed };
        setLedVideoState(nextLed);
        return;
      }
      const nextLed = { ...latestStateRef.current.ledVideoState, ...patch };
      latestStateRef.current = { ...latestStateRef.current, ledVideoState: nextLed };
      setLedVideoState(nextLed);
      scheduleSupabaseSync(450);
    },
    [isAdmin, scheduleSupabaseSync],
  );

  const handleUseDefaultLedMotion = useCallback(() => {
    if (!isAdmin) return;
    const nextLed: StoredLedVideoState = {
      ...latestStateRef.current.ledVideoState,
      useCustomVideo: false,
      playing: true,
    };
    const nextSnapshot = {
      ...latestStateRef.current,
      ledVideoState: nextLed,
    };
    latestStateRef.current = nextSnapshot;
    setLedVideoState(nextLed);
    void persistSnapshotToSupabase(nextSnapshot);
  }, [isAdmin, persistSnapshotToSupabase]);

  const handleExportFullBackup = useCallback(async () => {
    const payload = buildBackupPayload(latestStateRef.current);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'prussian-light-gallery-backup.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, []);

  const handleImportFullBackup = useCallback(
    async (file: File) => {
      if (!isAdmin) return;
      const text = await file.text();
      const restored = parseBackupPayload(
        text,
        BASE_EXHIBITION,
        BASE_ARTWORKS,
        DEFAULT_AUDIO_STATE,
        DEFAULT_LED_VIDEO_STATE,
      );

      latestStateRef.current.artworks.forEach((a) => {
        if (a.customImageUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(a.customImageUrl);
        }
      });
      if (latestStateRef.current.audioState.audioUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(latestStateRef.current.audioState.audioUrl);
      }
      if (latestStateRef.current.ledVideoState.videoUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(latestStateRef.current.ledVideoState.videoUrl);
      }

      latestStateRef.current = restored;
      setArtworks(restored.artworks);
      setExhibitionInfo(restored.exhibitionInfo);
      setAudioState(restored.audioState);
      setLedVideoState(restored.ledVideoState);

      ambientSoundscape.setVolume(restored.audioState.volume);
      ambientSoundscape.setCustomAudio(
        restored.audioState.audioUrl,
        restored.audioState.useCustomAudio,
      );

      await persistSnapshotToSupabase(restored);
    },
    [isAdmin, persistSnapshotToSupabase],
  );

  const handleApplyRecoveredBundle = useCallback(
    async (
      bundle: LegacyRecoveryBundle,
    ): Promise<{ uploadedPhotos: number; hasAudio: boolean; hasVideo: boolean }> => {
      if (!isAdmin) return { uploadedPhotos: 0, hasAudio: false, hasVideo: false };
      const merged = mergeRecoveredBundleIntoState(
        bundle,
        latestStateRef.current.exhibitionInfo,
        latestStateRef.current.artworks,
        latestStateRef.current.audioState,
        latestStateRef.current.ledVideoState,
      );

      let uploadedPhotos = 0;
      const uploadedImageMap = new Map<string, { url: string; aspect: number }>();
      for (const rec of bundle.artworks) {
        if (!rec.file) continue;
        const uploaded = await uploadImageToCloudinary(rec.file, {
          folder: 'prussian-light/artworks',
        });
        uploadedImageMap.set(String(rec.slotId), {
          url: uploaded.optimizedUrl,
          aspect: uploaded.aspect,
        });
        uploadedPhotos += 1;
      }

      const nextArtworks = merged.artworks.map((art) => {
        const up = uploadedImageMap.get(String(art.id));
        if (!up) return art;
        if (art.customImageUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(art.customImageUrl);
        }
        return {
          ...art,
          customImageUrl: up.url,
          imageAspect: up.aspect,
        };
      });

      let nextAudio = merged.audioState;
      let hasAudio = false;
      if (bundle.audio?.file) {
        const uploadedAudio = await uploadAudioToCloudinary(bundle.audio.file, {
          folder: 'prussian-light/audio',
        });
        if (nextAudio.audioUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(nextAudio.audioUrl);
        }
        nextAudio = {
          fileName: uploadedAudio.fileName,
          mimeType: uploadedAudio.mimeType,
          sizeBytes: uploadedAudio.sizeBytes,
          volume: bundle.audio.volume,
          useCustomAudio: bundle.audio.useCustomAudio,
          audioUrl: uploadedAudio.url,
        };
        hasAudio = true;
      }

      let nextLed = merged.ledVideoState;
      let hasVideo = false;
      if (bundle.ledVideo?.file) {
        const uploadedVideo = await uploadVideoToCloudinary(bundle.ledVideo.file, {
          folder: 'prussian-light/led-video',
        });
        if (nextLed.videoUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(nextLed.videoUrl);
        }
        nextLed = {
          ...nextLed,
          fileName: uploadedVideo.fileName,
          mimeType: uploadedVideo.mimeType,
          sizeBytes: uploadedVideo.sizeBytes,
          volume: bundle.ledVideo.volume,
          muted: bundle.ledVideo.muted,
          playing: bundle.ledVideo.playing,
          useCustomVideo: bundle.ledVideo.useCustomVideo,
          videoUrl: uploadedVideo.url,
          title: bundle.ledVideo.title || nextLed.title,
          subtitle: bundle.ledVideo.subtitle || nextLed.subtitle,
        };
        hasVideo = true;
      }

      const nextSnapshot = {
        exhibitionInfo: merged.exhibitionInfo,
        artworks: nextArtworks,
        audioState: nextAudio,
        ledVideoState: nextLed,
      };

      latestStateRef.current = nextSnapshot;
      setExhibitionInfo(nextSnapshot.exhibitionInfo);
      setArtworks(nextSnapshot.artworks);
      setAudioState(nextSnapshot.audioState);
      setLedVideoState(nextSnapshot.ledVideoState);

      ambientSoundscape.setVolume(nextSnapshot.audioState.volume);
      ambientSoundscape.setCustomAudio(
        nextSnapshot.audioState.audioUrl,
        nextSnapshot.audioState.useCustomAudio,
      );

      if (isSupabaseConfigured()) {
        await persistSnapshotToSupabase(nextSnapshot);
      }

      return { uploadedPhotos, hasAudio, hasVideo };
    },
    [isAdmin, persistSnapshotToSupabase],
  );

  const handleResetAllDefaults = useCallback(async () => {
    if (!isAdmin) return;
    latestStateRef.current.artworks.forEach((a) => {
      if (a.customImageUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(a.customImageUrl);
      }
    });
    if (latestStateRef.current.audioState.audioUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(latestStateRef.current.audioState.audioUrl);
    }
    if (latestStateRef.current.ledVideoState.videoUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(latestStateRef.current.ledVideoState.videoUrl);
    }

    const defaultArtworks = BASE_ARTWORKS.map((a) => ({ ...a }));
    const defaultExhibition = { ...BASE_EXHIBITION };
    const defaultAudio = { ...DEFAULT_AUDIO_STATE };
    const defaultLed = { ...DEFAULT_LED_VIDEO_STATE };

    latestStateRef.current = {
      exhibitionInfo: defaultExhibition,
      artworks: defaultArtworks,
      audioState: defaultAudio,
      ledVideoState: defaultLed,
    };

    setArtworks(defaultArtworks);
    setExhibitionInfo(defaultExhibition);
    setAudioState(defaultAudio);
    setLedVideoState(defaultLed);
    ambientSoundscape.setVolume(DEFAULT_AUDIO_STATE.volume);
    ambientSoundscape.setCustomAudio(null, false);

    if (isSupabaseConfigured()) {
      setCloudStatus((prev) => ({ ...prev, syncing: true, error: null }));
      try {
        const res = await resetExhibitionConfig(
          BASE_EXHIBITION,
          BASE_ARTWORKS,
          DEFAULT_AUDIO_STATE,
          DEFAULT_LED_VIDEO_STATE,
        );
        setCloudStatus((prev) => ({
          ...prev,
          cloudCustomCount: 0,
          hasCloudData: false,
          hasUnpublishedChanges: true,
          lastSyncedAt: res.updatedAt,
          syncing: false,
          error: null,
        }));
      } catch (err) {
        setCloudStatus((prev) => ({
          ...prev,
          syncing: false,
          error: err instanceof Error ? err.message : 'Could not reset Supabase draft config.',
        }));
      }
    }
  }, [isAdmin]);

  const handleToggleSound = useCallback(() => {
    ambientSoundscape.toggle();
  }, []);

  const handleTogglePresentationMode = useCallback(() => {
    if (!isAdmin) return;
    setPresentationMode((prev) => {
      const next = !prev;
      if (next) setManagerOpen(false);
      return next;
    });
  }, [isAdmin]);

  const handleManualMove = useCallback(() => {
    setActivePreset(null);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (isTyping) return;

      if (!entered) {
        if (e.key === 'Enter') handleEnter();
        return;
      }
      if (isAdmin && managerOpen) {
        if (e.key === 'Escape') {
          setManagerOpen(false);
        }
        return;
      }
      if (e.key === 'Escape' && selectedArtworkId !== null) {
        handleReturnToRoom();
      } else if (e.key === 'h' || e.key === 'H') {
        setHudCollapsed((prev) => !prev);
      } else if (isAdmin && e.shiftKey && (e.key === 'm' || e.key === 'M')) {
        handleTogglePresentationMode();
      } else if (selectedArtworkId !== null && e.key === '[') {
        handleStepArtwork(-1);
      } else if (selectedArtworkId !== null && e.key === ']') {
        handleStepArtwork(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    entered,
    isAdmin,
    managerOpen,
    selectedArtworkId,
    handleEnter,
    handleReturnToRoom,
    handleStepArtwork,
    handleTogglePresentationMode,
  ]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#EAE6DE]">
      <GalleryScene
        entered={entered}
        paused={isAdmin && managerOpen}
        cameraTarget={cameraTarget}
        cameraPoseRef={cameraPoseRef}
        joystickRef={joystickRef}
        artworks={artworks}
        exhibitionInfo={exhibitionInfo}
        selectedArtworkId={selectedArtworkId}
        activeRipple={activeRipple}
        onSelectArtwork={handleSelectArtwork}
        onFocusDedication={handleFocusDedication}
        onFloorTap={handleFloorTap}
        onManualMove={handleManualMove}
        ledVideoState={ledVideoState}
        onSelectLedWall={handleSelectLedWall}
      />

      <GalleryUI
        isAdmin={isAdmin}
        adminLockAvailable={adminLockAvailable}
        visitorUrl={visitorUrl}
        onPublishLive={handlePublishLive}
        onLockAdmin={handleLockAdmin}
        entered={entered}
        onEnter={handleEnter}
        exhibitionInfo={exhibitionInfo}
        onUpdateExhibitionInfo={handleUpdateExhibitionInfo}
        artworks={artworks}
        activePreset={activePreset}
        onSelectPreset={handleSelectPreset}
        hudCollapsed={hudCollapsed}
        onToggleHud={() => setHudCollapsed((p) => !p)}
        selectedArtwork={selectedArtwork}
        onReturnToRoom={handleReturnToRoom}
        onStepArtwork={handleStepArtwork}
        soundPlaying={soundPlaying}
        onToggleSound={handleToggleSound}
        managerOpen={isAdmin && managerOpen}
        onOpenManager={() => {
          if (!isAdmin) return;
          setManagerTab('artworks');
          setManagerOpen(true);
        }}
        onCloseManager={() => setManagerOpen(false)}
        presentationMode={isAdmin && presentationMode}
        onTogglePresentationMode={handleTogglePresentationMode}
        onReplaceArtworkPhoto={handleReplaceArtworkPhoto}
        onBatchUploadPhotos={handleBatchUploadPhotos}
        onUpdateArtwork={handleUpdateArtwork}
        onResetArtworkSlot={handleResetArtworkSlot}
        onFocusArtworkFromManager={handleFocusArtworkFromManager}
        audioState={audioState}
        onUploadAudioTrack={handleUploadAudioTrack}
        onChangeAudioVolume={handleChangeAudioVolume}
        onUseDefaultAmbientAudio={handleUseDefaultAmbientAudio}
        onExportFullBackup={handleExportFullBackup}
        onImportFullBackup={handleImportFullBackup}
        onResetAllDefaults={handleResetAllDefaults}
        cloudStatus={cloudStatus}
        onSyncToSupabase={handleSyncToSupabase}
        onApplyRecoveredBundle={handleApplyRecoveredBundle}
        joystickRef={joystickRef}
        showJoystick={showJoystick}
        onToggleJoystick={() => setShowJoystick((p) => !p)}
        managerInitialTab={managerTab}
        onOpenLedManager={() => {
          if (!isAdmin) return;
          setManagerTab('led');
          setManagerOpen(true);
        }}
        ledVideoState={ledVideoState}
        ledFocused={ledFocused}
        onDismissLedBar={() => setLedFocused(false)}
        onUploadLedVideo={handleUploadLedVideo}
        onUpdateLedVideoConfig={handleUpdateLedVideoConfig}
        onUseDefaultLedMotion={handleUseDefaultLedMotion}
      />
    </main>
  );
}
