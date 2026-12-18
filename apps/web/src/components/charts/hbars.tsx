'use client';

import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartTooltip } from './chart-tooltip';

export interface BarPoint {
  label: string;
  value: number;
}

/**
 * Horizontal bars of a single series (occupancy or delay by line), with the value at the end.
 * No grid, 2 px base line (docs/DESIGN.md §4.5).
 */
export function HBars({
  data,
  ariaLabel,
  name,
  format,
  max,
  color = 'var(--series-1)',
}: {
  data: BarPoint[];
  ariaLabel: string;
  /** Series name for the tooltip, like "Ocupación". */
  name: string;
  format(value: number): string;
  max?: number;
  color?: string;
}) {
  const height = Math.max(96, data.length * 44 + 16);
  return (
    <div role="img" aria-label={ariaLabel} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: 0 }}>
          <XAxis type="number" hide domain={[0, max ?? 'auto']} />
          <YAxis
            type="category"
            dataKey="label"
            width={72}
            tickLine={false}
            axisLine={{ stroke: 'var(--ink)', strokeWidth: 2 }}
            tick={{ fill: 'var(--ink)', fontSize: 13, fontWeight: 600 }}
          />
          <Tooltip
            cursor={{ fill: 'var(--act-tint)' }}
            content={<ChartTooltip format={format} />}
          />
          <Bar
            dataKey="value"
            name={name}
            fill={color}
            barSize={22}
            radius={[0, 3, 3, 0]}
            isAnimationActive={false}
            label={{
              position: 'right',
              fill: 'var(--ink-2)',
              fontSize: 13,
              fontWeight: 600,
              formatter: (v: unknown) => format(Number(v)),
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
