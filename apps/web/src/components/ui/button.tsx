import { Slot } from '@radix-ui/react-slot';
import { type VariantProps, cva } from 'class-variance-authority';
import { type ComponentProps } from 'react';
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
        icon: 'size-10 p-0',
      },
    },
    defaultVariants: { variant: 'act', size: 'md' },
  },
);

export interface ButtonProps extends ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
