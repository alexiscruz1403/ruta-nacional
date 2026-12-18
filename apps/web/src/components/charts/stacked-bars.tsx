'use client';

import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartLegend } from './legend';
import { ChartTooltip } from './chart-tooltip';

export interface ChannelPoint {
  label: string;
  online: number;
  boxOffice: number;
}

const SERIES = [
  { key: 'online', label: 'Online', color: 'var(--series-1)' },
  { key: 'boxOffice', label: 'Ventanilla', color: 'var(--series-2)' },
] as const;

/**
 * Sales stacked by channel: online in the first series, box office in the second
 * (docs/DESIGN.md §4.5). `ariaLabel` carries the values for screen readers.
 */
export function ChannelBars({
  data,
  ariaLabel,
  format,
  formatAxis,
  tooltipTitle,
  height = 240,
}: {
  data: ChannelPoint[];
  ariaLabel: string;
  format(value: number): string;
  formatAxis(value: number): string;
  tooltipTitle?(label: string): string;
  height?: number;
}) {
  return (
    <figure className="flex flex-col gap-2">
      <ChartLegend items={SERIES.map((s) => ({ label: s.label, color: s.color }))} />
      <div role="img" aria-label={ariaLabel} style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={{ stroke: 'var(--ink)', strokeWidth: 2 }}
              tick={{ fill: 'var(--ink-3)', fontSize: 12 }}
              interval="preserveStartEnd"
              minTickGap={8}
            />
            <YAxis
              width={56}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--ink-3)', fontSize: 12 }}
              tickFormatter={formatAxis}
            />
            <Tooltip
              cursor={{ fill: 'var(--act-tint)' }}
              content={<ChartTooltip format={format} title={tooltipTitle} />}
            />
            {SERIES.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId="channel"
                fill={s.color}
                maxBarSize={36}
                radius={i === SERIES.length - 1 ? [3, 3, 0, 0] : 0}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
