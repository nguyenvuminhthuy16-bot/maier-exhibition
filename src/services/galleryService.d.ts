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

export interface StoredLedVideoState {
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number;
  volume: number;
  muted: boolean;
  playing: boolean;
  useCustomVideo: boolean;
  videoUrl: string | null;
  title: string;
  subtitle: string;
}

export interface CloudSyncStatus {
  supabaseConfigured: boolean;
  cloudinaryConfigured: boolean;
  cloudReady: boolean;
  tableMissing: boolean;
  schemaFixNeeded: boolean;
  hasCloudData: boolean;
  hasPublishedData: boolean;
  hasUnpublishedChanges: boolean;
  cloudCustomCount: number;
  lastSyncedAt: string | null;
  publishedAt: string | null;
  syncing: boolean;
  publishing: boolean;
  error: string | null;
}

export interface ExhibitionConfigSnapshot {
  exhibitionInfo: ExhibitionMeta;
  artworks: ArtworkItem[];
  audioState: StoredAudioState;
  ledVideoState: StoredLedVideoState;
  status: CloudSyncStatus;
}

export function isSupabaseConfigured(): boolean;
export function getSupabaseSetupSql(): string;
export function getDefaultStaticImageUrl(id: number | string): string;
export function hasConfiguredAdminKey(): boolean;
export function resolveInitialAdminMode(): boolean;
export function lockAdminSession(): void;
export function getPublicVisitorUrl(): string;
export function sanitizeMediaUrl(
  url: unknown,
  options?: { allowBlob?: boolean },
): string | null;

export function fetchExhibitionConfig(
  baseExhibition: ExhibitionMeta,
  baseArtworks: ArtworkItem[],
  defaultAudioState: StoredAudioState,
  defaultLedVideoState: StoredLedVideoState,
  options?: { targetRole?: 'visitor' | 'admin' },
): Promise<ExhibitionConfigSnapshot>;

export function saveExhibitionConfig(params: {
  exhibitionInfo: ExhibitionMeta;
  artworks: ArtworkItem[];
  baseArtworks?: ArtworkItem[];
  audioState: StoredAudioState;
  ledVideoState: StoredLedVideoState;
}): Promise<{ updatedAt: string; customArtworkCount: number }>;

export function publishExhibitionConfig(params: {
  exhibitionInfo: ExhibitionMeta;
  artworks: ArtworkItem[];
  baseArtworks?: ArtworkItem[];
  audioState: StoredAudioState;
  ledVideoState: StoredLedVideoState;
}): Promise<{ publishedAt: string; customArtworkCount: number }>;

export function resetExhibitionConfig(
  baseExhibition: ExhibitionMeta,
  baseArtworks: ArtworkItem[],
  defaultAudioState: StoredAudioState,
  defaultLedVideoState: StoredLedVideoState,
): Promise<{ updatedAt: string }>;

export function buildBackupPayload(params: {
  exhibitionInfo: ExhibitionMeta;
  artworks: ArtworkItem[];
  audioState: StoredAudioState;
  ledVideoState: StoredLedVideoState;
}): Record<string, unknown>;

export function parseBackupPayload(
  rawJson: string,
  baseExhibition: ExhibitionMeta,
  baseArtworks: ArtworkItem[],
  defaultAudioState: StoredAudioState,
  defaultLedVideoState: StoredLedVideoState,
): {
  exhibitionInfo: ExhibitionMeta;
  artworks: ArtworkItem[];
  audioState: StoredAudioState;
  ledVideoState: StoredLedVideoState;
};
