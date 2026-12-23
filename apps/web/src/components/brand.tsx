import { APP_NAME } from '@boleteria/shared';
import Link from 'next/link';
import { Logo } from './logo';

/** Route shield + name (docs/DESIGN.md §10). */
export function Brand({ href = '/', compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5 text-on-shell">
      <Logo className="size-9 shrink-0" />
      {/* Compact: only the shield on narrow screens, the name stays for screen readers. */}
      <span
        className={`font-display text-[22px] font-bold uppercase tracking-[0.02em] whitespace-nowrap${compact ? ' max-sm:sr-only' : ''}`}
      >
        {APP_NAME}
      </span>
    </Link>
  );
}
