import React from 'react';

export interface SkeletonBlockProps {
  className?: string;
  width?: string | number;
  height?: string | number;
  rounded?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';
  tone?: 'surface' | 'accent' | 'cream' | 'cobalt';
}

const ROUNDED_CLASSES: Record<NonNullable<SkeletonBlockProps['rounded']>, string> = {
  sm: 'rounded-sm',
  md: 'rounded-md',
  lg: 'rounded-lg',
  xl: 'rounded-xl',
  '2xl': 'rounded-2xl',
  full: 'rounded-full',
};

const TONE_CLASSES: Record<NonNullable<SkeletonBlockProps['tone']>, string> = {
  surface: 'bg-[var(--bg-fill-secondary)]',
  accent: 'bg-[var(--accent-primary)]/15 border border-[var(--separator)]',
  cream: 'bg-[var(--bg-fill-secondary)]',
  cobalt: 'bg-[var(--accent-primary)]/15 border border-[var(--separator)]',
};

/**
 * Reduced-motion-safe skeleton placeholder block using iOS 26 semantic tokens.
 */
export const SkeletonBlock: React.FC<SkeletonBlockProps> = ({
  className = '',
  width,
  height,
  rounded = 'lg',
  tone = 'surface',
}) => {
  const inlineStyle: React.CSSProperties = {};
  if (width !== undefined) inlineStyle.width = width;
  if (height !== undefined) inlineStyle.height = height;

  return (
    <div
      aria-hidden="true"
      style={inlineStyle}
      className={`motion-safe:animate-pulse ${ROUNDED_CLASSES[rounded]} ${TONE_CLASSES[tone]} ${className}`.trim()}
    />
  );
};

export interface TabSkeletonProps {
  label?: string;
  rows?: number;
  showHeader?: boolean;
  className?: string;
}

/**
 * Accessible tab-level loading placeholder with `aria-busy="true"` mirroring
 * the app's iOS 26 layout (compact header + hero card + grouped list).
 */
export const TabSkeleton: React.FC<TabSkeletonProps> = ({
  label = 'Carregando conteúdo...',
  rows = 3,
  showHeader = true,
  className = '',
}) => {
  const safeRows = Math.max(1, Math.min(10, Math.floor(rows)));

  return (
    <section
      role="status"
      aria-busy="true"
      aria-label={label}
      className={`min-h-screen bg-[var(--bg-grouped)] text-[var(--label-primary)] px-4 pt-5 pb-28 sm:px-6 ${className}`.trim()}
      style={{ paddingTop: 'max(1.25rem, calc(var(--safe-top, env(safe-area-inset-top, 0px)) + 0.35rem))' }}
    >
      <span className="sr-only">{label}</span>

      <div className="max-w-2xl mx-auto space-y-4">
        {showHeader && (
          <header className="flex items-center justify-between gap-3 pb-1">
            <div className="space-y-2 flex-1 min-w-0">
              <SkeletonBlock tone="accent" rounded="full" className="h-4 w-24" />
              <SkeletonBlock tone="surface" rounded="xl" className="h-7 w-48 max-w-full" />
              <SkeletonBlock tone="surface" rounded="lg" className="h-3.5 w-60 max-w-full" />
            </div>
            <SkeletonBlock
              tone="surface"
              rounded="full"
              className="w-11 h-11 shrink-0 border border-[var(--separator)]"
            />
          </header>
        )}

        {/* Hero Card Placeholder */}
        <div className="rounded-[28px] bg-[var(--bg-elevated)] border border-[var(--separator)] p-5 space-y-4 shadow-[0_4px_16px_rgba(15,23,42,0.06)]">
          <div className="flex items-center justify-between gap-3">
            <SkeletonBlock tone="accent" rounded="full" className="h-6 w-28" />
            <SkeletonBlock tone="surface" rounded="full" className="h-5 w-20" />
          </div>
          <div className="space-y-2">
            <SkeletonBlock tone="surface" rounded="xl" className="h-7 w-3/4" />
            <SkeletonBlock tone="surface" rounded="lg" className="h-4 w-full" />
          </div>
          <SkeletonBlock tone="accent" rounded="full" className="h-11 w-full" />
        </div>

        {/* Grouped List Placeholder */}
        <div className="ios-grouped-section ios-grouped-divider border border-[var(--separator)]">
          {Array.from({ length: safeRows }, (_, index) => (
            <div key={index} className="p-4 flex items-center gap-3">
              <SkeletonBlock tone="accent" rounded="full" className="w-9 h-9 shrink-0" />
              <div className="flex-1 min-w-0 space-y-2">
                <SkeletonBlock tone="surface" rounded="lg" className="h-4 w-2/3" />
                <SkeletonBlock tone="surface" rounded="lg" className="h-3.5 w-11/12" />
              </div>
              <SkeletonBlock tone="surface" rounded="full" className="h-5 w-14 shrink-0" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
