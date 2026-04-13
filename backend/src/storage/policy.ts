import { desc, eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { db } from '../db/client.js';
import { storagePolicy, storagePolicyHistory } from '../db/schema.js';
import { config } from '../config.js';

const ACTIVE_POLICY_ID = 'active';
const HISTORY_LIMIT = 5;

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

function getEnvCaps(): StoragePolicyCaps {
  return {
    maxStorageBytesPerUser: Math.max(1, Math.round(config.maxStorageBytesPerUser)),
  };
}

function defaultPolicyFromEnvCaps(): StoragePolicyConfig {
  const caps = getEnvCaps();
  return {
    maxStorageBytesPerUser: caps.maxStorageBytesPerUser,
    warnAtPercent: 80,
  };
}

function safeParsePolicy(raw: string): Partial<StoragePolicyConfig> {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Partial<StoragePolicyConfig>;
  } catch {
    return {};
  }
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value !== 'number') return null;
  if (!Number.isFinite(value)) return null;
  return value;
}

function normalizePolicy(input: Partial<StoragePolicyConfig>, caps: StoragePolicyCaps): StoragePolicyConfig {
  const defaults = defaultPolicyFromEnvCaps();
  const maxStorageRaw = toFiniteNumber(input.maxStorageBytesPerUser) ?? defaults.maxStorageBytesPerUser;
  const warnRaw = toFiniteNumber(input.warnAtPercent) ?? defaults.warnAtPercent;

  return {
    maxStorageBytesPerUser: Math.min(Math.max(1, Math.round(maxStorageRaw)), caps.maxStorageBytesPerUser),
    warnAtPercent: Math.min(99, Math.max(1, Math.round(warnRaw))),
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
    .select({ id: storagePolicy.id, version: storagePolicy.version, data: storagePolicy.data })
    .from(storagePolicy)
    .where(eq(storagePolicy.id, ACTIVE_POLICY_ID))
    .get();
  if (existing) return existing;

  const now = Date.now();
  const defaults = defaultPolicyFromEnvCaps();
  db.insert(storagePolicy).values({
    id: ACTIVE_POLICY_ID,
    version: 1,
    data: JSON.stringify(defaults),
    updatedAt: now,
    updatedByUserId: null,
  }).run();

  db.insert(storagePolicyHistory).values({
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
    .select({ id: storagePolicyHistory.id, createdAt: storagePolicyHistory.createdAt })
    .from(storagePolicyHistory)
    .orderBy(desc(storagePolicyHistory.createdAt))
    .all();
  if (allRows.length <= HISTORY_LIMIT) return;

  for (const row of allRows.slice(HISTORY_LIMIT)) {
    db.delete(storagePolicyHistory).where(eq(storagePolicyHistory.id, row.id)).run();
  }
}

function savePolicyVersion(policy: StoragePolicyConfig, version: number, userId: string | null): void {
  const now = Date.now();
  db.update(storagePolicy)
    .set({
      version,
      data: JSON.stringify(policy),
      updatedAt: now,
      updatedByUserId: userId,
    })
    .where(eq(storagePolicy.id, ACTIVE_POLICY_ID))
    .run();

  db.insert(storagePolicyHistory).values({
    id: nanoid(),
    version,
    data: JSON.stringify(policy),
    createdAt: now,
    createdByUserId: userId,
  }).run();

  trimHistory();
}

export function getStoragePolicySnapshot(): StoragePolicySnapshot {
  const caps = getEnvCaps();
  const active = ensureActivePolicyRow();
  const policy = normalizePolicy(safeParsePolicy(active.data), caps);
  const effective = normalizePolicy(policy, caps);

  const historyRows = db
    .select({
      id: storagePolicyHistory.id,
      version: storagePolicyHistory.version,
      data: storagePolicyHistory.data,
      createdAt: storagePolicyHistory.createdAt,
      createdByUserId: storagePolicyHistory.createdByUserId,
    })
    .from(storagePolicyHistory)
    .orderBy(desc(storagePolicyHistory.createdAt))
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

export function updateStoragePolicy(policyPatch: Partial<StoragePolicyConfig>, userId: string | null): StoragePolicySnapshot {
  const snapshot = getStoragePolicySnapshot();
  const nextPolicy = normalizePolicy({ ...snapshot.policy, ...policyPatch }, snapshot.envCaps);
  savePolicyVersion(nextPolicy, snapshot.version + 1, userId);
  return getStoragePolicySnapshot();
}

export function rollbackStoragePolicy(historyId: string, userId: string | null): StoragePolicySnapshot {
  const row = db
    .select({ id: storagePolicyHistory.id, data: storagePolicyHistory.data })
    .from(storagePolicyHistory)
    .where(eq(storagePolicyHistory.id, historyId))
    .get();
  if (!row) throw new Error('History entry not found');

  const snapshot = getStoragePolicySnapshot();
  const restored = normalizePolicy(safeParsePolicy(row.data), snapshot.envCaps);
  savePolicyVersion(restored, snapshot.version + 1, userId);
  return getStoragePolicySnapshot();
}

