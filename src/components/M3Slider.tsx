import React from 'react';

interface M3SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  displayValue: string;
  onChange: (val: number) => void;
  accentFrom?: string;
  accentTo?: string;
  disabled?: boolean;
}

export const M3Slider: React.FC<M3SliderProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  displayValue,
  onChange,
  accentFrom = '#4C8DFF',
  accentTo = '#9D8BFF',
  disabled = false,
}) => {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));

  return (
    <div className={`space-y-2.5 ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-[13.5px] font-medium text-slate-700 dark:text-slate-200">
          {label}
        </span>
        <output className="font-mono text-[13px] font-medium tabular-nums text-slate-900 dark:text-white">
          {displayValue}
        </output>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="m3-slider"
        style={
          {
            '--slider-pct': `${pct}%`,
            '--slider-from': accentFrom,
            '--slider-to': accentTo,
          } as React.CSSProperties
        }
      />
    </div>
  );
};
