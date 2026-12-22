'use client';

import {
  AUDIT_ACTIONS,
  AUDIT_ENTITIES,
  type AuditAction,
  type AuditEntity,
  type AuditLogEntry,
} from '@boleteria/shared';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DataCard,
  DataTable,
  Paginator,
  type TableColumn,
  columnHelper,
} from '@/components/ui/data-table';
import { Input, Select } from '@/components/ui/field';
import { PageHeader } from '@/components/ui/page-header';
import { Sheet } from '@/components/ui/sheet';
import { SidePanel } from '@/components/ui/side-panel';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import { formatDateTime } from '@/lib/format';
import { useAuditLogs } from './audit-api';
import { AUDIT_ENTITY_LABELS, describeAudit } from './catalog';

const LIMIT = 25;

/** Short names of the actions for the filter. */
const ACTION_LABELS: Record<AuditAction, string> = {
  CREATED: 'Altas',
  UPDATED: 'Ediciones',
  ACTIVATED: 'Reactivaciones',
  DEACTIVATED: 'Bajas',
  DELETED: 'Borrados',
  STOPS_REPLACED: 'Paradas de recorridos',
  PATH_UPDATED: 'Trazado de recorridos',
  TRIPS_GENERATED: 'Generación de viajes',
  ASSIGNED: 'Asignaciones',
  CANCELLED: 'Cancelación de viajes',
  STARTED: 'Inicio de viajes',
  FINISHED: 'Fin de viajes',
  CASH_PAYMENT: 'Pagos en efectivo',
  CARD_PAYMENT: 'Pagos con tarjeta',
  PAID: 'Pagos online',
  TICKETS_CANCELLED: 'Cancelación de boletos',
  REFUNDED: 'Reintegros',
  RESOLVED: 'Incidencias resueltas',
};

const col = columnHelper<AuditLogEntry>();
const columns: TableColumn<AuditLogEntry>[] = col.columns([
  col.accessor('createdAt', {
    header: 'Fecha',
    cell: (c) => <span className="whitespace-nowrap tabular">{formatDateTime(c.getValue())}</span>,
  }),
  col.display({
    id: 'who',
    header: 'Quién',
    cell: ({ row: { original: e } }) => {
      const s = describeAudit(e);
      return (
        <div className="min-w-[130px]">
          <p className={s.role ? undefined : 'text-ink-2'}>{s.who}</p>
          {s.role ? <p className="text-[13px] text-ink-3">{s.role}</p> : null}
        </div>
      );
    },
  }),
  col.display({
    id: 'what',
    header: 'Qué hizo',
    cell: ({ row: { original: e } }) => (
      <span className="block min-w-[190px] font-semibold">{describeAudit(e).what}</span>
    ),
  }),
  col.display({
    id: 'about',
    header: 'Sobre',
    cell: ({ row: { original: e } }) => (
      <span className="block max-w-[260px] min-w-[160px]">{describeAudit(e).about}</span>
    ),
  }),
  col.display({
    id: 'detail',
    header: 'Detalle',
    cell: ({ row: { original: e } }) => (
      <span className="line-clamp-2 block max-w-[340px] min-w-[180px] text-[14px] text-ink-2">
        {describeAudit(e).details.join(' ') || '—'}
      </span>
    ),
  }),
]);

/**
 * `/admin/auditoria` (docs/DESIGN.md §6.2): read only, for admins. The API stores codes; every
 * cell is a sentence from the catalog.
 */
export function AuditPage() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [openId, setOpenId] = useState<string | null>(null);

  const entity = (search.get('sobre') ?? '') as AuditEntity | '';
  const action = (search.get('accion') ?? '') as AuditAction | '';
  const from = search.get('from') ?? '';
  const to = search.get('to') ?? '';
  const page = Number(search.get('pagina') ?? 1) || 1;

  const setParams = (changes: Record<string, string | null>, keepPage = false) => {
    const next = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    if (!keepPage) next.delete('pagina');
    router.replace(`${pathname}${next.size ? `?${next}` : ''}`, { scroll: false });
  };

  const query = useAuditLogs({
    entity: entity || undefined,
    action: action || undefined,
    from: from || undefined,
    to: to || undefined,
    page,
    limit: LIMIT,
  });
  const filtered = Boolean(entity || action || from || to);
  const selected = query.data?.data.find((e) => e.id === openId) ?? null;
  const sentence = selected ? describeAudit(selected) : null;

  return (
    <>
      <PageHeader
        refresh={[['audit-logs']]}
        title="Auditoría"
        description="Quién hizo cada cambio y cuándo. Los procesos automáticos también quedan registrados."
      />
      <Sheet>
        <div className="flex flex-wrap items-center gap-3 border-b border-rule p-4">
          <Select
            aria-label="Sobre"
            value={entity}
            onChange={(e) => setParams({ sobre: e.target.value })}
            className="w-auto"
          >
            <option value="">Sobre todo</option>
            {AUDIT_ENTITIES.map((e) => (
              <option key={e} value={e}>
                {AUDIT_ENTITY_LABELS[e]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Acción"
            value={action}
            onChange={(e) => setParams({ accion: e.target.value })}
            className="w-auto"
          >
            <option value="">Todas las acciones</option>
            {AUDIT_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {ACTION_LABELS[a]}
              </option>
            ))}
          </Select>
          <span className="inline-flex items-center gap-2">
            <Input
              type="date"
              aria-label="Desde"
              value={from}
              onChange={(e) => setParams({ from: e.target.value })}
              className="w-auto"
            />
            <span className="text-ink-3">a</span>
            <Input
              type="date"
              aria-label="Hasta"
              value={to}
              onChange={(e) => setParams({ to: e.target.value })}
              className="w-auto"
            />
          </span>
          {filtered ? (
            <Button
              variant="quiet"
              size="sm"
              onClick={() => router.replace(pathname, { scroll: false })}
            >
              Limpiar filtros
            </Button>
          ) : null}
        </div>

        {query.isPending ? (
          <TableSkeleton columns={5} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data.data.length === 0 ? (
          <EmptyState title={filtered ? 'Sin resultados' : 'Todavía no hay movimientos'}>
            {filtered
              ? 'No encontramos movimientos con esos filtros.'
              : 'Cuando alguien cambie la red, la flota, los viajes o las compras, aparece acá.'}
          </EmptyState>
        ) : (
          <>
            <DataTable<AuditLogEntry>
              caption="Movimientos de la auditoría"
              columns={columns}
              data={query.data.data}
              getRowId={(e) => e.id}
              onRowClick={(e) => setOpenId(e.id)}
              renderCard={(e) => {
                const s = describeAudit(e);
                return (
                  <DataCard
                    title={s.what}
                    subtitle={`${s.about}. ${s.who}`}
                    meta={formatDateTime(e.createdAt)}
                  />
                );
              }}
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

      <SidePanel
        open={selected !== null}
        onOpenChange={(next) => !next && setOpenId(null)}
        title={sentence?.what ?? 'Movimiento'}
        description={sentence?.about}
        footer={
          sentence?.href ? (
            <Button asChild variant="line">
              <Link href={sentence.href}>Abrir</Link>
            </Button>
          ) : null
        }
      >
        {selected && sentence ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3">
            <dt className="text-ink-3">Quién</dt>
            <dd>
              {sentence.who}
              {sentence.role ? `, ${sentence.role}` : ''}
            </dd>
            <dt className="text-ink-3">Cuándo</dt>
            <dd className="tabular">{formatDateTime(selected.createdAt)}</dd>
            <dt className="text-ink-3">Detalle</dt>
            <dd>
              {sentence.details.length ? (
                <ul className="flex flex-col gap-1">
                  {sentence.details.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              ) : (
                'Sin más datos.'
              )}
            </dd>
          </dl>
        ) : null}
      </SidePanel>
    </>
  );
}
