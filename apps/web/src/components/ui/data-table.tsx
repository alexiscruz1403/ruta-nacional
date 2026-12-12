'use client';

import {
  type ColumnDef,
  type RowData,
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';

/** Server side tables: the API sorts and paginates, the table only renders (docs/DESIGN.md §4.4). */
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
}

export function DataTable<T extends RowData>({
  columns,
  data,
  caption,
  getRowId,
  onRowClick,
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

  return (
    <div className="overflow-x-auto">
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
      <span className="tabular">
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
          Anterior
        </Button>
        <span className="tabular">
          Página {page} de {pages}
        </span>
        <Button
          variant="line"
          size="sm"
          disabled={page >= pages}
          onClick={() => onPageChange(page + 1)}
        >
          Siguiente
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </div>
  );
}
