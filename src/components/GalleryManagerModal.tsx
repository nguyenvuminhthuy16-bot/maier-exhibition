import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  Film,
  FolderUp,
  History,
  ImagePlus,
  Lock,
  Music,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ArtworkItem } from './ArtworkDisplays';
import {
  PlaqueInfo,
  getProceduralThumbnailDataUrl,
} from '../three/proceduralTextures';
import {
  CloudSyncStatus,
  StoredAudioState,
  StoredLedVideoState,
  getSupabaseSetupSql,
} from '../services/galleryService';
import {
  LegacyRecoveryBundle,
  disposeRecoveryBundle,
  recoverFromFirebaseFirestore,
  recoverFromIndexedDB,
} from '../services/legacyRecovery';

export interface ExhibitionMeta extends PlaqueInfo {
  dedication: string;
}

interface GalleryManagerModalProps {
  adminLockAvailable: boolean;
  visitorUrl: string;
  onPublishLive: () => Promise<{ publishedAt: string; customArtworkCount: number }>;
  onLockAdmin: () => void;
  exhibitionInfo: ExhibitionMeta;
  onUpdateExhibitionInfo: (patch: Partial<ExhibitionMeta>) => void;
  artworks: ArtworkItem[];
  onReplaceArtworkPhoto: (id: number | string, file: File) => Promise<void>;
  onBatchUploadPhotos: (
    files: FileList,
    startSlotId: number | string,
  ) => Promise<{ count: number }>;
  onUpdateArtwork: (id: number | string, patch: Partial<ArtworkItem>) => void;
  onResetArtworkSlot: (id: number | string) => void;
  onFocusArtworkIn3D: (artwork: ArtworkItem) => void;
  audioState: StoredAudioState;
  soundPlaying: boolean;
  onUploadAudioTrack: (
    file: File,
    onProgress?: (percent: number) => void,
  ) => Promise<void>;
  onToggleAudioPreview: () => void;
  onChangeAudioVolume: (volume: number) => void;
  onUseDefaultAmbientAudio: () => void;
  onExportFullBackup: () => Promise<void>;
  onImportFullBackup: (file: File) => Promise<void>;
  onResetAllDefaults: () => Promise<void>;
  cloudStatus: CloudSyncStatus;
  onSyncToSupabase: () => Promise<void>;
  onApplyRecoveredBundle: (
    bundle: LegacyRecoveryBundle,
  ) => Promise<{ uploadedPhotos: number; hasAudio: boolean; hasVideo: boolean }>;
  onEnterPresentationView: () => void;
  onClose: () => void;
  initialTab?: 'artworks' | 'exhibition' | 'audio' | 'led';
  ledVideoState: StoredLedVideoState;
  onUploadLedVideo: (file: File) => Promise<void>;
  onUpdateLedVideoConfig: (patch: Partial<StoredLedVideoState>) => void;
  onUseDefaultLedMotion: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getZoneLabel(art: ArtworkItem): string {
  const numId = Number(art.id);
  if (numId >= 22) return 'Perimeter Wall';
  if (numId >= 19) return 'Back Wall';
  if (art.placement.kind === 'floating') return 'Floating Cluster';
  if (art.placement.kind === 'curved') return 'Curved LED Wall';
  return 'Partition Wall';
}

function renderFilteredPreviewCanvas(
  img: HTMLImageElement,
  applyCyanotype: boolean,
): string {
  const maxDim = 320;
  const natW = img.naturalWidth || 320;
  const natH = img.naturalHeight || 320;
  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const w = Math.max(32, Math.round(natW * scale));
  const h = Math.max(32, Math.round(natH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return img.src;
  ctx.drawImage(img, 0, 0, w, h);

  if (applyCyanotype) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
      const t = Math.min(1, Math.max(0, (lum - 0.06) / 0.88));
      const curved = t * t * (3 - 2 * t);
      if (curved < 0.5) {
        const k = curved * 2;
        data[i] = Math.round(15 + (29 - 15) * k);
        data[i + 1] = Math.round(41 + (53 - 41) * k);
        data[i + 2] = Math.round(74 + (87 - 74) * k);
      } else {
        const k = (curved - 0.5) * 2;
        data[i] = Math.round(29 + (244 - 29) * k);
        data[i + 1] = Math.round(53 + (241 - 53) * k);
        data[i + 2] = Math.round(87 + (234 - 87) * k);
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }
  return canvas.toDataURL('image/jpeg', 0.84);
}

function ArtworkThumbnail({ artwork }: { artwork: ArtworkItem }) {
  const proceduralUrl = useMemo(
    () =>
      getProceduralThumbnailDataUrl(
        artwork.motif,
        artwork.seed,
        artwork.widthM / artwork.heightM,
      ),
    [artwork.motif, artwork.seed, artwork.widthM, artwork.heightM],
  );

  const [previewUrl, setPreviewUrl] = useState<string>(proceduralUrl);

  useEffect(() => {
    let active = true;
    const src = artwork.customImageUrl || artwork.defaultImageUrl;
    if (!src) {
      setPreviewUrl(proceduralUrl);
      return;
    }

    const useFilter = artwork.customImageUrl ? Boolean(artwork.applyCyanotypeFilter) : false;
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (!active) return;
      if (useFilter) {
        setPreviewUrl(renderFilteredPreviewCanvas(img, true));
      } else {
        setPreviewUrl(src);
      }
    };
    img.onerror = () => {
      if (!active) return;
      setPreviewUrl(proceduralUrl);
    };
    img.src = src;

    return () => {
      active = false;
    };
  }, [
    artwork.customImageUrl,
    artwork.defaultImageUrl,
    artwork.applyCyanotypeFilter,
    proceduralUrl,
  ]);

  return (
    <div className="relative flex h-40 w-full items-center justify-center overflow-hidden border border-stone-200 bg-[#EAE6DD] p-2">
      <img
        src={previewUrl}
        alt={artwork.title}
        referrerPolicy="no-referrer"
        className="max-h-full max-w-full object-contain shadow-[0_3px_10px_rgba(15,23,42,0.12)]"
      />
    </div>
  );
}

interface ArtworkSlotCardProps {
  artwork: ArtworkItem;
  onReplacePhoto: (id: number | string, file: File) => Promise<void>;
  onUpdateArtwork: (id: number | string, patch: Partial<ArtworkItem>) => void;
  onResetSlot: (id: number | string) => void;
  onFocusIn3D: (artwork: ArtworkItem) => void;
}

function ArtworkSlotCard({
  artwork,
  onReplacePhoto,
  onUpdateArtwork,
  onResetSlot,
  onFocusIn3D,
}: ArtworkSlotCardProps) {
  const [uploading, setUploading] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSlotError(null);
    setUploading(true);
    try {
      await onReplacePhoto(artwork.id, file);
    } catch (err) {
      setSlotError(
        err instanceof Error ? err.message : 'Could not process image file.',
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <article className="flex flex-col justify-between border border-stone-200 bg-white p-4">
      <div>
        {/* Card Header: Unboxed metadata + Focus/Reset actions */}
        <div className="flex items-center justify-between gap-2 pb-2.5">
          <div className="min-w-0 truncate text-xs text-stone-500">
            <span className="font-semibold text-[#0F294A] tabular-nums">
              {artwork.pieceNumber}
            </span>
            <span aria-hidden="true"> · </span>
            <span>{getZoneLabel(artwork)}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onFocusIn3D(artwork)}
              className="cursor-pointer text-[11px] font-medium text-[#1D3557] underline-offset-2 hover:underline whitespace-nowrap"
            >
              View in 3D
            </button>
            <button
              type="button"
              onClick={() => onResetSlot(artwork.id)}
              title="Reset slot to default"
              className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-stone-500 hover:text-stone-900 whitespace-nowrap"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Thumbnail */}
        <ArtworkThumbnail artwork={artwork} />

        {/* Upload + Filter Bar */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 border border-stone-300 bg-[#F8F7F4] px-3 py-1.5 text-xs font-medium text-stone-900 transition-colors hover:border-[#0F294A] hover:bg-white whitespace-nowrap">
            <Upload className="h-3.5 w-3.5 text-[#0F294A]" />
            <span>{uploading ? 'Saving…' : 'Replace Photo'}</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleFile}
              className="hidden"
            />
          </label>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-stone-700 select-none">
            <input
              type="checkbox"
              checked={Boolean(artwork.applyCyanotypeFilter)}
              disabled={!artwork.customImageUrl}
              onChange={(e) =>
                onUpdateArtwork(artwork.id, {
                  applyCyanotypeFilter: e.target.checked,
                })
              }
              className="h-3.5 w-3.5 accent-[#0F294A]"
            />
            <span className={!artwork.customImageUrl ? 'text-stone-400' : ''}>
              Cyanotype Blue Filter
            </span>
          </label>
        </div>

        {slotError && (
          <p className="mt-1.5 text-[11px] text-red-700">{slotError}</p>
        )}

        {/* Inline Editable Fields */}
        <div className="mt-3 space-y-2 border-t border-stone-100 pt-3">
          <div>
            <label className="block text-[10px] font-medium tracking-wide text-stone-500 uppercase">
              Title
            </label>
            <input
              type="text"
              value={artwork.title}
              onChange={(e) =>
                onUpdateArtwork(artwork.id, { title: e.target.value })
              }
              className="mt-0.5 w-full border border-stone-200 bg-[#FBF9F5] px-2.5 py-1.5 text-xs font-medium text-stone-900 focus:border-[#0F294A] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-medium tracking-wide text-stone-500 uppercase">
                Date
              </label>
              <input
                type="text"
                value={artwork.date}
                onChange={(e) =>
                  onUpdateArtwork(artwork.id, { date: e.target.value })
                }
                className="mt-0.5 w-full border border-stone-200 bg-[#FBF9F5] px-2.5 py-1.5 text-xs text-stone-900 focus:border-[#0F294A] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium tracking-wide text-stone-500 uppercase">
                Medium
              </label>
              <input
                type="text"
                value={artwork.medium}
                onChange={(e) =>
                  onUpdateArtwork(artwork.id, { medium: e.target.value })
                }
                className="mt-0.5 w-full border border-stone-200 bg-[#FBF9F5] px-2.5 py-1.5 text-xs text-stone-900 focus:border-[#0F294A] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-medium tracking-wide text-stone-500 uppercase">
              Story
            </label>
            <textarea
              rows={2}
              value={artwork.curatorialStory}
              onChange={(e) =>
                onUpdateArtwork(artwork.id, { curatorialStory: e.target.value })
              }
              className="mt-0.5 w-full resize-none border border-stone-200 bg-[#FBF9F5] px-2.5 py-1.5 text-xs leading-relaxed text-stone-800 focus:border-[#0F294A] focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </div>
    </article>
  );
}

export function GalleryManagerModal({
  adminLockAvailable,
  visitorUrl,
  onPublishLive,
  onLockAdmin,
  exhibitionInfo,
  onUpdateExhibitionInfo,
  artworks,
  onReplaceArtworkPhoto,
  onBatchUploadPhotos,
  onUpdateArtwork,
  onResetArtworkSlot,
  onFocusArtworkIn3D,
  audioState,
  soundPlaying,
  onUploadAudioTrack,
  onToggleAudioPreview,
  onChangeAudioVolume,
  onUseDefaultAmbientAudio,
  onExportFullBackup,
  onImportFullBackup,
  onResetAllDefaults,
  cloudStatus,
  onSyncToSupabase,
  onApplyRecoveredBundle,
  onEnterPresentationView,
  onClose,
  initialTab = 'artworks',
  ledVideoState,
  onUploadLedVideo,
  onUpdateLedVideoConfig,
  onUseDefaultLedMotion,
}: GalleryManagerModalProps) {
  const [activeTab, setActiveTab] = useState<'artworks' | 'exhibition' | 'audio' | 'led'>(
    initialTab,
  );
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const [batchStartSlot, setBatchStartSlot] = useState<string>('1');
  const [batchStatus, setBatchStatus] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);

  const [audioBusy, setAudioBusy] = useState(false);
  const [audioUploadProgress, setAudioUploadProgress] = useState<number | null>(null);
  const [audioStatus, setAudioStatus] = useState<string | null>(null);

  const [ledBusy, setLedBusy] = useState(false);
  const [ledStatus, setLedStatus] = useState<string | null>(null);

  const [backupBusy, setBackupBusy] = useState(false);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const [publishNotice, setPublishNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [showVisitorLinkBox, setShowVisitorLinkBox] = useState<boolean>(
    cloudStatus.hasPublishedData,
  );
  const [copiedVisitorUrl, setCopiedVisitorUrl] = useState(false);

  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [applyingRecovery, setApplyingRecovery] = useState(false);
  const [recoveryBundle, setRecoveryBundle] = useState<LegacyRecoveryBundle | null>(null);
  const [recoveryStatus, setRecoveryStatus] = useState<string | null>(null);

  const importInputRef = useRef<HTMLInputElement>(null);
  const recoverySectionRef = useRef<HTMLElement>(null);
  const setupSql = useMemo(() => getSupabaseSetupSql(), []);
  const bothCloudConfigured =
    cloudStatus.supabaseConfigured && cloudStatus.cloudinaryConfigured;

  useEffect(() => {
    return () => {
      disposeRecoveryBundle(recoveryBundle);
    };
  }, [recoveryBundle]);

  const triggerDownloadFile = (url: string, fileName: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleScanLegacySource = async (source: 'firebase' | 'indexeddb') => {
    setRecoveryBusy(true);
    setRecoveryStatus(null);
    try {
      const nextBundle =
        source === 'firebase'
          ? await recoverFromFirebaseFirestore(artworks)
          : await recoverFromIndexedDB(artworks);
      setRecoveryBundle((prev) => {
        disposeRecoveryBundle(prev);
        return nextBundle;
      });
      setRecoveryStatus(nextBundle.message);
    } catch (err) {
      setRecoveryStatus(
        err instanceof Error
          ? err.message
          : `Could not scan ${source === 'firebase' ? 'Firebase Firestore' : 'browser IndexedDB'}.`,
      );
    } finally {
      setRecoveryBusy(false);
    }
  };

  const handleRestoreRecoveredBundle = async () => {
    if (!recoveryBundle) return;
    setApplyingRecovery(true);
    setRecoveryStatus(null);
    try {
      const res = await onApplyRecoveredBundle(recoveryBundle);
      setRecoveryStatus(
        `Restored ${res.uploadedPhotos} photo(s)${res.hasAudio ? ', 1 audio track' : ''}${res.hasVideo ? ', 1 LED video' : ''} into the gallery${bothCloudConfigured ? ' & uploaded to Cloudinary + Supabase' : ''}.`,
      );
    } catch (err) {
      setRecoveryStatus(
        err instanceof Error ? err.message : 'Failed to restore recovered assets.',
      );
    } finally {
      setApplyingRecovery(false);
    }
  };

  const zoneGroups = useMemo(
    () => [
      {
        id: 'zone-curved',
        title: '01. Curved LED & Partition Walls',
        subtitle: 'Slots 1–8 · Tension-wire architectural mounts',
        items: artworks.filter((a) => Number(a.id) >= 1 && Number(a.id) <= 8),
      },
      {
        id: 'zone-floating',
        title: '02. Ceiling Floating Cluster',
        subtitle: 'Slots 9–18 · Double-sided suspended prints',
        items: artworks.filter((a) => Number(a.id) >= 9 && Number(a.id) <= 18),
      },
      {
        id: 'zone-back',
        title: '03. Back Wall Sanctuary',
        subtitle: 'Slots 19–21 · North alcove triptych',
        items: artworks.filter((a) => Number(a.id) >= 19 && Number(a.id) <= 21),
      },
      {
        id: 'zone-perimeter',
        title: '04. Outer Perimeter Walls',
        subtitle: 'Slots 22–27 · West & East tension-wire mounts',
        items: artworks.filter((a) => Number(a.id) >= 22),
      },
    ],
    [artworks],
  );

  const customCount = useMemo(
    () => artworks.filter((a) => Boolean(a.customImageUrl)).length,
    [artworks],
  );

  const handleBatchInput = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setBatchBusy(true);
    setBatchStatus(null);
    try {
      const { count } = await onBatchUploadPhotos(files, batchStartSlot);
      setBatchStatus(
        bothCloudConfigured && !cloudStatus.tableMissing
          ? `Uploaded ${count} ${count === 1 ? 'photo' : 'photos'} to Cloudinary & synced with Supabase.`
          : `Loaded ${count} ${count === 1 ? 'photo' : 'photos'} for this session. Configure Cloudinary & Supabase env keys to persist across all devices.`,
      );
    } catch (err) {
      setBatchStatus(
        err instanceof Error
          ? err.message
          : 'Some files could not be uploaded. Please use JPG, PNG, or WebP images.',
      );
    } finally {
      setBatchBusy(false);
      e.target.value = '';
    }
  };

  const handleAudioFileInput = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAudioBusy(true);
    setAudioUploadProgress(0);
    setAudioStatus(null);
    try {
      await onUploadAudioTrack(file, (pct) => {
        setAudioUploadProgress(pct);
      });
      setAudioStatus(
        bothCloudConfigured && !cloudStatus.tableMissing
          ? `Uploaded "${file.name}" to Cloudinary & saved track URL in Supabase draft.`
          : `Loaded "${file.name}" for this session. Add Cloudinary & Supabase keys to persist audio across browsers.`,
      );
    } catch (err) {
      setAudioStatus(
        err instanceof Error
          ? err.message
          : 'Could not upload that audio file. Please try MP3, WAV, OGG, or M4A (max 20MB).',
      );
    } finally {
      setAudioBusy(false);
      setAudioUploadProgress(null);
    }
  };

  const handleLedVideoFileInput = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLedBusy(true);
    setLedStatus(null);
    try {
      await onUploadLedVideo(file);
      setLedStatus(
        bothCloudConfigured && !cloudStatus.tableMissing
          ? `Uploaded "${file.name}" to Cloudinary & synced to the 9:16 Reel LED Video Wall (looping).`
          : `Loaded "${file.name}" onto the 9:16 Reel LED Wall (looping) for this session.`,
      );
    } catch (err) {
      setLedStatus(
        err instanceof Error
          ? err.message
          : 'Could not load that video file. Please use MP4, WebM, or MOV.',
      );
    } finally {
      setLedBusy(false);
    }
  };

  const handleExportClick = async () => {
    setBackupBusy(true);
    setBackupStatus(null);
    try {
      await onExportFullBackup();
      setBackupStatus('Full gallery configuration (.json) downloaded.');
    } catch {
      setBackupStatus('Failed to generate backup archive.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupBusy(true);
    setBackupStatus(null);
    try {
      await onImportFullBackup(file);
      setBackupStatus(
        cloudStatus.supabaseConfigured
          ? 'Backup restored and synced to Supabase exhibition_config.'
          : 'Backup restored to the active 3D gallery.',
      );
    } catch {
      setBackupStatus('Invalid backup file. Please select an exported gallery .json file.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handlePublishClick = async () => {
    setPublishNotice(null);
    try {
      const res = await onPublishLive();
      setShowVisitorLinkBox(true);
      setPublishNotice({
        type: 'success',
        message: `Published Successfully! Live exhibition updated with ${res.customArtworkCount}/${artworks.length} custom artworks.`,
      });
    } catch (err) {
      setPublishNotice({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Could not publish exhibition to Supabase.',
      });
    }
  };

  const handleCopyVisitorUrl = () => {
    void navigator.clipboard?.writeText(visitorUrl);
    setCopiedVisitorUrl(true);
    window.setTimeout(() => setCopiedVisitorUrl(false), 1800);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gallery and Media Manager"
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#091526]/55 p-3 sm:p-6"
    >
      <div className="flex h-full max-h-[calc(100vh-2rem)] w-full max-w-6xl flex-col overflow-hidden border border-stone-900/15 bg-[#F8F7F4] text-stone-900 shadow-[0_28px_80px_rgba(8,18,34,0.45)] sm:max-h-[calc(100vh-3.5rem)]">
        {/* Modal Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 bg-white px-5 py-4 sm:px-7">
          <div>
            <h2 className="font-editorial text-2xl font-medium tracking-tight text-[#0F294A]">
              Gallery & Media Manager
            </h2>
            <p className="mt-0.5 text-xs text-stone-500 tabular-nums">
              {artworks.length} Exhibition Slots · {customCount} Custom Photos ·{' '}
              {cloudStatus.supabaseConfigured && cloudStatus.cloudReady
                ? cloudStatus.hasUnpublishedChanges
                  ? `Draft Saved (${cloudStatus.cloudCustomCount}/${artworks.length}) · Unpublished Changes`
                  : cloudStatus.hasPublishedData
                    ? `Published Live (${cloudStatus.cloudCustomCount}/${artworks.length})`
                    : `Supabase Ready (${cloudStatus.cloudCustomCount}/${artworks.length})`
                : 'Static /images/01.jpg–27.jpg Fallback'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={cloudStatus.publishing}
              onClick={() => void handlePublishClick()}
              className="inline-flex cursor-pointer items-center gap-2 bg-[#122640] px-4 py-2 text-xs font-semibold tracking-wide text-white shadow-sm transition-colors hover:bg-[#1B365A] disabled:opacity-60 whitespace-nowrap"
            >
              {cloudStatus.publishing ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-white" />
              ) : (
                <span
                  className="h-2 w-2 rounded-full bg-[#C82333]"
                  aria-hidden="true"
                />
              )}
              <span>
                {cloudStatus.publishing ? 'Publishing…' : 'Publish Live'}
              </span>
            </button>

            {adminLockAvailable && (
              <button
                type="button"
                onClick={onLockAdmin}
                title="Lock Admin Mode until ?admin=VITE_ADMIN_KEY is provided"
                className="inline-flex cursor-pointer items-center gap-1.5 border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 whitespace-nowrap"
              >
                <Lock className="h-3.5 w-3.5 text-[#0F294A]" />
                <span>Lock Admin</span>
              </button>
            )}

            <button
              type="button"
              onClick={onEnterPresentationView}
              className="inline-flex cursor-pointer items-center gap-1.5 border border-stone-300 bg-[#F8F7F4] px-3.5 py-2 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 whitespace-nowrap"
            >
              <Eye className="h-3.5 w-3.5 text-[#0F294A]" />
              <span>Presentation / Gift View</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Gallery Manager"
              className="inline-flex cursor-pointer items-center gap-1.5 border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" />
              <span>Done</span>
            </button>
          </div>
        </header>

        {/* Publish Confirmation & Copy End-User View-Only Link Box */}
        {(publishNotice || showVisitorLinkBox) && (
          <div
            className={`border-b px-5 py-3 text-xs sm:px-7 ${
              publishNotice?.type === 'error'
                ? 'border-red-900/20 bg-red-50 text-red-900'
                : 'border-[#122640]/15 bg-[#EEF3F9] text-[#122640]'
            }`}
          >
            {publishNotice && (
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                <div className="flex items-center gap-2 font-semibold">
                  {publishNotice.type === 'success' ? (
                    <Check className="h-4 w-4 shrink-0 text-emerald-700" />
                  ) : (
                    <CloudOff className="h-4 w-4 shrink-0 text-red-700" />
                  )}
                  <span>{publishNotice.message}</span>
                </div>
                {cloudStatus.publishedAt && publishNotice.type === 'success' && (
                  <span className="text-[11px] text-stone-600 tabular-nums">
                    Live at{' '}
                    {new Date(cloudStatus.publishedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
              </div>
            )}

            {showVisitorLinkBox && (
              <div className="flex flex-col justify-between gap-2.5 border border-[#122640]/15 bg-white p-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-semibold tracking-wider text-[#122640] uppercase">
                    Copy End-User View-Only Link
                  </div>
                  <input
                    type="text"
                    readOnly
                    value={visitorUrl}
                    aria-label="End-User View-Only Link"
                    onFocus={(e) => e.currentTarget.select()}
                    className="mt-1 w-full border border-stone-200 bg-[#F8F7F4] px-2.5 py-1.5 font-mono text-[11px] text-stone-800 focus:border-[#122640] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyVisitorUrl}
                    className="inline-flex cursor-pointer items-center gap-1.5 bg-[#122640] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1B365A] whitespace-nowrap"
                  >
                    {copiedVisitorUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-300" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy Visitor Link</span>
                      </>
                    )}
                  </button>

                  <a
                    href={visitorUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-[#122640]" />
                    <span>Open Visitor View</span>
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Cloudinary + Supabase Cross-Device Draft Sync Bar */}
        <div
          className={`border-b px-5 py-2.5 text-xs sm:px-7 ${
            bothCloudConfigured && !cloudStatus.tableMissing && !cloudStatus.error
              ? 'border-emerald-900/15 bg-emerald-50/75 text-emerald-950'
              : 'border-amber-900/15 bg-amber-50/85 text-amber-950'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              {bothCloudConfigured && !cloudStatus.tableMissing ? (
                cloudStatus.syncing ? (
                  <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-emerald-700" />
                ) : (
                  <Cloud className="h-4 w-4 shrink-0 text-emerald-700" />
                )
              ) : (
                <CloudOff className="h-4 w-4 shrink-0 text-amber-700" />
              )}
              <div className="min-w-0">
                {bothCloudConfigured && !cloudStatus.tableMissing ? (
                  <span className="font-medium">
                    {cloudStatus.syncing
                      ? 'Saving admin draft to Supabase…'
                      : `Admin Draft Mode — edits auto-save to Supabase "draft" without affecting visitors until you click "Publish Live".${
                          cloudStatus.lastSyncedAt
                            ? ` Draft saved ${new Date(cloudStatus.lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
                            : ''
                        }`}
                  </span>
                ) : (
                  <span className="font-medium">
                    {!cloudStatus.supabaseConfigured && !cloudStatus.cloudinaryConfigured
                      ? 'Fallback mode active (/images/01.jpg–27.jpg + procedural cyanotypes). Configure Supabase & Cloudinary env vars for cross-browser cloud saves.'
                      : !cloudStatus.cloudinaryConfigured
                        ? 'Cloudinary keys missing — configure VITE_CLOUDINARY_CLOUD_NAME & VITE_CLOUDINARY_UPLOAD_PRESET so uploaded media persists across devices.'
                        : !cloudStatus.supabaseConfigured
                          ? 'Supabase keys missing — configure VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY to sync draft & published states across devices.'
                          : 'Supabase table "exhibition_config" needs setup — open the Setup Guide to create it.'}
                  </span>
                )}
                {cloudStatus.error && (
                  <p className="mt-0.5 text-[11px] font-medium text-red-700">
                    {cloudStatus.error}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {cloudStatus.supabaseConfigured && (
                <button
                  type="button"
                  disabled={cloudStatus.syncing}
                  onClick={() => void onSyncToSupabase()}
                  className="inline-flex cursor-pointer items-center gap-1.5 bg-[#0F294A] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D3557] disabled:opacity-60 whitespace-nowrap"
                >
                  {cloudStatus.syncing ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Database className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {cloudStatus.syncing
                      ? 'Saving Draft…'
                      : `Save Draft to Supabase (${customCount})`}
                  </span>
                </button>
              )}

              {(!bothCloudConfigured ||
                cloudStatus.tableMissing ||
                cloudStatus.schemaFixNeeded ||
                Boolean(cloudStatus.error) ||
                showSetupGuide) && (
                <button
                  type="button"
                  onClick={() => setShowSetupGuide((prev) => !prev)}
                  className="inline-flex cursor-pointer items-center gap-1.5 border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 whitespace-nowrap"
                >
                  <span>{showSetupGuide ? 'Hide Setup Guide' : 'Setup Guide (.env & SQL)'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setActiveTab('audio');
                  window.setTimeout(() => {
                    recoverySectionRef.current?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'start',
                    });
                  }, 60);
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0F294A] transition-colors hover:bg-stone-100 whitespace-nowrap"
              >
                <History className="h-3.5 w-3.5" />
                <span>Recover Old Uploads</span>
              </button>
            </div>
          </div>

          {showSetupGuide && (
            <div className="mt-3 grid grid-cols-1 gap-3 border-t border-stone-900/10 pt-3 lg:grid-cols-2">
              <div className="border border-stone-300/80 bg-white/90 p-3 text-[11px] text-stone-700">
                <div className="font-semibold text-[#0F294A]">
                  1. Environment Variables (.env)
                </div>
                <pre className="mt-1.5 overflow-x-auto bg-stone-900 p-2.5 text-[11px] leading-relaxed text-sky-100">
{`VITE_SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
VITE_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"
VITE_CLOUDINARY_CLOUD_NAME="YOUR_CLOUD_NAME"
VITE_CLOUDINARY_UPLOAD_PRESET="YOUR_UNSIGNED_PRESET"
VITE_ADMIN_KEY="curator2026"`}
                </pre>
              </div>

              <div className="border border-stone-300/80 bg-white/90 p-3 text-[11px] text-stone-700">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#0F294A]">
                    2. Supabase SQL (exhibition_config table)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(setupSql);
                      setCopiedSql(true);
                      window.setTimeout(() => setCopiedSql(false), 1800);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 border border-stone-300 bg-[#F8F7F4] px-2 py-0.5 text-[10px] font-medium text-stone-800 hover:bg-white"
                  >
                    {copiedSql ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-700" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy SQL</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="mt-1.5 max-h-28 overflow-auto bg-stone-900 p-2.5 text-[10.5px] leading-relaxed text-sky-100">
                  {setupSql}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* 3 Organized Navigation Tabs */}
        <nav
          aria-label="Manager sections"
          className="flex items-center gap-1 overflow-x-auto border-b border-stone-200 bg-[#F3F1EB] px-5 py-2 sm:px-7"
        >
          <button
            type="button"
            onClick={() => setActiveTab('artworks')}
            className={`cursor-pointer px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'artworks'
                ? 'bg-white text-[#0F294A] shadow-xs'
                : 'text-stone-600 hover:text-stone-950'
            }`}
          >
            1. Artworks ({artworks.length} Slots Grid)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('exhibition')}
            className={`cursor-pointer px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'exhibition'
                ? 'bg-white text-[#0F294A] shadow-xs'
                : 'text-stone-600 hover:text-stone-950'
            }`}
          >
            2. Exhibition & Dedication Info
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audio')}
            className={`cursor-pointer px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'audio'
                ? 'bg-white text-[#0F294A] shadow-xs'
                : 'text-stone-600 hover:text-stone-950'
            }`}
          >
            3. Background Audio & Backup
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('led')}
            className={`cursor-pointer px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'led'
                ? 'bg-white text-[#0F294A] shadow-xs'
                : 'text-stone-600 hover:text-stone-950'
            }`}
          >
            4. LED Video Wall
          </button>
        </nav>

        {/* Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
          {/* TAB 1: 21-SLOT ARTWORK GRID */}
          {activeTab === 'artworks' && (
            <div className="space-y-8">
              {/* Batch Multi-File Upload Toolbar */}
              <div className="flex flex-col justify-between gap-4 border border-stone-200 bg-white p-4 sm:flex-row sm:items-center">
                <div>
                  <h3 className="text-sm font-semibold text-stone-900">
                    Batch Photo Upload
                  </h3>
                  <p className="mt-0.5 text-xs text-stone-500">
                    Select multiple photos at once. Files numbered 1–27 map to matching slots automatically; others fill sequentially from your starting slot.
                  </p>
                  {batchStatus && (
                    <p className="mt-1.5 text-xs font-medium text-[#1D3557]">
                      {batchStatus}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <select
                    aria-label="Batch upload starting slot"
                    value={batchStartSlot}
                    onChange={(e) => setBatchStartSlot(e.target.value)}
                    className="border border-stone-300 bg-[#F8F7F4] px-3 py-2 text-xs font-medium text-stone-800 focus:border-[#0F294A] focus:outline-none"
                  >
                    {artworks.map((a) => (
                      <option key={a.id} value={String(a.id)}>
                        Start at Slot {String(a.id).padStart(2, '0')}
                      </option>
                    ))}
                  </select>

                  <label className="inline-flex cursor-pointer items-center gap-2 bg-[#0F294A] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1D3557] whitespace-nowrap">
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>{batchBusy ? 'Uploading…' : 'Batch Upload Photos…'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleBatchInput}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Zone Sections */}
              {zoneGroups.map((group) => (
                <section key={group.id} className="space-y-3.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-stone-200 pb-2">
                    <h3 className="font-editorial text-xl font-medium text-[#0F294A]">
                      {group.title}
                    </h3>
                    <span className="text-xs text-stone-500">{group.subtitle}</span>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {group.items.map((artwork) => (
                      <ArtworkSlotCard
                        key={artwork.id}
                        artwork={artwork}
                        onReplacePhoto={onReplaceArtworkPhoto}
                        onUpdateArtwork={onUpdateArtwork}
                        onResetSlot={onResetArtworkSlot}
                        onFocusIn3D={onFocusArtworkIn3D}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}

          {/* TAB 2: EXHIBITION & DEDICATION INFO */}
          {activeTab === 'exhibition' && (
            <div className="mx-auto max-w-4xl border border-stone-200 bg-white p-6 sm:p-8">
              <div className="border-b border-stone-200 pb-4">
                <h3 className="font-editorial text-2xl font-medium text-[#0F294A]">
                  Exhibition Identity, Entrance Wall & Environmental Typography
                </h3>
                <p className="mt-1 text-xs text-stone-500">
                  Changes update the welcome screen, Entrance Hero Wall, Wavy Mirror quote, and Back Alcove Colophon wall in real time.
                </p>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="space-y-4">
                  <div>
                    <label className="block text-[11px] font-medium tracking-wide text-stone-500 uppercase">
                      Exhibition Title
                    </label>
                    <input
                      type="text"
                      value={exhibitionInfo.title}
                      onChange={(e) =>
                        onUpdateExhibitionInfo({ title: e.target.value })
                      }
                      className="mt-1 w-full border border-stone-300 bg-[#FBF9F5] px-3 py-2 text-sm text-stone-900 focus:border-[#0F294A] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium tracking-wide text-stone-500 uppercase">
                      Subtitle
                    </label>
                    <input
                      type="text"
                      value={exhibitionInfo.subtitle}
                      onChange={(e) =>
                        onUpdateExhibitionInfo({ subtitle: e.target.value })
                      }
                      className="mt-1 w-full border border-stone-300 bg-[#FBF9F5] px-3 py-2 text-sm text-stone-900 focus:border-[#0F294A] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-medium tracking-wide text-stone-500 uppercase">
                        Artist / Photographer Name
                      </label>
                      <input
                        type="text"
                        value={exhibitionInfo.artist}
                        onChange={(e) =>
                          onUpdateExhibitionInfo({ artist: e.target.value })
                        }
                        className="mt-1 w-full border border-stone-300 bg-[#FBF9F5] px-3 py-2 text-sm text-stone-900 focus:border-[#0F294A] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium tracking-wide text-stone-500 uppercase">
                        Curator / Gift Giver Name
                      </label>
                      <input
                        type="text"
                        value={exhibitionInfo.curatorName ?? ''}
                        onChange={(e) =>
                          onUpdateExhibitionInfo({ curatorName: e.target.value })
                        }
                        className="mt-1 w-full border border-stone-300 bg-[#FBF9F5] px-3 py-2 text-sm text-stone-900 focus:border-[#0F294A] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium tracking-wide text-stone-500 uppercase">
                        Gallery / Venue
                      </label>
                      <input
                        type="text"
                        value={exhibitionInfo.institution}
                        onChange={(e) =>
                          onUpdateExhibitionInfo({ institution: e.target.value })
                        }
                        className="mt-1 w-full border border-stone-300 bg-[#FBF9F5] px-3 py-2 text-xs text-stone-900 focus:border-[#0F294A] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium tracking-wide text-stone-500 uppercase">
                        Exhibition Dates
                      </label>
                      <input
                        type="text"
                        value={exhibitionInfo.dates}
                        onChange={(e) =>
                          onUpdateExhibitionInfo({ dates: e.target.value })
                        }
                        className="mt-1 w-full border border-stone-300 bg-[#FBF9F5] px-3 py-2 text-xs text-stone-900 focus:border-[#0F294A] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-[11px] font-medium tracking-wide text-stone-500 uppercase">
                      Welcome Screen Dedication Note
                    </label>
                    <textarea
                      rows={3}
                      value={exhibitionInfo.dedication}
                      onChange={(e) =>
                        onUpdateExhibitionInfo({ dedication: e.target.value })
                      }
                      className="mt-1 w-full resize-none border border-stone-300 bg-[#FBF9F5] px-3 py-2 text-xs leading-relaxed text-stone-900 focus:border-[#0F294A] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium tracking-wide text-stone-500 uppercase">
                      Entrance Wall — Curatorial Statement & Letter
                    </label>
                    <textarea
                      rows={5}
                      value={exhibitionInfo.dedicationLetter}
                      onChange={(e) =>
                        onUpdateExhibitionInfo({
                          dedicationLetter: e.target.value,
                        })
                      }
                      className="mt-1 w-full resize-none border border-stone-300 bg-[#FBF9F5] px-3 py-2 text-xs leading-relaxed text-stone-900 focus:border-[#0F294A] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium tracking-wide text-stone-500 uppercase">
                      Wavy Mirror — Etched Poetic Quote
                    </label>
                    <input
                      type="text"
                      value={exhibitionInfo.mirrorQuote ?? ''}
                      onChange={(e) =>
                        onUpdateExhibitionInfo({ mirrorQuote: e.target.value })
                      }
                      className="mt-1 w-full border border-stone-300 bg-[#FBF9F5] px-3 py-2 text-xs text-stone-900 focus:border-[#0F294A] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: BACKGROUND AUDIO & FULL BACKUP */}
          {activeTab === 'audio' && (
            <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Custom Background Audio Panel */}
              <section className="flex flex-col justify-between border border-stone-200 bg-white p-6">
                <div>
                  <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-3">
                    <div>
                      <h3 className="font-editorial text-2xl font-medium text-[#0F294A]">
                        Background Audio Track
                      </h3>
                      <p className="mt-0.5 text-xs text-stone-500">
                        Max 20MB (.mp3, .wav, .ogg, .m4a) — uploads directly to Cloudinary and saves only the streaming URL.
                      </p>
                    </div>
                    <Music className="h-5 w-5 text-[#1D3557]" />
                  </div>

                  <div className="mt-5 space-y-4">
                    <div className="border border-stone-200 bg-[#F8F7F4] p-4">
                      <div className="text-[11px] font-medium tracking-wide text-stone-500 uppercase">
                        Active Audio Source
                      </div>
                      {audioState.useCustomAudio && audioState.fileName ? (
                        <div className="mt-1.5">
                          <div className="truncate text-sm font-semibold text-[#0F294A]">
                            {audioState.fileName}
                          </div>
                          <div className="mt-0.5 text-xs text-stone-500 tabular-nums">
                            Custom track · {formatBytes(audioState.sizeBytes)} · Smooth loop enabled
                          </div>
                        </div>
                      ) : (
                        <div className="mt-1.5">
                          <div className="text-sm font-semibold text-stone-900">
                            Built-in Ambient Gallery Soundscape
                          </div>
                          <div className="mt-0.5 text-xs text-stone-500">
                            Synthesized warm Dmaj9 chords & subtle room tone (Web Audio API)
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <label
                        className={`inline-flex items-center gap-2 bg-[#0F294A] px-4 py-2.5 text-xs font-medium text-white transition-colors whitespace-nowrap ${
                          audioBusy
                            ? 'cursor-wait opacity-80'
                            : 'cursor-pointer hover:bg-[#1D3557]'
                        }`}
                      >
                        {audioBusy ? (
                          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {audioBusy
                            ? audioUploadProgress !== null && audioUploadProgress > 0
                              ? `Uploading audio… ${audioUploadProgress}%`
                              : 'Uploading audio…'
                            : audioState.fileName
                              ? 'Replace Audio Track…'
                              : 'Upload Custom Track…'}
                        </span>
                        <input
                          type="file"
                          disabled={audioBusy}
                          accept=".mp3,.wav,.ogg,.m4a,audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/x-m4a,audio/*"
                          onChange={handleAudioFileInput}
                          className="hidden"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={onToggleAudioPreview}
                        className="inline-flex cursor-pointer items-center gap-1.5 border border-stone-300 bg-white px-4 py-2.5 text-xs font-medium text-stone-900 transition-colors hover:bg-stone-100 whitespace-nowrap"
                      >
                        {soundPlaying ? (
                          <>
                            <Pause className="h-3.5 w-3.5 text-[#0F294A]" />
                            <span>Pause Preview</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5 text-[#0F294A]" />
                            <span>Play Preview</span>
                          </>
                        )}
                      </button>

                      {audioState.useCustomAudio && (
                        <button
                          type="button"
                          onClick={onUseDefaultAmbientAudio}
                          className="cursor-pointer border border-stone-300 bg-[#F8F7F4] px-3.5 py-2.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-200/70 whitespace-nowrap"
                        >
                          Use Default Ambient Sound
                        </button>
                      )}
                    </div>

                    {audioBusy && (
                      <div className="border border-[#0F294A]/15 bg-[#EEF3F9] p-3">
                        <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#0F294A]">
                          <span className="inline-flex items-center gap-2">
                            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            <span>Uploading audio...</span>
                          </span>
                          {audioUploadProgress !== null && (
                            <span className="tabular-nums">{audioUploadProgress}%</span>
                          )}
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden bg-stone-200">
                          <div
                            className="h-full bg-[#0F294A] transition-all duration-200"
                            style={{
                              width: `${Math.max(8, audioUploadProgress ?? 15)}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {audioStatus && !audioBusy && (
                      <p className="text-xs font-medium text-[#1D3557]">{audioStatus}</p>
                    )}

                    {/* Volume Slider */}
                    <div className="pt-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium text-stone-700">
                          <Volume2 className="h-3.5 w-3.5 text-[#0F294A]" />
                          Gallery Audio Volume
                        </span>
                        <span className="font-medium text-stone-600 tabular-nums">
                          {Math.round(audioState.volume * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={audioState.volume}
                        onChange={(e) => onChangeAudioVolume(Number(e.target.value))}
                        aria-label="Gallery audio volume"
                        className="mt-2 w-full cursor-pointer accent-[#0F294A]"
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* Full Backup Export / Import Panel */}
              <section className="flex flex-col justify-between border border-stone-200 bg-white p-6">
                <div>
                  <div className="border-b border-stone-200 pb-3">
                    <h3 className="font-editorial text-2xl font-medium text-[#0F294A]">
                      Portable Full Backup (.json)
                    </h3>
                    <p className="mt-0.5 text-xs text-stone-500">
                      Bundle all 27 custom photos, stories, dedication letter, and background audio into a single file you can re-import anytime.
                    </p>
                  </div>

                  <div className="mt-5 space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <button
                        type="button"
                        disabled={backupBusy}
                        onClick={handleExportClick}
                        className="inline-flex cursor-pointer items-center justify-center gap-2 bg-[#0F294A] px-4 py-3 text-xs font-medium text-white transition-colors hover:bg-[#1D3557] disabled:opacity-60 whitespace-nowrap"
                      >
                        <Download className="h-4 w-4" />
                        <span>
                          {backupBusy ? 'Packaging…' : 'Export Full Backup (.json)'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={backupBusy}
                        onClick={() => importInputRef.current?.click()}
                        className="inline-flex cursor-pointer items-center justify-center gap-2 border border-stone-300 bg-[#F8F7F4] px-4 py-3 text-xs font-medium text-stone-900 transition-colors hover:bg-stone-100 disabled:opacity-60 whitespace-nowrap"
                      >
                        <FolderUp className="h-4 w-4 text-[#0F294A]" />
                        <span>Import Backup (.json)</span>
                      </button>
                      <input
                        ref={importInputRef}
                        type="file"
                        accept="application/json,.json"
                        onChange={handleImportChange}
                        className="hidden"
                      />
                    </div>

                    {backupStatus && (
                      <div className="border border-stone-200 bg-[#F8F7F4] px-3.5 py-2.5 text-xs font-medium text-[#1D3557]">
                        {backupStatus}
                      </div>
                    )}
                  </div>
                </div>

                {/* Reset All Gallery Defaults */}
                <div className="mt-8 border-t border-stone-200 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-stone-500">
                      Clear saved gallery overrides and restore all 27 original cyanotypes &amp; texts.
                    </div>

                    {!confirmResetAll ? (
                      <button
                        type="button"
                        onClick={() => setConfirmResetAll(true)}
                        className="inline-flex cursor-pointer items-center gap-1.5 border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 whitespace-nowrap"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Reset Gallery</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await onResetAllDefaults();
                            setConfirmResetAll(false);
                            setBackupStatus('Gallery restored to original exhibition defaults.');
                          }}
                          className="cursor-pointer bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800 whitespace-nowrap"
                        >
                          Confirm Reset
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmResetAll(false)}
                          className="cursor-pointer border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 whitespace-nowrap"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Recover Previous Uploads (Firebase Firestore & Legacy Browser Storage) */}
              <section
                ref={recoverySectionRef}
                className="border border-stone-200 bg-white p-6 lg:col-span-2"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-4">
                  <div>
                    <h3 className="font-editorial text-2xl font-medium text-[#0F294A]">
                      Recover Previous Uploads (Firebase &amp; Browser Storage)
                    </h3>
                    <p className="mt-0.5 text-xs text-stone-500">
                      Retrieve photos, audio, and LED videos uploaded before the Cloudinary + Supabase migration, then download them or sync them straight into your current gallery.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={recoveryBusy || applyingRecovery}
                      onClick={() => void handleScanLegacySource('firebase')}
                      className="inline-flex cursor-pointer items-center gap-1.5 bg-[#0F294A] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1D3557] disabled:opacity-60 whitespace-nowrap"
                    >
                      {recoveryBusy ? (
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Database className="h-3.5 w-3.5" />
                      )}
                      <span>Recover from Firebase Firestore</span>
                    </button>

                    <button
                      type="button"
                      disabled={recoveryBusy || applyingRecovery}
                      onClick={() => void handleScanLegacySource('indexeddb')}
                      className="inline-flex cursor-pointer items-center gap-1.5 border border-stone-300 bg-[#F8F7F4] px-3.5 py-2 text-xs font-medium text-stone-900 transition-colors hover:bg-stone-100 disabled:opacity-60 whitespace-nowrap"
                    >
                      <History className="h-3.5 w-3.5 text-[#0F294A]" />
                      <span>Recover from Browser Storage (IndexedDB)</span>
                    </button>
                  </div>
                </div>

                {recoveryStatus && (
                  <div
                    className={`mt-4 border px-3.5 py-2.5 text-xs font-medium ${
                      recoveryBundle?.quotaExceeded
                        ? 'border-amber-900/20 bg-amber-50 text-amber-950'
                        : 'border-stone-200 bg-[#F8F7F4] text-[#1D3557]'
                    }`}
                  >
                    <p>{recoveryStatus}</p>
                    {recoveryBundle?.quotaUpgradeUrl && (
                      <a
                        href={recoveryBundle.quotaUpgradeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F294A] underline underline-offset-2"
                      >
                        <span>Open Firebase Firestore Quota &amp; Data Console</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}

                {recoveryBundle &&
                  (recoveryBundle.artworks.length > 0 ||
                    recoveryBundle.audio ||
                    recoveryBundle.ledVideo ||
                    recoveryBundle.exhibitionPatch) && (
                    <div className="mt-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2.5 border border-stone-200 bg-[#FBF9F5] p-3.5">
                        <div className="text-xs text-stone-700">
                          <span className="font-semibold text-[#0F294A]">
                            Ready to restore ({recoveryBundle.source === 'firebase' ? 'Firebase Firestore' : 'Browser IndexedDB'}):
                          </span>{' '}
                          {recoveryBundle.photoCount} photo(s)
                          {recoveryBundle.audio ? ' · 1 audio track' : ''}
                          {recoveryBundle.ledVideo ? ' · 1 LED video' : ''}
                          {recoveryBundle.exhibitionPatch ? ' · Exhibition titles & letter' : ''}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {recoveryBundle.photoCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                recoveryBundle.artworks.forEach((item) => {
                                  if (item.file && item.previewUrl) {
                                    triggerDownloadFile(item.previewUrl, item.file.name);
                                  }
                                });
                              }}
                              className="inline-flex cursor-pointer items-center gap-1.5 border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100 whitespace-nowrap"
                            >
                              <Download className="h-3.5 w-3.5 text-[#0F294A]" />
                              <span>Download All Photos ({recoveryBundle.photoCount})</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={applyingRecovery}
                            onClick={() => void handleRestoreRecoveredBundle()}
                            className="inline-flex cursor-pointer items-center gap-1.5 bg-[#0F294A] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D3557] disabled:opacity-60 whitespace-nowrap"
                          >
                            {applyingRecovery ? (
                              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Upload className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {applyingRecovery
                                ? 'Uploading to Cloudinary + Supabase…'
                                : bothCloudConfigured
                                  ? 'Restore & Sync All to Cloudinary + Supabase'
                                  : 'Restore into Current Session'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Recovered Media Previews */}
                      {(recoveryBundle.ledVideo || recoveryBundle.audio) && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {recoveryBundle.ledVideo && (
                            <div className="flex items-center justify-between gap-3 border border-stone-200 bg-white p-3">
                              <div className="min-w-0">
                                <div className="text-[10px] font-semibold tracking-wide text-stone-500 uppercase">
                                  Recovered LED Video
                                </div>
                                <div className="truncate text-xs font-semibold text-[#0F294A]">
                                  {recoveryBundle.ledVideo.fileName}
                                </div>
                                <div className="text-[11px] text-stone-500">
                                  {formatBytes(recoveryBundle.ledVideo.sizeBytes)}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  triggerDownloadFile(
                                    recoveryBundle.ledVideo!.previewUrl,
                                    recoveryBundle.ledVideo!.fileName,
                                  )
                                }
                                className="inline-flex cursor-pointer items-center gap-1 border border-stone-300 bg-[#F8F7F4] px-2.5 py-1.5 text-xs font-medium text-stone-800 hover:bg-white shrink-0"
                              >
                                <Download className="h-3.5 w-3.5 text-[#0F294A]" />
                                <span>Download</span>
                              </button>
                            </div>
                          )}

                          {recoveryBundle.audio && (
                            <div className="flex items-center justify-between gap-3 border border-stone-200 bg-white p-3">
                              <div className="min-w-0">
                                <div className="text-[10px] font-semibold tracking-wide text-stone-500 uppercase">
                                  Recovered Audio Track
                                </div>
                                <div className="truncate text-xs font-semibold text-[#0F294A]">
                                  {recoveryBundle.audio.fileName}
                                </div>
                                <div className="text-[11px] text-stone-500">
                                  {formatBytes(recoveryBundle.audio.sizeBytes)}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  triggerDownloadFile(
                                    recoveryBundle.audio!.previewUrl,
                                    recoveryBundle.audio!.fileName,
                                  )
                                }
                                className="inline-flex cursor-pointer items-center gap-1 border border-stone-300 bg-[#F8F7F4] px-2.5 py-1.5 text-xs font-medium text-stone-800 hover:bg-white shrink-0"
                              >
                                <Download className="h-3.5 w-3.5 text-[#0F294A]" />
                                <span>Download</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {recoveryBundle.artworks.some((a) => Boolean(a.previewUrl)) && (
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                          {recoveryBundle.artworks
                            .filter((a) => Boolean(a.previewUrl && a.file))
                            .map((item) => (
                              <div
                                key={`rec-${item.slotId}`}
                                className="flex flex-col justify-between border border-stone-200 bg-white p-2"
                              >
                                <div className="flex h-24 items-center justify-center overflow-hidden bg-[#EAE6DD]">
                                  <img
                                    src={item.previewUrl!}
                                    alt={item.title}
                                    className="max-h-full max-w-full object-contain"
                                  />
                                </div>
                                <div className="mt-2 flex items-center justify-between gap-1.5">
                                  <span className="truncate text-[11px] font-semibold text-[#0F294A] tabular-nums">
                                    Slot {item.slotId.padStart(2, '0')}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      triggerDownloadFile(item.previewUrl!, item.file!.name)
                                    }
                                    title="Download photo"
                                    className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-stone-600 hover:text-[#0F294A]"
                                  >
                                    <Download className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  )}
              </section>
            </div>
          )}

          {/* TAB 4: 9:16 INSTAGRAM REEL LED VIDEO WALL */}
          {activeTab === 'led' && (
            <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 lg:grid-cols-2">
              <section className="flex flex-col justify-between border border-stone-200 bg-white p-6">
                <div>
                  <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-3">
                    <div>
                      <h3 className="font-editorial text-2xl font-medium text-[#0F294A]">
                        9:16 Reel LED Video Display
                      </h3>
                      <p className="mt-0.5 text-xs text-stone-500">
                        Upload a vertical 9:16 Instagram Reel (MP4, WebM, or MOV) to loop seamlessly on the East Gallery LED Wall, or run the built-in generative Cyanotype loop.
                      </p>
                    </div>
                    <Film className="h-5 w-5 text-[#1D3557]" />
                  </div>

                  <div className="mt-5 space-y-4">
                    <div className="border border-stone-200 bg-[#F8F7F4] p-4">
                      <div className="text-[11px] font-medium tracking-wide text-stone-500 uppercase">
                        Active LED Screen Source
                      </div>
                      {ledVideoState.useCustomVideo && ledVideoState.fileName ? (
                        <div className="mt-1.5">
                          <div className="truncate text-sm font-semibold text-[#0F294A]">
                            {ledVideoState.fileName}
                          </div>
                          <div className="mt-0.5 text-xs text-stone-500 tabular-nums">
                            9:16 Instagram Reel · {formatBytes(ledVideoState.sizeBytes)} · Continuous loop
                          </div>
                        </div>
                      ) : (
                        <div className="mt-1.5">
                          <div className="text-sm font-semibold text-stone-900">
                            Built-in Live Cyanotype Motion Film
                          </div>
                          <div className="mt-0.5 text-xs text-stone-500">
                            Real-time Prussian blue tidal light & drifting botanical silhouettes
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="inline-flex cursor-pointer items-center gap-2 bg-[#0F294A] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#1D3557] whitespace-nowrap">
                        <Upload className="h-3.5 w-3.5" />
                        <span>
                          {ledBusy
                            ? 'Loading Video…'
                            : ledVideoState.fileName
                              ? 'Replace LED Video…'
                              : 'Upload MP4 / WebM Video…'}
                        </span>
                        <input
                          type="file"
                          accept="video/mp4,video/webm,video/quicktime,video/*"
                          onChange={handleLedVideoFileInput}
                          className="hidden"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() =>
                          onUpdateLedVideoConfig({ playing: !ledVideoState.playing })
                        }
                        className="inline-flex cursor-pointer items-center gap-1.5 border border-stone-300 bg-white px-4 py-2.5 text-xs font-medium text-stone-900 transition-colors hover:bg-stone-100 whitespace-nowrap"
                      >
                        {ledVideoState.playing ? (
                          <>
                            <Pause className="h-3.5 w-3.5 text-[#0F294A]" />
                            <span>Pause Screen</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5 text-[#0F294A]" />
                            <span>Play Screen</span>
                          </>
                        )}
                      </button>

                      {ledVideoState.useCustomVideo && (
                        <button
                          type="button"
                          onClick={onUseDefaultLedMotion}
                          className="cursor-pointer border border-stone-300 bg-[#F8F7F4] px-3.5 py-2.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-200/70 whitespace-nowrap"
                        >
                          Use Built-in Generative Loop
                        </button>
                      )}
                    </div>

                    {ledStatus && (
                      <p className="text-xs font-medium text-[#1D3557]">{ledStatus}</p>
                    )}

                    {/* LED Video Audio Controls */}
                    <div className="space-y-3 border-t border-stone-200 pt-4">
                      <div className="flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateLedVideoConfig({ muted: !ledVideoState.muted })
                          }
                          className="inline-flex cursor-pointer items-center gap-1.5 border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 whitespace-nowrap"
                        >
                          {ledVideoState.muted ? (
                            <>
                              <VolumeX className="h-3.5 w-3.5 text-stone-500" />
                              <span>Video Muted</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="h-3.5 w-3.5 text-[#0F294A]" />
                              <span>Video Sound On</span>
                            </>
                          )}
                        </button>

                        <span className="text-xs font-medium text-stone-600 tabular-nums">
                          Volume: {Math.round(ledVideoState.volume * 100)}%
                        </span>
                      </div>

                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={ledVideoState.volume}
                        onChange={(e) =>
                          onUpdateLedVideoConfig({ volume: Number(e.target.value) })
                        }
                        aria-label="LED video volume"
                        className="w-full cursor-pointer accent-[#0F294A]"
                      />
                    </div>
                  </div>
                </div>
              </section>

              <section className="flex flex-col justify-between border border-stone-200 bg-white p-6">
                <div>
                  <div className="border-b border-stone-200 pb-3">
                    <h3 className="font-editorial text-2xl font-medium text-[#0F294A]">
                      LED Caption & Wall Plaque
                    </h3>
                    <p className="mt-0.5 text-xs text-stone-500">
                      Customize the film title and subtitle shown on the architectural museum plaque and generative projection loop.
                    </p>
                  </div>

                  <div className="mt-5 space-y-4">
                    <div>
                      <label className="block text-[11px] font-medium tracking-wide text-stone-500 uppercase">
                        LED Film Title
                      </label>
                      <input
                        type="text"
                        value={ledVideoState.title}
                        onChange={(e) =>
                          onUpdateLedVideoConfig({ title: e.target.value })
                        }
                        className="mt-1 w-full border border-stone-300 bg-[#FBF9F5] px-3 py-2 text-sm text-stone-900 focus:border-[#0F294A] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium tracking-wide text-stone-500 uppercase">
                        Exhibition Note / Subtitle
                      </label>
                      <input
                        type="text"
                        value={ledVideoState.subtitle}
                        onChange={(e) =>
                          onUpdateLedVideoConfig({ subtitle: e.target.value })
                        }
                        className="mt-1 w-full border border-stone-300 bg-[#FBF9F5] px-3 py-2 text-xs text-stone-900 focus:border-[#0F294A] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="border border-stone-200 bg-[#F8F7F4] p-4 text-xs leading-relaxed text-stone-600">
                      When Cloudinary &amp; Supabase are configured, uploaded MP4/WebM clips are hosted on Cloudinary and synced across all devices. Otherwise, clips preview cleanly in your current session.
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
