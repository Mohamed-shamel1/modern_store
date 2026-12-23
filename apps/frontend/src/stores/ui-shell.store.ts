import { create } from 'zustand';
import type { FixedUserRole } from '@modern-store/shared-types';

export type ThemeMode = 'dark' | 'light';

export type NavigationGroupKey =
  | 'dashboard'
  | 'pos'
  | 'products'
  | 'inventory'
  | 'purchases'
  | 'assembly'
  | 'maintenance'
  | 'parties'
  | 'treasury'
  | 'reports'
  | 'settings';

function getInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem('modern-store-theme');
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // ignore storage errors in sandboxed/test envs
  }
  return 'dark';
}

function applyThemeClass(theme: ThemeMode): void {
  try {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.add('light');
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
      root.classList.remove('light');
    }
    window.localStorage.setItem('modern-store-theme', theme);
  } catch {
    // ignore
  }
}

interface UiShellState {
  activeSection: NavigationGroupKey;
  activeTab: string;
  previewRole: FixedUserRole;
  sidebarCompact: boolean;
  theme: ThemeMode;
  setActiveSection: (section: NavigationGroupKey, defaultTab?: string) => void;
  setActiveTab: (tab: string) => void;
  setPreviewRole: (role: FixedUserRole) => void;
  toggleSidebarCompact: () => void;
  toggleTheme: () => void;
}

const initialTheme = typeof window !== 'undefined' ? getInitialTheme() : 'dark';
if (typeof window !== 'undefined') {
  applyThemeClass(initialTheme);
}

export const useUiShellStore = create<UiShellState>((set) => ({
  activeSection: 'dashboard',
  activeTab: 'design-system',
  previewRole: 'OWNER',
  sidebarCompact: false,
  theme: initialTheme,
  setActiveSection: (section, defaultTab) =>
    set({ activeSection: section, activeTab: defaultTab ?? '' }),
  setActiveTab: (tab) => set({ activeTab: tab }),
  setPreviewRole: (role) =>
    set((state) => ({
      previewRole: role,
      activeSection:
        role === 'STAFF' &&
        ['purchases', 'treasury', 'reports', 'settings'].includes(state.activeSection)
          ? 'dashboard'
          : state.activeSection,
    })),
  toggleSidebarCompact: () => set((state) => ({ sidebarCompact: !state.sidebarCompact })),
  toggleTheme: () =>
    set((state) => {
      const next: ThemeMode = state.theme === 'dark' ? 'light' : 'dark';
      applyThemeClass(next);
      return { theme: next };
    }),
}));
