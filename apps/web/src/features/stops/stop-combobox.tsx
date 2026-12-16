'use client';

import { type Paginated, type Stop } from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { Building, MapPin } from 'lucide-react';
import { type KeyboardEvent, useEffect, useId, useState } from 'react';
import { Input } from '@/components/ui/field';
import { api, toQuery } from '@/lib/api-client';
import { cn } from '@/lib/utils';

/** What the input shows once a stop is chosen. */
export interface PickedStop {
  id: string;
  name: string;
  city: string;
}

interface StopComboboxProps {
  label: string;
  /** Stops that cannot be picked again (already in the route). */
  exclude?: ReadonlySet<string>;
  onPick(stop: Stop): void;
  /**
   * Chosen stop (trip finder): the input shows it and keeps it after picking. Without it the
   * input clears after each pick (route editor).
   */
  selected?: PickedStop | null;
  /** Visible label above the input instead of a screen reader only one. */
  showLabel?: boolean;
  placeholder?: string;
  invalid?: boolean;
  className?: string;
}

/**
 * Stop autocomplete (docs/DESIGN.md §4.2): ARIA combobox with arrows, Enter and Escape.
 * Each option shows a terminal or stop icon, name, city and province.
 */
export function StopCombobox({
  label,
  exclude,
  onPick,
  selected,
  showLabel = false,
  placeholder,
  invalid,
  className,
}: StopComboboxProps) {
  const id = useId();
  const listId = `${id}-list`;
  const shown = selected ? `${selected.name} (${selected.city})` : '';
  const [text, setText] = useState(shown);
  const [q, setQ] = useState('');
  // Follow the chosen stop when it changes from outside (swap button, back navigation).
  const [lastShown, setLastShown] = useState(shown);
  if (shown !== lastShown) {
    setLastShown(shown);
    setText(shown);
  }
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 200);
    return () => clearTimeout(t);
  }, [text]);

  const query = useQuery({
    queryKey: ['stops', 'combobox', q],
    queryFn: () =>
      api<Paginated<Stop>>(`/stops${toQuery({ q: q === shown ? '' : q, active: true, limit: 8 })}`),
    enabled: open,
    staleTime: 30_000,
  });
  const options = (query.data?.data ?? []).filter((s) => !exclude?.has(s.id));

  const pick = (stop: Stop) => {
    onPick(stop);
    setText(selected !== undefined ? `${stop.name} (${stop.city})` : '');
    setOpen(false);
    setActive(0);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, Math.max(options.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      if (open && options[active]) {
        e.preventDefault();
        pick(options[active]);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className={cn('relative w-full', className ?? 'max-w-md')}>
      <label
        htmlFor={id}
        className={showLabel ? 'mb-1.5 block text-[13px] font-semibold text-ink-2' : 'sr-only'}
      >
        {label}
      </label>
      <Input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? `${id}-${options[active].id}` : undefined}
        autoComplete="off"
        placeholder={placeholder ?? label}
        aria-invalid={invalid || undefined}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={(e) => {
          e.target.select();
          setOpen(true);
        }}
        onBlur={() =>
          setTimeout(() => {
            setOpen(false);
            // Typing without picking keeps the chosen stop.
            if (selected !== undefined) setText(shown);
          }, 120)
        }
        onKeyDown={onKeyDown}
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-rule bg-paper py-1 text-ink shadow-pop"
        >
          {query.isPending ? (
            <li className="px-3 py-2 text-[13px] text-ink-3">Buscando…</li>
          ) : options.length === 0 ? (
            <li className="px-3 py-2 text-[13px] text-ink-3">
              {q ? `No encontramos paradas con «${q}»` : 'No hay más paradas para agregar'}
            </li>
          ) : (
            options.map((s, i) => {
              const Icon = s.terminalId ? Building : MapPin;
              return (
                <li
                  key={s.id}
                  id={`${id}-${s.id}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(s)}
                  onMouseEnter={() => setActive(i)}
                  className={cn(
                    'flex cursor-pointer items-start gap-2 px-3 py-2',
                    i === active && 'bg-act-tint',
                  )}
                >
                  <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-3" />
                  <span>
                    <span className="block font-semibold">{s.name}</span>
                    <span className="block text-[13px] text-ink-3">
                      {s.city}, {s.province}
                    </span>
                  </span>
                </li>
              );
            })
          )}
        </ul>
      ) : null}
    </div>
  );
}
