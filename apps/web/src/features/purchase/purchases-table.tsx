'use client';

import { type PurchaseListItem, SALE_CHANNEL_LABELS } from '@boleteria/shared';
import { DataCard, DataTable, type TableColumn, columnHelper } from '@/components/ui/data-table';
import { formatDateTime, formatMoney, plural } from '@/lib/format';
import { PurchaseStatusTag } from './status-tags';

const col = columnHelper<PurchaseListItem>();

const trip = col.display({
  id: 'trip',
  header: 'Viaje',
  cell: (c) => (
    <div className="min-w-[180px]">
      <p className="font-semibold">
        {c.row.original.origin.name} a {c.row.original.destination.name}
      </p>
      <p className="text-[13px] text-ink-3">
        {c.row.original.lineCode}, {formatDateTime(c.row.original.segmentDepartureAt)}
      </p>
    </div>
  ),
});
const code = col.accessor('code', {
  header: 'Compra',
  cell: (c) => <span className="whitespace-nowrap tabular">{c.getValue()}</span>,
});
const codeAndDate = col.accessor('code', {
  id: 'codeAndDate',
  header: 'Compra',
  cell: (c) => (
    <div className="whitespace-nowrap">
      <p className="font-semibold tabular">{c.getValue()}</p>
      <p className="text-[13px] text-ink-3">{formatDateTime(c.row.original.createdAt)}</p>
    </div>
  ),
});
const tickets = col.accessor('tickets', {
  header: 'Boletos',
  cell: (c) => <span className="tabular">{c.getValue()}</span>,
});
const total = col.accessor('total', {
  header: 'Total',
  cell: (c) => <span className="whitespace-nowrap tabular">{formatMoney(c.getValue())}</span>,
});
const status = col.accessor('status', {
  header: 'Estado',
  cell: (c) => <PurchaseStatusTag status={c.getValue()} />,
});
const buyer = col.display({
  id: 'buyer',
  header: 'Comprador',
  cell: (c) => (
    <div className="max-w-[220px] min-w-[140px]">
      <p className="truncate">{c.row.original.buyerName ?? 'Sin nombre'}</p>
      <p className="truncate text-[13px] text-ink-3">{c.row.original.buyerEmail ?? 'Sin email'}</p>
    </div>
  ),
});
const channel = col.display({
  id: 'channel',
  header: 'Canal',
  cell: (c) => (
    <div>
      <p>{SALE_CHANNEL_LABELS[c.row.original.channel]}</p>
      {c.row.original.branchName ? (
        <p className="text-[13px] text-ink-3">{c.row.original.branchName}</p>
      ) : null}
    </div>
  ),
});

const BUYER_COLUMNS: TableColumn<PurchaseListItem>[] = [trip, code, tickets, total, status];
const STAFF_COLUMNS: TableColumn<PurchaseListItem>[] = [
  codeAndDate,
  trip,
  buyer,
  channel,
  total,
  status,
];

/** Purchases list: a table from md, cards that open the detail below (docs/DESIGN.md §4.4). */
export function PurchasesTable({
  rows,
  staff = false,
  onOpen,
}: {
  rows: PurchaseListItem[];
  staff?: boolean;
  onOpen(row: PurchaseListItem): void;
}) {
  return (
    <DataTable
      caption="Compras"
      columns={staff ? STAFF_COLUMNS : BUYER_COLUMNS}
      data={rows}
      getRowId={(r) => r.code}
      onRowClick={onOpen}
      renderCard={(r) => (
        <DataCard
          title={`${r.origin.name} a ${r.destination.name}`}
          subtitle={`${r.lineCode}, ${formatDateTime(r.segmentDepartureAt)}${
            staff ? ` · ${r.code}` : ''
          }`}
          status={<PurchaseStatusTag status={r.status} />}
          meta={`${plural(r.tickets, 'boleto')}, ${formatMoney(r.total)}`}
        />
      )}
    />
  );
}
