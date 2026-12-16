import Link from 'next/link';

/** Route shield "RN" + name (docs/DESIGN.md §3.2). */
export function Brand({ href = '/', compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5 text-on-shell">
      <span
        aria-hidden
        className="grid size-8 place-items-center rounded-[6px_6px_12px_12px] border-2 border-on-shell font-display text-[15px] font-bold leading-none"
      >
        RN
      </span>
      {/* Compact: only the shield on narrow screens, the name stays for screen readers. */}
      <span
        className={`font-display text-[22px] font-bold uppercase tracking-[0.02em]${compact ? ' max-sm:sr-only' : ''}`}
      >
        Boletería
      </span>
    </Link>
  );
}
