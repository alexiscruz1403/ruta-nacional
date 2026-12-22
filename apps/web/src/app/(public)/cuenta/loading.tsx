import { PageSkeleton } from '@/components/ui/skeletons';

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 py-6 sm:px-6">
      <PageSkeleton />
    </div>
  );
}
