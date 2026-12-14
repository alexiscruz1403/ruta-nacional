'use client';

import { CircleAlert, Eye, EyeOff } from 'lucide-react';
import { type ComponentProps, type ReactNode, useId, useState } from 'react';
import { cn } from '@/lib/utils';

const control =
  'h-[42px] w-full rounded-md border border-rule-2 bg-paper px-3 text-[15px] text-ink placeholder:text-ink-3 transition-colors duration-[var(--dur-1)] hover:border-ink-3 aria-[invalid=true]:border-bad disabled:cursor-not-allowed disabled:opacity-60';

interface FieldProps {
  label: string;
  error?: string;
  hint?: string;
  className?: string;
  /** Renders the control with the ids it needs for the label, hint and error. */
  children: (props: {
    id: string;
    'aria-invalid': boolean;
    'aria-describedby'?: string;
  }) => ReactNode;
}

/** Label on top, control, hint and error below (docs/DESIGN.md §4.2). */
export function Field({ label, error, hint, className, children }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-[13px] font-semibold text-ink-2">
        {label}
      </label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': describedBy })}
      {error ? (
        <p id={errorId} className="flex items-center gap-1.5 text-[13px] text-bad">
          <CircleAlert aria-hidden className="size-[15px] shrink-0" />
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className="text-[13px] text-ink-3">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(control, className)} {...props} />;
}

/** Password input with a button to show or hide what was typed. */
export function PasswordInput({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        type={visible ? 'text' : 'password'}
        className={cn(control, 'pr-11', className)}
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        aria-pressed={visible}
        disabled={props.disabled}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-ink-3 transition-colors duration-[var(--dur-1)] hover:text-ink disabled:cursor-not-allowed"
      >
        {visible ? (
          <EyeOff aria-hidden className="size-[18px]" />
        ) : (
          <Eye aria-hidden className="size-[18px]" />
        )}
      </button>
    </div>
  );
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(control, 'pr-8', className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(control, 'h-auto min-h-24 py-2', className)} {...props} />;
}

/** Input with a fixed addon on the right (`min`, `%`). */
export function InputAddon({
  addon,
  className,
  ...props
}: ComponentProps<'input'> & { addon: string }) {
  return (
    <div className="flex">
      <input className={cn(control, 'rounded-r-none', className)} {...props} />
      <span className="flex h-[42px] items-center rounded-r-md border border-l-0 border-rule-2 bg-paper-2 px-3 text-[13px] text-ink-2">
        {addon}
      </span>
    </div>
  );
}
