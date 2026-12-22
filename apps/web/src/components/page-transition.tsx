'use client';

import { usePathname } from 'next/navigation';
import { type ReactNode, ViewTransition } from 'react';

/**
 * Fades the page in when the path changes; the shell around it stays still. Changes of filters
 * (search params), refreshes and content that streams in do not animate. The key makes React see
 * a page leaving and another one arriving inside a layout that persists.
 */
export function PageTransition({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  return (
    <ViewTransition key={pathname} enter="page-in" exit="page-out" default="none">
      <div className={className}>{children}</div>
    </ViewTransition>
  );
}
