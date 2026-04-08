import { useCallback, useState } from 'react';

export function usePersistentSidebarState(storageKey: string, defaultOpen = true) {
  const [isOpen, setIsOpen] = useState<boolean>(() => {
    const stored = localStorage.getItem(storageKey);
    if (stored === null) return defaultOpen;
    return stored !== 'false';
  });

  const toggle = useCallback(() => {
    setIsOpen((prev) => {
      const next = !prev;
      localStorage.setItem(storageKey, String(next));
      return next;
    });
  }, [storageKey]);

  return { isOpen, toggle };
}
