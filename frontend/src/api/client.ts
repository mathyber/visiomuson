import type { EffectTransform } from '../visualizer/transform.js';
import type { EffectName, PaletteSpec } from '@shared/effects/registry.js';
import type { SpectrumStyle } from '@shared/spectrum/registry.js';
import type { ThreeDEffectName } from '../visualizer/threeDEffects/registry.js';
import type { SpectrumCommonSettings } from '@shared/spectrum/common.js';
import type { LayerTimeSegment, LayerWarpData, ShapeKind, ShapeLayerData, SubtitleCue, SubtitleWord } from '@shared/renderUtils.js';
import type { EffectCategory, ParamSchema } from '@shared/effects/definitions.js';

export type { SubtitleCue, SubtitleWord };

export interface SavedAiEffect {
  id: string;
  name: string;
  prompt: string;
  code: string;
  paramSchema: ParamSchema;
  /** The AI's own suggested default palette for this effect, if it gave one — see
   * layerFactories.ts's createSavedAiEffectLayer/savedAiEffectLayerPatch. */
  defaultPalette?: PaletteSpec;
  /** Static JPEG snapshot captured at save time (captureAiEffectThumbnail.ts), used by the
   * picker instead of running a live renderer per card. Undefined for effects saved before
   * this existed — the picker falls back to a placeholder icon, never to a live render. */
  thumbnailUrl?: string;
  createdAt: number;
}

/** Admin-curated AI effect visible to every user, indistinguishable from a hand-written effect —
 * see CLAUDE.md. Unlike SavedAiEffect (a private per-user library entry), this carries the display
 * metadata (category/icon) a regular effect needs and has no `prompt` — end users never see it was
 * AI-generated. */
export interface GlobalAiEffect {
  id: string;
  name: string;
  category: EffectCategory;
  icon: string;
  code: string;
  paramSchema: ParamSchema;
  defaultPalette?: PaletteSpec;
  thumbnailUrl?: string;
  createdAt: number;
}

/** Personal library entry for the `kind: 'aiCustom'` plugin processor — same shape as
 * `SavedAiEffect` minus `defaultPalette` (a processor step has no palette field of its own to
 * seed), plus `font` (the saved font selection, which effects don't have — becomes
 * `PluginProcessorInstance.params.font` when applied). */
export interface SavedAiProcessor {
  id: string;
  name: string;
  prompt: string;
  code: string;
  paramSchema: ParamSchema;
  font?: string;
  /** The "use this step's own palette" toggle's saved state (see ProcessorPaletteSection.tsx) —
   * restored onto the new instance's params when picked from the library. */
  useCustomPalette?: boolean;
  customPalette?: string[];
  thumbnailUrl?: string;
  createdAt: number;
}

/** Admin-curated AI processor visible to every user — processor-step counterpart of
 * `GlobalAiEffect`. No category/icon: the processor library picker has no category tabs. */
export interface GlobalAiProcessor {
  id: string;
  name: string;
  code: string;
  paramSchema: ParamSchema;
  font?: string;
  useCustomPalette?: boolean;
  customPalette?: string[];
  thumbnailUrl?: string;
  createdAt: number;
}

/** Which item universe a favorite's `refId` is looked up in — mirrors the picker's item kinds. */
export type FavoriteKind = 'effect' | '3d' | 'spectrum' | 'saved' | 'global';

export interface FavoriteRef {
  kind: FavoriteKind;
  refId: string;
  createdAt: number;
}

/** User-saved custom color palette, reusable across projects/layers. */
export interface UserPalette {
  id: string;
  name: string;
  colors: string[];
  createdAt: number;
  updatedAt: number;
}

/** One scene of an AI-generated "story" for a track — see backend/src/aiStory/types.ts's
 * StoryScene (same shape, mirrored on the client). */
export interface StoryScene {
  segmentIndices: number[];
  mood: string;
  sectionLabel: string;
  narrative: string;
  /** Short id for this scene's visual look — matched by exact string equality against earlier
   * scenes, not a scene index. First scene with a given motifId is the one whose effectPrompt
   * actually gets generated; later scenes reusing it just carry the same id. */
  motifId: string;
  effectPrompt: string;
}

export interface StorySegmentIn {
  index: number;
  startSec: number;
  endSec: number;
  energyAvg: number;
  energyPeak: number;
  onsetDensity: number;
  noveltyEdge: number;
}

const BASE = '';

// Cookie-based auth is primary; this token is a placeholder for future Bearer flows.
let _authToken: string | null = null;
export const setAuthToken = (token: string | null) => { _authToken = token; };
export const getAuthToken = () => _authToken;

// Deduplicates concurrent refresh attempts into a single request.
let _refreshPromise: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  if (_refreshPromise) return _refreshPromise;
  _refreshPromise = fetch(BASE + '/api/auth/refresh', {
    method: 'POST',
    credentials: 'include',
  })
    .then(async r => {
      if (!r.ok) throw new Error('refresh failed');
      const data = await r.json() as { accessToken: string };
      setAuthToken(data.accessToken);
      return data.accessToken;
    })
    .finally(() => { _refreshPromise = null; });
  return _refreshPromise;
}

function errorMessageFromPayload(
  payload: { error?: string; message?: string; errorCode?: string },
  status: number,
): string {
  if (payload.errorCode === 'EMAIL_NOT_VERIFIED') return 'emailVerificationRequired';
  return payload.error ?? payload.message ?? `HTTP ${status}`;
}

/** Carries the HTTP status and, when the backend sent one, a machine-readable `reason` code
 * (currently only the AI-effects generate/refine routes send one — see GenerationOutcome in
 * backend/src/aiEffects/generationLog.ts) alongside the human-readable message a plain Error
 * would have. Lets a caller distinguish e.g. "validation_rejected" (worth silently retrying) from
 * "moderation_rejected" (retrying the same prompt won't help) without parsing message text. */
export class ApiError extends Error {
  status: number;
  reason?: string;
  constructor(message: string, status: number, reason?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.reason = reason;
  }
}

/** Shared by aiEffects.savedUploadThumbnail/globalUploadThumbnail — same FormData/fetch shape as
 * projects.uploadThumbnail, just parameterized on the target path. */
function uploadAiEffectThumbnail(path: string, blob: Blob): Promise<{ ok: boolean }> {
  const form = new FormData();
  form.append('thumbnail', blob, 'thumbnail.jpg');
  const headers: Record<string, string> = {};
  if (_authToken) headers['Authorization'] = `Bearer ${_authToken}`;
  return fetch(BASE + path, {
    method: 'POST',
    body: form,
    credentials: 'include',
    headers,
  }).then(async r => {
    const body = await r.json().catch(() => ({})) as { ok?: boolean; error?: string; message?: string; errorCode?: string };
    if (!r.ok) throw new Error(errorMessageFromPayload(body, r.status));
    return body as { ok: boolean };
  });
}

function fileNameFromContentDisposition(value: string | null): string | null {
  if (!value) return null;

  const utf8Match = value.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      // ignore malformed RFC 5987 value
    }
  }

  const plainMatch = value.match(/filename=\"?([^\";]+)\"?/i);
  if (!plainMatch?.[1]) return null;
  return plainMatch[1];
}

async function request<T>(path: string, init?: RequestInit, _skipRefresh = false): Promise<T> {
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (init?.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (_authToken) headers['Authorization'] = `Bearer ${_authToken}`;

  const res = await fetch(BASE + path, {
    ...init,
    credentials: 'include',
    headers,
  });

  if (res.status === 401 && !_skipRefresh) {
    try {
      await refreshAccessToken();
      return request<T>(path, init, true);
    } catch {
      setAuthToken(null);
      throw new Error('Session expired. Please log in again.');
    }
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { error?: string; message?: string; errorCode?: string; reason?: string };
    throw new ApiError(errorMessageFromPayload(err, res.status), res.status, err.reason);
  }
  return res.json() as Promise<T>;
}

async function requestBlob(
  path: string,
  init?: RequestInit,
  _skipRefresh = false,
): Promise<{ blob: Blob; fileName: string | null }> {
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (init?.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (_authToken) headers['Authorization'] = `Bearer ${_authToken}`;

  const res = await fetch(BASE + path, {
    ...init,
    credentials: 'include',
    headers,
  });

  if (res.status === 401 && !_skipRefresh) {
    try {
      await refreshAccessToken();
      return requestBlob(path, init, true);
    } catch {
      setAuthToken(null);
      throw new Error('Session expired. Please log in again.');
    }
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { error?: string; message?: string; errorCode?: string };
    throw new Error(errorMessageFromPayload(err, res.status));
  }

  return {
    blob: await res.blob(),
    fileName: fileNameFromContentDisposition(res.headers.get('content-disposition')),
  };
}

function withQuery(path: string, params: Record<string, string | number | null | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === '') continue;
    query.set(key, String(value));
  }
  const suffix = query.toString();
  return suffix ? `${path}?${suffix}` : path;
}

export const api = {
  config: {
    get: () => request<{ palettes: Record<string, string[]> }>('/api/config'),
  },
  auth: {
    register: (email: string, password: string, captchaToken: string) =>
      request<{ user: User; accessToken: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password, captchaToken }),
      }),
    login: (email: string, password: string) =>
      request<{ user: User; accessToken: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    logout: () => request<void>('/api/auth/logout', { method: 'POST' }),
    me: () => request<{ user: User }>('/api/auth/me'),
    patchMe: (body: { adminOperationalEmails: boolean }) =>
      request<{ user: User }>('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    refresh: () => request<{ accessToken: string }>('/api/auth/refresh', { method: 'POST' }),
    sendVerification: () =>
      request<{ ok: boolean }>('/api/auth/send-verification', { method: 'POST' }),
    verifyEmail: (token: string) =>
      request<{ ok: boolean; action: 'verified' | 'email_changed' }>('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token }),
      }),
    requestEmailChange: (newEmail: string, password: string) =>
      request<{ ok: boolean; pendingEmail: string }>('/api/auth/change-email/request', {
        method: 'POST',
        body: JSON.stringify({ newEmail, password }),
      }),
    forgotPassword: (email: string) =>
      request<{ ok: boolean }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    resetPassword: (token: string, newPassword: string) =>
      request<{ ok: boolean }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword }),
      }),
    changePassword: (currentPassword: string, newPassword: string) =>
      request<{ ok: boolean }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
    deleteAccount: (password: string) =>
      request<{ ok: boolean }>('/api/auth/account', {
        method: 'DELETE',
        body: JSON.stringify({ password }),
      }),
    exportData: () =>
      requestBlob('/api/auth/export-data', {
        method: 'GET',
      }),
  },
  admin: {
    listUsers: () => request<{ users: AdminUser[]; totalStorageUsedBytes: number }>('/api/admin/users'),
    banUser: (userId: string, payload: { durationMinutes?: number; permanent?: boolean; clear?: boolean }) =>
      request<{ ok: boolean }>(`/api/admin/users/${userId}/ban`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    setBatchPipelineAccess: (userId: string, enabled: boolean) =>
      request<{ ok: boolean }>(`/api/admin/users/${userId}/batch-pipeline-access`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }),
    setAiEffectsAccess: (userId: string, enabled: boolean) =>
      request<{ ok: boolean }>(`/api/admin/users/${userId}/ai-effects-access`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }),
    /** Grants (positive amount) or revokes (negative amount) non-expiring AI-effect bonus credits. */
    grantAiCredits: (userId: string, amount: number) =>
      request<{ ok: boolean; bonusBalance: number }>(`/api/admin/users/${userId}/ai-credits/grant`, {
        method: 'POST',
        body: JSON.stringify({ amount }),
      }),
    getAiEffectsSettings: () =>
      request<AiEffectsSettingsSummary>('/api/admin/ai-effects-settings'),
    updateAiEffectsSettings: (patch: {
      apiKey?: string | null;
      reasoningEffort?: string | null;
      dailyCreditGrant?: number | null;
      creditValueUsd?: number | null;
      anthropicApiKey?: string | null;
      deepseekApiKey?: string | null;
      grokApiKey?: string | null;
      effectModelId?: string | null;
    }) =>
      request<AiEffectsSettingsSummary>('/api/admin/ai-effects-settings', {
        method: 'PUT',
        body: JSON.stringify(patch),
      }),
    deleteUser: (userId: string) =>
      request<{ ok: boolean }>(`/api/admin/users/${userId}`, {
        method: 'DELETE',
      }),
    getStoragePolicy: () =>
      request<StoragePolicySnapshot>('/api/admin/storage-policy'),
    updateStoragePolicy: (policy: Partial<StoragePolicyConfig>) =>
      request<StoragePolicySnapshot>('/api/admin/storage-policy', {
        method: 'PUT',
        body: JSON.stringify({ policy }),
      }),
    rollbackStoragePolicy: (historyId: string) =>
      request<StoragePolicySnapshot>('/api/admin/storage-policy/rollback', {
        method: 'POST',
        body: JSON.stringify({ historyId }),
      }),
    requestBackupCode: () =>
      request<{ ok: boolean; expiresAt: number }>('/api/admin/backup/request', {
        method: 'POST',
      }),
    createBackup: (code: string) =>
      request<{ ok: boolean; backup: AdminBackupResult }>('/api/admin/backup/create', {
        method: 'POST',
        body: JSON.stringify({ code }),
      }),
    scanUploadOrphans: (limit = 200) =>
      request<{ result: AdminUploadOrphanScanResult }>(withQuery('/api/admin/uploads/orphans', { limit })),
    cleanupUploadOrphans: (limit = 200) =>
      request<{ ok: boolean; result: AdminUploadOrphanCleanupResult }>('/api/admin/uploads/orphans/cleanup', {
        method: 'POST',
        body: JSON.stringify({ limit }),
      }),
    downloadBackupUrl: (backupId: string) => `${BASE}/api/admin/backup/${encodeURIComponent(backupId)}/download`,
    listClientErrors: () => request<{ errors: AdminClientError[] }>('/api/admin/client-errors'),
    resolveClientError: (id: string, resolved: boolean) =>
      request<{ ok: boolean }>(`/api/admin/client-errors/${id}/resolve`, {
        method: 'PATCH',
        body: JSON.stringify({ resolved }),
      }),
    deleteClientError: (id: string) =>
      request<{ ok: boolean }>(`/api/admin/client-errors/${id}`, { method: 'DELETE' }),
    listAiEffectGenerations: () => request<{ items: AdminAiEffectGeneration[] }>('/api/admin/ai-effect-generations'),
    deleteAiEffectGeneration: (id: string) =>
      request<{ ok: boolean }>(`/api/admin/ai-effect-generations/${id}`, { method: 'DELETE' }),
  },
  storage: {
    me: () => request<{ usage: StorageUsage }>('/api/storage/me').then(data => data.usage),
  },
  feedback: {
    submit: (payload: { message: string; email?: string; file?: File | null; captchaToken: string }) => {
      const form = new FormData();
      form.append('message', payload.message);
      if (payload.email) form.append('email', payload.email);
      if (payload.file) form.append('file', payload.file);
      form.append('captchaToken', payload.captchaToken);
      return fetch(`${BASE}/api/feedback`, {
        method: 'POST',
        body: form,
        credentials: 'include',
      }).then(async r => {
        const body = await r.json().catch(() => ({})) as { ok?: boolean; error?: string; message?: string; errorCode?: string };
        if (!r.ok) throw new Error(errorMessageFromPayload(body, r.status));
        return body as { ok: boolean };
      });
    },
  },
  clientErrors: {
    // Fire-and-forget: never throws, never goes through the 401-refresh flow — a broken
    // reporter must not itself become a source of noise or a redirect-to-login loop.
    report: (payload: { message: string; stack?: string; source: ClientErrorSource; url: string; userAgent: string }) => {
      fetch(`${BASE}/api/client-errors`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});
    },
  },
  aiEffects: {
    /** `target`: 'effect' (default, omit for the classic AI-effect generator) or 'processor' (the
     * 'aiCustom' post-processing chain step) — see backend routes.ts's resolveGenerationTarget().
     * `modelId`: which aiModelCatalog row to generate with — omit to use the admin's stored
     * default. Server-side, this can only ever resolve to a row the admin marked enabled for
     * users, regardless of what's sent — see backend resolveEffectModelForRequest(). */
    generate: (prompt: string, groupId: string, attemptNumber: number, imageDataUrl?: string, target?: 'effect' | 'processor', modelId?: string) =>
      request<{ id: string; code: string; paramSchema: ParamSchema; palette?: PaletteSpec; creditsRemaining: number | null }>('/api/ai-effects/generate', {
        method: 'POST',
        body: JSON.stringify({ prompt, groupId, attemptNumber, imageDataUrl, target, modelId }),
      }),
    refine: (params: { originalPrompt: string; previousCode: string; instruction: string; priorInstructions?: string[]; imageDataUrl?: string; modelId?: string }, groupId: string, attemptNumber: number, target?: 'effect' | 'processor') =>
      request<{ id: string; code: string; paramSchema: ParamSchema; palette?: PaletteSpec; creditsRemaining: number | null }>('/api/ai-effects/refine', {
        method: 'POST',
        body: JSON.stringify({ ...params, groupId, attemptNumber, target }),
      }),
    /** Current daily credit balance — see AiCreditStatus's doc comment. */
    credits: () => request<AiCreditStatus>('/api/ai-effects/credits'),
    /** Enabled-only models a user can pick at generation time — see PublicAiModel's doc comment. */
    models: () => request<{ items: PublicAiModel[] }>('/api/ai-effects/models').then(data => data.items),
    /** Admin CRUD for the full model catalog — see AiModelCatalogRow's doc comment. */
    modelsAdminList: () => request<{ items: AiModelCatalogRow[] }>('/api/ai-effects/models/admin').then(data => data.items),
    modelsAdminCreate: (params: { provider: 'openai' | 'anthropic' | 'deepseek' | 'grok'; model: string; label: string; creditCost: number; enabledForUsers: boolean; supportsImage: boolean }) =>
      request<AiModelCatalogRow>('/api/ai-effects/models', { method: 'POST', body: JSON.stringify(params) }),
    modelsAdminUpdate: (id: string, patch: { provider?: 'openai' | 'anthropic' | 'deepseek' | 'grok'; model?: string; label?: string; creditCost?: number; enabledForUsers?: boolean; supportsImage?: boolean }) =>
      request<AiModelCatalogRow>(`/api/ai-effects/models/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
    modelsAdminDelete: (id: string) => request<{ ok: boolean }>(`/api/ai-effects/models/${id}`, { method: 'DELETE' }),
    reportVerifyOutcome: (params: { id: string; status: 'accepted' | 'rejected'; reason?: string; kind?: 'compile' | 'runtime' }) =>
      request<{ ok: boolean }>('/api/ai-effects/verify-outcome', {
        method: 'POST',
        body: JSON.stringify(params),
      }),
    /** Personal library of AI effects the user chose to keep — see CLAUDE.md. */
    savedList: () => request<{ items: SavedAiEffect[] }>('/api/ai-effects/saved').then(data => data.items),
    savedCreate: (params: { name: string; prompt: string; code: string; paramSchema: ParamSchema; palette?: PaletteSpec }) =>
      request<SavedAiEffect>('/api/ai-effects/saved', { method: 'POST', body: JSON.stringify(params) }),
    savedDelete: (id: string) => request<{ ok: boolean }>(`/api/ai-effects/saved/${id}`, { method: 'DELETE' }),
    savedRename: (id: string, name: string) =>
      request<SavedAiEffect>(`/api/ai-effects/saved/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
    savedUploadThumbnail: (id: string, blob: Blob) => uploadAiEffectThumbnail(`/api/ai-effects/saved/${id}/thumbnail`, blob),
    /** Admin-curated, publicly-visible AI effects — see CLAUDE.md. globalList() needs no auth
     * (every user sees them, allowlisted or not); create/delete are admin-only server-side. */
    globalList: () => request<{ items: GlobalAiEffect[] }>('/api/ai-effects/global').then(data => data.items),
    globalCreate: (params: { name: string; category: EffectCategory; icon: string; code: string; paramSchema: ParamSchema; palette?: PaletteSpec }) =>
      request<GlobalAiEffect>('/api/ai-effects/global', { method: 'POST', body: JSON.stringify(params) }),
    globalDelete: (id: string) => request<{ ok: boolean }>(`/api/ai-effects/global/${id}`, { method: 'DELETE' }),
    globalRename: (id: string, params: { name?: string; category?: EffectCategory; icon?: string }) =>
      request<GlobalAiEffect>(`/api/ai-effects/global/${id}`, { method: 'PATCH', body: JSON.stringify(params) }),
    globalUploadThumbnail: (id: string, blob: Blob) => uploadAiEffectThumbnail(`/api/ai-effects/global/${id}/thumbnail`, blob),
  },
  /** Processor-step ('aiCustom' chain step) counterpart of `aiEffects`'s saved/global library —
   * own namespace since it's a fully separate item type, even though the backend routes live in
   * the same Fastify plugin (`backend/src/aiEffects/routes.ts`) as the effect ones. */
  aiProcessors: {
    savedList: () => request<{ items: SavedAiProcessor[] }>('/api/ai-effects/saved-processors').then(data => data.items),
    savedCreate: (params: { name: string; prompt: string; code: string; paramSchema: ParamSchema; font?: string; useCustomPalette?: boolean; customPalette?: string[] }) =>
      request<SavedAiProcessor>('/api/ai-effects/saved-processors', { method: 'POST', body: JSON.stringify(params) }),
    savedDelete: (id: string) => request<{ ok: boolean }>(`/api/ai-effects/saved-processors/${id}`, { method: 'DELETE' }),
    savedRename: (id: string, name: string) =>
      request<SavedAiProcessor>(`/api/ai-effects/saved-processors/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
    savedUploadThumbnail: (id: string, blob: Blob) => uploadAiEffectThumbnail(`/api/ai-effects/saved-processors/${id}/thumbnail`, blob),
    globalList: () => request<{ items: GlobalAiProcessor[] }>('/api/ai-effects/global-processors').then(data => data.items),
    globalCreate: (params: { name: string; code: string; paramSchema: ParamSchema; font?: string; useCustomPalette?: boolean; customPalette?: string[] }) =>
      request<GlobalAiProcessor>('/api/ai-effects/global-processors', { method: 'POST', body: JSON.stringify(params) }),
    globalDelete: (id: string) => request<{ ok: boolean }>(`/api/ai-effects/global-processors/${id}`, { method: 'DELETE' }),
    globalRename: (id: string, name: string) =>
      request<GlobalAiProcessor>(`/api/ai-effects/global-processors/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
    globalUploadThumbnail: (id: string, blob: Blob) => uploadAiEffectThumbnail(`/api/ai-effects/global-processors/${id}/thumbnail`, blob),
  },
  favorites: {
    list: () => request<{ items: FavoriteRef[] }>('/api/favorites').then(data => data.items),
    add: (kind: FavoriteKind, refId: string) =>
      request<{ ok: boolean }>('/api/favorites', { method: 'POST', body: JSON.stringify({ kind, refId }) }),
    remove: (kind: FavoriteKind, refId: string) =>
      request<{ ok: boolean }>(`/api/favorites/${kind}/${encodeURIComponent(refId)}`, { method: 'DELETE' }),
  },
  userPalettes: {
    list: () => request<{ items: UserPalette[] }>('/api/user-palettes').then(data => data.items),
    create: (name: string, colors: string[]) =>
      request<UserPalette>('/api/user-palettes', { method: 'POST', body: JSON.stringify({ name, colors }) }),
    rename: (id: string, name: string) =>
      request<UserPalette>(`/api/user-palettes/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
    remove: (id: string) => request<{ ok: boolean }>(`/api/user-palettes/${id}`, { method: 'DELETE' }),
  },
  aiStory: {
    generate: (params: { trackName?: string; durationSec: number; segments: StorySegmentIn[] }) =>
      request<{ scenes: StoryScene[] }>('/api/ai-story/generate', {
        method: 'POST',
        body: JSON.stringify(params),
      }).then((data) => data.scenes),
  },
  projects: {
    list: () => request<ProjectListResponse>(withQuery('/api/projects', { limit: 500, hideLayerTemplateSources: 'true', hideDemoProjects: 'true' })).then(data => data.items),
    listPage: (params?: PaginationParams) =>
      request<ProjectListResponse>(withQuery('/api/projects', {
        cursor: params?.cursor,
        limit: params?.limit,
        hideLayerTemplateSources: params?.hideLayerTemplateSources === false ? undefined : 'true',
        hideDemoProjects: params?.hideDemoProjects === false ? undefined : 'true',
      })),
    listCompositions: () =>
      request<ProjectListResponse>(withQuery('/api/projects', { limit: 200, layerCompositionsOnly: 'true' })).then(data => data.items),
    get: (id: string) => request<Project>(`/api/projects/${id}`),
    create: (data: Partial<Project>) =>
      request<Project>('/api/projects', { method: 'POST', body: JSON.stringify(data) }),
    update: (
      id: string,
      data: Partial<Pick<Project, 'name' | 'settings' | 'isDemoProject' | 'isLayerComposition'>> & {
        audioAssetId?: string | null;
        linkAudioFromProjectId?: string | null;
      },
    ) => request<Project>(`/api/projects/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    copy: (id: string) =>
      request<Project>(`/api/projects/${id}/copy`, { method: 'POST' }),
    delete: (id: string) => request<void>(`/api/projects/${id}`, { method: 'DELETE' }),
    /** Admin-only — persists display order for /demo-projects and the landing preview strip. */
    reorderDemo: (orderedIds: string[]) =>
      request<{ ok: boolean }>('/api/projects/demo-order', { method: 'PATCH', body: JSON.stringify({ orderedIds }) }),
    uploadAudio: (id: string, file: File) => {
      const form = new FormData();
      form.append('audio', file);
      const headers: Record<string, string> = {};
      if (_authToken) headers['Authorization'] = `Bearer ${_authToken}`;
      return fetch(`${BASE}/api/projects/${id}/audio`, {
        method: 'POST',
        body: form,
        credentials: 'include',
        headers,
      }).then(async r => {
        const body = await r.json().catch(() => ({})) as {
          error?: string;
          message?: string;
          errorCode?: string;
          ok?: boolean;
          audioFileName?: string;
          audioAssetId?: string;
          audioUrl?: string;
        };
        if (!r.ok) throw new Error(errorMessageFromPayload(body, r.status));
        return body as { ok: boolean; audioFileName: string; audioAssetId?: string; audioUrl?: string };
      });
    },
    uploadImage: (id: string, file: File) => {
      const form = new FormData();
      form.append('image', file);
      const headers: Record<string, string> = {};
      if (_authToken) headers['Authorization'] = `Bearer ${_authToken}`;
      return fetch(`${BASE}/api/projects/${id}/images`, {
        method: 'POST',
        body: form,
        credentials: 'include',
        headers,
      }).then(async r => {
        const body = await r.json().catch(() => ({})) as {
          imageUrl?: string;
          imageName?: string;
          error?: string;
          message?: string;
          errorCode?: string;
        };
        if (!r.ok) throw new Error(errorMessageFromPayload(body, r.status));
        return body as { imageUrl: string; imageName: string };
      });
    },
    uploadThumbnail: (id: string, blob: Blob) => {
      const form = new FormData();
      form.append('thumbnail', blob, 'thumbnail.jpg');
      const headers: Record<string, string> = {};
      if (_authToken) headers['Authorization'] = `Bearer ${_authToken}`;
      return fetch(`${BASE}/api/projects/${id}/thumbnail`, {
        method: 'POST',
        body: form,
        credentials: 'include',
        headers,
      }).then(async r => {
        const body = await r.json().catch(() => ({})) as { ok?: boolean; error?: string; message?: string; errorCode?: string };
        if (!r.ok) throw new Error(errorMessageFromPayload(body, r.status));
        return body as { ok: boolean };
      });
    },
    /** Admin-only — uploads the muted hover-preview clip shown on the demo catalog. */
    uploadPreviewClip: (id: string, blob: Blob) => {
      const form = new FormData();
      form.append('previewClip', blob, 'preview.mp4');
      const headers: Record<string, string> = {};
      if (_authToken) headers['Authorization'] = `Bearer ${_authToken}`;
      return fetch(`${BASE}/api/projects/${id}/preview-clip`, {
        method: 'POST',
        body: form,
        credentials: 'include',
        headers,
      }).then(async r => {
        const body = await r.json().catch(() => ({})) as { ok?: boolean; error?: string; message?: string; errorCode?: string };
        if (!r.ok) throw new Error(errorMessageFromPayload(body, r.status));
        return body as { ok: boolean };
      });
    },
  },
  audioAssets: {
    /** Omit assets already linked to this project (editor “recent” picker). */
    list: (omitProjectId?: string) => {
      const q = omitProjectId
        ? `?omitProjectId=${encodeURIComponent(omitProjectId)}`
        : '';
      return request<{ items: UserAudioListItem[] }>(`/api/audio-assets${q}`);
    },
    /**
     * Renames the asset's display name. The stored name is normalized server-side (path characters
     * stripped, real file extension re-appended), so the returned `fileName` is what to show — not
     * necessarily what was sent. Any projects using the asset get their `audioFileName` updated too.
     */
    rename: (id: string, fileName: string) =>
      request<{ ok: boolean; id: string; fileName: string }>(`/api/audio-assets/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ fileName }),
      }),
    /** Deletes the asset and unlinks it from any projects that reference it; projects themselves are untouched. */
    delete: (id: string) => request<{ ok: boolean }>(`/api/audio-assets/${id}`, { method: 'DELETE' }),
  },
  layerTemplates: {
    list: () => request<LayerTemplateListResponse>('/api/layer-templates').then(data => data.items),
    get: (id: string) => request<LayerTemplate>(`/api/layer-templates/${id}`),
    createFromProject: (projectId: string, name?: string) =>
      request<LayerTemplate>(`/api/layer-templates/from-project/${projectId}`, {
        method: 'POST',
        body: JSON.stringify({ name }),
      }),
    delete: (id: string) => request<void>(`/api/layer-templates/${id}`, { method: 'DELETE' }),
    /** Admin-only — uploads the muted hover-preview clip shown in the composition picker. */
    uploadPreviewClip: (id: string, blob: Blob) => {
      const form = new FormData();
      form.append('previewClip', blob, 'preview.mp4');
      const headers: Record<string, string> = {};
      if (_authToken) headers['Authorization'] = `Bearer ${_authToken}`;
      return fetch(`${BASE}/api/layer-templates/${id}/preview-clip`, {
        method: 'POST',
        body: form,
        credentials: 'include',
        headers,
      }).then(async r => {
        const body = await r.json().catch(() => ({})) as { ok?: boolean; error?: string; message?: string; errorCode?: string };
        if (!r.ok) throw new Error(errorMessageFromPayload(body, r.status));
        return body as { ok: boolean };
      });
    },
  },
  demoProjects: {
    list: () => request<ProjectListResponse>('/api/demo-projects').then(data => data.items),
    get: (id: string) => request<Project>(`/api/demo-projects/${id}`),
  },
  announcements: {
    list: () => request<{ items: SiteNotice[] }>('/api/announcements').then(data => data.items),
    dismiss: (id: string) => request<{ ok: boolean }>(`/api/announcements/${id}/dismiss`, { method: 'POST' }),
    adminList: () => request<{ items: SiteNotice[] }>('/api/announcements/admin').then(data => data.items),
    create: (payload: { title: string; message: string; titleRu: string; messageRu: string; severity: SiteNoticeSeverity; active: boolean }) =>
      request<SiteNotice>('/api/announcements', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (id: string, payload: Partial<{ title: string; message: string; titleRu: string; messageRu: string; severity: SiteNoticeSeverity; active: boolean }>) =>
      request<SiteNotice>(`/api/announcements/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    delete: (id: string) => request<{ ok: boolean }>(`/api/announcements/${id}`, { method: 'DELETE' }),
  },
  crossingPresets: {
    list: () => request<{ items: CrossingPreset[] }>('/api/crossing-presets').then(data => data.items),
    create: (name: string, config: import('@shared/audioDefaults.js').CrossingConfig) =>
      request<CrossingPreset>('/api/crossing-presets', {
        method: 'POST',
        body: JSON.stringify({ name, config }),
      }),
    rename: (id: string, name: string) =>
      request<CrossingPreset>(`/api/crossing-presets/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      }),
    delete: (id: string) => request<{ ok: boolean }>(`/api/crossing-presets/${id}`, { method: 'DELETE' }),
  },
  fonts: {
    list: () => request<FontsListResponse>('/api/fonts'),
    uploadMine: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      const headers: Record<string, string> = {};
      if (_authToken) headers['Authorization'] = `Bearer ${_authToken}`;
      return fetch(`${BASE}/api/fonts/mine`, { method: 'POST', body: form, credentials: 'include', headers })
        .then(async r => {
          const body = await r.json().catch(() => ({})) as Partial<CustomFontEntry> & { error?: string; message?: string; errorCode?: string };
          if (!r.ok) throw new Error(errorMessageFromPayload(body, r.status));
          return body as CustomFontEntry;
        });
    },
    deleteMine: (id: string) => request<{ ok: boolean }>(`/api/fonts/mine/${id}`, { method: 'DELETE' }),
    uploadAdmin: (file: File, licenseType: AdminFontLicenseType) => {
      const form = new FormData();
      form.append('file', file);
      const headers: Record<string, string> = {};
      if (_authToken) headers['Authorization'] = `Bearer ${_authToken}`;
      return fetch(`${BASE}/api/fonts/admin?licenseType=${encodeURIComponent(licenseType)}`, {
        method: 'POST',
        body: form,
        credentials: 'include',
        headers,
      }).then(async r => {
        const body = await r.json().catch(() => ({})) as Partial<CustomFontEntry> & { error?: string; message?: string; errorCode?: string };
        if (!r.ok) throw new Error(errorMessageFromPayload(body, r.status));
        return body as CustomFontEntry;
      });
    },
    deleteAdmin: (id: string) => request<{ ok: boolean }>(`/api/fonts/admin/${id}`, { method: 'DELETE' }),
  },
};

export type AdminFontLicenseType = 'ofl' | 'apache2' | 'ufl' | 'cc0';

export interface CustomFontEntry {
  id: string;
  family: string;
  label: string;
  fileUrl: string;
  licenseType?: AdminFontLicenseType;
  /** License text/URL read from the font file's own metadata, for comparison against licenseType. */
  detectedLicense?: string;
  detectedLicenseUrl?: string;
}

export interface FontsListResponse {
  library: CustomFontEntry[];
  mine: CustomFontEntry[];
}

export {
  LAYER_PROCESSOR_TYPES, type LayerProcessorType, type LayerProcessorInstance,
  LAYER_GENERATOR_TYPES, type LayerGeneratorType,
} from '../visualizer/shared/modules/types.js';
import type { LayerProcessorInstance, ModuleInstance } from '../visualizer/shared/modules/types.js';

export interface Layer {
  id: string;
  /** Backend-only bookkeeping (`backend/src/db/layerMigrations.ts`) — stamped on read after migration, never set by the frontend. */
  schemaVersion?: number;
  /**
   * `modules[0]` is the generator discriminator — replaces the old `layer.layerType` enum as of
   * migration phase 7 step 2 (backend migrates `layerType` → `modules: [{id, type, enabled: true,
   * params: {}}]` on read, see `layerMigrations.ts`'s `migrateToV2`). Read via `resolveGeneratorType()`
   * (`@shared/modules/resolveGeneratorType.js`), never `layer.modules?.[0]?.type` directly, since it
   * also validates the value and falls back to `'effect'`.
   *
   * `modules[0].params` is deliberately left empty — the generator's own fields (`effect`/
   * `shapeParams`/`textParams`/`imageParams`/`spectrumStyle`+`spectrumParams`/`threeDEffect`+
   * `threeDParams`/`text`+`cues` etc.) still live on their existing flat `Layer` fields, unchanged.
   *
   * Only slot 0 is ever populated — `processors[]` (below) is a deliberately separate field, not
   * `modules[1:]`. The original plan called for a full merge into one array; once `layerType` was
   * actually gone, merging `processors[]` in too would have meant re-touching `ModuleChainList.tsx`,
   * `resolveProcessorChain.ts`, and both render engines a second time for a purely cosmetic API-shape
   * change (both already work as independent ordered-instance-list fields) — not worth it unless/
   * until a real reason to unify them shows up.
   */
  modules?: ModuleInstance[];
  warp?: LayerWarpData;
  /**
   * Order + bypass for the fixed post-stack (crop/pulse/warp/transform/layerMotion), migration
   * phase 6b. Undefined/empty = classic fixed order, auto-enabled from whether crop/pulse/warp are
   * actually configured (today's behavior, unchanged; transform and layerMotion always run, like
   * before their split). Once set (user reordered/toggled in the UI), it fully takes over: only
   * the steps with `enabled: true` run, in this array's order — a step whose underlying values are
   * unconfigured just runs as a harmless no-op (e.g. `crop` enabled with no crop edges set draws
   * through unchanged).
   *
   * The 5 fixed steps' own parameters (`cropLeft`/`warp`/`pulseIntensity`/`transform`/
   * spin+swing+sway+panZoom) still live on their existing `Layer` fields, not here — for those,
   * this array is purely order + bypass, not a per-instance params bag. A `type: 'plugin'` entry
   * is the one exception: it's fully self-contained (`kind` + its own embedded `params`, see
   * `PluginProcessorInstance` in `visualizer/shared/modules/types.ts`) since it's repeatable and
   * has no shared flat-field home to read from the way the 5 fixed steps do — `opacity`/`blur`/
   * `colorGrade` (dimming/blur/brightness-etc., the latter two split out of one combined `postFx`)
   * are plugin kinds for exactly this reason (`processors/builtinRegistry.ts`), not flat `Layer`
   * fields anymore — use `resolveLayerOpacity`/`resolveLayerPostFx` (`shared/renderUtils.ts`) to
   * read a layer's current effective value, not `layer.opacity`/`layer.postFx`.
   */
  processors?: LayerProcessorInstance[];
  visible?: boolean;
  // Effect fields
  crossingSources?: number[];
  effect?: EffectName;
  palette?: string;
  customPalette?: string[];
  effectSpectrumCommon?: SpectrumCommonSettings;
  effectParams?: Record<string, unknown>;
  /**
   * Shrinks/grows the generator's own drawn content around its layer's center, independent of
   * `transform.scale` (which scales the already-rasterized, already-clipped layer buffer as an
   * image). This one is applied *before* the generator draws, inside its own canvas bounds — so
   * an effect/spectrum/3d whose elements reach past the frame edge at scale 1 can be pulled
   * inward to stop clipping instead of just shrinking the clipped result. For effect/spectrum
   * that's a ctx transform (`applyGeneratorContentScale`); for 3d it drives the Three.js camera's
   * `zoom` before render instead, since a post-render 2D shrink can't recover geometry already
   * clipped by the camera frustum (see `renderTest3dLayer` in `test3dLayer.ts`). Same
   * effect/spectrum/3d scope as `palette` above. Undefined = 1 (no change).
   */
  generatorContentScale?: number;
  // Spectrum fields
  spectrumStyle?: SpectrumStyle;
  spectrumCommon?: SpectrumCommonSettings;
  spectrumParams?: Record<string, unknown>;
  // Image fields — collapsed into `imageParams`: `imageDataUrl` (data URL or
  // /api/projects/:id/images/:file), `imageName`, `isAnimatedGif`, `fit`. None of these are
  // schema-rendered (`@shared/imageSchema.js` `IMAGE_PARAMS_SCHEMA` only declares `fit` — the
  // rest are set by the upload flow / auto-detected, not a generic control), same bespoke-UI
  // pattern as `shapeParams.width/height` and `text`. Image clip-mask fields (`imageClip*`,
  // below) are a separate, still-nested feature deliberately NOT migrated in this pass.
  imageParams?: Record<string, unknown>;
  /** When `false`, mask is off. Omitted with `imageClipShapeKind` set = legacy “on”. */
  imageClipMaskEnabled?: boolean;
  /** When set, the image bitmap is clipped to this mask (same model as a shape layer). */
  imageClipShapeKind?: ShapeKind;
  imageClipGeometry?: ShapeLayerData['shapeGeometry'];
  imageClipStyle?: ShapeLayerData['shapeStyle'];
  imageClipRepeat?: ShapeLayerData['shapeRepeat'];
  imageClipAudio?: ShapeLayerData['shapeAudio'];
  /** -1..1: pan fitted image under the clip mask (horizontal). */
  imageClipPanX?: number;
  /** -1..1: pan fitted image under the clip mask (vertical). */
  imageClipPanY?: number;
  // Text fields — style (font/color/decoration/alignment/stroke) lives in `textParams`, validated
  // by `TEXT_STYLE_SCHEMA` (`@shared/textSchema.js`), same split as effect/spectrum/shape params.
  // Shared with subtitles (see below) — `TextStyleControls.tsx` is one component both use.
  text?: string;
  textParams?: Record<string, unknown>;
  /** Optional box for text layout (fractions of layer width/height, 0..1). Omit for legacy full-canvas text. */
  textFrame?: { x: number; y: number; w: number; h: number };
  // Subtitle fields (generator type 'subtitles' — reuses `textParams`/`textFrame` above)
  /** Timed lines shown one at a time as playback crosses their range. Sorted ascending by startTime, non-overlapping. */
  cues?: SubtitleCue[];
  /** How `cues` were produced: hand-authored, imported from a subtitle/karaoke file, or (future) auto-detected. */
  subtitleSource?: 'manual' | 'import' | 'auto';
  /** Enables per-word karaoke highlighting for the active cue. Off by default (existing layers). */
  karaokeEnabled?: boolean;
  /** "Already sung" word fill color. Unsung words keep using `textParams.textColor`. */
  karaokeHighlightColor?: string;
  // Shape fields — `shapeKind` is the generator discriminator (like `effect: EffectName`);
  // everything else lives in `shapeParams`, validated by `SHAPE_PARAMS_SCHEMA`
  // (`@shared/shapeSchema.js`), same split as effect/spectrum params.
  shapeKind?: ShapeKind;
  shapeParams?: Record<string, unknown>;
  // 3D effect fields (diagnostic prototype, generator type '3d' — see shared/threeD/registry.ts)
  threeDEffect?: ThreeDEffectName;
  threeDParams?: Record<string, unknown>;
  // Shared (image + text)
  pulse?: boolean;
  pulseIntensity?: number;  // 0..1, default 0.3
  /** Continuous rotation around layer center; speed in degrees per second of audio time. */
  spin?: boolean;
  spinSpeedDegPerSec?: number;
  /** Sinusoidal oscillation (swing) of the layer rotation — pendulum effect. */
  swing?: boolean;
  swingAmplitudeDeg?: number;  // 0..180, default 15
  swingSpeedHz?: number;       // 0.05..5, cycles per second, default 0.5
  /** Sinusoidal oscillation (sway) of the layer position over time. */
  sway?: boolean;
  swayAmplitudeX?: number;  // 0..100 (% of half-width), default 5
  swayAmplitudeY?: number;  // 0..100 (% of half-height), default 0
  swaySpeedHz?: number;     // 0.05..5, cycles per second, default 0.5
  swayPhase?: number;       // 0..360 deg, phase offset between X and Y axes, default 90
  /** Slow looping zoom+pan ("pan & zoom") camera move applied to the whole layer. */
  panZoom?: boolean;
  panZoomZoomTo?: number;  // 1..2, zoom multiplier at animation peak, default 1.15
  panZoomX?: number;       // -1..1, pan direction/amount at animation peak (horizontal)
  panZoomY?: number;       // -1..1, pan direction/amount at animation peak (vertical)
  panZoomSpeed?: number;   // 0.1..5 multiplier, default 1 (1 = ~10s per sweep)
  // Crop (fraction of canvas to clip from each edge, 0..1)
  cropLeft?: number;
  cropRight?: number;
  cropTop?: number;
  cropBottom?: number;
  // Per-layer audio overrides (undefined = use global setting)
  layerSensitivity?: number;  // 0.2..3, default undefined (use global)
  layerSmoothing?: number;    // 0..0.99, default undefined (use global)
  // Timeline
  startTime?: number | null;  // seconds from audio start; null/undefined = from beginning (legacy single range; ignored when `segments` is non-empty)
  endTime?: number | null;    // seconds; null/undefined = until end (legacy single range; ignored when `segments` is non-empty)
  segments?: LayerTimeSegment[] | null; // multiple independent visible intervals; overrides startTime/endTime when non-empty
  // Common
  blendMode: string; // 'source-over' | 'screen' | 'lighter' | 'multiply'
  transform?: EffectTransform;
}

export interface User {
  id: string;
  email: string;
  emailVerified?: boolean;
  pendingEmail?: string | null;
  role: 'user' | 'admin';
  bannedUntil?: number | null;
  banPermanent?: boolean;
  /** Admin only: operational alert emails */
  adminOperationalEmails?: boolean;
  /** Allowlisted access to the batch highlight->render pipeline tab. */
  batchPipelineEnabled?: boolean;
  /** Allowlisted access to the experimental AI-generated custom effect feature. */
  aiEffectsEnabled?: boolean;
}

/** GET /api/ai-effects/models — the enabled subset of the admin's model catalog, minimal DTO
 * (no raw provider model id — no reason to expose that to end users). This is what a user picks
 * from at generation time; see backend aiEffects/modelCatalog.ts's doc comment for why the
 * enabled/disabled split, not this list, is the actual security boundary. */
export interface PublicAiModel {
  id: string;
  provider: 'openai' | 'anthropic' | 'deepseek' | 'grok';
  label: string;
  creditCost: number;
  /** Whether this model accepts an attached reference image — not every model does (e.g.
   * DeepSeek's regular deepseek-v4-flash/-pro are text-only). Used to hide the attach-image
   * button when the selected model doesn't support it; the backend also rejects an attached
   * image for such a model server-side, this is just for a clean UI, not the enforcement. */
  supportsImage: boolean;
  /** Whether this is the admin's configured default (aiEffects/settings.ts's `effectModelId`) —
   * used to preselect a model when the user hasn't picked one yet, instead of just the
   * earliest-created catalog row. At most one entry has this true; none does while unconfigured. */
  isDefault: boolean;
}

/** Admin CRUD shape — GET /api/ai-effects/models/admin and the create/update/delete routes. */
export interface AiModelCatalogRow extends PublicAiModel {
  model: string;
  enabledForUsers: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AiEffectsSettingsSummary {
  configured: boolean;
  keyPreview: string | null;
  reasoningEffort: string | null;
  dailyCreditGrant: number;
  creditValueUsd: number;
  anthropicConfigured: boolean;
  anthropicKeyPreview: string | null;
  deepseekConfigured: boolean;
  deepseekKeyPreview: string | null;
  grokConfigured: boolean;
  grokKeyPreview: string | null;
  /** Default aiModelCatalog row id used when a generation request omits `modelId` — null =
   * unconfigured until an admin sets one from the model catalog CRUD panel. */
  effectModelId: string | null;
}

/** GET /api/ai-effects/credits — a non-admin's current daily balance (see backend CLAUDE.md-style
 * comment in aiEffects/credits.ts). Admins are unmetered: `unlimited` is true and `balance` is null. */
export interface AiCreditStatus {
  balance: number | null;
  dailyGrant: number;
  /** Non-expiring, admin-granted balance — null for unlimited (admin) accounts, spent only once
   * `balance` (today's daily allowance) is exhausted. */
  bonusBalance: number | null;
  unlimited: boolean;
}

export interface AdminUser {
  id: string;
  email: string;
  role: 'user' | 'admin';
  emailVerified: boolean;
  createdAt: number;
  bannedUntil: number | null;
  banPermanent: boolean;
  batchPipelineEnabled: boolean;
  aiEffectsEnabled: boolean;
  storageUsedBytes: number;
  projectMediaBytes: number;
  bonusAiCreditsBalance: number;
}

export interface AdminBackupResult {
  backupId: string;
  createdAt: number;
  backupDir: string;
  dbBytes: number;
  uploadsBytes: number;
  filesCount: number;
  totalBytes: number;
}

export interface AdminUploadOrphanItem {
  path: string;
  relativePath: string;
  bytes: number;
  reason: 'untracked-file' | 'orphan-image';
}

export interface AdminUploadOrphanScanResult {
  uploadsRoot: string;
  totalFilesScanned: number;
  orphanFiles: number;
  orphanBytes: number;
  byReason: Record<'untracked-file' | 'orphan-image', { files: number; bytes: number }>;
  top: AdminUploadOrphanItem[];
}

export interface AdminUploadOrphanCleanupResult extends AdminUploadOrphanScanResult {
  deletedFiles: number;
  deletedBytes: number;
  deleted: AdminUploadOrphanItem[];
}

export type ClientErrorSource = 'window_error' | 'unhandled_rejection' | 'react_boundary';

export interface AdminAiEffectGeneration {
  id: string;
  userId: string | null;
  userEmail: string | null;
  createdAt: number;
  kind: 'generate' | 'refine' | 'story';
  /** 'effect' or 'processor' (see backend's resolveGenerationTarget()) — which generation surface
   * this call came from. */
  target: 'effect' | 'processor';
  groupId: string;
  attemptNumber: number;
  prompt: string;
  instruction: string | null;
  code: string | null;
  paramSchema: string | null;
  outcome: 'ok' | 'moderation_rejected' | 'generation_failed' | 'validation_rejected';
  verifyStatus: 'accepted' | 'rejected' | null;
  verifyReason: string | null;
  verifyKind: 'compile' | 'runtime' | null;
  /** Whether a reference image was attached to this call — the image itself is never stored, only
   * this fact (see backend/src/db/schema.ts's doc comment on the column). */
  hadImage: boolean;
  /** Snapshot of which provider+model actually generated this attempt — null on rows recorded
   * before this column existed. See backend/src/db/schema.ts's doc comment on the column. */
  modelProvider: string | null;
  model: string | null;
}

export interface AdminClientError {
  id: string;
  fingerprint: string;
  message: string;
  stack: string | null;
  source: ClientErrorSource;
  url: string;
  userAgent: string;
  userId: string | null;
  occurrenceCount: number;
  firstSeenAt: number;
  lastSeenAt: number;
  resolved: boolean;
}

export interface StoragePolicyConfig {
  maxStorageBytesPerUser: number;
  warnAtPercent: number;
}

export interface StoragePolicyCaps {
  maxStorageBytesPerUser: number;
}

export interface StoragePolicySnapshot {
  version: number;
  policy: StoragePolicyConfig;
  envCaps: StoragePolicyCaps;
  effective: StoragePolicyConfig;
  history: Array<{
    id: string;
    version: number;
    policy: StoragePolicyConfig;
    createdAt: number;
    createdByUserId: string | null;
  }>;
}

export interface StorageUsage {
  userId: string;
  projectMediaBytes: number;
  totalBytes: number;
  maxStorageBytesPerUser: number;
  warnAtPercent: number;
  usagePercent: number;
  availableBytes: number;
  nearLimit: boolean;
  exceeded: boolean;
}

export type UserAudioListItem = {
  id: string;
  fileName: string;
  createdAt: number;
  linkedProjectIds: string[];
  linkedProjectNames: string[];
};

export interface ProjectSummary {
  id: string;
  name: string;
  audioFileName?: string;
  audioAssetId?: string;
  isDemoProject?: boolean;
  isLayerComposition?: boolean;
  thumbnailUrl?: string;
  /** Muted, looping MP4 hover-preview clip — only ever present for demo-catalog projects. */
  previewClipUrl?: string;
  /** e.g. `16:9`, `9:16` — only ever present for demo-catalog projects. */
  aspectRatio?: string;
  createdAt: number;
  updatedAt: number;
}

export interface LayerTemplateSummary {
  id: string;
  name: string;
  thumbnailUrl?: string;
  /** Muted, looping MP4 hover-preview clip shown in the composition picker. */
  previewClipUrl?: string;
  sourceProjectId?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface PaginationParams {
  cursor?: string | null;
  limit?: number;
  hideLayerTemplateSources?: boolean;
  hideDemoProjects?: boolean;
}

export interface PaginatedResponse<T> {
  items: T[];
  nextCursor: string | null;
}

export type ProjectListResponse = PaginatedResponse<ProjectSummary>;
export type LayerTemplateListResponse = PaginatedResponse<LayerTemplateSummary>;

export interface Project extends ProjectSummary {
  audioUrl?: string;
  settings: ProjectSettings;
}

export function projectAudioSelectionKey(project: Project | ProjectSummary | null): string | null {
  if (!project?.audioAssetId) return null;
  return `asset:${project.audioAssetId}`;
}

export interface LayerTemplate extends LayerTemplateSummary {
  layers: Layer[];
}

export type SiteNoticeSeverity = 'info' | 'warning' | 'critical';

/** Admin-authored notice shown to every visitor until they individually close it — see
 * frontend/src/components/SiteNotices.tsx and backend/src/announcements/routes.ts. */
export interface SiteNotice {
  id: string;
  title: string;
  message: string;
  titleRu: string;
  messageRu: string;
  severity: SiteNoticeSeverity;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CrossingPreset {
  id: string;
  name: string;
  config: import('@shared/audioDefaults.js').CrossingConfig;
  createdAt: number;
  updatedAt: number;
}

/**
 * The fixed post-stack's per-instance values — same field names as their `Layer` equivalents
 * (see `Layer.processors`'s doc comment for the chain concept itself), factored into its own type
 * so `Layer` and `ProjectSettings` declare identical fields instead of two copies drifting apart.
 * `Layer` doesn't `extends` this (would mean touching its already-large, established interface for
 * no functional gain) — only `ProjectSettings` does, since it's new here. `transform` itself is
 * deliberately NOT in this shared shape: both `Layer` and `ProjectSettings` already have their own
 * pre-existing `transform` field with different optionality, so the "Transform" chain step just
 * reads whichever one is already there.
 */
export interface ProcessorChainFields {
  processors?: LayerProcessorInstance[];
  cropLeft?: number;
  cropRight?: number;
  cropTop?: number;
  cropBottom?: number;
  warp?: LayerWarpData;
  pulse?: boolean;
  pulseIntensity?: number;
  spin?: boolean;
  spinSpeedDegPerSec?: number;
  swing?: boolean;
  swingAmplitudeDeg?: number;
  swingSpeedHz?: number;
  sway?: boolean;
  swayAmplitudeX?: number;
  swayAmplitudeY?: number;
  swaySpeedHz?: number;
  swayPhase?: number;
  panZoom?: boolean;
  panZoomZoomTo?: number;
  panZoomX?: number;
  panZoomY?: number;
  panZoomSpeed?: number;
}

/** Picks just `ProcessorChainFields`'s keys out of a `ProjectSettings`-shaped object (e.g. after
 * loading a project) — narrower and more explicit than assigning the wider object directly, so
 * project-level processing state never ends up silently holding a stale copy of `layers`/`transform`. */
export function extractProcessorChainFields(s: Partial<ProcessorChainFields>): ProcessorChainFields {
  return {
    processors: s.processors,
    cropLeft: s.cropLeft,
    cropRight: s.cropRight,
    cropTop: s.cropTop,
    cropBottom: s.cropBottom,
    warp: s.warp,
    pulse: s.pulse,
    pulseIntensity: s.pulseIntensity,
    spin: s.spin,
    spinSpeedDegPerSec: s.spinSpeedDegPerSec,
    swing: s.swing,
    swingAmplitudeDeg: s.swingAmplitudeDeg,
    swingSpeedHz: s.swingSpeedHz,
    sway: s.sway,
    swayAmplitudeX: s.swayAmplitudeX,
    swayAmplitudeY: s.swayAmplitudeY,
    swaySpeedHz: s.swaySpeedHz,
    swayPhase: s.swayPhase,
    panZoom: s.panZoom,
    panZoomZoomTo: s.panZoomZoomTo,
    panZoomX: s.panZoomX,
    panZoomY: s.panZoomY,
    panZoomSpeed: s.panZoomSpeed,
  };
}

/**
 * `ProjectSettings` gains the same fixed post-stack as `Layer` (crop/pulse/warp/transform/motion,
 * see `ProcessorChainFields`) — applied once to the whole composited scene, in the same
 * left-sidebar spot that used to be just "Transform". Same undefined/empty-`processors`-means-
 * classic-fallback semantics as the per-layer version; `transform` (below) is what the "Transform"
 * step reads.
 */
export interface ProjectSettings extends ProcessorChainFields {
  layers: Layer[];
  transform: Record<string, unknown>;
  backgroundColor: string;
  sensitivity: number;
  smoothing: number;
  crossingDetectors?: import('@shared/audioDefaults.js').CrossingConfig[];
  aspectRatio?: string;
  cropToDefaultRatio?: boolean;
  timelineMode?: boolean;
}

