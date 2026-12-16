import { type ReactNode } from 'react';

/**
 * Two columns from 1041 px (content and the 380 px summary, docs/DESIGN.md §3.1). The hold
 * clock tops the summary column; when the columns stack it sticks under the shell bar, above
 * the content, so the time left is always in sight.
 */
export function CheckoutGrid({
  clock,
  aside,
  children,
}: {
  clock?: ReactNode;
  aside: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-6 min-[1041px]:grid-cols-[minmax(0,1fr)_380px] min-[1041px]:grid-rows-[auto_1fr] min-[1041px]:items-start">
      {clock ? (
        <div className="sticky top-[var(--shell-h)] z-30 -mt-2 bg-ground pt-2 min-[1041px]:top-[calc(var(--shell-h)+24px)] min-[1041px]:mt-0 min-[1041px]:bg-transparent min-[1041px]:pt-0 min-[1041px]:col-start-2 min-[1041px]:row-start-1">
          {clock}
        </div>
      ) : null}
      <div className="flex min-w-0 flex-col gap-6 min-[1041px]:col-start-1 min-[1041px]:row-span-2 min-[1041px]:row-start-1">
        {children}
      </div>
      <div
        className={
          clock
            ? 'min-[1041px]:sticky min-[1041px]:top-[calc(var(--shell-h)+24px+84px)] min-[1041px]:col-start-2 min-[1041px]:row-start-2'
            : 'min-[1041px]:sticky min-[1041px]:top-[calc(var(--shell-h)+24px)] min-[1041px]:col-start-2 min-[1041px]:row-start-1 min-[1041px]:row-span-2'
        }
      >
        {aside}
      </div>
    </div>
  );
}
