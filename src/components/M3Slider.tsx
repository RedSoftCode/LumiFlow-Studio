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

      {/* Cross-platform M3 Expressive slider (identical on WebKitGTK, WebView2, Safari & Chrome) */}
      <div className="group relative h-7 flex items-center select-none">
        <div className="relative w-full h-3.5 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
          <div
            className="h-full rounded-full transition-[width] duration-75"
            style={{
              width: `${pct}%`,
              background: `linear-gradient(90deg, ${accentFrom}, ${accentTo})`,
            }}
          />
        </div>

        {/* Expressive vertical pill handle */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[7px] h-[24px] rounded-full bg-slate-900 dark:bg-white ring-2 ring-white/90 dark:ring-[#121625] shadow-[0_3px_10px_rgba(0,0,0,0.35)] transition-transform duration-150 group-hover:scale-y-110"
          style={{ left: `calc(${pct}% * 0.96 + 2%)` }}
        />

        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-label={label}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer m-0"
        />
      </div>
    </div>
  );
};
