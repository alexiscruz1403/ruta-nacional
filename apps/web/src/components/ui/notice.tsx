import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { type ReactNode, forwardRef } from 'react';
import { cn } from '@/lib/utils';

const TONES = {
  info: { icon: Info, className: 'border-info bg-info-t text-ink' },
  warn: { icon: TriangleAlert, className: 'border-warn bg-warn-t text-ink' },
  bad: { icon: CircleAlert, className: 'border-bad bg-bad-t text-ink' },
  ok: { icon: CircleCheck, className: 'border-ok bg-ok-t text-ink' },
} as const;

interface NoticeProps {
  tone: keyof typeof TONES;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** Inline notice: icon + bold title + one sentence (docs/DESIGN.md §4.3). Never floats. */
export const Notice = forwardRef<HTMLDivElement, NoticeProps>(function Notice(
  { tone, title, children, action, className },
  ref,
) {
  const { icon: Icon, className: toneClass } = TONES[tone];
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role={tone === 'bad' ? 'alert' : 'status'}
      className={cn('flex items-start gap-3 rounded-lg border-l-4 p-4', toneClass, className)}
    >
      <Icon aria-hidden className="mt-0.5 size-[18px] shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-bold">{title}</p>
        {children ? <div className="text-ink-2">{children}</div> : null}
      </div>
      {action}
    </div>
  );
});
