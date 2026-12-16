/** Title, date bar and board placeholders while the trips load. */
export function ResultsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Buscando viajes" className="flex flex-col gap-6">
      <p role="status" className="sr-only">
        Buscando viajes…
      </p>
      <div className="skeleton h-9 w-2/3 max-w-md" />
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="skeleton h-14" />
        ))}
      </div>
      <div className="flex flex-col gap-3">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skeleton h-24" />
        ))}
      </div>
    </div>
  );
}
