import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { api, setAuthToken, type User } from '../api/client.js';

interface AuthCtx {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, captchaToken: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>({
  user: null,
  loading: true,
  login: async () => {},
  register: async () => {},
  logout: async () => {},
  refreshUser: async () => {},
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
  const [user, setUser] = useState<User | null>(loadCachedUser);
  const [loading, setLoading] = useState(true);

  const persistUser = (u: User | null) => {
    setUser(u);
    if (u) localStorage.setItem(STORAGE_KEY, JSON.stringify(u));
    else localStorage.removeItem(STORAGE_KEY);
  };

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
    <Ctx.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
