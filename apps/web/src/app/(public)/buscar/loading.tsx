import { ResultsSkeleton } from '@/features/search/results-skeleton';

/** Shown while the server searches, when arriving from another page. */
export default function Loading() {
  return (
    <>
      <div className="h-[140px] bg-shell" />
      <div className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-6">
        <ResultsSkeleton />
      </div>
    </>
  );
}
