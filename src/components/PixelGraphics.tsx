import React from 'react';

export const PixelHourglass: React.FC<{ className?: string; animated?: boolean }> = ({
  className = 'w-12 h-14',
  animated = false,
}) => (
  <svg
    viewBox="0 0 24 28"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`${className} ${animated ? 'animate-pulse' : ''}`}
    aria-hidden="true"
  >
    <rect x="3" y="2" width="18" height="2" fill="currentColor" />
    <rect x="3" y="24" width="18" height="2" fill="currentColor" />
    <rect x="5" y="4" width="2" height="5" fill="currentColor" />
    <rect x="17" y="4" width="2" height="5" fill="currentColor" />
    <rect x="7" y="9" width="2" height="2" fill="currentColor" />
    <rect x="15" y="9" width="2" height="2" fill="currentColor" />
    <rect x="9" y="11" width="2" height="2" fill="currentColor" />
    <rect x="13" y="11" width="2" height="2" fill="currentColor" />
    <rect x="11" y="13" width="2" height="2" fill="currentColor" />
    <rect x="9" y="15" width="2" height="2" fill="currentColor" />
    <rect x="13" y="15" width="2" height="2" fill="currentColor" />
    <rect x="7" y="17" width="2" height="2" fill="currentColor" />
    <rect x="15" y="17" width="2" height="2" fill="currentColor" />
    <rect x="5" y="19" width="2" height="5" fill="currentColor" />
    <rect x="17" y="19" width="2" height="5" fill="currentColor" />
    {/* Sand */}
    <rect x="9" y="7" width="6" height="2" fill="currentColor" opacity="0.7" />
    <rect x="11" y="16" width="2" height="4" fill="currentColor" opacity="0.85" />
    <rect x="8" y="21" width="8" height="2" fill="currentColor" />
  </svg>
);

export const PixelWindowControls: React.FC<{
  onMinimize?: () => void;
  onMaximize?: () => void;
  onClose?: () => void;
}> = ({ onMinimize, onMaximize, onClose }) => (
  <div className="flex items-center gap-1.5">
    <button
      type="button"
      onClick={onMinimize}
      title="Minimizar panel"
      aria-label="Minimizar"
      className="w-5 h-5 border border-[var(--crt-border)] flex items-end justify-center pb-1 hover:bg-[var(--crt-accent)] hover:text-[var(--crt-accent-fg)] transition-colors cursor-pointer"
    >
      <span className="block w-2.5 h-[2px] bg-current" />
    </button>
    <button
      type="button"
      onClick={onMaximize}
      title="Alternar pantalla completa"
      aria-label="Maximizar"
      className="w-5 h-5 border border-[var(--crt-border)] flex items-center justify-center hover:bg-[var(--crt-accent)] hover:text-[var(--crt-accent-fg)] transition-colors cursor-pointer"
    >
      <span className="block w-2.5 h-2.5 border border-current" />
    </button>
    <button
      type="button"
      onClick={onClose}
      title="Cerrar"
      aria-label="Cerrar"
      className="w-5 h-5 border border-[var(--crt-border)] flex items-center justify-center text-[11px] font-bold leading-none hover:bg-[var(--crt-danger)] hover:text-white hover:border-[var(--crt-danger)] transition-colors cursor-pointer"
    >
      ×
    </button>
  </div>
);

export const PixelMonitorIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
    <rect x="2" y="3" width="16" height="11" stroke="currentColor" strokeWidth="2" />
    <rect x="8" y="14" width="4" height="2" fill="currentColor" />
    <rect x="6" y="16" width="8" height="2" fill="currentColor" />
    <rect x="5" y="6" width="4" height="2" fill="currentColor" />
  </svg>
);

export const PixelLockIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <rect x="5" y="2" width="6" height="5" stroke="currentColor" strokeWidth="1.5" />
    <rect x="3" y="7" width="10" height="7" fill="currentColor" />
    <rect x="7" y="9" width="2" height="3" fill="var(--crt-bg)" />
  </svg>
);
