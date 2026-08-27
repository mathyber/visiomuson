import { eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { db } from '../db/client.js';
import { aiModelCatalog } from '../db/schema.js';

export type ModelProviderId = 'openai' | 'anthropic' | 'deepseek' | 'grok';
const PROVIDER_IDS: ModelProviderId[] = ['openai', 'anthropic', 'deepseek', 'grok'];

export interface ModelCatalogRow {
  id: string;
  provider: ModelProviderId;
  model: string;
  label: string;
  creditCost: number;
  enabledForUsers: boolean;
  supportsImage: boolean;
  createdAt: number;
  updatedAt: number;
}

type Row = typeof aiModelCatalog.$inferSelect;

function toRow(row: Row): ModelCatalogRow {
  return {
    id: row.id,
    provider: row.provider as ModelProviderId,
    model: row.model,
    label: row.label,
    creditCost: row.creditCost,
    enabledForUsers: row.enabledForUsers,
    supportsImage: row.supportsImage,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function isValidProviderId(value: unknown): value is ModelProviderId {
  return typeof value === 'string' && (PROVIDER_IDS as string[]).includes(value);
}

/** Admin listing — every row, enabled or not. */
export function listAllModels(): ModelCatalogRow[] {
  return db.select().from(aiModelCatalog).orderBy(aiModelCatalog.createdAt).all().map(toRow);
}

/** User-facing listing — enabled rows only. */
export function listEnabledModels(): ModelCatalogRow[] {
  return db.select().from(aiModelCatalog).where(eq(aiModelCatalog.enabledForUsers, true)).orderBy(aiModelCatalog.createdAt).all().map(toRow);
}

/** Admin lookup — any row, enabled or not (used for default-pointer validation, edit, delete). */
export function getModelById(id: string): ModelCatalogRow | null {
  const row = db.select().from(aiModelCatalog).where(eq(aiModelCatalog.id, id)).get();
  return row ? toRow(row) : null;
}

/**
 * Request-time lookup — enabled rows only. This is the ONLY function aiEffects/routes.ts may use
 * to turn a client-supplied `modelId` (or the admin's stored default) into an actual
 * provider+model — see the doc comment on the `aiModelCatalog` table in db/schema.ts.
 */
export function getEnabledModelById(id: string): ModelCatalogRow | null {
  const row = db.select().from(aiModelCatalog).where(eq(aiModelCatalog.id, id)).get();
  return row && row.enabledForUsers ? toRow(row) : null;
}

export interface CreateModelInput {
  provider: string;
  model: string;
  label: string;
  creditCost: number;
  enabledForUsers: boolean;
  supportsImage: boolean;
}

export function createModel(input: CreateModelInput): ModelCatalogRow {
  if (!isValidProviderId(input.provider)) {
    throw new Error(`Unknown provider: ${input.provider}`);
  }
  const id = nanoid();
  const now = Date.now();
  db.insert(aiModelCatalog)
    .values({
      id,
      provider: input.provider,
      model: input.model,
      label: input.label,
      creditCost: input.creditCost,
      enabledForUsers: input.enabledForUsers,
      supportsImage: input.supportsImage,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return getModelById(id)!;
}

export interface UpdateModelInput {
  provider?: string;
  model?: string;
  label?: string;
  creditCost?: number;
  enabledForUsers?: boolean;
  supportsImage?: boolean;
}

export function updateModel(id: string, patch: UpdateModelInput): ModelCatalogRow | null {
  const existing = getModelById(id);
  if (!existing) return null;
  if (patch.provider !== undefined && !isValidProviderId(patch.provider)) {
    throw new Error(`Unknown provider: ${patch.provider}`);
  }
  db.update(aiModelCatalog)
    .set({
      ...(patch.provider !== undefined ? { provider: patch.provider } : {}),
      ...(patch.model !== undefined ? { model: patch.model } : {}),
      ...(patch.label !== undefined ? { label: patch.label } : {}),
      ...(patch.creditCost !== undefined ? { creditCost: patch.creditCost } : {}),
      ...(patch.enabledForUsers !== undefined ? { enabledForUsers: patch.enabledForUsers } : {}),
      ...(patch.supportsImage !== undefined ? { supportsImage: patch.supportsImage } : {}),
      updatedAt: Date.now(),
    })
    .where(eq(aiModelCatalog.id, id))
    .run();
  return getModelById(id);
}

export function deleteModel(id: string): boolean {
  const existing = getModelById(id);
  if (!existing) return false;
  db.delete(aiModelCatalog).where(eq(aiModelCatalog.id, id)).run();
  return true;
}
