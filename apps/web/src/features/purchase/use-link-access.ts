'use client';

import { useMutation } from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api-client';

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
  useEffect(() => {
    if (token) mutate(token);
  }, [token, mutate]);

  return {
    /** Still exchanging the link. */
    opening: Boolean(token) && !access.isError && !access.isSuccess,
    ready: !token || access.isSuccess,
    error: token && access.isError ? access.error : null,
    fromEmail,
  };
}
