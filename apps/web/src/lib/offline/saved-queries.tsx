'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useAuth } from '@/features/auth/auth-provider';
import { persistQueries } from './query-cache';

/** Keeps on the device what the signed in user sees, to open it without signal. */
export function SavedQueries() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const latest = useRef(user);
  useEffect(() => {
    latest.current = user;
  });
  // The session is renewed every few minutes with a new object: only who it is matters.
  const identity = user ? `${user.id}:${user.role}` : null;
  useEffect(() => {
    if (!identity || !latest.current) return;
    return persistQueries(queryClient, latest.current);
  }, [queryClient, identity]);
  return null;
}
