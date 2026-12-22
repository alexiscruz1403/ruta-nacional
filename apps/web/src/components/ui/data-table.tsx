'use client';

import {
  type ColumnDef,
  type RowData,
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';

/**
 * Server side tables: the API sorts and paginates, the table only renders (docs/DESIGN.md §4.4).
 * Under the md breakpoint there are no tables: each row is a card that opens the same detail.
 */
export const tableFeatureSet = tableFeatures({});
export type TableColumn<T extends RowData> = ColumnDef<typeof tableFeatureSet, T, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export const columnHelper = <T extends RowData>() =>
  createColumnHelper<typeof tableFeatureSet, T>();

interface DataTableProps<T extends RowData> {
  columns: TableColumn<T>[];
  data: T[];
  caption: string;
  getRowId(row: T): string;
  /** Whole row clickable (opens the detail or the edit panel). */
  onRowClick?(row: T): void;
  /** Mobile card: the key data and the status only, the rest lives in the detail. */
  renderCard(row: T): ReactNode;
}

export function DataTable<T extends RowData>({
  columns,
  data,
  caption,
  getRowId,
  onRowClick,
  renderCard,
}: DataTableProps<T>) {
  const table = useTable({
    features: tableFeatureSet,
    columns,
    data,
    getRowId: (row) => getRowId(row),
  });

  const onKey = (event: KeyboardEvent, row: T) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onRowClick?.(row);
    }
  };

  const cardClass = 'block w-full min-h-11 px-4 py-3 text-left';

  return (
    <>
      <ul aria-label={caption} className="fade-in md:hidden">
        {data.map((row) => (
          <li key={getRowId(row)} className="border-t border-rule first:border-t-0">
            {onRowClick ? (
              <button
                type="button"
                onClick={() => onRowClick(row)}
                className={cn(
                  cardClass,
                  'cursor-pointer transition-colors duration-[var(--dur-1)] hover:bg-act-tint focus-visible:bg-act-tint',
                )}
              >
                {renderCard(row)}
              </button>
            ) : (
              <div className={cardClass}>{renderCard(row)}</div>
            )}
          </li>
        ))}
      </ul>
      <div className="fade-in hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-paper-2">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => (
                  <th
                    key={header.id}
                    scope="col"
                    className="label-caps px-4 py-2.5 whitespace-nowrap"
                  >
                    {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                tabIndex={onRowClick ? 0 : undefined}
                onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                onKeyDown={onRowClick ? (e) => onKey(e, row.original) : undefined}
                className={cn(
                  'border-t border-rule',
                  onRowClick && 'cursor-pointer hover:bg-act-tint focus-visible:bg-act-tint',
                )}
              >
                {row.getAllCells().map((cell) => (
                  <td key={cell.id} className="px-4 py-3 align-middle">
                    <table.FlexRender cell={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

interface PaginatorProps {
  page: number;
  limit: number;
  total: number;
  onPageChange(page: number): void;
}

export function Paginator({ page, limit, total, onPageChange }: PaginatorProps) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="flex items-center justify-between gap-4 border-t border-rule px-4 py-3 text-[13px] text-ink-2">
      <span className="tabular whitespace-nowrap">
        {total} {total === 1 ? 'registro' : 'registros'}
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="line"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft aria-hidden />
          {/* Icon only on narrow screens, the name stays for screen readers. */}
          <span className="max-sm:sr-only">Anterior</span>
        </Button>
        <span className="tabular whitespace-nowrap">
          Página {page} de {pages}
        </span>
        <Button
          variant="line"
          size="sm"
          disabled={page >= pages}
          onClick={() => onPageChange(page + 1)}
        >
          <span className="max-sm:sr-only">Siguiente</span>
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </div>
  );
}

interface DataCardProps {
  title: ReactNode;
  subtitle?: ReactNode;
  status?: ReactNode;
  meta?: ReactNode;
}

/** Standard mobile card body: title and subtitle on the left, status and one extra fact on the right. */
export function DataCard({ title, subtitle, status, meta }: DataCardProps) {
  return (
    <span className="flex items-start justify-between gap-3">
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-semibold text-ink">{title}</span>
        {subtitle ? <span className="truncate text-[13px] text-ink-3">{subtitle}</span> : null}
      </span>
      {status || meta ? (
        <span className="flex shrink-0 flex-col items-end gap-1 text-right">
          {status}
          {meta ? <span className="text-[13px] text-ink-2">{meta}</span> : null}
        </span>
      ) : null}
    </span>
  );
}
