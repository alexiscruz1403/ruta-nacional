'use client';

import { Slot } from '@radix-ui/react-slot';
import { type VariantProps, cva } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import { type ComponentProps } from 'react';
import { useOnline } from '@/lib/offline/online';
import { cn } from '@/lib/utils';

/** Button variants from docs/DESIGN.md §4.1. One primary (`act`) per view. */
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md border border-transparent font-semibold transition-[background-color,border-color,color,transform] duration-[var(--dur-2)] ease-route active:enabled:translate-y-px disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:size-[18px] [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        act: 'bg-act text-on-act hover:bg-act-hover',
        signal: 'bg-signal text-on-signal hover:brightness-106',
        line: 'border-rule-2 bg-paper hover:border-ink-3',
        quiet: 'text-ink-2 hover:bg-paper-2 hover:text-ink',
        danger: 'bg-bad text-on-bad hover:brightness-108',
        'danger-line': 'border-bad text-bad hover:bg-bad-t',
      },
      size: {
        sm: 'h-8 px-3 text-[13px]',
        md: 'h-10 px-4 text-[15px]',
        lg: 'h-12 px-5 text-base',
        xl: 'h-14 px-6 text-base',
        /** Main action of the driver app: full width, 60 px (docs/DESIGN.md §6.1). */
        xxl: 'h-[60px] w-full px-6 text-[17px] [&_svg]:size-6',
        icon: 'size-10 p-0',
      },
    },
    defaultVariants: { variant: 'act', size: 'md' },
  },
);

export interface ButtonProps extends ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Shows a spinner and disables the button so it is not sent twice. Pass the gerund as children. */
  loading?: boolean;
  /** Off without signal: what it does needs the API (the connection banner says why). */
  needsConnection?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  needsConnection = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const online = useOnline();
  const offline = needsConnection && !online;
  if (asChild) {
    return (
      <Slot className={cn(buttonVariants({ variant, size }), className)} {...props}>
        {children}
      </Slot>
    );
  }
  return (
    <button
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading || offline}
      aria-busy={loading || undefined}
      {...props}
      title={offline ? 'Necesitás conexión' : props.title}
    >
      {loading ? <LoaderCircle aria-hidden className="animate-spin !size-4" /> : null}
      {children}
    </button>
  );
}
