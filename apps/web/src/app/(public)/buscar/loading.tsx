/** Shown while the server searches (skeleton of the date bar and the board). */
export default function Loading() {
  return (
    <>
      <div className="h-[140px] bg-shell" />
      <div
        aria-busy="true"
        aria-label="Buscando viajes"
        className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-4 py-8 sm:px-6"
      >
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
    </>
  );
}
