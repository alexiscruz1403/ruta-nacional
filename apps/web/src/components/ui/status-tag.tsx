import { type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

const TONES = {
  neutral: 'bg-paper-2 text-ink-2',
  act: 'bg-act-tint text-act',
  ok: 'bg-ok-t text-ok',
  warn: 'bg-warn-t text-warn',
  bad: 'bg-bad-t text-bad',
  info: 'bg-info-t text-info',
} as const;

export type Tone = keyof typeof TONES;

/** State label: icon + text, never color alone (docs/DESIGN.md §4.3, §7). */
export function StatusTag({
  tone,
  icon: Icon,
  children,
}: {
  tone: Tone;
  icon?: LucideIcon;
  children: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-sm px-2 text-[12.5px] font-bold whitespace-nowrap',
        TONES[tone],
      )}
    >
      {Icon ? <Icon aria-hidden className="size-[15px]" /> : null}
      {children}
    </span>
  );
}
