import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FolderUp,
  ImagePlus,
  Music,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { ArtworkItem } from './ArtworkDisplays';
import {
  PlaqueInfo,
  getProceduralThumbnailDataUrl,
} from '../three/proceduralTextures';
import { PresetStatusInfo, StoredAudioState } from '../storage/mediaStorage';

export interface ExhibitionMeta extends PlaqueInfo {
  dedication: string;
}

interface GalleryManagerModalProps {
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
  onUploadAudioTrack: (file: File) => Promise<void>;
  onToggleAudioPreview: () => void;
  onChangeAudioVolume: (volume: number) => void;
  onUseDefaultAmbientAudio: () => void;
  onExportFullBackup: () => Promise<void>;
  onImportFullBackup: (file: File) => Promise<void>;
  onResetAllDefaults: () => Promise<void>;
  publishStatus: PresetStatusInfo & { syncing: boolean };
  onSyncForPublish: () => Promise<void>;
  onEnterPresentationView: () => void;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getZoneLabel(art: ArtworkItem): string {
  const numId = Number(art.id);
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
    } catch {
      setSlotError('Could not process image file.');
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
  publishStatus,
  onSyncForPublish,
  onEnterPresentationView,
  onClose,
}: GalleryManagerModalProps) {
  const [activeTab, setActiveTab] = useState<'artworks' | 'exhibition' | 'audio'>('artworks');
  const [batchStartSlot, setBatchStartSlot] = useState<string>('1');
  const [batchStatus, setBatchStatus] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);

  const [audioBusy, setAudioBusy] = useState(false);
  const [audioStatus, setAudioStatus] = useState<string | null>(null);

  const [backupBusy, setBackupBusy] = useState(false);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const importInputRef = useRef<HTMLInputElement>(null);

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
        items: artworks.filter((a) => Number(a.id) >= 19),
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
        `Saved ${count} ${count === 1 ? 'photo' : 'photos'} to IndexedDB.`,
      );
    } catch {
      setBatchStatus('Some files could not be read. Please use JPG, PNG, or WebP images.');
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
    setAudioStatus(null);
    try {
      await onUploadAudioTrack(file);
      setAudioStatus(`Loaded "${file.name}" into IndexedDB.`);
    } catch {
      setAudioStatus('Could not load that audio file. Please try MP3, WAV, or OGG.');
    } finally {
      setAudioBusy(false);
    }
  };

  const handleExportClick = async () => {
    setBackupBusy(true);
    setBackupStatus(null);
    try {
      await onExportFullBackup();
      setBackupStatus('Full gallery backup (.json) downloaded.');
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
      setBackupStatus('Backup restored to IndexedDB and 3D gallery.');
    } catch {
      setBackupStatus('Invalid backup file. Please select an exported gallery .json file.');
    } finally {
      setBackupBusy(false);
    }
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
              {artworks.length} Exhibition Slots · {customCount} Custom Photos · Saved locally in IndexedDB
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {publishStatus.writable ? (
              <button
                type="button"
                disabled={publishStatus.syncing}
                onClick={() => void onSyncForPublish()}
                title="Save all uploaded photos, texts, and audio into the published app bundle"
                className="inline-flex cursor-pointer items-center gap-1.5 border border-emerald-700/25 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900 transition-colors hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap"
              >
                {publishStatus.syncing ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-700" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                )}
                <span>
                  {publishStatus.syncing
                    ? 'Syncing for Publish…'
                    : `Ready to Publish (${publishStatus.customArtworkCount}/${artworks.length})`}
                </span>
              </button>
            ) : (
              <span className="border border-stone-200 bg-[#F8F7F4] px-3 py-2 text-[11px] text-stone-600 whitespace-nowrap">
                Published Mode · Permanent edits happen in Dev Preview
              </span>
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
              className="inline-flex cursor-pointer items-center gap-1.5 bg-[#0F294A] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1D3557] whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" />
              <span>Done</span>
            </button>
          </div>
        </header>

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
                    Select multiple photos at once. Files numbered 1–21 map to matching slots automatically; others fill sequentially from your starting slot.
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
                        Upload an MP3, WAV, or OGG track to loop softly through the gallery.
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
                      <label className="inline-flex cursor-pointer items-center gap-2 bg-[#0F294A] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#1D3557] whitespace-nowrap">
                        <Upload className="h-3.5 w-3.5" />
                        <span>
                          {audioBusy
                            ? 'Saving Track…'
                            : audioState.fileName
                              ? 'Replace Audio Track…'
                              : 'Upload Custom Track…'}
                        </span>
                        <input
                          type="file"
                          accept="audio/*"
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

                    {audioStatus && (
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
                      Bundle all 21 custom photos, stories, dedication letter, and background audio into a single file you can re-import anytime.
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
                      Clear IndexedDB and restore all 21 original cyanotypes & texts.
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
