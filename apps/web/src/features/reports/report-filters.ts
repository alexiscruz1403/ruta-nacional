'use client';

import { REPORT_MAX_DAYS, type ReportRange, daysBetween, resolveRange } from '@boleteria/shared';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

export const REPORT_TABS = ['ocupacion', 'ventas', 'puntualidad'] as const;
export type ReportTab = (typeof REPORT_TABS)[number];

export interface ReportFilters extends ReportRange {
  tab: ReportTab;
  lineId: string;
  /** A message when the range can not be asked for; null when it is fine. */
  rangeError: string | null;
  setParams(changes: Record<string, string | null>, keepPage?: boolean): void;
  search: URLSearchParams;
}

/** Report filters live in the URL so the back button and shared links keep them. */
export function useReportFilters(): ReportFilters {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const tabParam = search.get('tab');
  const tab = REPORT_TABS.includes(tabParam as ReportTab) ? (tabParam as ReportTab) : 'ocupacion';
  const range = resolveRange({
    from: search.get('from') || undefined,
    to: search.get('to') || undefined,
  });
  const days = daysBetween(range.from, range.to);
  const rangeError =
    days < 0
      ? 'La fecha hasta es anterior a la desde.'
      : days + 1 > REPORT_MAX_DAYS
        ? `Elegí un rango de hasta ${REPORT_MAX_DAYS} días.`
        : null;

  const setParams = (changes: Record<string, string | null>, keepPage = false) => {
    const next = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    if (!keepPage) next.delete('pagina');
    router.replace(`${pathname}${next.size ? `?${next}` : ''}`, { scroll: false });
  };

  return {
    tab,
    ...range,
    lineId: search.get('linea') ?? '',
    rangeError,
    setParams,
    search: new URLSearchParams(search.toString()),
  };
}
