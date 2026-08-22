import { createContext, useContext, useState, useEffect, useMemo, type ReactNode } from 'react';
import { api, setAuthToken, type User } from '../api/client.js';

interface AuthCtx {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, captchaToken: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  /** True while an admin has toggled the non-admin view preview (see AuthContext.tsx). */
  viewingAsNonAdmin: boolean;
}

const Ctx = createContext<AuthCtx>({
  user: null,
  loading: true,
  login: async () => {},
  register: async () => {},
  logout: async () => {},
  refreshUser: async () => {},
  viewingAsNonAdmin: false,
});

const STORAGE_KEY = 'ml_user';

function loadCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<User>;
    if (!parsed.id || !parsed.email) return null;
    return {
      id: parsed.id,
      email: parsed.email,
      emailVerified: parsed.emailVerified,
      pendingEmail: parsed.pendingEmail ?? null,
      role: parsed.role === 'admin' ? 'admin' : 'user',
      bannedUntil: parsed.bannedUntil ?? null,
      banPermanent: parsed.banPermanent ?? false,
      batchPipelineEnabled: parsed.batchPipelineEnabled ?? false,
      aiEffectsEnabled: parsed.aiEffectsEnabled ?? false,
      ...(parsed.role === 'admin' && typeof parsed.adminOperationalEmails === 'boolean'
        ? { adminOperationalEmails: parsed.adminOperationalEmails }
        : {}),
    };
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [realUser, setUser] = useState<User | null>(loadCachedUser);
  const [loading, setLoading] = useState(true);
  // In-memory only — never persisted (localStorage/DB), reset on reload. See docs/ADMIN_ROLES_AND_BANS.md.
  const [viewAsNonAdmin, setViewAsNonAdmin] = useState(false);

  const persistUser = (u: User | null) => {
    setUser(u);
    if (u) localStorage.setItem(STORAGE_KEY, JSON.stringify(u));
    else localStorage.removeItem(STORAGE_KEY);
  };

  useEffect(() => {
    if (realUser?.role !== 'admin') {
      setViewAsNonAdmin(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && e.shiftKey && e.code === 'Digit0') {
        e.preventDefault();
        setViewAsNonAdmin((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [realUser?.role]);

  const user = useMemo<User | null>(() => {
    if (realUser && viewAsNonAdmin && realUser.role === 'admin') {
      return { ...realUser, role: 'user' };
    }
    return realUser;
  }, [realUser, viewAsNonAdmin]);

  const refreshUser = async () => {
    const r = await api.auth.me();
    persistUser(r.user);
  };

  useEffect(() => {
    api.auth.refresh()
      .then(r => {
        setAuthToken(r.accessToken);
        return refreshUser();
      })
      .catch(() => persistUser(null))
      .finally(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = async (email: string, password: string) => {
    const r = await api.auth.login(email, password);
    setAuthToken(r.accessToken);
    persistUser(r.user);
  };

  const register = async (email: string, password: string, captchaToken: string) => {
    const r = await api.auth.register(email, password, captchaToken);
    setAuthToken(r.accessToken);
    persistUser(r.user);
  };

  const logout = async () => {
    await api.auth.logout();
    setAuthToken(null);
    persistUser(null);
  };

  return (
    <Ctx.Provider
      value={{ user, loading, login, register, logout, refreshUser, viewingAsNonAdmin: viewAsNonAdmin }}
    >
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
