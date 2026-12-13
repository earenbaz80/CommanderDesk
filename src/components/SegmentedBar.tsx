import React from 'react';

interface SegmentedBarProps {
  percent: number;
  segments?: number;
  label?: string;
  showPercent?: boolean;
  className?: string;
}

export const SegmentedBar: React.FC<SegmentedBarProps> = ({
  percent,
  segments = 28,
  label,
  showPercent = true,
  className = '',
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const filled = Math.round((clamped / 100) * segments);

  return (
    <div className={`w-full ${className}`}>
      {label && (
        <div className="flex items-center justify-between text-xs mb-1.5 text-[var(--crt-ink-dim)] font-terminal">
          <span>{label}</span>
          {showPercent && (
            <span className="tabular-nums font-semibold text-[var(--crt-highlight)]">{clamped}%</span>
          )}
        </div>
      )}
      <div className="flex items-center gap-3">
        <div
          className="flex-1 border border-[var(--crt-border)] bg-[var(--crt-bg)] p-1 flex items-center gap-[2px] h-7"
          role="progressbar"
          aria-valuenow={clamped}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          {Array.from({ length: segments }).map((_, idx) => {
            const isFilled = idx < filled;
            const ratio = idx / Math.max(1, segments - 1);
            const barColor = !isFilled
              ? 'bg-[var(--crt-ink)] opacity-10'
              : ratio > 0.78
              ? 'bg-[var(--crt-highlight)] opacity-100'
              : ratio > 0.5
              ? 'bg-[var(--crt-secondary)] opacity-100'
              : 'bg-[var(--crt-ink)] opacity-100';

            return (
              <span
                key={idx}
                className={`flex-1 h-full transition-opacity duration-150 ${barColor}`}
              />
            );
          })}
        </div>
        {!label && showPercent && (
          <span className="font-terminal tabular-nums text-sm font-semibold text-[var(--crt-highlight)] min-w-[3.2rem] text-right">
            {clamped}%
          </span>
        )}
      </div>
    </div>
  );
};
