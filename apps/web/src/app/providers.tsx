'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { type ReactNode, useState } from 'react';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/features/auth/auth-provider';
import { ApiRequestError, isNetworkError } from '@/lib/api-client';
import { connection } from '@/lib/offline/online';
import { SavedQueries } from '@/lib/offline/saved-queries';
import { UnsavedChangesProvider } from '@/features/unsaved/unsaved-changes';

const DAY = 24 * 60 * 60_000;

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    const browser = typeof window !== 'undefined';
    // Before any query runs: opened without signal they must wait, not fail.
    if (browser) connection();
    return new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: 30_000,
          // What was seen stays available without signal. Not on the server, where the timer
          // would hold each request's client in memory.
          gcTime: browser ? DAY : undefined,
          retry: (count, error) => {
            // Without signal the retry waits for the connection, and what is on screen stays.
            if (isNetworkError(error)) return count < 3;
            // Permission and validation errors do not get better by retrying.
            return (
              count < 1 &&
              !(error instanceof ApiRequestError && error.status >= 400 && error.status < 500)
            );
          },
        },
        // Fail at once without signal. The default waits and sends them by itself later: a sale
        // or a refund must never go out when nobody expects it.
        mutations: { networkMode: 'always' },
      },
    });
  });
  return (
    <ThemeProvider
      attribute="data-theme"
      defaultTheme="system"
      enableSystem
      storageKey="boleteria:theme"
      disableTransitionOnChange
    >
      <QueryClientProvider client={client}>
        <AuthProvider>
          <SavedQueries />
          <UnsavedChangesProvider>{children}</UnsavedChangesProvider>
        </AuthProvider>
        <Toaster
          position="bottom-right"
          duration={4500}
          closeButton
          toastOptions={{ className: 'toast' }}
        />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
