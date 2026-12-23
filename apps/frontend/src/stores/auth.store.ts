import { create } from 'zustand';
import type { AuthenticatedUserDto } from '@modern-store/shared-types';

interface AuthState {
  token: string | null;
  user: AuthenticatedUserDto | null;
  isLockScreenOpen: boolean;
  setSession: (token: string, user: AuthenticatedUserDto) => void;
  updateUser: (user: AuthenticatedUserDto) => void;
  openLockScreen: () => void;
  closeLockScreen: () => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  user: null,
  isLockScreenOpen: false,
  setSession: (token, user) => set({ token, user, isLockScreenOpen: false }),
  updateUser: (user) => set({ user }),
  openLockScreen: () => set({ isLockScreenOpen: true }),
  closeLockScreen: () => set({ isLockScreenOpen: false }),
  clearSession: () => set({ token: null, user: null, isLockScreenOpen: false }),
}));
