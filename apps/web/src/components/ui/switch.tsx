import { cn } from '@/lib/utils';

interface SwitchProps {
  checked: boolean;
  onCheckedChange(checked: boolean): void;
  label: string;
  disabled?: boolean;
  id?: string;
}

/** Binary, immediate state (docs/DESIGN.md §4.2). */
export function Switch({ checked, onCheckedChange, label, disabled, id }: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className="inline-flex items-center gap-3 disabled:cursor-not-allowed disabled:opacity-45"
    >
      <span
        aria-hidden
        className={cn(
          'relative h-6 w-11 rounded-full border transition-colors duration-[var(--dur-2)]',
          checked ? 'border-act bg-act' : 'border-rule-2 bg-paper-2',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 left-0.5 size-[18px] rounded-full bg-paper shadow-sm transition-transform duration-[var(--dur-2)] ease-route',
            checked && 'translate-x-5',
          )}
        />
      </span>
      <span className="text-[15px]">{label}</span>
    </button>
  );
}
