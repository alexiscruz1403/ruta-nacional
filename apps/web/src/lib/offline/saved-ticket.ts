'use client';

import { type PurchaseDetail } from '@boleteria/shared';
import { useEffect, useState } from 'react';
import { savePages } from './service-worker';
import { offlineStore } from './storage';

export interface SavedPurchase {
  purchase: PurchaseDetail;
  savedAt: string;
}

const tickets = () => offlineStore('tickets');
/** A saved ticket is kept until a day after its arrival. */
const KEEP_AFTER_ARRIVAL_MS = 24 * 60 * 60_000;

/**
 * The last copy of a purchase seen with signal, so its tickets open without it (docs/DESIGN.md
 * §5.6: "Funciona sin conexión"). Saves `live` each time it changes.
 */
export function useSavedPurchase(code: string, live: PurchaseDetail | undefined) {
  const [saved, setSaved] = useState<{ code: string; value: SavedPurchase | null } | null>(null);

  useEffect(() => {
    let alive = true;
    void tickets()
      .get<SavedPurchase>(code)
      .then((s) => {
        if (alive) setSaved({ code, value: s ?? null });
      });
    return () => {
      alive = false;
    };
  }, [code]);

  useEffect(() => {
    if (!live) return;
    const expired = +new Date(live.segmentArrivalAt) + KEEP_AFTER_ARRIVAL_MS < Date.now();
    if (expired) {
      void tickets().del(code);
      return;
    }
    void tickets().set(code, { purchase: live, savedAt: new Date().toISOString() });
    // Its tickets open without signal even if nobody opened them before.
    savePages(
      live.tickets
        .filter((t) => t.status === 'CONFIRMED')
        .map((t) => `/compra/${live.code}/boletos/${t.code}`),
    );
  }, [code, live]);

  const current = saved?.code === code ? saved : null;
  /** `checked` turns true once the device was looked up, found or not. */
  return { saved: current?.value ?? null, checked: current !== null };
}

/** Forgets the purchases of the account that signs out; those opened from an email stay. */
export async function clearSavedPurchases(): Promise<void> {
  for (const [code, saved] of await tickets().entries<SavedPurchase>()) {
    if (saved.purchase.ownedByAccount) await tickets().del(code);
  }
}
