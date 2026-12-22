import { CardsSkeleton } from '@/components/ui/skeletons';

/** Header bar and cards, the shape every driver screen shares. */
export function DriverSkeleton() {
  return (
    <>
      <div className="flex h-[var(--shell-h)] items-center bg-shell px-4">
        <div aria-hidden className="h-6 w-40 rounded-sm bg-on-shell/15" />
      </div>
      <CardsSkeleton cards={['h-48', 'h-[68px]', 'h-[68px]']} className="px-4 py-5" />
    </>
  );
}
