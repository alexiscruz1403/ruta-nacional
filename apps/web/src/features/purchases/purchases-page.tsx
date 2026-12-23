'use client';

import {
  PURCHASE_STATUSES,
  PURCHASE_STATUS_LABELS,
  type Paginated,
  type PurchaseListItem,
  SALE_CHANNELS,
  SALE_CHANNEL_LABELS,
} from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { LIVE_REFRESH_MS } from '@/lib/live';
import { keepPreviousOnline } from '@/lib/offline/keep-previous';
import { Banknote } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Paginator } from '@/components/ui/data-table';
import { Input, Select } from '@/components/ui/field';
import { PageHeader } from '@/components/ui/page-header';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import { useAuth } from '@/features/auth/auth-provider';
import { useBranchOptions } from '@/features/branches/use-branch-options';
import { PurchasesTable } from '@/features/purchase/purchases-table';
import { ExportButton } from '@/features/reports/export-button';
import { api, toQuery } from '@/lib/api-client';

const LIMIT = 20;

/** `/admin/compras` (docs/DESIGN.md §6.2): sellers only see their branch (the API filters). */
export function PurchasesPage() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const { user } = useAuth();
  const seller = user?.role === 'SELLER';
  const branches = useBranchOptions();

  const q = search.get('q') ?? '';
  const status = search.get('estado') ?? '';
  const channel = search.get('canal') ?? '';
  const branchId = search.get('sucursal') ?? '';
  const from = search.get('from') ?? '';
  const to = search.get('to') ?? '';
  const page = Number(search.get('pagina') ?? 1) || 1;
  const [text, setText] = useState(q);

  const setParams = (changes: Record<string, string | null>, keepPage = false) => {
    const next = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    if (!keepPage) next.delete('pagina');
    router.replace(`${pathname}${next.size ? `?${next}` : ''}`, { scroll: false });
  };

  // Search as you type, after a short pause.
  useEffect(() => {
    if (text.trim() === q) return;
    const t = setTimeout(() => setParams({ q: text.trim() }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const params = {
    q,
    status,
    channel,
    branchId: seller ? undefined : branchId,
    from,
    to,
    page,
    limit: LIMIT,
  };
  const query = useQuery({
    queryKey: ['purchases', 'list', params],
    queryFn: () => api<Paginated<PurchaseListItem>>(`/purchases${toQuery(params)}`),
    placeholderData: keepPreviousOnline,
    refetchInterval: LIVE_REFRESH_MS,
  });
  const filtered = Boolean(q || status || channel || branchId || from || to);
  const canSell = user?.role === 'ADMIN' || seller;

  return (
    <>
      <PageHeader
        refresh={[['purchases', 'list']]}
        title="Compras"
        description={
          seller
            ? 'Las ventas online y de ventanilla de tu sucursal.'
            : 'Las compras online y de ventanilla, con su pago y reintegros.'
        }
        actions={
          <>
            <ExportButton
              path={`/purchases/export.csv${toQuery({ ...params, page: undefined, limit: undefined })}`}
            />
            {canSell ? (
              <Button asChild>
                <Link href="/admin/ventanilla">
                  <Banknote aria-hidden />
                  Vender en ventanilla
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
      <Sheet>
        <div className="flex flex-wrap items-center gap-3 border-b border-rule p-4">
          <Input
            type="search"
            aria-label="Buscar por código, email o nombre"
            placeholder="Código, email o nombre"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full sm:w-[240px]"
          />
          <Select
            aria-label="Estado"
            value={status}
            onChange={(e) => setParams({ estado: e.target.value })}
            className="w-auto"
          >
            <option value="">Todos los estados</option>
            {PURCHASE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PURCHASE_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Canal"
            value={channel}
            onChange={(e) => setParams({ canal: e.target.value })}
            className="w-auto"
          >
            <option value="">Todos los canales</option>
            {SALE_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {SALE_CHANNEL_LABELS[c]}
              </option>
            ))}
          </Select>
          {seller ? null : (
            <Select
              aria-label="Sucursal"
              value={branchId}
              onChange={(e) => setParams({ sucursal: e.target.value })}
              className="w-auto"
            >
              <option value="">Todas las sucursales</option>
              {branches.data?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          )}
          <span className="inline-flex items-center gap-2">
            <Input
              type="date"
              aria-label="Compradas desde"
              value={from}
              onChange={(e) => setParams({ from: e.target.value })}
              className="w-auto"
            />
            <span className="text-ink-3">a</span>
            <Input
              type="date"
              aria-label="Compradas hasta"
              value={to}
              onChange={(e) => setParams({ to: e.target.value })}
              className="w-auto"
            />
          </span>
          {filtered ? (
            <Button
              variant="quiet"
              size="sm"
              onClick={() => {
                setText('');
                router.replace(pathname, { scroll: false });
              }}
            >
              Limpiar filtros
            </Button>
          ) : null}
        </div>

        {query.isPending ? (
          <TableSkeleton columns={6} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data.data.length === 0 ? (
          <EmptyState
            title={filtered ? 'Sin resultados' : 'Todavía no hay compras'}
            action={
              !filtered && canSell ? (
                <Button variant="line" asChild>
                  <Link href="/admin/ventanilla">Vender en ventanilla</Link>
                </Button>
              ) : undefined
            }
          >
            {filtered
              ? 'No encontramos compras con esos filtros.'
              : 'Las compras online y las ventas de ventanilla aparecen acá.'}
          </EmptyState>
        ) : (
          <>
            <PurchasesTable
              staff
              rows={query.data.data}
              onOpen={(r) => router.push(`/admin/compras/${r.code}`)}
            />
            <Paginator
              page={page}
              limit={LIMIT}
              total={query.data.meta.total}
              onPageChange={(p) => setParams({ pagina: String(p) }, true)}
            />
          </>
        )}
      </Sheet>
    </>
  );
}
