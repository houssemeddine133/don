import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDzd(amount: number, locale: string = 'en'): string {
  const safeLocale = locale === 'ar' ? 'ar-DZ' : locale === 'fr' ? 'fr-DZ' : 'en-US';
  return `${new Intl.NumberFormat(safeLocale, {
    maximumFractionDigits: 0,
  }).format(Math.round(amount))} DZD`;
}
