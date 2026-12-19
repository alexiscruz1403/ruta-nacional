'use client';

import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';

export type ThemeChoice = 'system' | 'light' | 'dark';

const ORDER: ThemeChoice[] = ['system', 'light', 'dark'];

export const THEME_LABELS: Record<ThemeChoice, string> = {
  system: 'Sistema',
  light: 'Claro',
  dark: 'Oscuro',
};

const ICONS: Record<ThemeChoice, LucideIcon> = { system: Monitor, light: Sun, dark: Moon };

/** Next choice in the cycle Sistema → Claro → Oscuro. */
export function nextTheme(current: string | undefined): ThemeChoice {
  const index = ORDER.indexOf((current ?? 'system') as ThemeChoice);
  return ORDER[(index + 1) % ORDER.length]!;
}

const noop = () => () => {};

/**
 * Theme switch for the shells (docs/DESIGN.md §2.1). One button that cycles through the three
 * choices, so it fits the public bar, the admin rail and the driver header alike. The label says
 * the current theme and what a press does.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  // The stored theme is only known in the browser: render the neutral icon on the server.
  const mounted = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  const current: ThemeChoice = mounted && theme ? (theme as ThemeChoice) : 'system';
  const next = nextTheme(current);
  const Icon = ICONS[current];
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={`Tema: ${THEME_LABELS[current]}. Cambiar a ${THEME_LABELS[next]}`}
      title={`Tema: ${THEME_LABELS[current]}`}
      className={cn(
        'inline-flex h-11 min-w-11 items-center justify-center rounded-md px-2.5 font-semibold text-on-shell-2 hover:bg-on-shell/10 hover:text-on-shell',
        className,
      )}
    >
      <Icon aria-hidden className="size-[18px]" />
    </button>
  );
}
