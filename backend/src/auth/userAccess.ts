import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { users } from '../db/schema.js';

export const USER_ROLES = ['user', 'admin'] as const;
export type UserRole = typeof USER_ROLES[number];

interface UserBanState {
  id: string;
  banPermanent: boolean;
  bannedUntil: number | null;
}

export function parseUserRole(value: unknown): UserRole {
  return value === 'admin' ? 'admin' : 'user';
}

export function isUserBlockedNow(user: Pick<UserBanState, 'banPermanent' | 'bannedUntil'>, now = Date.now()): boolean {
  if (user.banPermanent) return true;
  return typeof user.bannedUntil === 'number' && user.bannedUntil > now;
}

export function formatBanErrorMessage(user: Pick<UserBanState, 'banPermanent' | 'bannedUntil'>): string {
  if (user.banPermanent) {
    return 'пользователь заблокирован навсегда';
  }
  if (typeof user.bannedUntil === 'number') {
    const until = new Date(user.bannedUntil);
    const formatted = new Intl.DateTimeFormat('ru-RU', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'UTC',
    }).format(until);
    return `пользователь заблокирован до ${formatted} UTC`;
  }
  return 'пользователь заблокирован';
}

export function normalizeBanState(user: UserBanState, now = Date.now()): UserBanState {
  if (!user.banPermanent && typeof user.bannedUntil === 'number' && user.bannedUntil <= now) {
    db.update(users)
      .set({ bannedUntil: null, banPermanent: false })
      .where(eq(users.id, user.id))
      .run();
    return { ...user, bannedUntil: null, banPermanent: false };
  }
  return user;
}

