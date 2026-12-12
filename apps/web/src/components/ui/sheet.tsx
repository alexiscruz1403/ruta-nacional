import { type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Flat surface with a border, no shadow (docs/DESIGN.md §4.3). */
export function Sheet({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-lg border border-rule bg-paper', className)}>
      {children}
    </section>
  );
}
