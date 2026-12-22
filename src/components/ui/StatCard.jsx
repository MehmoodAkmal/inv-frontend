import { useTranslation } from 'react-i18next';

export default function StatCard({
  label,
  title,
  value,
  icon,
  trend,
  accentColor = 'brand',
  secondaryStats,
  className = '',
}) {
  const { t } = useTranslation();
  const cardLabel = label || title;
  // Map accent colors to tinted background and icon text colors
  const accentClasses = {
    brand: 'bg-primary/10 text-primary border border-primary/25',
    mint: 'bg-primary/10 text-primary border border-primary/25',
    success: 'bg-success-50 text-success-700 dark:bg-success-900/30 dark:text-success-300 border border-success-200/60 dark:border-success-800/40',
    warning: 'bg-warning-50 text-warning-700 dark:bg-warning-900/30 dark:text-warning-300 border border-warning-200/60 dark:border-warning-800/40',
    danger: 'bg-danger-50 text-danger-700 dark:bg-danger-900/30 dark:text-danger-300 border border-danger-200/60 dark:border-danger-800/40',
    neutral: 'bg-fg/5 text-fg border border-border',
  };

  const tintedSquare = accentClasses[accentColor] || accentClasses.brand;

  // Normalized trend object
  let trendData = null;
  if (trend) {
    if (typeof trend === 'object') {
      trendData = {
        value: trend.value,
        direction: trend.direction || 'neutral',
      };
    } else if (typeof trend === 'number') {
      trendData = {
        value: `${Math.abs(trend)}%`,
        direction: trend > 0 ? 'up' : trend < 0 ? 'down' : 'neutral',
      };
    } else {
      trendData = { value: String(trend), direction: 'neutral' };
    }
  }

  return (
    <div
      className={`bg-surface-raised border border-border rounded-card p-5 shadow-card transition-shadow hover:shadow-card-md flex flex-col justify-between ${className}`}
    >
      <div>
        {/* Top Header Row: Label on Left, Tinted Icon Square on Top-Right */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-muted truncate">
              {cardLabel}
            </p>
            <div className="mt-2 flex items-baseline gap-2 flex-wrap">
              <span className="money text-2xl lg:text-3xl font-bold tracking-tight text-fg">
                <bdi>{value}</bdi>
              </span>
            </div>
          </div>

          {icon && (
            <div
              className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${tintedSquare}`}
              aria-hidden="true"
            >
              <span className="w-5 h-5 flex items-center justify-center">{icon}</span>
            </div>
          )}
        </div>

        {/* Trend Indicator */}
        {trendData && (
          <div className="mt-2.5 flex items-center gap-1.5 text-xs">
            {trendData.direction === 'up' && (
              <span className="inline-flex items-center gap-1 font-medium text-success-600 dark:text-success-400 bg-success-50 dark:bg-success-900/30 px-1.5 py-0.5 rounded text-[11px]">
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 10l7-7m0 0l7 7m-7-7v18" />
                </svg>
                <bdi dir="ltr">{trendData.value}</bdi>
              </span>
            )}
            {trendData.direction === 'down' && (
              <span className="inline-flex items-center gap-1 font-medium text-danger-600 dark:text-danger-400 bg-danger-50 dark:bg-danger-900/30 px-1.5 py-0.5 rounded text-[11px]">
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                </svg>
                <bdi dir="ltr">{trendData.value}</bdi>
              </span>
            )}
            {trendData.direction === 'neutral' && (
              <span className="inline-flex items-center gap-1 font-medium text-muted bg-fg/5 px-1.5 py-0.5 rounded text-[11px]">
                <span>•</span>
                <bdi dir="ltr">{trendData.value}</bdi>
              </span>
            )}
            <span className="text-[11px] text-muted">{t('common.vsLastPeriod')}</span>
          </div>
        )}
      </div>

      {/* Secondary Stats Row */}
      {Array.isArray(secondaryStats) && secondaryStats.length > 0 && (
        <div className="mt-4 pt-3 border-t border-border grid grid-cols-2 gap-2 text-xs">
          {secondaryStats.map((stat, idx) => (
            <div key={idx} className="min-w-0">
              <span className="text-[11px] text-muted block truncate">
                {stat.label}
              </span>
              <span className="money font-semibold text-fg block truncate mt-0.5">
                <bdi>{stat.value}</bdi>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

