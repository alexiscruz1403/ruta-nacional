import { type ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface SeatGridProps {
  rows: number;
  cols: number;
  /** Cell size in px: 44 in the editor, 42 in the seat map (docs/DESIGN.md §5.2, §5.8). */
  cell?: number;
  renderCell(row: number, col: number): ReactNode;
  className?: string;
}

/**
 * One deck drawn as the bus body, front at the top. Rows run from the front backwards and
 * columns from left to right, both 1-based like `layout_seats`.
 */
export function SeatGrid({ rows, cols, cell = 44, renderCell, className }: SeatGridProps) {
  return (
    <div
      className={cn(
        'inline-flex flex-col items-center gap-3 rounded-[28px_28px_10px_10px] border-2 border-rule-2 bg-paper-2 px-4 pt-3 pb-4',
        className,
      )}
    >
      <span className="label-caps">Frente</span>
      <div
        className="grid gap-1.5"
        style={{
          gridTemplateColumns: `repeat(${cols}, ${cell}px)`,
          gridAutoRows: `${cell}px`,
        }}
      >
        {Array.from({ length: rows }, (_, r) =>
          Array.from({ length: cols }, (_, c) => (
            <div key={`${r + 1}-${c + 1}`} className="grid">
              {renderCell(r + 1, c + 1)}
            </div>
          )),
        )}
      </div>
    </div>
  );
}
