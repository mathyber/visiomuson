import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { api, setAuthToken, type User } from '../api/client.js';

interface AuthCtx {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>({
  user: null,
  loading: true,
  login: async () => {},
  register: async () => {},
  logout: async () => {},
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
      role: parsed.role === 'admin' ? 'admin' : 'user',
      bannedUntil: parsed.bannedUntil ?? null,
      banPermanent: parsed.banPermanent ?? false,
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

  useEffect(() => {
    api.auth.refresh()
      .then(r => {
        setAuthToken(r.accessToken);
        return api.auth.me();
      })
      .then(r => persistUser(r.user))
      .catch(() => persistUser(null))
      .finally(() => setLoading(false));
  }, []);

  const login = async (email: string, password: string) => {
    const r = await api.auth.login(email, password);
    setAuthToken(r.accessToken);
    persistUser(r.user);
  };

  const register = async (email: string, password: string) => {
    const r = await api.auth.register(email, password);
    setAuthToken(r.accessToken);
    persistUser(r.user);
  };

  const logout = async () => {
    await api.auth.logout();
    setAuthToken(null);
    persistUser(null);
  };

  return (
    <Ctx.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
