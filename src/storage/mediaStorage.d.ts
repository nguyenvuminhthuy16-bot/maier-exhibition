import { ArtworkItem } from '../components/ArtworkDisplays';
import { ExhibitionMeta } from '../components/GalleryManagerModal';

export interface StoredAudioState {
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number;
  volume: number;
  useCustomAudio: boolean;
  audioUrl: string | null;
}

export function blobToDataUrl(blob: Blob): Promise<string>;
export function dataUrlToBlob(dataUrl: string): Promise<Blob>;
export function processImageFileToBlob(
  file: File,
): Promise<{ blob: Blob; objectUrl: string; aspect: number }>;

export function saveArtworkSlotRecord(
  artwork: ArtworkItem & { imageBlob?: Blob | null },
): Promise<void>;
export function deleteArtworkSlotRecord(id: number | string): Promise<void>;
export function saveExhibitionInfoRecord(info: ExhibitionMeta): Promise<void>;
export function saveAudioConfigRecord(config: {
  fileName?: string | null;
  mimeType?: string | null;
  sizeBytes?: number;
  volume?: number;
  useCustomAudio?: boolean;
  audioBlob?: Blob | null;
}): Promise<void>;
export function clearAllGalleryStorage(): Promise<void>;

export interface PresetStatusInfo {
  writable: boolean;
  updatedAt: string | null;
  customArtworkCount: number;
}

export function fetchPresetStatus(): Promise<PresetStatusInfo>;

export function loadGalleryFromIndexedDB(
  baseExhibition: ExhibitionMeta,
  baseArtworks: ArtworkItem[],
): Promise<{
  exhibitionInfo: ExhibitionMeta;
  artworks: ArtworkItem[];
  audioState: StoredAudioState;
  hasLocalOverrides: boolean;
  hasPublishedPreset: boolean;
}>;

export function syncArtworkSlotToServer(
  artwork: ArtworkItem,
  imageBlob?: Blob | null,
): Promise<boolean>;
export function deleteArtworkSlotFromServer(id: number | string): Promise<boolean>;
export function syncExhibitionInfoToServer(info: ExhibitionMeta): Promise<boolean>;
export function syncAudioConfigToServer(config: {
  fileName?: string | null;
  mimeType?: string | null;
  sizeBytes?: number;
  volume?: number;
  useCustomAudio?: boolean;
  audioBlob?: Blob | null;
}): Promise<boolean>;
export function clearPublishedPresetOnServer(): Promise<boolean>;
export function syncFullGalleryToServer(
  exhibitionInfo: ExhibitionMeta,
  artworks: ArtworkItem[],
  audioState: StoredAudioState,
): Promise<{ ok: boolean; customArtworkCount: number }>;

export function buildFullBackupPayload(
  exhibitionInfo: ExhibitionMeta,
  artworks: ArtworkItem[],
): Promise<Record<string, unknown>>;

export function restoreFullBackupPayload(
  rawJson: string | Record<string, unknown>,
  baseExhibition: ExhibitionMeta,
  baseArtworks: ArtworkItem[],
): Promise<{
  exhibitionInfo: ExhibitionMeta;
  artworks: ArtworkItem[];
  audioState: StoredAudioState;
}>;
