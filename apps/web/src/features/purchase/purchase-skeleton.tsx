import { CardsSkeleton } from '@/components/ui/skeletons';

/** Title, trip, tickets and payment placeholders of `/compra/[code]`. */
export function PurchaseSkeleton({ label = 'Cargando tu compra' }: { label?: string }) {
  return (
    <CardsSkeleton
      label={label}
      cards={['h-9 max-w-xs', 'h-5 max-w-sm', 'h-48', 'h-48']}
      className="mx-auto w-full max-w-[960px] gap-4 px-4 py-6 sm:px-6"
    />
  );
}
