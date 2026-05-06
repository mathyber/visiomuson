import type { EffectTransform } from '../visualizer/transform.js';
import type { EffectName } from '@shared/effects/registry.js';
import type { SpectrumStyle } from '@shared/spectrum/registry.js';
import type { SpectrumCommonSettings } from '@shared/spectrum/common.js';
import type { RenderPreflightCapabilities } from '@shared/renderPreflight.js';
import type { ShapeKind, ShapeLayerData } from '@shared/renderUtils.js';

const BASE = '';
const DEV_BACKEND_DIRECT_URL = 'http://localhost:43119';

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
    const err = await res.json().catch(() => ({})) as { error?: string; message?: string; errorCode?: string };
    throw new Error(errorMessageFromPayload(err, res.status));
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
    get: () => request<{
      palettes: Record<string, string[]>;
      effects: string[];
      spectrumStyles: string[];
      renderPreflight: RenderPreflightCapabilities;
      serverRenderAccess: ServerRenderAccess;
    }>('/api/config'),
  },
  auth: {
    register: (email: string, password: string) =>
      request<{ user: User; accessToken: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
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
    listRenders: (params?: PaginationParams) =>
      request<AdminRenderListResponse>(withQuery('/api/admin/renders', {
        cursor: params?.cursor,
        limit: params?.limit,
      })),
    banUser: (userId: string, payload: { durationMinutes?: number; permanent?: boolean; clear?: boolean }) =>
      request<{ ok: boolean }>(`/api/admin/users/${userId}/ban`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    deleteUser: (userId: string) =>
      request<{ ok: boolean }>(`/api/admin/users/${userId}`, {
        method: 'DELETE',
      }),
    cancelRender: (jobId: string) =>
      request<{ ok: boolean }>(`/api/admin/renders/${jobId}`, {
        method: 'DELETE',
      }),
    getRenderPolicy: () =>
      request<RenderPolicySnapshot>('/api/admin/render-policy'),
    updateRenderPolicy: (policy: Partial<RenderPolicyConfig>) =>
      request<RenderPolicySnapshot>('/api/admin/render-policy', {
        method: 'PUT',
        body: JSON.stringify({ policy }),
      }),
    rollbackRenderPolicy: (historyId: string) =>
      request<RenderPolicySnapshot>('/api/admin/render-policy/rollback', {
        method: 'POST',
        body: JSON.stringify({ historyId }),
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
    downloadBackupUrl: (backupId: string) => `${BASE}/api/admin/backup/${encodeURIComponent(backupId)}/download`,
  },
  storage: {
    me: () => request<{ usage: StorageUsage }>('/api/storage/me').then(data => data.usage),
  },
  projects: {
    list: () => request<ProjectListResponse>(withQuery('/api/projects', { limit: 500, hideLayerTemplateSources: 'true' })).then(data => data.items),
    listPage: (params?: PaginationParams) =>
      request<ProjectListResponse>(withQuery('/api/projects', {
        cursor: params?.cursor,
        limit: params?.limit,
        hideLayerTemplateSources: params?.hideLayerTemplateSources === false ? undefined : 'true',
      })),
    get: (id: string) => request<Project>(`/api/projects/${id}`),
    create: (data: Partial<Project>) =>
      request<Project>('/api/projects', { method: 'POST', body: JSON.stringify(data) }),
    update: (
      id: string,
      data: Partial<Pick<Project, 'name' | 'settings' | 'isDemoProject'>> & {
        audioAssetId?: string | null;
        linkAudioFromProjectId?: string | null;
      },
    ) => request<Project>(`/api/projects/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    copy: (id: string) =>
      request<Project>(`/api/projects/${id}/copy`, { method: 'POST' }),
    delete: (id: string) => request<void>(`/api/projects/${id}`, { method: 'DELETE' }),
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
  },
  audioAssets: {
    /** Omit assets already linked to this project (editor “recent” picker). */
    list: (omitProjectId?: string) => {
      const q = omitProjectId
        ? `?omitProjectId=${encodeURIComponent(omitProjectId)}`
        : '';
      return request<{ items: UserAudioListItem[] }>(`/api/audio-assets${q}`);
    },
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
  },
  demoProjects: {
    list: () => request<ProjectListResponse>('/api/demo-projects').then(data => data.items),
    get: (id: string) => request<Project>(`/api/demo-projects/${id}`),
  },
  render: {
    start: (audioFile: File | null, settings: RenderSettings, meta?: { projectId?: string | null }) => {
      const form = new FormData();
      if (audioFile) form.append('audio', audioFile);
      form.append('settings', JSON.stringify(settings));
      if (meta?.projectId) form.append('projectId', meta.projectId);
      const postRender = async (apiBase: string): Promise<{ jobId: string }> => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 25000);
        let r: Response;
        try {
          r = await fetch(`${apiBase}/api/render`, {
            method: 'POST',
            body: form,
            credentials: 'include',
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timeout);
        }
        if (!r.ok) {
          const err = await r.json().catch(() => ({})) as { error?: string; message?: string; errorCode?: string };
          throw new Error(errorMessageFromPayload(err, r.status));
        }
        return r.json() as Promise<{ jobId: string }>;
      };

      const canFallbackToDirectLocal =
        typeof window !== 'undefined' &&
        BASE === '' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

      // Avoid flaky Vite proxy resets for multipart render uploads in local dev.
      const startBase = canFallbackToDirectLocal ? DEV_BACKEND_DIRECT_URL : BASE;

      return postRender(startBase).catch(async (err: unknown) => {
        // Transient local dev resets happen occasionally while backend restarts.
        if (err instanceof Error && err.name === 'AbortError') {
          throw new Error('Timeout while starting render');
        }
        if (err instanceof Error && err.name === 'TypeError') {
          await new Promise((resolve) => setTimeout(resolve, 700));
          try {
            return await postRender(startBase);
          } catch (retryErr: unknown) {
            // If Vite proxy keeps resetting, try backend directly in localhost dev.
            if (
              canFallbackToDirectLocal &&
              retryErr instanceof Error &&
              retryErr.name === 'TypeError'
            ) {
              return postRender(DEV_BACKEND_DIRECT_URL);
            }
            if (retryErr instanceof Error && retryErr.name === 'AbortError') {
              throw new Error('Timeout while starting render');
            }
            if (retryErr instanceof Error && retryErr.name === 'TypeError') {
              throw new Error('Network error while starting render');
            }
            throw retryErr;
          }
        }
        throw err;
      });
    },
    status: (jobId: string, init?: RequestInit) =>
      request<{ status: string; progress: number; error?: string; queuePosition?: number }>(`/api/render/${jobId}`, init),
    list: () => request<RenderListResponse>(withQuery('/api/render', { limit: 500 })).then(data => data.items),
    listPage: (params?: PaginationParams) =>
      request<RenderListResponse>(withQuery('/api/render', {
        cursor: params?.cursor,
        limit: params?.limit,
      })),
    deleteOutput: (jobId: string) =>
      request<{ ok: boolean }>(`/api/render/${jobId}/output`, { method: 'DELETE' }),
    cancel: (jobId: string) =>
      request<{ ok: boolean }>(`/api/render/${jobId}`, { method: 'DELETE' }),
    downloadUrl: (jobId: string) => `${BASE}/api/render/${jobId}/download`,
  },
};

export interface Layer {
  id: string;
  layerType?: 'effect' | 'spectrum' | 'image' | 'text' | 'shape';  // undefined means 'effect'
  postFx?: {
    blurPx?: number;      // 0..64
    brightness?: number;  // 0..3, 1 = neutral
  };
  visible?: boolean;
  // Effect fields
  effect?: EffectName;
  palette?: string;
  customPalette?: string[];
  effectSpectrumCommon?: SpectrumCommonSettings;
  effectParams?: Record<string, unknown>;
  // Spectrum fields
  spectrumStyle?: SpectrumStyle;
  spectrumCommon?: SpectrumCommonSettings;
  spectrumParams?: Record<string, unknown>;
  // Image fields
  imageDataUrl?: string; // data URL or /api/projects/:id/images/:file
  imageName?: string;
  fit?: 'contain' | 'cover' | 'fill' | 'none';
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
  // Text fields
  text?: string;
  fontFamily?: string;
  fontSize?: number;         // in "1080p units", scaled by canvas height/1080
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  textColor?: string;        // hex, default '#ffffff'
  textDecoration?: 'none' | 'underline' | 'line-through';
  textStrokeEnabled?: boolean;
  textStrokeColor?: string;    // hex, default '#000000'
  textStrokeOpacity?: number;  // 0..1, default 1
  textStrokeWidth?: number;    // in "1080p units", default 3
  textAlign?: 'left' | 'center' | 'right';
  /** Line height as multiple of font size (1–3, default 1.25). */
  textLineHeight?: number;
  /** Optional box for text layout (fractions of layer width/height, 0..1). Omit for legacy full-canvas text. */
  textFrame?: { x: number; y: number; w: number; h: number };
  // Shape fields
  shapeKind?: ShapeKind;
  shapeStyle?: {
    renderMode?: 'fill' | 'stroke' | 'fill+stroke';
    fillColor?: string;
    fillOpacity?: number;
    strokeColor?: string;
    strokeOpacity?: number;
    strokeWidth?: number;
  };
  shapeGeometry?: {
    width?: number;
    height?: number;
    cornerRadius?: number;
    sides?: number;
    lineCap?: 'butt' | 'round' | 'square';
  };
  shapeRepeat?: {
    distributionMode?: 'single' | 'repeat';
    repeatCount?: number;
    layout?: 'grid' | 'radial';
    gapX?: number;
    gapY?: number;
    radialRadius?: number;
    radialStartAngle?: number;
    jitter?: number;
    autoFitToCanvas?: boolean;
    seed?: number;
  };
  shapeAudio?: {
    pulseMode?: 'none' | 'scale' | 'strokeWidth' | 'fillOpacity';
    pulseAmount?: number;
  };
  // Shared (image + text)
  pulse?: boolean;
  pulseIntensity?: number;  // 0..1, default 0.3
  /** Continuous rotation around layer center; speed in degrees per second of audio time. */
  spin?: boolean;
  spinSpeedDegPerSec?: number;
  // Crop (fraction of canvas to clip from each edge, 0..1)
  cropLeft?: number;
  cropRight?: number;
  cropTop?: number;
  cropBottom?: number;
  // Per-layer audio overrides (undefined = use global setting)
  layerSensitivity?: number;  // 0.2..3, default undefined (use global)
  layerSmoothing?: number;    // 0..0.99, default undefined (use global)
  // Timeline
  startTime?: number | null;  // seconds from audio start; null/undefined = from beginning
  endTime?: number | null;    // seconds; null/undefined = until end
  // Common
  opacity: number;  // 0..1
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
  /** Admin only: readiness / render-queue operational alert emails */
  adminOperationalEmails?: boolean;
}

export interface AdminUser {
  id: string;
  email: string;
  role: 'user' | 'admin';
  emailVerified: boolean;
  createdAt: number;
  bannedUntil: number | null;
  banPermanent: boolean;
  storageUsedBytes: number;
  projectMediaBytes: number;
  renderOutputsBytes: number;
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

export type ServerRenderAccess = 'disabled' | 'admin' | 'enabled';

export interface RenderPolicyConfig {
  serverRenderAccess: ServerRenderAccess;
  maxQueuedRenderJobsPerUser: number;
  maxProcessingRenderJobsPerUser: number;
  maxRenderWidth: number;
  maxRenderHeight: number;
  maxRenderFps: number;
  maxRenderVideoBitrate: number;
  maxRecommendedFps: number;
  allow120FpsHint: boolean;
  allowUltraQualityHint: boolean;
  warnComplexityScore: number;
  warnDurationSec: number;
  maxDurationSec: number;
}

export interface RenderPolicyCaps {
  maxQueuedRenderJobsPerUser: number;
  maxProcessingRenderJobsPerUser: number;
  maxRenderWidth: number;
  maxRenderHeight: number;
  maxRenderFps: number;
  maxRenderVideoBitrate: number;
}

export interface RenderPolicySnapshot {
  version: number;
  policy: RenderPolicyConfig;
  envCaps: RenderPolicyCaps;
  effective: RenderPolicyConfig;
  history: Array<{
    id: string;
    version: number;
    policy: RenderPolicyConfig;
    createdAt: number;
    createdByUserId: string | null;
  }>;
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
  renderOutputsBytes: number;
  totalBytes: number;
  maxStorageBytesPerUser: number;
  warnAtPercent: number;
  usagePercent: number;
  reservedRenderBytes: number;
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
  thumbnailUrl?: string;
  createdAt: number;
  updatedAt: number;
}

export interface LayerTemplateSummary {
  id: string;
  name: string;
  thumbnailUrl?: string;
  sourceProjectId?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface PaginationParams {
  cursor?: string | null;
  limit?: number;
  hideLayerTemplateSources?: boolean;
}

export interface PaginatedResponse<T> {
  items: T[];
  nextCursor: string | null;
}

export type RenderListItem = {
  id: string;
  projectId?: string | null;
  projectName?: string | null;
  technical?: string[];
  status: 'queued' | 'processing' | 'done' | 'error' | 'cancelled';
  progress: number;
  error?: string | null;
  startedAt?: number | null;
  createdAt: number;
  completedAt?: number | null;
  outputExpiresAt?: number | null;
  hasOutput: boolean;
  hasThumbnail?: boolean;
  thumbnailUrl?: string | null;
};

export type AdminRenderListItem = {
  id: string;
  userId: string | null;
  userEmail: string | null;
  projectId: string | null;
  projectName: string | null;
  technical: string[];
  status: 'queued' | 'processing' | 'done' | 'error' | 'cancelled';
  progress: number;
  retryCount: number;
  startedAt: number | null;
  createdAt: number;
  completedAt: number | null;
  canCancel: boolean;
};

export type ProjectListResponse = PaginatedResponse<ProjectSummary>;
export type LayerTemplateListResponse = PaginatedResponse<LayerTemplateSummary>;
export type RenderListResponse = PaginatedResponse<RenderListItem>;
export type AdminRenderListResponse = PaginatedResponse<AdminRenderListItem>;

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

export interface ProjectSettings {
  layers: Layer[];
  transform: Record<string, unknown>;
  backgroundColor: string;
  sensitivity: number;
  smoothing: number;
  beatMinLevel: number;
  aspectRatio?: string;
  timelineMode?: boolean;
}

export interface RenderSettings extends ProjectSettings {
  resolution: string;
  fps: number;
  quality: string;
  videoBitrate: number;
  width: number;
  height: number;
  removeWatermark?: boolean;
  browserRender?: boolean;
  renderStartSec?: number | null;
  renderEndSec?: number | null;
}
