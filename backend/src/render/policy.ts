import { desc, eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { db } from '../db/client.js';
import { renderPolicy, renderPolicyHistory } from '../db/schema.js';
import { config } from '../config.js';

const ACTIVE_POLICY_ID = 'active';
const HISTORY_LIMIT = 5;

export interface RenderPolicyConfig {
  serverRenderAccess: 'disabled' | 'admin' | 'enabled';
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

function getEnvCaps(): RenderPolicyCaps {
  return {
    maxQueuedRenderJobsPerUser: config.maxQueuedRenderJobsPerUser,
    maxProcessingRenderJobsPerUser: config.maxProcessingRenderJobsPerUser,
    maxRenderWidth: config.maxRenderWidth,
    maxRenderHeight: config.maxRenderHeight,
    maxRenderFps: config.maxRenderFps,
    maxRenderVideoBitrate: config.maxRenderVideoBitrate,
  };
}

function defaultPolicyFromEnvCaps(): RenderPolicyConfig {
  const caps = getEnvCaps();
  const maxRecommendedFps = Math.min(caps.maxRenderFps, 60);
  return {
    serverRenderAccess: 'enabled',
    ...caps,
    maxRecommendedFps,
    allow120FpsHint: caps.maxRenderFps >= 120,
    allowUltraQualityHint: true,
    warnComplexityScore: 20,
    warnDurationSec: 300,
    maxDurationSec: 1_800,
  };
}

function safeParsePolicy(raw: string): Partial<RenderPolicyConfig> {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Partial<RenderPolicyConfig>;
  } catch {
    return {};
  }
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value !== 'number') return null;
  if (!Number.isFinite(value)) return null;
  return value;
}

function normalizeServerRenderAccess(value: unknown, fallback: RenderPolicyConfig['serverRenderAccess']): RenderPolicyConfig['serverRenderAccess'] {
  if (value === 'disabled' || value === 'admin' || value === 'enabled') return value;
  return fallback;
}

function normalizePolicy(
  input: Partial<RenderPolicyConfig>,
  caps: RenderPolicyCaps,
): RenderPolicyConfig {
  const defaults = defaultPolicyFromEnvCaps();

  const queued = toFiniteNumber(input.maxQueuedRenderJobsPerUser) ?? defaults.maxQueuedRenderJobsPerUser;
  const processing = toFiniteNumber(input.maxProcessingRenderJobsPerUser) ?? defaults.maxProcessingRenderJobsPerUser;
  const width = toFiniteNumber(input.maxRenderWidth) ?? defaults.maxRenderWidth;
  const height = toFiniteNumber(input.maxRenderHeight) ?? defaults.maxRenderHeight;
  const fps = toFiniteNumber(input.maxRenderFps) ?? defaults.maxRenderFps;
  const bitrate = toFiniteNumber(input.maxRenderVideoBitrate) ?? defaults.maxRenderVideoBitrate;
  const maxRecommendedFps = toFiniteNumber(input.maxRecommendedFps) ?? defaults.maxRecommendedFps;
  const warnComplexityScore = toFiniteNumber(input.warnComplexityScore) ?? defaults.warnComplexityScore;
  const warnDurationSec = toFiniteNumber(input.warnDurationSec) ?? defaults.warnDurationSec;
  const maxDurationSec = toFiniteNumber(input.maxDurationSec) ?? defaults.maxDurationSec;

  const cappedQueued = Math.min(Math.max(1, Math.round(queued)), caps.maxQueuedRenderJobsPerUser);
  const cappedProcessing = Math.min(Math.max(1, Math.round(processing)), caps.maxProcessingRenderJobsPerUser);
  const cappedWidth = Math.min(Math.max(1, Math.round(width)), caps.maxRenderWidth);
  const cappedHeight = Math.min(Math.max(1, Math.round(height)), caps.maxRenderHeight);
  const cappedFps = Math.min(Math.max(1, Math.round(fps)), caps.maxRenderFps);
  const cappedBitrate = Math.min(Math.max(1, Math.round(bitrate)), caps.maxRenderVideoBitrate);
  const cappedMaxRecommendedFps = Math.min(Math.max(1, Math.round(maxRecommendedFps)), cappedFps);
  const cappedWarnComplexityScore = Math.max(1, warnComplexityScore);
  const cappedWarnDurationSec = Math.max(1, Math.round(warnDurationSec));
  const cappedMaxDurationSec = Math.max(cappedWarnDurationSec, Math.round(maxDurationSec));

  const allow120HintRaw = input.allow120FpsHint;
  const allowUltraHintRaw = input.allowUltraQualityHint;

  return {
    serverRenderAccess: normalizeServerRenderAccess(input.serverRenderAccess, defaults.serverRenderAccess),
    maxQueuedRenderJobsPerUser: cappedQueued,
    maxProcessingRenderJobsPerUser: cappedProcessing,
    maxRenderWidth: cappedWidth,
    maxRenderHeight: cappedHeight,
    maxRenderFps: cappedFps,
    maxRenderVideoBitrate: cappedBitrate,
    maxRecommendedFps: cappedMaxRecommendedFps,
    allow120FpsHint: cappedFps >= 120 && (typeof allow120HintRaw === 'boolean' ? allow120HintRaw : defaults.allow120FpsHint),
    allowUltraQualityHint: typeof allowUltraHintRaw === 'boolean' ? allowUltraHintRaw : defaults.allowUltraQualityHint,
    warnComplexityScore: cappedWarnComplexityScore,
    warnDurationSec: cappedWarnDurationSec,
    maxDurationSec: cappedMaxDurationSec,
  };
}

function parseHistoryRow(row: { id: string; version: number; data: string; createdAt: number; createdByUserId: string | null }) {
  const caps = getEnvCaps();
  const policy = normalizePolicy(safeParsePolicy(row.data), caps);
  return {
    id: row.id,
    version: row.version,
    policy,
    createdAt: row.createdAt,
    createdByUserId: row.createdByUserId,
  };
}

function ensureActivePolicyRow(): { id: string; version: number; data: string } {
  const existing = db
    .select({ id: renderPolicy.id, version: renderPolicy.version, data: renderPolicy.data })
    .from(renderPolicy)
    .where(eq(renderPolicy.id, ACTIVE_POLICY_ID))
    .get();
  if (existing) return existing;

  const now = Date.now();
  const defaults = defaultPolicyFromEnvCaps();
  db.insert(renderPolicy).values({
    id: ACTIVE_POLICY_ID,
    version: 1,
    data: JSON.stringify(defaults),
    updatedAt: now,
    updatedByUserId: null,
  }).run();

  db.insert(renderPolicyHistory).values({
    id: nanoid(),
    version: 1,
    data: JSON.stringify(defaults),
    createdAt: now,
    createdByUserId: null,
  }).run();

  return { id: ACTIVE_POLICY_ID, version: 1, data: JSON.stringify(defaults) };
}

function trimHistory(): void {
  const allRows = db
    .select({ id: renderPolicyHistory.id, createdAt: renderPolicyHistory.createdAt })
    .from(renderPolicyHistory)
    .orderBy(desc(renderPolicyHistory.createdAt))
    .all();
  if (allRows.length <= HISTORY_LIMIT) return;
  const toDelete = allRows.slice(HISTORY_LIMIT);
  for (const row of toDelete) {
    db.delete(renderPolicyHistory).where(eq(renderPolicyHistory.id, row.id)).run();
  }
}

function savePolicyVersion(policy: RenderPolicyConfig, version: number, userId: string | null): void {
  const now = Date.now();
  db.update(renderPolicy)
    .set({
      version,
      data: JSON.stringify(policy),
      updatedAt: now,
      updatedByUserId: userId,
    })
    .where(eq(renderPolicy.id, ACTIVE_POLICY_ID))
    .run();

  db.insert(renderPolicyHistory).values({
    id: nanoid(),
    version,
    data: JSON.stringify(policy),
    createdAt: now,
    createdByUserId: userId,
  }).run();

  trimHistory();
}

export function getRenderPolicySnapshot(): RenderPolicySnapshot {
  const caps = getEnvCaps();
  const active = ensureActivePolicyRow();
  const policy = normalizePolicy(safeParsePolicy(active.data), caps);
  const effective = normalizePolicy(policy, caps);

  const historyRows = db
    .select({
      id: renderPolicyHistory.id,
      version: renderPolicyHistory.version,
      data: renderPolicyHistory.data,
      createdAt: renderPolicyHistory.createdAt,
      createdByUserId: renderPolicyHistory.createdByUserId,
    })
    .from(renderPolicyHistory)
    .orderBy(desc(renderPolicyHistory.createdAt))
    .limit(HISTORY_LIMIT)
    .all();

  return {
    version: active.version,
    policy,
    envCaps: caps,
    effective,
    history: historyRows.map(parseHistoryRow),
  };
}

export function updateRenderPolicy(
  policyPatch: Partial<RenderPolicyConfig>,
  userId: string | null,
): RenderPolicySnapshot {
  const snapshot = getRenderPolicySnapshot();
  const nextPolicy = normalizePolicy({ ...snapshot.policy, ...policyPatch }, snapshot.envCaps);
  const nextVersion = snapshot.version + 1;
  savePolicyVersion(nextPolicy, nextVersion, userId);
  return getRenderPolicySnapshot();
}

export function rollbackRenderPolicy(
  historyId: string,
  userId: string | null,
): RenderPolicySnapshot {
  const row = db
    .select({
      id: renderPolicyHistory.id,
      data: renderPolicyHistory.data,
    })
    .from(renderPolicyHistory)
    .where(eq(renderPolicyHistory.id, historyId))
    .get();
  if (!row) throw new Error('History entry not found');

  const snapshot = getRenderPolicySnapshot();
  const restored = normalizePolicy(safeParsePolicy(row.data), snapshot.envCaps);
  const nextVersion = snapshot.version + 1;
  savePolicyVersion(restored, nextVersion, userId);
  return getRenderPolicySnapshot();
}

export function getEffectiveRenderPolicy(): RenderPolicyConfig {
  return getRenderPolicySnapshot().effective;
}
