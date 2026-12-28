import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Formats numbers using clear Latin digits with distinct `,` thousands separator
 * and `.` decimal separator (e.g. `1,250.5`) so users never confuse `٬` and `٫`.
 */
export function formatNumber(amount: number, maxFractionDigits = 2): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFractionDigits,
  }).format(amount);
}

/**
 * Formats integer minor units (piastres) or decimal EGP amounts clearly in Arabic RTL.
 * Uses `,` for thousands and `.` for decimals (e.g. `1,250.50 ج.م`) to prevent misreading.
 */
export function formatCurrencyEgp(amount: number): string {
  return `${formatNumber(amount, 2)} ج.م`;
}
