import { type ReactNode } from 'react';

/**
 * Title + one muted line + actions on the right, primary last (docs/DESIGN.md §3.3).
 * `badge` (a status tag) sits next to the title.
 */
export function PageHeader({
  title,
  description,
  badge,
  actions,
}: {
  title: string;
  description?: string;
  badge?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {badge ? (
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="h1">{title}</h1>
            {badge}
          </div>
        ) : (
          <h1 className="h1">{title}</h1>
        )}
        {description ? <p className="mt-1.5 max-w-[70ch] text-ink-3">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
