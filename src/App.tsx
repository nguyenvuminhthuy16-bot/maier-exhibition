import { useCallback, useEffect, useRef, useState } from 'react';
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
import { ambientSoundscape } from './audio/ambientSoundscape';
import {
  PresetStatusInfo,
  StoredAudioState,
  buildFullBackupPayload,
  clearAllGalleryStorage,
  clearPublishedPresetOnServer,
  deleteArtworkSlotFromServer,
  deleteArtworkSlotRecord,
  fetchPresetStatus,
  loadGalleryFromIndexedDB,
  processImageFileToBlob,
  restoreFullBackupPayload,
  saveArtworkSlotRecord,
  saveAudioConfigRecord,
  saveExhibitionInfoRecord,
  syncArtworkSlotToServer,
  syncAudioConfigToServer,
  syncExhibitionInfoToServer,
  syncFullGalleryToServer,
} from './storage/mediaStorage';
import {
  CURVED_WALL_CONFIG,
  getCurvedWallNormal,
  getCurvedWallPoint,
  resolvePlayerCollision,
} from './three/galleryGeometry';

const BASE_ARTWORKS = artworksData as ArtworkItem[];
const BASE_EXHIBITION = EXHIBITION_INFO as ExhibitionMeta;
const DEFAULT_AUDIO_STATE: StoredAudioState = {
  fileName: null,
  mimeType: null,
  sizeBytes: 0,
  volume: 0.65,
  useCustomAudio: false,
  audioUrl: null,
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

  const [entered, setEntered] = useState(false);
  const [activePreset, setActivePreset] = useState<string | null>('entrance');
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [selectedArtworkId, setSelectedArtworkId] = useState<number | string | null>(null);
  const [managerOpen, setManagerOpen] = useState(false);
  const [presentationMode, setPresentationMode] = useState(false);
  const [soundPlaying, setSoundPlaying] = useState(false);
  const [cameraTarget, setCameraTarget] = useState<CameraTarget | null>(null);
  const [activeRipple, setActiveRipple] = useState<DestinationRipple | null>(null);
  const [publishStatus, setPublishStatus] = useState<PresetStatusInfo & { syncing: boolean }>({
    writable: false,
    updatedAt: null,
    customArtworkCount: 0,
    syncing: false,
  });
  const publishWritableRef = useRef(false);
  const targetCounterRef = useRef(1);
  const exhibitionSyncTimerRef = useRef<number | null>(null);
  const audioSyncTimerRef = useRef<number | null>(null);
  const slotSyncTimersRef = useRef<Map<string, number>>(new Map());

  const cameraPoseRef = useRef<CameraPoseSnapshot>({
    position: INITIAL_WELCOME_CAMERA.position as [number, number, number],
    lookAt: INITIAL_WELCOME_CAMERA.lookAt as [number, number, number],
  });

  const returnRoomPoseRef = useRef<CameraPoseSnapshot | null>(null);

  const selectedArtwork =
    selectedArtworkId !== null
      ? artworks.find((a) => String(a.id) === String(selectedArtworkId)) ?? null
      : null;

  // Hydrate all 21 artwork slots, exhibition texts, and custom audio from Published Preset + IndexedDB
  useEffect(() => {
    let active = true;
    Promise.all([
      loadGalleryFromIndexedDB(BASE_EXHIBITION, BASE_ARTWORKS),
      fetchPresetStatus(),
    ])
      .then(async ([hydrated, status]) => {
        if (!active) return;
        publishWritableRef.current = status.writable;
        setExhibitionInfo(hydrated.exhibitionInfo);
        setArtworks(hydrated.artworks);
        setAudioState(hydrated.audioState);
        ambientSoundscape.setVolume(hydrated.audioState.volume);
        ambientSoundscape.setCustomAudio(
          hydrated.audioState.audioUrl,
          hydrated.audioState.useCustomAudio,
        );
        setPublishStatus({
          ...status,
          syncing: false,
        });

        // In Dev Preview: if IndexedDB already holds user uploads/edits not yet baked into public/gallery-preset,
        // automatically sync them so clicking Publish includes everything!
        const customCount = hydrated.artworks.filter((a) => Boolean(a.customImageUrl)).length;
        const needsInitialSync =
          status.writable &&
          hydrated.hasLocalOverrides &&
          (!status.updatedAt || customCount > status.customArtworkCount);

        if (needsInitialSync) {
          setPublishStatus((prev) => ({ ...prev, syncing: true }));
          try {
            const res = await syncFullGalleryToServer(
              hydrated.exhibitionInfo,
              hydrated.artworks,
              hydrated.audioState,
            );
            if (!active) return;
            setPublishStatus({
              writable: true,
              updatedAt: new Date().toISOString(),
              customArtworkCount: res.customArtworkCount,
              syncing: false,
            });
          } catch {
            if (!active) return;
            setPublishStatus((prev) => ({ ...prev, syncing: false }));
          }
        }
      })
      .catch(() => {
        // Keep defaults if IndexedDB is blocked in private mode
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const unsub = ambientSoundscape.subscribe((playing) => {
      setSoundPlaying(playing);
    });
    return () => {
      unsub();
      ambientSoundscape.dispose();
    };
  }, []);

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
    setActivePreset(null);
    const [rx, rz] = resolvePlayerCollision(-3.5, 12.85, 0.42);
    issueCameraTarget([rx, 1.84, rz], [-3.5, 1.86, 10.14], false);
  }, [issueCameraTarget]);

  const handleStepArtwork = useCallback(
    (direction: -1 | 1) => {
      if (selectedArtworkId === null) return;
      const idx = artworks.findIndex((a) => String(a.id) === String(selectedArtworkId));
      const nextIdx = (idx + direction + artworks.length) % artworks.length;
      const nextArt = artworks[nextIdx];
      setSelectedArtworkId(nextArt.id);
      setActivePreset(null);
      const focusView = computeArtworkFocusView(nextArt, cameraPoseRef.current.position);
      issueCameraTarget(focusView.position, focusView.lookAt, false);
    },
    [selectedArtworkId, artworks, issueCameraTarget],
  );

  const handleReturnToRoom = useCallback(() => {
    setSelectedArtworkId(null);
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

  const refreshPublishStatus = useCallback(async () => {
    const status = await fetchPresetStatus();
    publishWritableRef.current = status.writable;
    setPublishStatus({ ...status, syncing: false });
  }, []);

  const handleSyncForPublish = useCallback(async () => {
    if (!publishWritableRef.current) return;
    setPublishStatus((prev) => ({ ...prev, syncing: true }));
    try {
      const res = await syncFullGalleryToServer(exhibitionInfo, artworks, audioState);
      setPublishStatus({
        writable: true,
        updatedAt: new Date().toISOString(),
        customArtworkCount: res.customArtworkCount,
        syncing: false,
      });
    } catch {
      setPublishStatus((prev) => ({ ...prev, syncing: false }));
    }
  }, [exhibitionInfo, artworks, audioState]);

  const handleUpdateExhibitionInfo = useCallback((patch: Partial<ExhibitionMeta>) => {
    setExhibitionInfo((prev) => {
      const next = { ...prev, ...patch };
      void saveExhibitionInfoRecord(next);
      if (publishWritableRef.current) {
        if (exhibitionSyncTimerRef.current !== null) {
          window.clearTimeout(exhibitionSyncTimerRef.current);
        }
        exhibitionSyncTimerRef.current = window.setTimeout(() => {
          void syncExhibitionInfoToServer(next).then(() => {
            setPublishStatus((s) => ({
              ...s,
              updatedAt: new Date().toISOString(),
            }));
          });
        }, 450);
      }
      return next;
    });
  }, []);

  const handleUpdateArtwork = useCallback(
    (id: number | string, patch: Partial<ArtworkItem>) => {
      setArtworks((prev) =>
        prev.map((art) => {
          if (String(art.id) !== String(id)) return art;
          const updated = { ...art, ...patch };
          void saveArtworkSlotRecord(updated);
          if (publishWritableRef.current) {
            const key = String(id);
            const existingTimer = slotSyncTimersRef.current.get(key);
            if (existingTimer) window.clearTimeout(existingTimer);
            const timer = window.setTimeout(() => {
              void syncArtworkSlotToServer(updated).then(() => {
                setPublishStatus((s) => ({
                  ...s,
                  updatedAt: new Date().toISOString(),
                }));
              });
            }, 450);
            slotSyncTimersRef.current.set(key, timer);
          }
          return updated;
        }),
      );
    },
    [],
  );

  const handleReplaceArtworkPhoto = useCallback(
    async (id: number | string, file: File) => {
      const { blob, objectUrl, aspect } = await processImageFileToBlob(file);
      const current = artworks.find((a) => String(a.id) === String(id));
      const syncedTarget: ArtworkItem | null = current
        ? {
            ...current,
            customImageUrl: objectUrl,
            imageAspect: aspect,
            applyCyanotypeFilter: current.applyCyanotypeFilter ?? false,
          }
        : null;

      setArtworks((prev) =>
        prev.map((art) => {
          if (String(art.id) !== String(id)) return art;
          if (art.customImageUrl?.startsWith('blob:')) {
            URL.revokeObjectURL(art.customImageUrl);
          }
          const updated: ArtworkItem = {
            ...art,
            customImageUrl: objectUrl,
            imageAspect: aspect,
            applyCyanotypeFilter: art.applyCyanotypeFilter ?? false,
          };
          void saveArtworkSlotRecord({ ...updated, imageBlob: blob });
          return updated;
        }),
      );
      if (publishWritableRef.current && syncedTarget) {
        setPublishStatus((prev) => ({ ...prev, syncing: true }));
        await syncArtworkSlotToServer(syncedTarget, blob);
        await refreshPublishStatus();
      }
    },
    [artworks, refreshPublishStatus],
  );

  const handleBatchUploadPhotos = useCallback(
    async (files: FileList, startSlotId: number | string) => {
      const fileArr = Array.from(files).sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true }),
      );
      const startIndex = Math.max(
        0,
        artworks.findIndex((a) => String(a.id) === String(startSlotId)),
      );

      const usedSlotIndices = new Set<number>();
      const assignments = new Map<number, File>();
      const unnumbered: File[] = [];

      // Smart match: filenames starting with a number 1..21 map directly to that slot
      for (const file of fileArr) {
        const match = file.name.match(/^0*(\d{1,2})(?:\b|_|-|\.)/);
        const num = match ? Number(match[1]) : NaN;
        if (!Number.isNaN(num) && num >= 1 && num <= artworks.length) {
          const targetIdx = artworks.findIndex((a) => Number(a.id) === num);
          if (targetIdx >= 0 && !usedSlotIndices.has(targetIdx)) {
            usedSlotIndices.add(targetIdx);
            assignments.set(targetIdx, file);
            continue;
          }
        }
        unnumbered.push(file);
      }

      // Fill remaining files sequentially from startSlotId
      let cursor = startIndex;
      for (const file of unnumbered) {
        while (usedSlotIndices.has(cursor) && cursor < artworks.length) {
          cursor += 1;
        }
        if (cursor >= artworks.length) break;
        usedSlotIndices.add(cursor);
        assignments.set(cursor, file);
        cursor += 1;
      }

      const updates = new Map<
        string,
        { blob: Blob; objectUrl: string; aspect: number }
      >();
      for (const [idx, file] of assignments.entries()) {
        const processed = await processImageFileToBlob(file);
        updates.set(String(artworks[idx].id), processed);
      }

      const updatedTargets: Array<{ artwork: ArtworkItem; blob: Blob }> = [];
      for (const art of artworks) {
        const up = updates.get(String(art.id));
        if (!up) continue;
        updatedTargets.push({
          artwork: {
            ...art,
            customImageUrl: up.objectUrl,
            imageAspect: up.aspect,
            applyCyanotypeFilter: art.applyCyanotypeFilter ?? false,
          },
          blob: up.blob,
        });
      }

      setArtworks((prev) =>
        prev.map((art) => {
          const up = updates.get(String(art.id));
          if (!up) return art;
          if (art.customImageUrl?.startsWith('blob:')) {
            URL.revokeObjectURL(art.customImageUrl);
          }
          const updated: ArtworkItem = {
            ...art,
            customImageUrl: up.objectUrl,
            imageAspect: up.aspect,
            applyCyanotypeFilter: art.applyCyanotypeFilter ?? false,
          };
          void saveArtworkSlotRecord({ ...updated, imageBlob: up.blob });
          return updated;
        }),
      );

      if (publishWritableRef.current && updatedTargets.length > 0) {
        setPublishStatus((prev) => ({ ...prev, syncing: true }));
        for (const entry of updatedTargets) {
          await syncArtworkSlotToServer(entry.artwork, entry.blob);
        }
        await refreshPublishStatus();
      }

      return { count: updates.size };
    },
    [artworks, refreshPublishStatus],
  );

  const handleResetArtworkSlot = useCallback(
    (id: number | string) => {
      const base = BASE_ARTWORKS.find((a) => String(a.id) === String(id));
      if (!base) return;
      setArtworks((prev) =>
        prev.map((art) => {
          if (String(art.id) !== String(id)) return art;
          if (art.customImageUrl?.startsWith('blob:')) {
            URL.revokeObjectURL(art.customImageUrl);
          }
          return { ...base };
        }),
      );
      void deleteArtworkSlotRecord(id);
      if (publishWritableRef.current) {
        void deleteArtworkSlotFromServer(id).then(() => refreshPublishStatus());
      }
    },
    [refreshPublishStatus],
  );

  const handleUploadAudioTrack = useCallback(
    async (file: File) => {
      const audioUrl = URL.createObjectURL(file);
      const nextAudio: StoredAudioState = {
        fileName: file.name,
        mimeType: file.type || 'audio/mpeg',
        sizeBytes: file.size,
        volume: audioState.volume,
        useCustomAudio: true,
        audioUrl,
      };
      setAudioState((prev) => {
        if (prev.audioUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(prev.audioUrl);
        }
        const next: StoredAudioState = {
          ...nextAudio,
          volume: prev.volume,
        };
        void saveAudioConfigRecord({ ...next, audioBlob: file });
        ambientSoundscape.setCustomAudio(audioUrl, true);
        ambientSoundscape.setVolume(next.volume);
        return next;
      });
      if (publishWritableRef.current) {
        setPublishStatus((prev) => ({ ...prev, syncing: true }));
        await syncAudioConfigToServer({ ...nextAudio, audioBlob: file });
        await refreshPublishStatus();
      }
    },
    [audioState.volume, refreshPublishStatus],
  );

  const handleChangeAudioVolume = useCallback((volume: number) => {
    ambientSoundscape.setVolume(volume);
    setAudioState((prev) => {
      const next = { ...prev, volume };
      void saveAudioConfigRecord(next);
      if (publishWritableRef.current) {
        if (audioSyncTimerRef.current !== null) {
          window.clearTimeout(audioSyncTimerRef.current);
        }
        audioSyncTimerRef.current = window.setTimeout(() => {
          void syncAudioConfigToServer(next);
        }, 400);
      }
      return next;
    });
  }, []);

  const handleUseDefaultAmbientAudio = useCallback(() => {
    setAudioState((prev) => {
      const next = { ...prev, useCustomAudio: false };
      void saveAudioConfigRecord(next);
      ambientSoundscape.setCustomAudio(prev.audioUrl, false);
      if (publishWritableRef.current) {
        void syncAudioConfigToServer(next);
      }
      return next;
    });
  }, []);

  const handleExportFullBackup = useCallback(async () => {
    const payload = await buildFullBackupPayload(exhibitionInfo, artworks);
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
  }, [exhibitionInfo, artworks]);

  const handleImportFullBackup = useCallback(
    async (file: File) => {
      const text = await file.text();
      const restored = await restoreFullBackupPayload(
        text,
        BASE_EXHIBITION,
        BASE_ARTWORKS,
      );
      setArtworks((prev) => {
        prev.forEach((a) => {
          if (a.customImageUrl?.startsWith('blob:')) {
            URL.revokeObjectURL(a.customImageUrl);
          }
        });
        return restored.artworks;
      });
      setExhibitionInfo(restored.exhibitionInfo);
      setAudioState((prev) => {
        if (prev.audioUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(prev.audioUrl);
        }
        return restored.audioState;
      });
      ambientSoundscape.setVolume(restored.audioState.volume);
      ambientSoundscape.setCustomAudio(
        restored.audioState.audioUrl,
        restored.audioState.useCustomAudio,
      );
      if (publishWritableRef.current) {
        setPublishStatus((prev) => ({ ...prev, syncing: true }));
        await syncFullGalleryToServer(
          restored.exhibitionInfo,
          restored.artworks,
          restored.audioState,
        );
        await refreshPublishStatus();
      }
    },
    [refreshPublishStatus],
  );

  const handleResetAllDefaults = useCallback(async () => {
    await clearAllGalleryStorage();
    if (publishWritableRef.current) {
      await clearPublishedPresetOnServer();
      await refreshPublishStatus();
    }
    setArtworks((prev) => {
      prev.forEach((a) => {
        if (a.customImageUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(a.customImageUrl);
        }
      });
      return BASE_ARTWORKS.map((a) => ({ ...a }));
    });
    setExhibitionInfo({ ...BASE_EXHIBITION });
    setAudioState((prev) => {
      if (prev.audioUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(prev.audioUrl);
      }
      return DEFAULT_AUDIO_STATE;
    });
    ambientSoundscape.setVolume(DEFAULT_AUDIO_STATE.volume);
    ambientSoundscape.setCustomAudio(null, false);
  }, [refreshPublishStatus]);

  const handleToggleSound = useCallback(() => {
    ambientSoundscape.toggle();
  }, []);

  const handleTogglePresentationMode = useCallback(() => {
    setPresentationMode((prev) => {
      const next = !prev;
      if (next) setManagerOpen(false);
      return next;
    });
  }, []);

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
      if (managerOpen) {
        if (e.key === 'Escape') {
          setManagerOpen(false);
        }
        return;
      }
      if (e.key === 'Escape' && selectedArtworkId !== null) {
        handleReturnToRoom();
      } else if (e.key === 'h' || e.key === 'H') {
        setHudCollapsed((prev) => !prev);
      } else if (e.shiftKey && (e.key === 'm' || e.key === 'M')) {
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
        paused={managerOpen}
        cameraTarget={cameraTarget}
        cameraPoseRef={cameraPoseRef}
        artworks={artworks}
        exhibitionInfo={exhibitionInfo}
        selectedArtworkId={selectedArtworkId}
        activeRipple={activeRipple}
        onSelectArtwork={handleSelectArtwork}
        onFocusDedication={handleFocusDedication}
        onFloorTap={handleFloorTap}
        onManualMove={handleManualMove}
      />

      <GalleryUI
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
        managerOpen={managerOpen}
        onOpenManager={() => setManagerOpen(true)}
        onCloseManager={() => setManagerOpen(false)}
        presentationMode={presentationMode}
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
        publishStatus={publishStatus}
        onSyncForPublish={handleSyncForPublish}
      />
    </main>
  );
}
