import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/**
 * Compose Tailwind class lists with conditional logic, deduplicating
 * conflicts via `tailwind-merge`. Always place caller-passed `className`
 * LAST so it can override the component's defaults.
 *
 * @example
 *   <div className={cn('p-4 text-text-primary', isActive && 'bg-shade-primary', className)} />
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
