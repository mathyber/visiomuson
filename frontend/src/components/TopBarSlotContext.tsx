import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';

interface TopBarSlotCtx {
  slot: ReactNode;
  setSlot: (node: ReactNode) => void;
  openAuthModal: (tab?: 'login' | 'register', onSuccess?: () => void) => void;
}

const TopBarSlotContext = createContext<TopBarSlotCtx>({
  slot: null,
  setSlot: () => {},
  openAuthModal: () => {},
});

export function TopBarSlotProvider({
  children,
  openAuthModal,
}: {
  children: ReactNode;
  openAuthModal: (tab?: 'login' | 'register', onSuccess?: () => void) => void;
}) {
  const [slot, setSlot] = useState<ReactNode>(null);
  return (
    <TopBarSlotContext.Provider value={{ slot, setSlot, openAuthModal }}>
      {children}
    </TopBarSlotContext.Provider>
  );
}

/** Render inside a page to inject content into the shared TopBar. */
export function TopBarSlot({ children }: { children: ReactNode }) {
  const { setSlot } = useTopBarSlot();
  useLayoutEffect(() => {
    setSlot(children);
    return () => setSlot(null);
  });
  return null;
}

export const useTopBarSlot = () => useContext(TopBarSlotContext);
