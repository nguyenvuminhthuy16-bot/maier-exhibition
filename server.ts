/// <reference types="node" />
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProd = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 3000;
const PRESET_DIR = path.resolve(__dirname, 'public', 'gallery-preset');
const MANIFEST_PATH = path.join(PRESET_DIR, 'manifest.json');
const DIST_DIR = path.resolve(__dirname, 'dist');

interface PresetArtworkRecord {
  id: number;
  title?: string;
  date?: string;
  series?: string;
  medium?: string;
  curatorialStory?: string;
  applyCyanotypeFilter?: boolean;
  imageAspect?: number;
  imageUrl?: string | null;
}

interface PresetAudioRecord {
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number;
  volume: number;
  useCustomAudio: boolean;
  audioUrl: string | null;
}

interface PresetManifest {
  version: number;
  updatedAt: string | null;
  exhibitionInfo: Record<string, unknown> | null;
  artworks: PresetArtworkRecord[];
  audio: PresetAudioRecord | null;
}

const IMAGE_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const AUDIO_MIME_EXT: Record<string, string> = {
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/wave': '.wav',
  'audio/x-wav': '.wav',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/webm': '.webm',
  'audio/flac': '.flac',
};

function ensurePresetDir(): void {
  if (!fs.existsSync(PRESET_DIR)) {
    fs.mkdirSync(PRESET_DIR, { recursive: true });
  }
}

function defaultManifest(): PresetManifest {
  return {
    version: 1,
    updatedAt: null,
    exhibitionInfo: null,
    artworks: [],
    audio: null,
  };
}

function readManifest(): PresetManifest {
  try {
    if (!fs.existsSync(MANIFEST_PATH)) {
      return defaultManifest();
    }
    const raw = fs.readFileSync(MANIFEST_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PresetManifest>;
    return {
      version: typeof parsed.version === 'number' ? parsed.version : 1,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
      exhibitionInfo:
        parsed.exhibitionInfo && typeof parsed.exhibitionInfo === 'object'
          ? parsed.exhibitionInfo
          : null,
      artworks: Array.isArray(parsed.artworks) ? parsed.artworks : [],
      audio: parsed.audio && typeof parsed.audio === 'object' ? parsed.audio : null,
    };
  } catch {
    return defaultManifest();
  }
}

function writeManifest(manifest: PresetManifest): void {
  ensurePresetDir();
  const next: PresetManifest = {
    ...manifest,
    version: 1,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(next, null, 2), 'utf8');
}

function parseDataUrl(
  dataUrl: string,
  allowedMap: Record<string, string>,
): { ext: string; mime: string; buffer: Buffer } | null {
  const match = /^data:([a-zA-Z0-9.+/-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/.exec(
    dataUrl,
  );
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const ext = allowedMap[mime];
  if (!ext) return null;
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buffer.length === 0) return null;
  return { ext, mime, buffer };
}

function removeSlotImageFiles(slotId: number): void {
  if (!fs.existsSync(PRESET_DIR)) return;
  const prefix = `artwork-${slotId}.`;
  for (const name of fs.readdirSync(PRESET_DIR)) {
    if (name.startsWith(prefix)) {
      fs.unlinkSync(path.join(PRESET_DIR, name));
    }
  }
}

function removeAudioFiles(): void {
  if (!fs.existsSync(PRESET_DIR)) return;
  for (const name of fs.readdirSync(PRESET_DIR)) {
    if (name.startsWith('custom-audio.')) {
      fs.unlinkSync(path.join(PRESET_DIR, name));
    }
  }
}

function parseSlotId(raw: unknown): number | null {
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 1 || num > 21) return null;
  return num;
}

async function startServer(): Promise<void> {
  ensurePresetDir();
  if (!fs.existsSync(MANIFEST_PATH)) {
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(defaultManifest(), null, 2), 'utf8');
  }

  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '80mb' }));

  // Serve gallery-preset files with no-store in dev so fresh uploads show immediately
  app.use(
    '/gallery-preset',
    express.static(PRESET_DIR, {
      setHeaders: (res) => {
        if (!isProd) {
          res.setHeader('Cache-Control', 'no-store');
        }
      },
    }),
  );

  app.get('/api/preset/status', (_req: Request, res: Response) => {
    const manifest = readManifest();
    const customArtworkCount = manifest.artworks.filter((a) => Boolean(a.imageUrl)).length;
    res.json({
      writable: !isProd,
      updatedAt: manifest.updatedAt,
      customArtworkCount,
      hasExhibitionInfo: Boolean(manifest.exhibitionInfo),
      hasCustomAudio: Boolean(manifest.audio?.audioUrl),
    });
  });

  const requireWritable = (_req: Request, res: Response): boolean => {
    if (isProd) {
      res.status(403).json({ error: 'Published gallery preset is read-only.' });
      return false;
    }
    return true;
  };

  app.post('/api/preset/exhibition', (req: Request, res: Response) => {
    if (!requireWritable(req, res)) return;
    const info = req.body?.exhibitionInfo;
    if (!info || typeof info !== 'object') {
      res.status(400).json({ error: 'Invalid exhibitionInfo payload.' });
      return;
    }
    const manifest = readManifest();
    manifest.exhibitionInfo = info as Record<string, unknown>;
    writeManifest(manifest);
    res.json({ ok: true, updatedAt: new Date().toISOString() });
  });

  app.post('/api/preset/slot/:id', (req: Request, res: Response) => {
    if (!requireWritable(req, res)) return;
    const slotId = parseSlotId(req.params.id);
    if (!slotId) {
      res.status(400).json({ error: 'Invalid slot ID (must be 1–21).' });
      return;
    }

    const body = req.body || {};
    const manifest = readManifest();
    const existingIdx = manifest.artworks.findIndex((a) => Number(a.id) === slotId);
    const prev = existingIdx >= 0 ? manifest.artworks[existingIdx] : { id: slotId };

    let nextImageUrl: string | null = prev.imageUrl ?? null;
    if (typeof body.imageDataUrl === 'string' && body.imageDataUrl.startsWith('data:')) {
      const parsed = parseDataUrl(body.imageDataUrl, IMAGE_MIME_EXT);
      if (!parsed) {
        res.status(400).json({ error: 'Unsupported image format. Use JPG, PNG, or WebP.' });
        return;
      }
      removeSlotImageFiles(slotId);
      const fileName = `artwork-${slotId}${parsed.ext}`;
      fs.writeFileSync(path.join(PRESET_DIR, fileName), parsed.buffer);
      nextImageUrl = `/gallery-preset/${fileName}`;
    } else if (body.clearImage === true) {
      removeSlotImageFiles(slotId);
      nextImageUrl = null;
    }

    const record: PresetArtworkRecord = {
      id: slotId,
      title: typeof body.title === 'string' ? body.title : prev.title,
      date: typeof body.date === 'string' ? body.date : prev.date,
      series: typeof body.series === 'string' ? body.series : prev.series,
      medium: typeof body.medium === 'string' ? body.medium : prev.medium,
      curatorialStory:
        typeof body.curatorialStory === 'string'
          ? body.curatorialStory
          : prev.curatorialStory,
      applyCyanotypeFilter:
        typeof body.applyCyanotypeFilter === 'boolean'
          ? body.applyCyanotypeFilter
          : Boolean(prev.applyCyanotypeFilter),
      imageAspect:
        typeof body.imageAspect === 'number' ? body.imageAspect : prev.imageAspect,
      imageUrl: nextImageUrl,
    };

    if (existingIdx >= 0) {
      manifest.artworks[existingIdx] = record;
    } else {
      manifest.artworks.push(record);
    }

    writeManifest(manifest);
    res.json({ ok: true, slot: record });
  });

  app.delete('/api/preset/slot/:id', (req: Request, res: Response) => {
    if (!requireWritable(req, res)) return;
    const slotId = parseSlotId(req.params.id);
    if (!slotId) {
      res.status(400).json({ error: 'Invalid slot ID.' });
      return;
    }
    removeSlotImageFiles(slotId);
    const manifest = readManifest();
    manifest.artworks = manifest.artworks.filter((a) => Number(a.id) !== slotId);
    writeManifest(manifest);
    res.json({ ok: true });
  });

  app.post('/api/preset/audio', (req: Request, res: Response) => {
    if (!requireWritable(req, res)) return;
    const body = req.body || {};
    const manifest = readManifest();
    const prev = manifest.audio;

    let audioUrl: string | null = prev?.audioUrl ?? null;
    if (typeof body.audioDataUrl === 'string' && body.audioDataUrl.startsWith('data:')) {
      const parsed = parseDataUrl(body.audioDataUrl, AUDIO_MIME_EXT);
      if (!parsed) {
        res.status(400).json({ error: 'Unsupported audio format.' });
        return;
      }
      removeAudioFiles();
      const fileName = `custom-audio${parsed.ext}`;
      fs.writeFileSync(path.join(PRESET_DIR, fileName), parsed.buffer);
      audioUrl = `/gallery-preset/${fileName}`;
    } else if (body.clearAudio === true) {
      removeAudioFiles();
      audioUrl = null;
    }

    manifest.audio = {
      fileName: typeof body.fileName === 'string' ? body.fileName : (prev?.fileName ?? null),
      mimeType: typeof body.mimeType === 'string' ? body.mimeType : (prev?.mimeType ?? null),
      sizeBytes: typeof body.sizeBytes === 'number' ? body.sizeBytes : (prev?.sizeBytes ?? 0),
      volume: typeof body.volume === 'number' ? body.volume : (prev?.volume ?? 0.65),
      useCustomAudio: Boolean(body.useCustomAudio && audioUrl),
      audioUrl,
    };

    writeManifest(manifest);
    res.json({ ok: true, audio: manifest.audio });
  });

  app.post('/api/preset/sync-all', (req: Request, res: Response) => {
    if (!requireWritable(req, res)) return;
    const body = req.body || {};
    const manifest = readManifest();

    if (body.exhibitionInfo && typeof body.exhibitionInfo === 'object') {
      manifest.exhibitionInfo = body.exhibitionInfo as Record<string, unknown>;
    }

    if (Array.isArray(body.artworks)) {
      const nextArtworks: PresetArtworkRecord[] = [];
      const seenSlots = new Set<number>();

      for (const item of body.artworks) {
        const slotId = parseSlotId(item?.id);
        if (!slotId || seenSlots.has(slotId)) continue;
        seenSlots.add(slotId);

        const prev = manifest.artworks.find((a) => Number(a.id) === slotId);
        let imageUrl: string | null = null;

        if (typeof item.imageDataUrl === 'string' && item.imageDataUrl.startsWith('data:')) {
          const parsed = parseDataUrl(item.imageDataUrl, IMAGE_MIME_EXT);
          if (parsed) {
            removeSlotImageFiles(slotId);
            const fileName = `artwork-${slotId}${parsed.ext}`;
            fs.writeFileSync(path.join(PRESET_DIR, fileName), parsed.buffer);
            imageUrl = `/gallery-preset/${fileName}`;
          }
        } else if (item.keepExistingImage && prev?.imageUrl) {
          imageUrl = prev.imageUrl;
        } else {
          removeSlotImageFiles(slotId);
        }

        nextArtworks.push({
          id: slotId,
          title: typeof item.title === 'string' ? item.title : undefined,
          date: typeof item.date === 'string' ? item.date : undefined,
          series: typeof item.series === 'string' ? item.series : undefined,
          medium: typeof item.medium === 'string' ? item.medium : undefined,
          curatorialStory:
            typeof item.curatorialStory === 'string' ? item.curatorialStory : undefined,
          applyCyanotypeFilter: Boolean(item.applyCyanotypeFilter),
          imageAspect: typeof item.imageAspect === 'number' ? item.imageAspect : undefined,
          imageUrl,
        });
      }

      for (let s = 1; s <= 21; s++) {
        if (!seenSlots.has(s)) {
          removeSlotImageFiles(s);
        }
      }
      manifest.artworks = nextArtworks;
    }

    if (body.audio && typeof body.audio === 'object') {
      const a = body.audio;
      let audioUrl: string | null = manifest.audio?.audioUrl ?? null;
      if (typeof a.audioDataUrl === 'string' && a.audioDataUrl.startsWith('data:')) {
        const parsed = parseDataUrl(a.audioDataUrl, AUDIO_MIME_EXT);
        if (parsed) {
          removeAudioFiles();
          const fileName = `custom-audio${parsed.ext}`;
          fs.writeFileSync(path.join(PRESET_DIR, fileName), parsed.buffer);
          audioUrl = `/gallery-preset/${fileName}`;
        }
      } else if (a.clearAudio === true) {
        removeAudioFiles();
        audioUrl = null;
      }
      manifest.audio = {
        fileName: typeof a.fileName === 'string' ? a.fileName : null,
        mimeType: typeof a.mimeType === 'string' ? a.mimeType : null,
        sizeBytes: typeof a.sizeBytes === 'number' ? a.sizeBytes : 0,
        volume: typeof a.volume === 'number' ? a.volume : 0.65,
        useCustomAudio: Boolean(a.useCustomAudio && audioUrl),
        audioUrl,
      };
    }

    writeManifest(manifest);
    const customCount = manifest.artworks.filter((x) => Boolean(x.imageUrl)).length;
    res.json({ ok: true, customArtworkCount: customCount });
  });

  app.delete('/api/preset/all', (req: Request, res: Response) => {
    if (!requireWritable(req, res)) return;
    for (let s = 1; s <= 21; s++) {
      removeSlotImageFiles(s);
    }
    removeAudioFiles();
    writeManifest(defaultManifest());
    res.json({ ok: true });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Gallery server listening on http://0.0.0.0:${PORT} (${isProd ? 'prod' : 'dev'})`);
  });
}

void startServer();
