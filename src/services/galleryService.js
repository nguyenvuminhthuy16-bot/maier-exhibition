import { createClient } from '@supabase/supabase-js';
import {
  isCloudinaryConfigured,
  optimizeCloudinaryImageUrl,
} from './mediaUploader';

export const EXHIBITION_CONFIG_TABLE = 'exhibition_config';
export const EXHIBITION_CONFIG_ROW_ID = 'main';
export const EXHIBITION_DRAFT_ROW_ID = 'draft';
export const EXHIBITION_PUBLISHED_ROW_ID = 'published';

const ADMIN_LOCK_STORAGE_KEY = 'prussian_light_admin_locked_v1';

const CANDIDATE_JSON_COLUMNS = [
  'config',
  'data',
  'payload',
  'state',
  'json',
  'value',
  'content',
];

let cachedSupabaseClient = null;
let cachedEnvSignature = '';
let detectedJsonColumn = 'config';

function readEnvValue(key) {
  const raw = import.meta.env?.[key];
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.startsWith('your-') ||
    trimmed.startsWith('MY_')
  ) {
    return '';
  }
  return trimmed;
}

export function hasConfiguredAdminKey() {
  return Boolean(readEnvValue('VITE_ADMIN_KEY'));
}

export function resolveInitialAdminMode() {
  if (typeof window === 'undefined') return true;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'view' || params.get('visitor') === 'true') {
      return false;
    }

    const configuredKey = readEnvValue('VITE_ADMIN_KEY');
    if (configuredKey) {
      let isLocked = false;
      try {
        isLocked = window.localStorage.getItem(ADMIN_LOCK_STORAGE_KEY) === 'locked';
      } catch {
        isLocked = false;
      }

      if (isLocked) {
        if (params.get('admin') === configuredKey) {
          try {
            window.localStorage.removeItem(ADMIN_LOCK_STORAGE_KEY);
          } catch {
            // ignore storage errors
          }
          return true;
        }
        return false;
      }
    }

    return true;
  } catch {
    return true;
  }
}

export function lockAdminSession() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ADMIN_LOCK_STORAGE_KEY, 'locked');
  } catch {
    // ignore storage errors
  }
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('admin');
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore
  }
}

export function getPublicVisitorUrl() {
  if (typeof window === 'undefined') return '/?mode=view';
  try {
    const basePath =
      window.location.pathname && window.location.pathname !== '/'
        ? window.location.pathname
        : '/';
    return `${window.location.origin}${basePath}?mode=view`;
  } catch {
    return '/?mode=view';
  }
}

export function isSupabaseConfigured() {
  const url = readEnvValue('VITE_SUPABASE_URL');
  const anonKey = readEnvValue('VITE_SUPABASE_ANON_KEY');
  if (!url || !anonKey) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.hostname === 'localhost';
  } catch {
    return false;
  }
}

function getSupabaseClient() {
  const url = readEnvValue('VITE_SUPABASE_URL');
  const anonKey = readEnvValue('VITE_SUPABASE_ANON_KEY');
  if (!url || !anonKey) return null;
  const sig = `${url}|${anonKey}`;
  if (!cachedSupabaseClient || cachedEnvSignature !== sig) {
    cachedSupabaseClient = createClient(url, anonKey, {
      auth: { persistSession: false },
    });
    cachedEnvSignature = sig;
  }
  return cachedSupabaseClient;
}

export function getSupabaseSetupSql() {
  return `create table if not exists public.exhibition_config (
  id text primary key,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.exhibition_config
  add column if not exists config jsonb not null default '{}'::jsonb;

alter table public.exhibition_config
  add column if not exists updated_at timestamptz not null default now();

alter table public.exhibition_config enable row level security;

drop policy if exists "Public read exhibition config" on public.exhibition_config;
create policy "Public read exhibition config"
  on public.exhibition_config for select using (true);

drop policy if exists "Allow exhibition config insert" on public.exhibition_config;
create policy "Allow exhibition config insert"
  on public.exhibition_config for insert with check (id in ('main', 'draft', 'published'));

drop policy if exists "Allow exhibition config update" on public.exhibition_config;
create policy "Allow exhibition config update"
  on public.exhibition_config for update
  using (id in ('main', 'draft', 'published'))
  with check (id in ('main', 'draft', 'published'));

notify pgrst, 'reload schema';`;
}

export function getDefaultStaticImageUrl(id) {
  const numeric = Number(id);
  const padded =
    Number.isFinite(numeric) && numeric > 0
      ? String(numeric).padStart(2, '0')
      : String(id);
  return `/images/${padded}.jpg`;
}

export function sanitizeMediaUrl(url, options = {}) {
  const allowBlob = Boolean(options.allowBlob);
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? null : trimmed;
  }

  if (allowBlob && trimmed.startsWith('blob:')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function sanitizeImageUrl(url, options = {}) {
  const safe = sanitizeMediaUrl(url, options);
  if (!safe) return null;
  if (safe.startsWith('https://') || safe.startsWith('http://')) {
    return optimizeCloudinaryImageUrl(safe) || safe;
  }
  return safe;
}

function normalizeText(value, fallback, maxLength) {
  if (typeof value !== 'string') return fallback;
  return value.slice(0, maxLength);
}

function normalizeNumber(value, fallback, min, max) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function applyStaticFallbackArtworks(baseArtworks) {
  return baseArtworks.map((art) => ({
    ...art,
    defaultImageUrl: art.defaultImageUrl || getDefaultStaticImageUrl(art.id),
  }));
}

function extractConfigFromRow(row) {
  if (!row || typeof row !== 'object') return { col: 'config', rawConfig: null };
  for (const col of CANDIDATE_JSON_COLUMNS) {
    if (col in row) {
      return { col, rawConfig: row[col] };
    }
  }
  if ('artworks' in row || 'exhibitionInfo' in row || 'exhibition_info' in row) {
    return {
      col: 'config',
      rawConfig: {
        exhibitionInfo: row.exhibitionInfo ?? row.exhibition_info ?? {},
        artworks: row.artworks ?? [],
        audioState: row.audioState ?? row.audio_state ?? {},
        ledVideoState: row.ledVideoState ?? row.led_video_state ?? {},
      },
    };
  }
  return { col: 'config', rawConfig: null };
}

function mergeConfigIntoDefaults(
  rawConfig,
  baseExhibition,
  baseArtworks,
  defaultAudioState,
  defaultLedVideoState,
) {
  const cfg = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
  const rawEx =
    cfg.exhibitionInfo && typeof cfg.exhibitionInfo === 'object'
      ? cfg.exhibitionInfo
      : {};

  const exhibitionInfo = {
    ...baseExhibition,
    title: normalizeText(rawEx.title, baseExhibition.title, 200),
    subtitle: normalizeText(rawEx.subtitle, baseExhibition.subtitle, 240),
    artist: normalizeText(rawEx.artist, baseExhibition.artist, 160),
    curatorName: normalizeText(
      rawEx.curatorName,
      baseExhibition.curatorName ?? '',
      160,
    ),
    mirrorQuote: normalizeText(
      rawEx.mirrorQuote,
      baseExhibition.mirrorQuote ?? '',
      400,
    ),
    dedication: normalizeText(rawEx.dedication, baseExhibition.dedication, 1500),
    dedicationLetter: normalizeText(
      rawEx.dedicationLetter,
      baseExhibition.dedicationLetter,
      4000,
    ),
    institution: normalizeText(rawEx.institution, baseExhibition.institution, 200),
    dates: normalizeText(rawEx.dates, baseExhibition.dates, 160),
  };

  const slotOverrides = new Map();
  if (Array.isArray(cfg.artworks)) {
    for (const item of cfg.artworks) {
      if (item && item.id !== undefined && item.id !== null) {
        slotOverrides.set(String(item.id), item);
      }
    }
  } else if (cfg.artworks && typeof cfg.artworks === 'object') {
    for (const [key, item] of Object.entries(cfg.artworks)) {
      if (item && typeof item === 'object') {
        slotOverrides.set(String(key), item);
      }
    }
  }

  let cloudCustomCount = 0;
  const normalizedBase = applyStaticFallbackArtworks(baseArtworks);

  const artworks = normalizedBase.map((base) => {
    const ov = slotOverrides.get(String(base.id));
    if (!ov) return base;

    const safeCustomUrl = sanitizeImageUrl(ov.customImageUrl, { allowBlob: false });
    if (safeCustomUrl) {
      cloudCustomCount += 1;
    }

    return {
      ...base,
      title: normalizeText(ov.title, base.title, 240),
      date: normalizeText(ov.date, base.date, 120),
      series: normalizeText(ov.series, base.series, 160),
      medium: normalizeText(ov.medium, base.medium, 320),
      dimensionsCm: normalizeText(ov.dimensionsCm, base.dimensionsCm, 120),
      exposureTime: normalizeText(ov.exposureTime, base.exposureTime, 120),
      curatorialStory: normalizeText(
        ov.curatorialStory,
        base.curatorialStory,
        3000,
      ),
      applyCyanotypeFilter:
        typeof ov.applyCyanotypeFilter === 'boolean'
          ? ov.applyCyanotypeFilter
          : Boolean(base.applyCyanotypeFilter),
      imageAspect:
        typeof ov.imageAspect === 'number' &&
        Number.isFinite(ov.imageAspect) &&
        ov.imageAspect > 0
          ? ov.imageAspect
          : base.imageAspect,
      customImageUrl: safeCustomUrl || undefined,
    };
  });

  const rawAudio =
    cfg.audioState && typeof cfg.audioState === 'object' ? cfg.audioState : {};
  const safeAudioUrl = sanitizeMediaUrl(rawAudio.audioUrl, { allowBlob: false });
  const audioState = {
    fileName:
      typeof rawAudio.fileName === 'string' && rawAudio.fileName
        ? rawAudio.fileName.slice(0, 240)
        : defaultAudioState.fileName,
    mimeType:
      typeof rawAudio.mimeType === 'string' && rawAudio.mimeType
        ? rawAudio.mimeType.slice(0, 80)
        : defaultAudioState.mimeType,
    sizeBytes: normalizeNumber(
      rawAudio.sizeBytes,
      defaultAudioState.sizeBytes,
      0,
      100 * 1024 * 1024,
    ),
    volume: normalizeNumber(rawAudio.volume, defaultAudioState.volume, 0, 1),
    useCustomAudio: Boolean(rawAudio.useCustomAudio && safeAudioUrl),
    audioUrl: safeAudioUrl,
  };

  const rawLed =
    cfg.ledVideoState && typeof cfg.ledVideoState === 'object'
      ? cfg.ledVideoState
      : {};
  const safeVideoUrl = sanitizeMediaUrl(rawLed.videoUrl, { allowBlob: false });
  const ledVideoState = {
    fileName:
      typeof rawLed.fileName === 'string' && rawLed.fileName
        ? rawLed.fileName.slice(0, 240)
        : defaultLedVideoState.fileName,
    mimeType:
      typeof rawLed.mimeType === 'string' && rawLed.mimeType
        ? rawLed.mimeType.slice(0, 80)
        : defaultLedVideoState.mimeType,
    sizeBytes: normalizeNumber(
      rawLed.sizeBytes,
      defaultLedVideoState.sizeBytes,
      0,
      200 * 1024 * 1024,
    ),
    volume: normalizeNumber(rawLed.volume, defaultLedVideoState.volume, 0, 1),
    muted:
      typeof rawLed.muted === 'boolean'
        ? rawLed.muted
        : defaultLedVideoState.muted,
    playing:
      typeof rawLed.playing === 'boolean'
        ? rawLed.playing
        : defaultLedVideoState.playing,
    useCustomVideo: Boolean(rawLed.useCustomVideo && safeVideoUrl),
    videoUrl: safeVideoUrl,
    title: normalizeText(rawLed.title, defaultLedVideoState.title, 200),
    subtitle: normalizeText(
      rawLed.subtitle,
      defaultLedVideoState.subtitle,
      320,
    ),
  };

  return {
    exhibitionInfo,
    artworks,
    audioState,
    ledVideoState,
    cloudCustomCount,
  };
}

function buildPersistableConfigJson({
  exhibitionInfo,
  artworks,
  audioState,
  ledVideoState,
}) {
  const artworkRecords = artworks.map((art) => {
    const durableCustomUrl = sanitizeImageUrl(art.customImageUrl, {
      allowBlob: false,
    });
    return {
      id: art.id,
      title: String(art.title || '').slice(0, 240),
      date: String(art.date || '').slice(0, 120),
      series: String(art.series || '').slice(0, 160),
      medium: String(art.medium || '').slice(0, 320),
      dimensionsCm: String(art.dimensionsCm || '').slice(0, 120),
      exposureTime: String(art.exposureTime || '').slice(0, 120),
      curatorialStory: String(art.curatorialStory || '').slice(0, 3000),
      applyCyanotypeFilter: Boolean(art.applyCyanotypeFilter),
      imageAspect:
        typeof art.imageAspect === 'number' && Number.isFinite(art.imageAspect)
          ? art.imageAspect
          : undefined,
      customImageUrl: durableCustomUrl,
    };
  });

  const durableAudioUrl = sanitizeMediaUrl(audioState.audioUrl, {
    allowBlob: false,
  });
  const durableVideoUrl = sanitizeMediaUrl(ledVideoState.videoUrl, {
    allowBlob: false,
  });

  return {
    version: 2,
    exhibitionInfo: {
      title: String(exhibitionInfo.title || '').slice(0, 200),
      subtitle: String(exhibitionInfo.subtitle || '').slice(0, 240),
      artist: String(exhibitionInfo.artist || '').slice(0, 160),
      curatorName: String(exhibitionInfo.curatorName || '').slice(0, 160),
      mirrorQuote: String(exhibitionInfo.mirrorQuote || '').slice(0, 400),
      dedication: String(exhibitionInfo.dedication || '').slice(0, 1500),
      dedicationLetter: String(exhibitionInfo.dedicationLetter || '').slice(
        0,
        4000,
      ),
      institution: String(exhibitionInfo.institution || '').slice(0, 200),
      dates: String(exhibitionInfo.dates || '').slice(0, 160),
    },
    artworks: artworkRecords,
    audioState: {
      fileName: audioState.fileName || null,
      mimeType: audioState.mimeType || null,
      sizeBytes: Number(audioState.sizeBytes || 0),
      volume: normalizeNumber(audioState.volume, 0.65, 0, 1),
      useCustomAudio: Boolean(audioState.useCustomAudio && durableAudioUrl),
      audioUrl: durableAudioUrl,
    },
    ledVideoState: {
      fileName: ledVideoState.fileName || null,
      mimeType: ledVideoState.mimeType || null,
      sizeBytes: Number(ledVideoState.sizeBytes || 0),
      volume: normalizeNumber(ledVideoState.volume, 0.6, 0, 1),
      muted: Boolean(ledVideoState.muted),
      playing: Boolean(ledVideoState.playing),
      useCustomVideo: Boolean(ledVideoState.useCustomVideo && durableVideoUrl),
      videoUrl: durableVideoUrl,
      title: String(ledVideoState.title || '').slice(0, 200),
      subtitle: String(ledVideoState.subtitle || '').slice(0, 320),
    },
  };
}

function isMissingTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('relation "public.exhibition_config" does not exist')
  );
}

function isSchemaColumnError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    msg.includes('schema cache') ||
    (msg.includes('column') && msg.includes('does not exist'))
  );
}

function isRlsPolicyError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42501' ||
    msg.includes('row-level security') ||
    msg.includes('violates row-level security policy')
  );
}

async function upsertConfigRow(client, rowId, configPayload, updatedAt) {
  const tryUpsert = async (colName, includeUpdatedAt) => {
    const row = {
      id: rowId,
      [colName]: configPayload,
    };
    if (includeUpdatedAt) {
      row.updated_at = updatedAt;
    }
    return client
      .from(EXHIBITION_CONFIG_TABLE)
      .upsert(row, { onConflict: 'id' });
  };

  let { error } = await tryUpsert(detectedJsonColumn, true);

  if (error && isSchemaColumnError(error)) {
    for (const candidate of [detectedJsonColumn, ...CANDIDATE_JSON_COLUMNS]) {
      const resWithTs = await tryUpsert(candidate, true);
      if (!resWithTs.error) {
        detectedJsonColumn = candidate;
        error = null;
        break;
      }
      const resNoTs = await tryUpsert(candidate, false);
      if (!resNoTs.error) {
        detectedJsonColumn = candidate;
        error = null;
        break;
      }
      error = resNoTs.error;
    }
  }

  if (error) {
    if (isMissingTableError(error)) {
      throw new Error(
        'Supabase table "exhibition_config" does not exist yet. Open Setup Guide and run the SQL snippet.',
      );
    }
    if (isRlsPolicyError(error)) {
      throw new Error(
        `Supabase RLS policy needs updating to allow 'draft' & 'published' records. Open "Setup Guide (.env & SQL)" above and run the updated SQL in Supabase SQL Editor.`,
      );
    }
    if (isSchemaColumnError(error)) {
      throw new Error(
        `Could not find the 'config' column of 'exhibition_config' in Supabase. Open "Setup Guide (.env & SQL)" above, copy & run the SQL in Supabase SQL Editor to add the column and reload schema.`,
      );
    }
    throw new Error(error.message);
  }
}

/**
 * Fetches exhibition_config from Supabase:
 * - Visitor mode (`targetRole: 'visitor'`): strictly fetches `'published'` (falling back to legacy `'main'` only if `'published'` doesn't exist yet; never reads `'draft'`).
 * - Admin mode (`targetRole: 'admin'`): fetches `'draft'` (or `'published'` / `'main'` if no draft exists yet) alongside publish metadata.
 */
export async function fetchExhibitionConfig(
  baseExhibition,
  baseArtworks,
  defaultAudioState,
  defaultLedVideoState,
  options = {},
) {
  const targetRole = options?.targetRole === 'admin' ? 'admin' : 'visitor';
  const supabaseConfigured = isSupabaseConfigured();
  const cloudinaryConfigured = isCloudinaryConfigured();
  const fallbackArtworks = applyStaticFallbackArtworks(baseArtworks);

  const emptyStatus = (overrides = {}) => ({
    supabaseConfigured,
    cloudinaryConfigured,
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
    ...overrides,
  });

  if (!supabaseConfigured) {
    return {
      exhibitionInfo: { ...baseExhibition },
      artworks: fallbackArtworks,
      audioState: { ...defaultAudioState },
      ledVideoState: { ...defaultLedVideoState },
      status: emptyStatus({ supabaseConfigured: false }),
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return {
      exhibitionInfo: { ...baseExhibition },
      artworks: fallbackArtworks,
      audioState: { ...defaultAudioState },
      ledVideoState: { ...defaultLedVideoState },
      status: emptyStatus({ supabaseConfigured: false }),
    };
  }

  try {
    const rowIds =
      targetRole === 'admin'
        ? [
            EXHIBITION_DRAFT_ROW_ID,
            EXHIBITION_PUBLISHED_ROW_ID,
            EXHIBITION_CONFIG_ROW_ID,
          ]
        : [EXHIBITION_PUBLISHED_ROW_ID, EXHIBITION_CONFIG_ROW_ID];

    const { data: rows, error } = await client
      .from(EXHIBITION_CONFIG_TABLE)
      .select('*')
      .in('id', rowIds);

    if (error) {
      const missingTable = isMissingTableError(error);
      const schemaErr = isSchemaColumnError(error);
      return {
        exhibitionInfo: { ...baseExhibition },
        artworks: fallbackArtworks,
        audioState: { ...defaultAudioState },
        ledVideoState: { ...defaultLedVideoState },
        status: emptyStatus({
          tableMissing: missingTable,
          schemaFixNeeded: missingTable || schemaErr,
          error: missingTable
            ? 'Supabase table "exhibition_config" does not exist yet. Open Setup Guide and run the SQL in Supabase.'
            : error.message,
        }),
      };
    }

    const rowList = Array.isArray(rows) ? rows : [];
    const draftRow = rowList.find((r) => r.id === EXHIBITION_DRAFT_ROW_ID) || null;
    const publishedRow =
      rowList.find((r) => r.id === EXHIBITION_PUBLISHED_ROW_ID) || null;
    const legacyMainRow =
      rowList.find((r) => r.id === EXHIBITION_CONFIG_ROW_ID) || null;

    const activeRow =
      targetRole === 'admin'
        ? draftRow || publishedRow || legacyMainRow
        : publishedRow || legacyMainRow;

    const publishedSourceRow = publishedRow || legacyMainRow;
    const publishedAt =
      publishedSourceRow && typeof publishedSourceRow.updated_at === 'string'
        ? publishedSourceRow.updated_at
        : null;
    const hasPublishedData = Boolean(publishedSourceRow);

    if (!activeRow) {
      return {
        exhibitionInfo: { ...baseExhibition },
        artworks: fallbackArtworks,
        audioState: { ...defaultAudioState },
        ledVideoState: { ...defaultLedVideoState },
        status: emptyStatus({
          cloudReady: true,
        }),
      };
    }

    const { col, rawConfig } = extractConfigFromRow(activeRow);
    detectedJsonColumn = col;

    if (!rawConfig) {
      const hasConfigCol = CANDIDATE_JSON_COLUMNS.some((c) => c in activeRow);
      return {
        exhibitionInfo: { ...baseExhibition },
        artworks: fallbackArtworks,
        audioState: { ...defaultAudioState },
        ledVideoState: { ...defaultLedVideoState },
        status: emptyStatus({
          cloudReady: hasConfigCol,
          schemaFixNeeded: !hasConfigCol,
          hasPublishedData,
          publishedAt,
          lastSyncedAt:
            typeof activeRow.updated_at === 'string' ? activeRow.updated_at : null,
          error: hasConfigCol
            ? null
            : 'Table "exhibition_config" is missing the "config" JSONB column. Open Setup Guide and run the SQL snippet.',
        }),
      };
    }

    const merged = mergeConfigIntoDefaults(
      rawConfig,
      baseExhibition,
      baseArtworks,
      defaultAudioState,
      defaultLedVideoState,
    );

    let hasUnpublishedChanges = false;
    if (targetRole === 'admin' && draftRow) {
      if (!publishedRow) {
        hasUnpublishedChanges = true;
      } else {
        const draftTs = Date.parse(String(draftRow.updated_at || ''));
        const pubTs = Date.parse(String(publishedRow.updated_at || ''));
        if (Number.isFinite(draftTs) && Number.isFinite(pubTs)) {
          hasUnpublishedChanges = draftTs > pubTs + 500;
        }
      }
    }

    return {
      exhibitionInfo: merged.exhibitionInfo,
      artworks: merged.artworks,
      audioState: merged.audioState,
      ledVideoState: merged.ledVideoState,
      status: emptyStatus({
        cloudReady: true,
        hasCloudData: true,
        hasPublishedData,
        hasUnpublishedChanges,
        cloudCustomCount: merged.cloudCustomCount,
        lastSyncedAt:
          typeof activeRow.updated_at === 'string' ? activeRow.updated_at : null,
        publishedAt,
      }),
    };
  } catch (err) {
    return {
      exhibitionInfo: { ...baseExhibition },
      artworks: fallbackArtworks,
      audioState: { ...defaultAudioState },
      ledVideoState: { ...defaultLedVideoState },
      status: emptyStatus({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to reach Supabase right now.',
      }),
    };
  }
}

/**
 * Upserts the Admin's ongoing edits into the `'draft'` record in Supabase
 * so unfinished edits never disrupt the live exhibition for visitors.
 */
export async function saveExhibitionConfig({
  exhibitionInfo,
  artworks,
  audioState,
  ledVideoState,
}) {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to save across browsers.',
    );
  }

  const configPayload = buildPersistableConfigJson({
    exhibitionInfo,
    artworks,
    audioState,
    ledVideoState,
  });

  const updatedAt = new Date().toISOString();
  await upsertConfigRow(client, EXHIBITION_DRAFT_ROW_ID, configPayload, updatedAt);

  const customArtworkCount = configPayload.artworks.filter((a) =>
    Boolean(a.customImageUrl),
  ).length;

  return { updatedAt, customArtworkCount };
}

/**
 * Copies the current exhibition state into both `'draft'` and `'published'` records
 * in Supabase so public visitors immediately see the newly published exhibition.
 */
export async function publishExhibitionConfig({
  exhibitionInfo,
  artworks,
  audioState,
  ledVideoState,
}) {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to publish live.',
    );
  }

  const configPayload = buildPersistableConfigJson({
    exhibitionInfo,
    artworks,
    audioState,
    ledVideoState,
  });

  const publishedAt = new Date().toISOString();
  await upsertConfigRow(client, EXHIBITION_DRAFT_ROW_ID, configPayload, publishedAt);
  await upsertConfigRow(
    client,
    EXHIBITION_PUBLISHED_ROW_ID,
    configPayload,
    publishedAt,
  );

  const customArtworkCount = configPayload.artworks.filter((a) =>
    Boolean(a.customImageUrl),
  ).length;

  return { publishedAt, customArtworkCount };
}

export async function resetExhibitionConfig(
  baseExhibition,
  baseArtworks,
  defaultAudioState,
  defaultLedVideoState,
) {
  const client = getSupabaseClient();
  if (!client) {
    return { updatedAt: new Date().toISOString() };
  }

  const emptyConfig = buildPersistableConfigJson({
    exhibitionInfo: baseExhibition,
    artworks: applyStaticFallbackArtworks(baseArtworks),
    audioState: defaultAudioState,
    ledVideoState: defaultLedVideoState,
  });

  const updatedAt = new Date().toISOString();
  await upsertConfigRow(client, EXHIBITION_DRAFT_ROW_ID, emptyConfig, updatedAt);

  return { updatedAt };
}

export function buildBackupPayload({
  exhibitionInfo,
  artworks,
  audioState,
  ledVideoState,
}) {
  return {
    app: 'prussian-light-gallery',
    exportedAt: new Date().toISOString(),
    ...buildPersistableConfigJson({
      exhibitionInfo,
      artworks,
      audioState,
      ledVideoState,
    }),
  };
}

export function parseBackupPayload(
  rawJson,
  baseExhibition,
  baseArtworks,
  defaultAudioState,
  defaultLedVideoState,
) {
  const parsed = JSON.parse(rawJson);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup archive.');
  }
  const merged = mergeConfigIntoDefaults(
    parsed,
    baseExhibition,
    baseArtworks,
    defaultAudioState,
    defaultLedVideoState,
  );
  return {
    exhibitionInfo: merged.exhibitionInfo,
    artworks: merged.artworks,
    audioState: merged.audioState,
    ledVideoState: merged.ledVideoState,
  };
}
