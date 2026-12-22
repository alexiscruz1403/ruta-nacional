'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { type ReactNode, useState } from 'react';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/features/auth/auth-provider';
import { ApiRequestError } from '@/lib/api-client';
import { UnsavedChangesProvider } from '@/features/unsaved/unsaved-changes';

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            // Permission and validation errors do not get better by retrying.
            retry: (count, error) =>
              count < 1 &&
              !(error instanceof ApiRequestError && error.status >= 400 && error.status < 500),
          },
        },
      }),
  );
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
