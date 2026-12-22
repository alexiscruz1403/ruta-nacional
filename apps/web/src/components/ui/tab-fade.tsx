import { type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Short fade of a tab's content when `value` changes (docs/DESIGN.md §2.5). */
export function TabFade({
  value,
  className,
  children,
}: {
  value: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div key={value} className={cn('fade-in', className)}>
      {children}
    </div>
  );
}
