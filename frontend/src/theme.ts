import { useState, useEffect } from 'react';

export const THEMES = ['standard', 'light', 'ultra-black', 'blue'] as const;
export type Theme = typeof THEMES[number];

const THEME_KEY = 'ml_theme';

function isTheme(v: string | null): v is Theme {
  return THEMES.includes(v as Theme);
}

export function getStoredTheme(): Theme {
  const saved = localStorage.getItem(THEME_KEY);
  return isTheme(saved) ? saved : 'standard';
}

export function applyTheme(theme: Theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(THEME_KEY, theme);
}

export function initTheme() {
  applyTheme(getStoredTheme());
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setThemeState] = useState<Theme>(getStoredTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const setTheme = (t: Theme) => {
    setThemeState(t);
    applyTheme(t);
  };

  return [theme, setTheme];
}
