'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  type ComponentProps,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useMemo,
  useTransition,
} from 'react';
import { ResultsSkeleton } from './results-skeleton';

interface SearchNavigationValue {
  /** A new search (other date, stops or passengers) is loading. */
  pending: boolean;
  navigate(href: string): void;
}

const SearchNavigationContext = createContext<SearchNavigationValue | null>(null);

/**
 * The results page only changes its search params, so the route's loading.tsx does not show
 * between searches. Navigating inside a transition gives a pending state the page can show.
 */
export function SearchNavigation({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const navigate = useCallback(
    (href: string) => {
      startTransition(() => router.push(href));
    },
    [router],
  );
  const value = useMemo(() => ({ pending, navigate }), [pending, navigate]);
  return (
    <SearchNavigationContext.Provider value={value}>{children}</SearchNavigationContext.Provider>
  );
}

export function useSearchNavigation(): SearchNavigationValue | null {
  return useContext(SearchNavigationContext);
}

/** The results, replaced by the skeleton while another search loads. */
export function PendingResults({ children }: { children: ReactNode }) {
  const nav = useSearchNavigation();
  return nav?.pending ? <ResultsSkeleton /> : children;
}

/** A link to another search: a plain click goes through the pending transition. */
export function SearchLink({
  href,
  onClick,
  ...props
}: ComponentProps<typeof Link> & { href: string }) {
  const nav = useSearchNavigation();
  return (
    <Link
      href={href}
      onClick={(e) => {
        onClick?.(e);
        // Keep new tab and other modified clicks as the browser does them.
        if (
          !nav ||
          e.defaultPrevented ||
          e.button !== 0 ||
          e.metaKey ||
          e.ctrlKey ||
          e.shiftKey ||
          e.altKey
        ) {
          return;
        }
        e.preventDefault();
        nav.navigate(href);
      }}
      {...props}
    />
  );
}
