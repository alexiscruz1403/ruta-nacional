'use client';

import { type KeyboardEvent, type ReactNode, useLayoutEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: SegmentedOption<T>[];
  onChange(value: T): void;
  className?: string;
}

/**
 * Segmented control (paint tool, deck, direction). A radio group: one tab stop,
 * arrows move and select (WAI-ARIA radio pattern).
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: SegmentedProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const checkedIndex = options.findIndex((o) => o.value === value);
  const previous = useRef<{ left: number; top: number; width: number; height: number }>(null);

  // The selected background slides from where it was (docs/DESIGN.md §2.5).
  useLayoutEffect(() => {
    const button = refs.current[checkedIndex];
    if (!button) return;
    const { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height } = button;
    const from = previous.current;
    previous.current = { left, top, width, height };
    const pill = button.querySelector<HTMLElement>('[data-pill]');
    if (!from || !width || !pill || (from.left === left && from.top === top)) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const slide = pill.animate(
      [
        {
          transform: `translate(${from.left - left}px, ${from.top - top}px) scale(${from.width / width}, ${from.height / height})`,
        },
        { transform: 'none' },
      ],
      { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
    return () => slide.cancel();
  }, [checkedIndex]);

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const next = (index + step + options.length) % options.length;
    onChange(options[next]!.value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        'relative isolate inline-flex w-fit max-w-full flex-wrap rounded-md border border-rule-2 bg-paper p-0.5',
        className,
      )}
    >
      {options.map((o, i) => {
        const checked = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              'relative inline-flex h-8 items-center rounded-sm px-3 text-[13px] font-semibold whitespace-nowrap transition-colors duration-[var(--dur-1)]',
              checked ? 'text-on-act' : 'text-ink-2 hover:bg-paper-2 hover:text-ink',
            )}
          >
            {checked ? (
              <span
                data-pill
                aria-hidden
                className="absolute inset-0 origin-top-left rounded-sm bg-act"
              />
            ) : null}
            <span className="relative z-10 inline-flex items-center gap-1.5">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
