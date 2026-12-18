'use client';

import { type TooltipContentProps } from 'recharts';

/** Tooltip on paper with the popover shadow, values formatted by the chart. */
export function ChartTooltip({
  active,
  payload,
  label,
  format,
  title,
}: Partial<TooltipContentProps<number, string>> & {
  format(value: number): string;
  title?(label: string): string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-rule bg-paper px-3 py-2 text-[13px] shadow-pop">
      <p className="mb-1 font-semibold text-ink">{title ? title(String(label)) : label}</p>
      {payload.map((p) => (
        <p key={String(p.dataKey)} className="flex items-center gap-1.5 text-ink-2">
          <span aria-hidden className="size-2.5 rounded-[2px]" style={{ background: p.color }} />
          {p.name}:{' '}
          <span className="tabular font-semibold text-ink">{format(Number(p.value))}</span>
        </p>
      ))}
    </div>
  );
}
