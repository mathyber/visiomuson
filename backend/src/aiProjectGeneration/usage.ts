import { and, eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { userFeatureUsage } from '../db/schema.js';
import { config } from '../config.js';
import type { UserRole } from '../auth/userAccess.js';

export const AI_PROJECT_GENERATION_FEATURE = 'ai_project_generation';

export interface FeatureUsageSnapshot {
  feature: string;
  used: number;
  limit: number;
  remaining: number;
  resetAt: string;
  configured: boolean;
}

function usageDateUtc(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function nextUtcMidnightIso(now = new Date()): string {
  return new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
  )).toISOString();
}

export function dailyLimitForRole(role: UserRole | null): number {
  if (role === 'admin') return Math.max(0, config.aiProjectGenerationAdminDailyLimit);
  return Math.max(0, config.aiProjectGenerationDailyLimit);
}

export function getAiProjectGenerationUsage(
  userId: string,
  role: UserRole | null,
): FeatureUsageSnapshot {
  const date = usageDateUtc();
  const row = db
    .select({ usedCount: userFeatureUsage.usedCount })
    .from(userFeatureUsage)
    .where(and(
      eq(userFeatureUsage.userId, userId),
      eq(userFeatureUsage.feature, AI_PROJECT_GENERATION_FEATURE),
      eq(userFeatureUsage.date, date),
    ))
    .get();
  const used = row?.usedCount ?? 0;
  const limit = dailyLimitForRole(role);
  return {
    feature: AI_PROJECT_GENERATION_FEATURE,
    used,
    limit,
    remaining: Math.max(0, limit - used),
    resetAt: nextUtcMidnightIso(),
    configured: Boolean(config.aiLlmApiKey),
  };
}

export function assertAiProjectGenerationAvailable(userId: string, role: UserRole | null): FeatureUsageSnapshot {
  const usage = getAiProjectGenerationUsage(userId, role);
  if (!usage.configured) {
    const err = new Error('AI project generation is not configured');
    (err as Error & { code?: string; usage?: FeatureUsageSnapshot }).code = 'AI_LLM_NOT_CONFIGURED';
    (err as Error & { code?: string; usage?: FeatureUsageSnapshot }).usage = usage;
    throw err;
  }
  if (usage.used >= usage.limit) {
    const err = new Error('Daily AI project generation limit exceeded');
    (err as Error & { code?: string; usage?: FeatureUsageSnapshot }).code = 'AI_GENERATION_DAILY_LIMIT_EXCEEDED';
    (err as Error & { code?: string; usage?: FeatureUsageSnapshot }).usage = usage;
    throw err;
  }
  return usage;
}

export function incrementAiProjectGenerationUsage(userId: string, role: UserRole | null): FeatureUsageSnapshot {
  const date = usageDateUtc();
  const now = Date.now();
  db
    .insert(userFeatureUsage)
    .values({
      userId,
      feature: AI_PROJECT_GENERATION_FEATURE,
      date,
      usedCount: 1,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [userFeatureUsage.userId, userFeatureUsage.feature, userFeatureUsage.date],
      set: {
        usedCount: sql`${userFeatureUsage.usedCount} + 1`,
        updatedAt: now,
      },
    })
    .run();
  return getAiProjectGenerationUsage(userId, role);
}
