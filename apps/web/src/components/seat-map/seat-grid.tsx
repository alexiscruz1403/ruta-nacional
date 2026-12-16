import { type ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface SeatGridProps {
  rows: number;
  cols: number;
  /** Cell size in px: 44 in the editor, 42 in the seat map (docs/DESIGN.md §5.2, §5.8). */
  cell?: number;
  /**
   * `vertical`: front at the top, rows run downwards (editor, phones).
   * `horizontal`: front on the left, rows run to the right (seat map on desktop).
   */
  orientation?: 'vertical' | 'horizontal';
  renderCell(row: number, col: number): ReactNode;
  className?: string;
}

/**
 * One deck drawn as the bus body with the front labeled. Rows run from the front backwards and
 * columns from left to right, both 1-based like `layout_seats`.
 */
export function SeatGrid({
  rows,
  cols,
  cell = 44,
  orientation = 'vertical',
  renderCell,
  className,
}: SeatGridProps) {
  const horizontal = orientation === 'horizontal';
  return (
    <div
      className={cn(
        'inline-flex items-center gap-3 border-2 border-rule-2 bg-paper-2',
        horizontal
          ? 'flex-row rounded-[28px_10px_10px_28px] py-4 pr-4 pl-2'
          : 'flex-col rounded-[28px_28px_10px_10px] px-4 pt-3 pb-4',
        className,
      )}
    >
      <span className={cn('label-caps', horizontal && '[writing-mode:vertical-rl] rotate-180')}>
        Frente
      </span>
      <div
        className="grid gap-1.5"
        style={{
          gridTemplateColumns: `repeat(${horizontal ? rows : cols}, ${cell}px)`,
          gridTemplateRows: `repeat(${horizontal ? cols : rows}, ${cell}px)`,
        }}
      >
        {Array.from({ length: rows }, (_, r) =>
          Array.from({ length: cols }, (_, c) => (
            <div
              key={`${r + 1}-${c + 1}`}
              className="grid"
              style={
                horizontal
                  ? { gridColumn: r + 1, gridRow: cols - c }
                  : { gridColumn: c + 1, gridRow: r + 1 }
              }
            >
              {renderCell(r + 1, c + 1)}
            </div>
          )),
        )}
      </div>
    </div>
  );
}
