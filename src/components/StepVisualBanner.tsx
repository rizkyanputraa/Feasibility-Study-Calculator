import React from 'react';

export type BannerTheme = 'blue' | 'emerald' | 'amber' | 'violet';

interface StepVisualBannerProps {
  kicker: string;
  title: string;
  description: string;
  theme: BannerTheme;
  action?: React.ReactNode;
  metricLabel?: string;
  metricValue?: string;
}

const THEME_STYLES: Record<
  BannerTheme,
  {
    kickerText: string;
    panelBg: string;
    metricAccent: string;
  }
> = {
  blue: {
    kickerText: 'text-[#007AFF] dark:text-[#0A84FF]',
    panelBg:
      'bg-gradient-to-br from-[#007AFF] via-[#3B82F6] to-[#5856D6] dark:from-[#0A84FF] dark:via-[#2563EB] dark:to-[#4F46E5]',
    metricAccent: 'text-[#007AFF] dark:text-[#0A84FF]',
  },
  emerald: {
    kickerText: 'text-[#0D9488] dark:text-[#2DD4BF]',
    panelBg:
      'bg-gradient-to-br from-[#10B981] via-[#14B8A6] to-[#0284C7] dark:from-[#059669] dark:via-[#0D9488] dark:to-[#0369A1]',
    metricAccent: 'text-[#15803D] dark:text-[#34D399]',
  },
  amber: {
    kickerText: 'text-[#D97706] dark:text-[#FBBF24]',
    panelBg:
      'bg-gradient-to-br from-[#F59E0B] via-[#F97316] to-[#EC4899] dark:from-[#D97706] dark:via-[#EA580C] dark:to-[#DB2777]',
    metricAccent: 'text-[#B45309] dark:text-[#FBBF24]',
  },
  violet: {
    kickerText: 'text-[#7C3AED] dark:text-[#A78BFA]',
    panelBg:
      'bg-gradient-to-br from-[#8B5CF6] via-[#6366F1] to-[#EC4899] dark:from-[#7C3AED] dark:via-[#4F46E5] dark:to-[#BE185D]',
    metricAccent: 'text-[#6D28D9] dark:text-[#C4B5FD]',
  },
};

const ThemeArtwork: React.FC<{ theme: BannerTheme }> = ({ theme }) => {
  if (theme === 'blue') {
    return (
      <svg
        viewBox="0 0 320 180"
        fill="none"
        aria-hidden="true"
        className="w-full h-full max-w-[280px] mx-auto"
      >
        <circle cx="240" cy="40" r="70" fill="white" fillOpacity="0.10" />
        <circle cx="70" cy="150" r="56" fill="white" fillOpacity="0.08" />
        <rect x="44" y="34" width="232" height="112" rx="18" fill="white" fillOpacity="0.16" stroke="white" strokeOpacity="0.28" />
        <rect x="64" y="54" width="88" height="10" rx="5" fill="white" fillOpacity="0.85" />
        <rect x="64" y="72" width="54" height="6" rx="3" fill="white" fillOpacity="0.45" />
        <rect x="64" y="98" width="192" height="6" rx="3" fill="white" fillOpacity="0.25" />
        <rect x="64" y="98" width="118" height="6" rx="3" fill="white" fillOpacity="0.9" />
        <circle cx="182" cy="101" r="9" fill="white" />
        <rect x="64" y="120" width="84" height="10" rx="5" fill="white" fillOpacity="0.35" />
        <rect x="164" y="120" width="92" height="10" rx="5" fill="white" fillOpacity="0.35" />
      </svg>
    );
  }

  if (theme === 'emerald') {
    return (
      <svg
        viewBox="0 0 320 180"
        fill="none"
        aria-hidden="true"
        className="w-full h-full max-w-[280px] mx-auto"
      >
        <circle cx="255" cy="135" r="68" fill="white" fillOpacity="0.10" />
        <rect x="52" y="106" width="32" height="44" rx="8" fill="white" fillOpacity="0.42" />
        <rect x="98" y="86" width="32" height="64" rx="8" fill="white" fillOpacity="0.58" />
        <rect x="144" y="64" width="32" height="86" rx="8" fill="white" fillOpacity="0.74" />
        <rect x="190" y="42" width="32" height="108" rx="8" fill="white" fillOpacity="0.92" />
        <rect x="236" y="26" width="32" height="124" rx="8" fill="white" />
        <path
          d="M64 82 L114 64 L160 46 L206 28 L252 16"
          stroke="white"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray="1 0"
        />
        <circle cx="252" cy="16" r="6" fill="white" />
      </svg>
    );
  }

  if (theme === 'amber') {
    return (
      <svg
        viewBox="0 0 320 180"
        fill="none"
        aria-hidden="true"
        className="w-full h-full max-w-[280px] mx-auto"
      >
        <circle cx="70" cy="40" r="62" fill="white" fillOpacity="0.10" />
        <rect x="46" y="42" width="104" height="96" rx="18" fill="white" fillOpacity="0.22" stroke="white" strokeOpacity="0.35" />
        <rect x="64" y="62" width="68" height="24" rx="8" fill="white" fillOpacity="0.9" />
        <rect x="64" y="96" width="30" height="24" rx="6" fill="white" fillOpacity="0.6" />
        <rect x="102" y="96" width="30" height="24" rx="6" fill="white" fillOpacity="0.45" />
        <rect x="168" y="34" width="106" height="48" rx="14" fill="white" fillOpacity="0.92" />
        <rect x="184" y="50" width="52" height="8" rx="4" fill="#F97316" fillOpacity="0.85" />
        <rect x="184" y="64" width="74" height="6" rx="3" fill="#F97316" fillOpacity="0.35" />
        <rect x="168" y="96" width="106" height="48" rx="14" fill="white" fillOpacity="0.20" stroke="white" strokeOpacity="0.35" />
        <rect x="184" y="112" width="68" height="8" rx="4" fill="white" fillOpacity="0.85" />
        <rect x="184" y="126" width="44" height="6" rx="3" fill="white" fillOpacity="0.5" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 320 180"
      fill="none"
      aria-hidden="true"
      className="w-full h-full max-w-[280px] mx-auto"
    >
      <circle cx="240" cy="45" r="64" fill="white" fillOpacity="0.10" />
      <circle cx="110" cy="90" r="52" stroke="white" strokeOpacity="0.28" strokeWidth="14" />
      <path
        d="M110 38 A52 52 0 1 1 65 116"
        stroke="white"
        strokeWidth="14"
        strokeLinecap="round"
      />
      <rect x="184" y="44" width="96" height="22" rx="11" fill="white" fillOpacity="0.92" />
      <rect x="184" y="79" width="84" height="22" rx="11" fill="white" fillOpacity="0.65" />
      <rect x="184" y="114" width="70" height="22" rx="11" fill="white" fillOpacity="0.40" />
    </svg>
  );
};

export const StepVisualBanner: React.FC<StepVisualBannerProps> = ({
  kicker,
  title,
  description,
  theme,
  action,
  metricLabel,
  metricValue,
}) => {
  const styles = THEME_STYLES[theme];

  return (
    <div className="ios-surface overflow-hidden transition-colors">
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div>
            <p className={`text-xs font-semibold tracking-wide mb-1 ${styles.kickerText}`}>
              {kicker}
            </p>
            <h2 className="text-xl sm:text-[26px] leading-tight font-bold text-[#1C1C1E] dark:text-white">
              {title}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed max-w-2xl">
              {description}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3.5 border-t border-black/[0.06] dark:border-white/[0.08]">
            {metricLabel && metricValue ? (
              <div>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
                  {metricLabel}
                </span>
                <span className={`text-sm sm:text-[15px] font-bold font-mono tabular-nums ${styles.metricAccent}`}>
                  {metricValue}
                </span>
              </div>
            ) : (
              <span />
            )}
            {action && <div className="shrink-0">{action}</div>}
          </div>
        </div>

        <div
          className={`lg:col-span-5 relative min-h-[155px] sm:min-h-[180px] flex items-center justify-center p-5 ${styles.panelBg}`}
        >
          <div
            aria-hidden="true"
            className="absolute inset-3 rounded-[16px] bg-white/[0.08] border border-white/[0.15] pointer-events-none"
          />
          <div className="relative z-10 w-full flex items-center justify-center">
            <ThemeArtwork theme={theme} />
          </div>
        </div>
      </div>
    </div>
  );
};
