import { type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { PageHeader } from './page-header';
import { Sheet } from './sheet';
import { TableSkeleton, WhileOnline } from './states';

/**
 * Placeholders with the shape of what is loading (docs/DESIGN.md §8). They take their space at
 * once and paint after 300 ms, in CSS, so they also work before the page is interactive.
 */
export function Skeleton({
  label = 'Cargando',
  className,
  children,
}: {
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <WhileOnline>
      <div aria-busy="true" className={cn('skeleton-delay', className)}>
        <p role="status" className="sr-only">
          {label}…
        </p>
        {children}
      </div>
    </WhileOnline>
  );
}

const Bar = ({ className }: { className: string }) => (
  <div aria-hidden className={cn('skeleton', className)} />
);

function HeaderBars() {
  return (
    <div className="mb-6">
      <Bar className="h-8 w-56 max-w-full" />
      <Bar className="mt-2.5 h-4 w-[420px] max-w-full" />
    </div>
  );
}

/** A backoffice list whose title is not known yet: header and table. */
export function PageSkeleton() {
  return (
    <Skeleton>
      <HeaderBars />
      <Sheet>
        <TableSkeleton />
      </Sheet>
    </Skeleton>
  );
}

/** Suspense fallback of a list page: its real title, so the header does not jump. */
export function ListFallback({ title, columns = 5 }: { title: string; columns?: number }) {
  return (
    <>
      <PageHeader title={title} />
      <Sheet>
        <TableSkeleton columns={columns} />
      </Sheet>
    </>
  );
}

/** Back link, header and the sheets of a detail page; `sheets` are their heights. */
export function DetailSkeleton({
  label,
  sheets = ['h-32', 'h-64'],
}: {
  label?: string;
  sheets?: string[];
}) {
  return (
    <Skeleton label={label}>
      <Bar className="mb-3 h-4 w-20" />
      <HeaderBars />
      <SheetBars sheets={sheets} />
    </Skeleton>
  );
}

function SheetBars({ sheets }: { sheets: string[] }) {
  return (
    <div className="flex flex-col gap-5">
      {sheets.map((height, i) => (
        <Sheet key={i} className="p-5">
          <Bar className="mb-4 h-6 w-40" />
          <Bar className={cn('w-full', height)} />
        </Sheet>
      ))}
    </div>
  );
}

/** The sheets of a page whose header is already there. */
export function SheetsSkeleton({ label, sheets }: { label?: string; sheets: string[] }) {
  return (
    <Skeleton label={label}>
      <SheetBars sheets={sheets} />
    </Skeleton>
  );
}

/** Label and control pairs; two columns from the md breakpoint unless `columns` is 1. */
export function FormSkeleton({
  label,
  fields = 4,
  columns = 2,
}: {
  label?: string;
  fields?: number;
  columns?: 1 | 2;
}) {
  return (
    <Skeleton label={label} className={cn('grid gap-5', columns === 2 && 'md:grid-cols-2')}>
      {Array.from({ length: fields }, (_, i) => (
        <div key={i}>
          <Bar className="mb-2 h-4 w-28" />
          <Bar className="h-11 w-full" />
        </div>
      ))}
    </Skeleton>
  );
}

/** Stacked cards (driver screens, trips of the box office); `cards` are their heights. */
export function CardsSkeleton({
  label,
  cards = ['h-24', 'h-24', 'h-24'],
  className,
}: {
  label?: string;
  cards?: string[];
  className?: string;
}) {
  return (
    <Skeleton label={label} className={cn('flex flex-col gap-3', className)}>
      {cards.map((height, i) => (
        <Bar key={i} className={cn('w-full rounded-lg', height)} />
      ))}
    </Skeleton>
  );
}

/** Row of figures and a table: dashboard and reports. */
export function FiguresSkeleton({ figures = 5 }: { figures?: number }) {
  return (
    <Skeleton className="flex flex-col gap-6">
      <Sheet className="flex flex-wrap gap-6 p-5">
        {Array.from({ length: figures }, (_, i) => (
          <div key={i} className="min-w-32 flex-1">
            <Bar className="h-3 w-24" />
            <Bar className="mt-3 h-8 w-28" />
            <Bar className="mt-2 h-3 w-20" />
          </div>
        ))}
      </Sheet>
      <Sheet>
        <TableSkeleton columns={5} rows={4} />
      </Sheet>
    </Skeleton>
  );
}
