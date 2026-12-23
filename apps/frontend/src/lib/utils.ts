import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Formats integer minor units (piastres) or decimal EGP amounts clearly in Arabic RTL.
 */
export function formatCurrencyEgp(amount: number): string {
  return `${new Intl.NumberFormat('ar-EG', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount)} ج.م`;
}
