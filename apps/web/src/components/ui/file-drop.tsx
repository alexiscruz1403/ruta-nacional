'use client';

import { ImageUp } from 'lucide-react';
import { type DragEvent, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

interface FileDropProps {
  accept: string[];
  maxMb: number;
  formats: string;
  onFile(file: File): void;
  disabled?: boolean;
  /** What is dropped, e.g. "el logo" or "la foto". */
  what?: string;
}

/** Drop zone: "Arrastrá … o hacé clic" with formats and size (docs/DESIGN.md §4.2). */
export function FileDrop({
  accept,
  maxMb,
  formats,
  onFile,
  disabled,
  what = 'el archivo',
}: FileDropProps) {
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!accept.includes(file.type)) return setError(`Formato no permitido. Usá ${formats}.`);
    if (file.size > maxMb * 1024 * 1024) return setError(`El archivo supera los ${maxMb} MB.`);
    setError(null);
    onFile(file);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!disabled) pick(e.dataTransfer.files[0]);
  };

  return (
    <div>
      <button
        type="button"
        disabled={disabled}
        aria-describedby={hintId}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cn(
          'flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed border-rule-2 bg-paper px-4 py-6 text-center transition-colors duration-[var(--dur-1)] hover:border-act disabled:cursor-not-allowed disabled:opacity-45',
          over && 'border-act bg-act-tint',
        )}
      >
        <ImageUp aria-hidden className="size-6 text-ink-3" />
        <span className="font-semibold">Arrastrá {what} o hacé clic para elegirlo</span>
        <span id={hintId} className="text-[13px] text-ink-3">
          {formats}, hasta {maxMb} MB
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept={accept.join(',')}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {error ? <p className="mt-2 text-[13px] text-bad">{error}</p> : null}
    </div>
  );
}
