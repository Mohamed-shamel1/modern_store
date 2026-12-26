import { create } from 'zustand';

export type ToastVariant = 'success' | 'info' | 'warning' | 'danger';

export interface ToastImpactItem {
  area: string;
  detail: string;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
  /** Optional list explaining exactly where this action took effect (e.g., المخزون / الخزينة / حساب العميل). */
  impacts?: ToastImpactItem[];
}

interface ToastState {
  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

let toastSequence = 1;

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  pushToast: (toast) => {
    const id = `toast-${toastSequence++}`;
    const duration = toast.impacts && toast.impacts.length > 0 ? 7500 : 4500;
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }] }));
    setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
    }, duration);
  },
  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));
