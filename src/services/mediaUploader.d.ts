export interface CloudinaryConfigStatus {
  configured: boolean;
  cloudName: string | null;
  uploadPreset: string | null;
}

export interface CloudinaryImageUploadResult {
  url: string;
  optimizedUrl: string;
  aspect: number;
  width: number;
  height: number;
  bytes: number;
  isCloudHosted: boolean;
}

export interface CloudinaryMediaUploadResult {
  url: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  isCloudHosted: boolean;
}

export function isCloudinaryConfigured(): boolean;
export function getCloudinaryConfigStatus(): CloudinaryConfigStatus;
export function optimizeCloudinaryImageUrl(url: string): string;
export function measureImageAspect(file: File): Promise<number>;
export function uploadImageToCloudinary(
  file: File,
  options?: { folder?: string },
): Promise<CloudinaryImageUploadResult>;
export function uploadAudioToCloudinary(
  file: File,
  options?: { folder?: string; onProgress?: (percent: number) => void },
): Promise<CloudinaryMediaUploadResult>;
export function uploadVideoToCloudinary(
  file: File,
  options?: { folder?: string; onProgress?: (percent: number) => void },
): Promise<CloudinaryMediaUploadResult>;
