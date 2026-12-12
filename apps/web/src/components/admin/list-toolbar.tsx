'use client';

import { Search } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Input } from '@/components/ui/field';

/** Search with icon + filters (docs/DESIGN.md §3.3). Debounced so typing does not flood the API. */
export function ListToolbar({
  search,
  onSearch,
  placeholder,
  children,
}: {
  search: string;
  onSearch(value: string): void;
  placeholder: string;
  children?: ReactNode;
}) {
  const [value, setValue] = useState(search);
  useEffect(() => {
    const t = setTimeout(() => {
      if (value !== search) onSearch(value);
    }, 300);
    return () => clearTimeout(t);
  }, [value, search, onSearch]);

  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-rule p-4">
      <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-ink-3"
        />
        <Input
          type="search"
          aria-label={placeholder}
          placeholder={placeholder}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="pl-10"
        />
      </div>
      {children}
    </div>
  );
}
