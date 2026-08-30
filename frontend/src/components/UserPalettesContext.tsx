import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type UserPalette } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.js';

interface UserPalettesCtx {
  /** Empty until the first fetch resolves, or permanently for logged-out/unverified users. */
  palettes: UserPalette[];
  save: (name: string, colors: string[]) => Promise<UserPalette>;
  rename: (id: string, name: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

const UserPalettesContext = createContext<UserPalettesCtx>({
  palettes: [],
  save: () => Promise.reject(new Error('UserPalettesProvider missing')),
  rename: () => Promise.reject(new Error('UserPalettesProvider missing')),
  remove: () => Promise.reject(new Error('UserPalettesProvider missing')),
});

/**
 * Global, cross-component list of the user's saved custom palettes — lifted out so every
 * PaletteColorsBlock instance (layer palette, project colors, per-processor palette) shares one
 * fetch and stays in sync when a palette is saved/renamed/deleted from any of them.
 */
export function UserPalettesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const tracked = Boolean(user) && user?.emailVerified === true;
  const [palettes, setPalettes] = useState<UserPalette[]>([]);

  useEffect(() => {
    if (!tracked) {
      setPalettes([]);
      return;
    }
    let cancelled = false;
    api.userPalettes.list().then((items) => {
      if (!cancelled) setPalettes(items);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [tracked]);

  const save = useCallback(async (name: string, colors: string[]) => {
    const created = await api.userPalettes.create(name, colors);
    setPalettes((prev) => [created, ...prev]);
    return created;
  }, []);

  const rename = useCallback(async (id: string, name: string) => {
    const prevPalettes = palettes;
    setPalettes((prev) => prev.map((p) => (p.id === id ? { ...p, name } : p)));
    try {
      await api.userPalettes.rename(id, name);
    } catch (err) {
      setPalettes(prevPalettes);
      throw err;
    }
  }, [palettes]);

  const remove = useCallback(async (id: string) => {
    const prevPalettes = palettes;
    setPalettes((prev) => prev.filter((p) => p.id !== id));
    try {
      await api.userPalettes.remove(id);
    } catch (err) {
      setPalettes(prevPalettes);
      throw err;
    }
  }, [palettes]);

  return (
    <UserPalettesContext.Provider value={{ palettes, save, rename, remove }}>
      {children}
    </UserPalettesContext.Provider>
  );
}

export const useUserPalettes = () => useContext(UserPalettesContext);
