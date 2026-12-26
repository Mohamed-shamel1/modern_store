import * as React from 'react';
import { Minus, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface NumberStepperProps {
  value: number;
  onChange: (nextValue: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  size?: 'sm' | 'md';
  id?: string;
  ariaLabel?: string;
  className?: string;
  allowDecimal?: boolean;
}

/**
 * Arabic RTL-friendly numeric stepper:
 *  - Plus (+) on the RIGHT (first button in RTL flex row)
 *  - Value input in the CENTER (native browser spinner arrows hidden)
 *  - Minus (-) on the LEFT (last button in RTL flex row)
 */
export function NumberStepper({
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  disabled = false,
  size = 'md',
  id,
  ariaLabel,
  className,
  allowDecimal = false,
}: NumberStepperProps): React.JSX.Element {
  const [rawText, setRawText] = React.useState<string>(() =>
    Number.isFinite(value) ? String(value) : String(min),
  );
  const [isFocused, setIsFocused] = React.useState(false);

  React.useEffect(() => {
    if (!isFocused) {
      setRawText(Number.isFinite(value) ? String(value) : String(min));
    }
  }, [value, min, isFocused]);

  const clamp = (raw: number): number => {
    let next = Number.isFinite(raw) ? raw : min;
    if (next < min) next = min;
    if (max !== undefined && next > max) next = max;
    return allowDecimal ? Math.round(next * 1000) / 1000 : Math.round(next);
  };

  const handleIncrease = () => {
    if (disabled) return;
    const next = clamp(value + step);
    setRawText(String(next));
    onChange(next);
  };

  const handleDecrease = () => {
    if (disabled) return;
    const next = clamp(value - step);
    setRawText(String(next));
    onChange(next);
  };

  const commitRaw = () => {
    setIsFocused(false);
    const trimmed = rawText.trim();
    if (!trimmed) {
      const next = clamp(min);
      setRawText(String(next));
      onChange(next);
      return;
    }
    const parsed = Number(trimmed);
    const next = Number.isFinite(parsed) ? clamp(parsed) : clamp(min);
    setRawText(String(next));
    onChange(next);
  };

  const btnSize = size === 'sm' ? 'h-9 w-9' : 'h-11 w-11';
  const inputHeight = size === 'sm' ? 'h-9 text-sm' : 'h-11 text-base';

  return (
    <div
      dir="rtl"
      className={cn(
        'inline-flex items-center overflow-hidden rounded-xl border-2 border-input bg-background focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30',
        disabled && 'opacity-50',
        className,
      )}
    >
      {/* + on RIGHT in RTL */}
      <button
        type="button"
        disabled={disabled || (max !== undefined && value >= max)}
        aria-label={ariaLabel ? `زيادة ${ariaLabel}` : 'زيادة'}
        onClick={handleIncrease}
        className={cn(
          'flex shrink-0 items-center justify-center border-l border-input bg-emerald-500/10 text-emerald-600 transition-colors hover:bg-emerald-500/20 active:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-40 dark:text-emerald-400',
          btnSize,
        )}
      >
        <Plus className="h-4 w-4 stroke-[2.5]" />
      </button>

      <input
        id={id}
        type="number"
        inputMode={allowDecimal ? 'decimal' : 'numeric'}
        value={isFocused ? rawText : Number.isFinite(value) ? String(value) : String(min)}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        aria-label={ariaLabel}
        onFocus={() => {
          setIsFocused(true);
          setRawText(Number.isFinite(value) ? String(value) : String(min));
        }}
        onBlur={commitRaw}
        onChange={(event) => {
          setRawText(event.target.value);
          const parsed = Number(event.target.value);
          if (event.target.value.trim() !== '' && Number.isFinite(parsed)) {
            onChange(clamp(parsed));
          }
        }}
        className={cn(
          'no-spinner w-full min-w-[3.5rem] bg-transparent px-2 text-center font-bold tabular-nums text-foreground focus:outline-none',
          inputHeight,
        )}
      />

      {/* - on LEFT in RTL */}
      <button
        type="button"
        disabled={disabled || value <= min}
        aria-label={ariaLabel ? `إنقاص ${ariaLabel}` : 'إنقاص'}
        onClick={handleDecrease}
        className={cn(
          'flex shrink-0 items-center justify-center border-r border-input bg-red-500/10 text-red-600 transition-colors hover:bg-red-500/20 active:bg-red-500/30 disabled:cursor-not-allowed disabled:opacity-40 dark:text-red-400',
          btnSize,
        )}
      >
        <Minus className="h-4 w-4 stroke-[2.5]" />
      </button>
    </div>
  );
}
