/** Steps, content and side summary placeholders while a purchase step opens. */
export function CheckoutSkeleton({ label }: { label: string }) {
  return (
    <div
      aria-busy="true"
      aria-label={label}
      className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-4 py-6 sm:px-6"
    >
      <p role="status" className="sr-only">
        {label}…
      </p>
      <div className="skeleton h-7 w-80 max-w-full" />
      <div className="grid gap-6 min-[1041px]:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-4">
          <div className="skeleton h-9 w-2/3 max-w-md" />
          <div className="skeleton h-24" />
          <div className="skeleton h-72" />
        </div>
        <div className="skeleton h-64" />
      </div>
    </div>
  );
}
