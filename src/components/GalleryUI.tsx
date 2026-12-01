import { MutableRefObject, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Gamepad2,
  LayoutGrid,
  Lock,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CAMERA_PRESETS } from '../data/artworksData';
import { ArtworkItem } from './ArtworkDisplays';
import {
  ExhibitionMeta,
  GalleryManagerModal,
} from './GalleryManagerModal';
import { JoystickVector, MobileJoystick } from './MobileJoystick';
import {
  CloudSyncStatus,
  StoredAudioState,
  StoredLedVideoState,
} from '../services/galleryService';
import { LegacyRecoveryBundle } from '../services/legacyRecovery';

export interface CameraPreset {
  id: string;
  label: string;
  subtitle: string;
  position: [number, number, number];
  lookAt: [number, number, number];
}

interface GalleryUIProps {
  isAdmin: boolean;
  adminLockAvailable: boolean;
  visitorUrl: string;
  onPublishLive: () => Promise<{ publishedAt: string; customArtworkCount: number }>;
  onLockAdmin: () => void;
  entered: boolean;
  onEnter: () => void;
  exhibitionInfo: ExhibitionMeta;
  onUpdateExhibitionInfo: (patch: Partial<ExhibitionMeta>) => void;
  artworks: ArtworkItem[];
  activePreset: string | null;
  onSelectPreset: (preset: CameraPreset) => void;
  hudCollapsed: boolean;
  onToggleHud: () => void;
  selectedArtwork: ArtworkItem | null;
  onReturnToRoom: () => void;
  onStepArtwork: (direction: -1 | 1) => void;
  soundPlaying: boolean;
  onToggleSound: () => void;
  managerOpen: boolean;
  onOpenManager: () => void;
  onCloseManager: () => void;
  presentationMode: boolean;
  onTogglePresentationMode: () => void;
  onReplaceArtworkPhoto: (id: number | string, file: File) => Promise<void>;
  onBatchUploadPhotos: (
    files: FileList,
    startSlotId: number | string,
  ) => Promise<{ count: number }>;
  onUpdateArtwork: (id: number | string, patch: Partial<ArtworkItem>) => void;
  onResetArtworkSlot: (id: number | string) => void;
  onFocusArtworkFromManager: (artwork: ArtworkItem) => void;
  audioState: StoredAudioState;
  onUploadAudioTrack: (
    file: File,
    onProgress?: (percent: number) => void,
  ) => Promise<void>;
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
  joystickRef: MutableRefObject<JoystickVector>;
  showJoystick: boolean;
  onToggleJoystick: () => void;
  managerInitialTab?: 'artworks' | 'exhibition' | 'audio' | 'led';
  onOpenLedManager: () => void;
  ledVideoState: StoredLedVideoState;
  ledFocused: boolean;
  onDismissLedBar: () => void;
  onUploadLedVideo: (file: File) => Promise<void>;
  onUpdateLedVideoConfig: (patch: Partial<StoredLedVideoState>) => void;
  onUseDefaultLedMotion: () => void;
}

export function GalleryUI({
  isAdmin,
  adminLockAvailable,
  visitorUrl,
  onPublishLive,
  onLockAdmin,
  entered,
  onEnter,
  exhibitionInfo,
  onUpdateExhibitionInfo,
  artworks,
  activePreset,
  onSelectPreset,
  hudCollapsed,
  onToggleHud,
  selectedArtwork,
  onReturnToRoom,
  onStepArtwork,
  soundPlaying,
  onToggleSound,
  managerOpen,
  onOpenManager,
  onCloseManager,
  presentationMode,
  onTogglePresentationMode,
  onReplaceArtworkPhoto,
  onBatchUploadPhotos,
  onUpdateArtwork,
  onResetArtworkSlot,
  onFocusArtworkFromManager,
  audioState,
  onUploadAudioTrack,
  onChangeAudioVolume,
  onUseDefaultAmbientAudio,
  onExportFullBackup,
  onImportFullBackup,
  onResetAllDefaults,
  cloudStatus,
  onSyncToSupabase,
  onApplyRecoveredBundle,
  joystickRef,
  showJoystick,
  onToggleJoystick,
  managerInitialTab = 'artworks',
  onOpenLedManager,
  ledVideoState,
  ledFocused,
  onDismissLedBar,
  onUploadLedVideo,
  onUpdateLedVideoConfig,
  onUseDefaultLedMotion,
}: GalleryUIProps) {
  const [copiedVisitorBadge, setCopiedVisitorBadge] = useState(false);

  const handleCopyVisitorBadge = () => {
    void navigator.clipboard?.writeText(visitorUrl);
    setCopiedVisitorBadge(true);
    window.setTimeout(() => setCopiedVisitorBadge(false), 1800);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Top Bar: Minimal Title + Visitor / Admin Controls */}
      {entered && (
        <header className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-5">
          <div className="flex min-w-0 flex-col items-start gap-1.5">
            <div className="pointer-events-auto max-w-full border border-stone-900/10 bg-[#F8F7F4]/92 px-3.5 py-2 shadow-sm sm:px-4 sm:py-2.5">
              <h1 className="font-editorial truncate text-base font-medium tracking-tight text-stone-900 sm:text-lg">
                {exhibitionInfo.title}
              </h1>
              <p className="truncate text-[11px] tracking-wide text-stone-600">
                {exhibitionInfo.artist} · {exhibitionInfo.subtitle}
              </p>
            </div>

            {/* Subtle Floating Badge in Admin Mode Only */}
            {isAdmin && !presentationMode && (
              <div className="pointer-events-auto flex flex-wrap items-center gap-2 border border-[#122640]/20 bg-[#122640]/95 px-2.5 py-1 text-[10px] font-medium tracking-wider text-white shadow-sm">
                <span className="inline-flex items-center gap-1.5 uppercase">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[#C82333]"
                    aria-hidden="true"
                  />
                  <span>ADMIN DRAFT MODE</span>
                </span>
                <span className="text-white/30" aria-hidden="true">
                  |
                </span>
                <button
                  type="button"
                  onClick={handleCopyVisitorBadge}
                  className="inline-flex cursor-pointer items-center gap-1 text-sky-100 underline-offset-2 hover:text-white hover:underline whitespace-nowrap"
                >
                  {copiedVisitorBadge ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-300" />
                      <span>Copied Visitor Link</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy Visitor Link</span>
                    </>
                  )}
                </button>
                <span className="text-white/30" aria-hidden="true">
                  |
                </span>
                <a
                  href={visitorUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sky-100 underline-offset-2 hover:text-white hover:underline whitespace-nowrap"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>Open Visitor View</span>
                </a>
                {adminLockAvailable && (
                  <>
                    <span className="text-white/30" aria-hidden="true">
                      |
                    </span>
                    <button
                      type="button"
                      onClick={onLockAdmin}
                      className="inline-flex cursor-pointer items-center gap-1 text-sky-100 underline-offset-2 hover:text-white hover:underline whitespace-nowrap"
                    >
                      <Lock className="h-3 w-3" />
                      <span>Lock Admin</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex items-center gap-2 shrink-0">
            {!presentationMode && (
              <button
                type="button"
                onClick={onToggleJoystick}
                aria-label={showJoystick ? 'Hide virtual joystick' : 'Show virtual joystick'}
                title={showJoystick ? 'Hide virtual walk joystick' : 'Show virtual walk joystick'}
                className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 border px-2.5 py-2 text-xs font-medium shadow-sm transition-colors whitespace-nowrap shrink-0 sm:px-3 ${
                  showJoystick
                    ? 'border-[#0F294A] bg-[#0F294A] text-white'
                    : 'border-stone-900/12 bg-[#F8F7F4]/92 text-stone-700 hover:bg-white hover:text-stone-950'
                }`}
              >
                <Gamepad2 className="h-3.5 w-3.5" />
                <span className="hidden md:inline">
                  {showJoystick ? 'Joystick On' : 'Joystick'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundPlaying ? 'Mute gallery audio' : 'Play gallery audio'}
              className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 border px-2.5 py-2 text-xs font-medium shadow-sm transition-colors whitespace-nowrap shrink-0 sm:px-3 ${
                soundPlaying
                  ? 'border-[#0F294A] bg-[#0F294A] text-white'
                  : 'border-stone-900/12 bg-[#F8F7F4]/92 text-stone-700 hover:bg-white hover:text-stone-950'
              }`}
            >
              {soundPlaying ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {soundPlaying ? 'Sound On' : 'Sound Off'}
              </span>
            </button>

            {isAdmin && !presentationMode && (
              <>
                <button
                  type="button"
                  onClick={onTogglePresentationMode}
                  title="Hide management buttons for gift/presentation mode"
                  className="hidden cursor-pointer items-center gap-1.5 border border-stone-900/12 bg-[#F8F7F4]/92 px-3 py-2 text-xs font-medium text-stone-700 shadow-sm transition-colors hover:bg-white hover:text-stone-950 sm:inline-flex whitespace-nowrap shrink-0"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Gift View</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenManager}
                  className={`inline-flex cursor-pointer items-center gap-1.5 border px-3.5 py-2 text-xs font-medium shadow-sm transition-colors whitespace-nowrap shrink-0 ${
                    managerOpen
                      ? 'border-[#0F294A] bg-[#0F294A] text-white'
                      : 'border-stone-900/12 bg-[#F8F7F4]/92 text-stone-800 hover:bg-white hover:text-stone-950'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span>Manage Gallery</span>
                </button>
              </>
            )}

            {isAdmin && presentationMode && (
              <button
                type="button"
                onClick={onTogglePresentationMode}
                aria-label="Exit Presentation / Gift View"
                title="Exit Presentation / Gift View"
                className="inline-flex cursor-pointer items-center justify-center border border-stone-900/10 bg-[#F8F7F4]/70 p-2 text-stone-600 opacity-35 transition-opacity hover:opacity-100"
              >
                <EyeOff className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </header>
      )}

      {/* Editorial Glassmorphic Welcome Screen */}
      {!entered && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#091526]/55 p-6">
          <div
            className="relative w-full max-w-xl border border-white/20 px-8 py-10 text-stone-100 shadow-[0_28px_90px_rgba(4,12,24,0.58)] sm:px-12 sm:py-12"
            style={{
              background:
                'linear-gradient(145deg, rgba(15, 41, 74, 0.86) 0%, rgba(11, 24, 46, 0.90) 100%)',
            }}
          >
            <div className="flex flex-wrap items-center gap-2 text-xs tracking-[0.14em] text-sky-200/80 uppercase">
              <span>{exhibitionInfo.institution}</span>
              <span aria-hidden="true">·</span>
              <span>{exhibitionInfo.dates}</span>
            </div>

            <h1 className="font-editorial mt-5 text-4xl font-medium tracking-tight text-white sm:text-5xl text-balance">
              {exhibitionInfo.title}
            </h1>
            <p className="font-editorial mt-1.5 text-xl italic text-sky-100/90 sm:text-2xl">
              {exhibitionInfo.subtitle}
            </p>

            <div className="my-6 h-px w-full bg-white/15" />

            <p className="text-sm leading-relaxed text-stone-200/90 sm:text-[15px]">
              {exhibitionInfo.dedication}
            </p>

            <div className="mt-5 text-xs tracking-wide text-stone-300/85">
              Artist · <span className="font-medium text-white">{exhibitionInfo.artist}</span>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={onEnter}
                className="cursor-pointer border border-white/30 bg-white px-7 py-3 text-xs font-semibold tracking-[0.14em] text-[#0F294A] uppercase transition-all duration-200 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap shrink-0"
              >
                Enter Exhibition
              </button>

              <span className="text-xs text-stone-300/75">
                Drag to look · Pinch to zoom · Joystick, WASD, or tap floor to walk
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Centralized Gallery & Media Manager Modal (Admin Mode Only) */}
      {isAdmin && entered && managerOpen && !presentationMode && (
        <GalleryManagerModal
          adminLockAvailable={adminLockAvailable}
          visitorUrl={visitorUrl}
          onPublishLive={onPublishLive}
          onLockAdmin={onLockAdmin}
          exhibitionInfo={exhibitionInfo}
          onUpdateExhibitionInfo={onUpdateExhibitionInfo}
          artworks={artworks}
          onReplaceArtworkPhoto={onReplaceArtworkPhoto}
          onBatchUploadPhotos={onBatchUploadPhotos}
          onUpdateArtwork={onUpdateArtwork}
          onResetArtworkSlot={onResetArtworkSlot}
          onFocusArtworkIn3D={onFocusArtworkFromManager}
          audioState={audioState}
          soundPlaying={soundPlaying}
          onUploadAudioTrack={onUploadAudioTrack}
          onToggleAudioPreview={onToggleSound}
          onChangeAudioVolume={onChangeAudioVolume}
          onUseDefaultAmbientAudio={onUseDefaultAmbientAudio}
          onExportFullBackup={onExportFullBackup}
          onImportFullBackup={onImportFullBackup}
          onResetAllDefaults={onResetAllDefaults}
          cloudStatus={cloudStatus}
          onSyncToSupabase={onSyncToSupabase}
          onApplyRecoveredBundle={onApplyRecoveredBundle}
          onEnterPresentationView={onTogglePresentationMode}
          onClose={onCloseManager}
          initialTab={managerInitialTab}
          ledVideoState={ledVideoState}
          onUploadLedVideo={onUploadLedVideo}
          onUpdateLedVideoConfig={onUpdateLedVideoConfig}
          onUseDefaultLedMotion={onUseDefaultLedMotion}
        />
      )}

      {/* Compact LED Video Wall Control Bar when focused in 3D */}
      {entered && ledFocused && !managerOpen && !presentationMode && !selectedArtwork && (
        <div
          aria-label="LED Video Wall Controls"
          className="pointer-events-auto fixed top-20 left-1/2 z-25 flex w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 flex-wrap items-center justify-between gap-2.5 border border-stone-900/15 bg-[#F8F7F4]/96 px-4 py-2.5 text-xs text-stone-900 shadow-[0_14px_40px_rgba(9,21,38,0.18)]"
        >
          <div className="flex min-w-0 items-center gap-2">
            <Film className="h-4 w-4 shrink-0 text-[#0F294A]" />
            <div className="min-w-0">
              <div className="truncate font-semibold text-[#0F294A]">
                {ledVideoState.title || 'LED Video Wall'}
              </div>
              <div className="truncate text-[11px] text-stone-500">
                {ledVideoState.useCustomVideo && ledVideoState.fileName
                  ? ledVideoState.fileName
                  : 'Built-in Live Cyanotype Film'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onUpdateLedVideoConfig({ playing: !ledVideoState.playing })}
              className="inline-flex cursor-pointer items-center gap-1 border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100 whitespace-nowrap"
            >
              {ledVideoState.playing ? (
                <>
                  <Pause className="h-3.5 w-3.5 text-[#0F294A]" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 text-[#0F294A]" />
                  <span>Play</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onUpdateLedVideoConfig({ muted: !ledVideoState.muted })}
              aria-label={ledVideoState.muted ? 'Unmute LED video' : 'Mute LED video'}
              className="inline-flex cursor-pointer items-center gap-1 border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100 whitespace-nowrap"
            >
              {ledVideoState.muted ? (
                <VolumeX className="h-3.5 w-3.5 text-stone-500" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-[#0F294A]" />
              )}
              <span>{ledVideoState.muted ? 'Muted' : 'Sound'}</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={onOpenLedManager}
                className="inline-flex cursor-pointer items-center gap-1 bg-[#0F294A] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1D3557] whitespace-nowrap"
              >
                <span>Upload / Edit Video</span>
              </button>
            )}

            <button
              type="button"
              onClick={onDismissLedBar}
              aria-label="Close LED bar"
              className="cursor-pointer p-1 text-stone-500 hover:text-stone-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Editorial Exhibition Plaque Side Drawer (Opens on click-to-inspect) */}
      {entered && selectedArtwork && !managerOpen && (
        <aside
          aria-label="Exhibition Plaque"
          className="pointer-events-auto fixed top-20 right-5 bottom-24 z-30 flex w-[calc(100vw-2.5rem)] max-w-sm flex-col justify-between overflow-y-auto border border-stone-900/12 bg-[#F8F7F4]/96 p-6 text-stone-900 shadow-[0_20px_56px_rgba(15,23,42,0.2)] sm:bottom-auto sm:max-h-[calc(100vh-10rem)]"
        >
          <div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-semibold tracking-[0.16em] text-[#1D3557] tabular-nums">
                {selectedArtwork.pieceNumber}
              </span>
              <button
                type="button"
                onClick={onReturnToRoom}
                aria-label="Close plaque drawer"
                className="cursor-pointer p-1 text-stone-500 transition-colors hover:text-stone-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-1.5 text-[11px] tracking-wide text-stone-500">
              {selectedArtwork.placement.kind === 'floating'
                ? 'Ceiling Floating Installation'
                : 'Tension-Wire Wall Display'}
              <span aria-hidden="true"> · </span>
              <span>{selectedArtwork.date}</span>
            </div>

            <h2 className="font-editorial mt-3 text-[26px] font-medium leading-snug text-stone-950 text-balance">
              {selectedArtwork.title}
            </h2>
            <p className="mt-1 text-xs font-medium text-[#1D3557]">
              {selectedArtwork.series}
            </p>

            <div className="my-4 h-px w-full bg-stone-200" />

            <dl className="space-y-2.5 text-xs">
              <div>
                <dt className="text-[11px] tracking-wide text-stone-500 uppercase">
                  Paper & Medium
                </dt>
                <dd className="mt-0.5 font-medium leading-relaxed text-stone-800">
                  {selectedArtwork.medium}
                </dd>
              </div>
              <div className="flex justify-between gap-4 pt-1">
                <div>
                  <dt className="text-[11px] tracking-wide text-stone-500 uppercase">
                    Dimensions
                  </dt>
                  <dd className="mt-0.5 font-medium text-stone-800 tabular-nums">
                    {selectedArtwork.dimensionsCm}
                  </dd>
                </div>
                <div className="text-right">
                  <dt className="text-[11px] tracking-wide text-stone-500 uppercase">
                    UV Exposure
                  </dt>
                  <dd className="mt-0.5 font-medium text-stone-800">
                    {selectedArtwork.exposureTime}
                  </dd>
                </div>
              </div>
            </dl>

            <div className="my-4 h-px w-full bg-stone-200" />

            <div>
              <h3 className="text-[11px] tracking-wide text-stone-500 uppercase">
                Curatorial Note
              </h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-stone-700">
                {selectedArtwork.curatorialStory}
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-2.5 border-t border-stone-200 pt-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onStepArtwork(-1)}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 whitespace-nowrap"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </button>
              <button
                type="button"
                onClick={() => onStepArtwork(1)}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 whitespace-nowrap"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onReturnToRoom}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 bg-[#0F294A] px-4 py-2.5 text-xs font-medium tracking-wide text-white transition-colors hover:bg-[#1D3557] whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Return to Room
            </button>
          </div>
        </aside>
      )}

      {/* Translucent Mobile Virtual Walk Joystick (Bottom-Left) */}
      {entered && showJoystick && !managerOpen && !presentationMode && !selectedArtwork && (
        <div
          className={`pointer-events-none fixed left-4 z-20 transition-all duration-200 sm:left-6 ${
            hudCollapsed ? 'bottom-14' : 'bottom-28 sm:bottom-24'
          }`}
        >
          <MobileJoystick joystickRef={joystickRef} />
        </div>
      )}

      {/* Minimalist Collapsible Bottom Viewpoint Bar */}
      {entered && !managerOpen && (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex flex-col items-center px-3 sm:bottom-5 sm:px-4">
          <button
            type="button"
            onClick={onToggleHud}
            className="pointer-events-auto mb-1.5 inline-flex cursor-pointer items-center gap-1.5 border border-stone-900/12 bg-[#F8F7F4]/92 px-3 py-1 text-[11px] font-medium text-stone-700 shadow-sm transition-colors hover:text-stone-950"
          >
            {hudCollapsed ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>Show Viewpoints</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>Hide Controls</span>
              </>
            )}
          </button>

          {!hudCollapsed && (
            <nav
              aria-label="Gallery Viewpoints"
              className="pointer-events-auto flex max-w-[95vw] flex-col items-center gap-2 border border-stone-900/12 bg-[#F8F7F4]/95 px-3 py-2 shadow-[0_12px_36px_rgba(15,23,42,0.14)] sm:flex-row sm:gap-3 sm:px-4 sm:py-2.5"
            >
              <div className="hidden items-center gap-1.5 pr-1 text-[11px] font-medium text-stone-500 sm:flex whitespace-nowrap">
                <Compass className="h-3.5 w-3.5 text-[#0F294A]" />
                <span>Viewpoints</span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {(CAMERA_PRESETS as CameraPreset[]).map((preset) => {
                  const active = activePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectPreset(preset)}
                      className={`cursor-pointer px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:px-3.5 sm:py-2 ${
                        active
                          ? 'bg-[#0F294A] text-white'
                          : 'bg-stone-200/70 text-stone-800 hover:bg-stone-300/80'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="hidden border-l border-stone-300 pl-3 text-[11px] text-stone-500 lg:block whitespace-nowrap">
                Tap floor / WASD · Drag to look · Pinch/Wheel zoom
              </div>
            </nav>
          )}
        </div>
      )}
    </div>
  );
}
