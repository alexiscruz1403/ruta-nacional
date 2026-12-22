'use client';

import { useMutation } from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, isNetworkError } from '@/lib/api-client';
import { useOnline } from '@/lib/offline/online';

/**
 * Signed link of the email (`?t=`): exchanged for the purchase cookie, then removed from the
 * URL (the other query parameters stay). `ready` turns true once the purchase can be fetched.
 */
export function useLinkAccess(code: string) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const token = params.get('t');
  const [fromEmail, setFromEmail] = useState(Boolean(token));

  const access = useMutation({
    mutationFn: (t: string) =>
      api<void>(`/purchases/${encodeURIComponent(code)}/access`, { method: 'POST', json: { t } }),
    onSuccess: () => {
      setFromEmail(true);
      const rest = new URLSearchParams(params.toString());
      rest.delete('t');
      router.replace(rest.size ? `${pathname}?${rest}` : pathname);
    },
  });
  const { mutate } = access;
  const online = useOnline();
  useEffect(() => {
    // Without signal the link says nothing yet: exchanged when the connection is back.
    if (token && online) mutate(token);
  }, [token, mutate, online]);

  return {
    /** Still exchanging the link. */
    ready: !token || access.isSuccess,
    error: token && access.isError && !isNetworkError(access.error) ? access.error : null,
    fromEmail,
  };
}
