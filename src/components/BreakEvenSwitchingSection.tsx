import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Scale, ShieldCheck, Table as TableIcon } from 'lucide-react';
import type { CurrencyCode, FeasibilityResult, ProjectState } from '../types/feasibility';
import { normalizeCurrencyCode } from '../utils/currencies';
import { computeBreakEvenAndSwitching } from '../utils/advancedAnalysis';
import { formatDisplayCurrency, formatPercent } from '../utils/formatters';
import { InfoTooltip } from './InfoTooltip';

interface BreakEvenSwitchingSectionProps {
  state: ProjectState;
  result: FeasibilityResult;
  isDark: boolean;
}

type BepViewMode = 'overview' | 'table';

export const BreakEvenSwitchingSection: React.FC<BreakEvenSwitchingSectionProps> = ({
  state,
  result,
  isDark,
}) => {
  const [viewMode, setViewMode] = useState<BepViewMode>('overview');
  const displayCurrency: CurrencyCode = normalizeCurrencyCode(state.general.displayCurrency);
  const fmtMoney = (amountInIdr: number, options?: { compact?: boolean }) =>
    formatDisplayCurrency(amountInIdr, displayCurrency, state.general, options);

  const report = useMemo(
    () => computeBreakEvenAndSwitching(state, result),
    [state, result],
  );

  const chartData = useMemo(
    () =>
      report.yearlyRows.map((row) => ({
        name: `Thn ${row.yearIndex}`,
        'Pendapatan Rencana': Math.round(row.projectedRevenue),
        'BEP Kas (EBITDA = 0)':
          row.bepEbitdaRevenue !== null ? Math.round(row.bepEbitdaRevenue) : 0,
        'BEP Akuntansi (EBIT = 0)':
          row.bepEbitRevenue !== null ? Math.round(row.bepEbitRevenue) : 0,
      })),
    [report.yearlyRows],
  );

  const axisTickColor = isDark ? '#94a3b8' : '#64748b';
  const gridStrokeColor = isDark ? '#2C2C2E' : '#e2e8f0';
  const tooltipStyle = {
    borderRadius: '12px',
    border: isDark ? '1px solid rgba(255,255,255,0.14)' : '1px solid rgba(0,0,0,0.08)',
    backgroundColor: isDark ? '#1C1C1E' : '#ffffff',
    color: isDark ? '#f8fafc' : '#0f172a',
    fontSize: '13px',
  };

  return (
    <section
      id="analisa-bep"
      data-testid="break-even-switching-section"
      className="ios-surface p-5 sm:p-6 space-y-5 transition-colors"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.08] pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-[12px] bg-gradient-to-br from-[#0EA5E9] to-[#2563EB] text-white flex items-center justify-center shrink-0 shadow-xs">
            <Scale className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-[#1C1C1E] dark:text-white flex items-center">
              Analisa Titik Impas (BEP) &amp; Switching Value
              <InfoTooltip
                term="Break-Even & Switching Value"
                description="BEP mengukur pendapatan minimal agar proyek tidak merugi secara operasional (EBITDA=0) maupun akuntansi (EBIT=0). Switching Value menunjukkan batas perubahan maksimal tiap variabel sebelum NPV menyentuh Rp 0."
              />
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Mengukur Margin of Safety pendapatan tahunan dan batas aman (NPV = 0) terhadap guncangan omzet, biaya, CapEx, dan WACC.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-[11px] bg-[#F2F2F7] dark:bg-[#2C2C2E] self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('overview')}
            className={`px-3 py-1.5 rounded-[8px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'overview'
                ? 'bg-white dark:bg-[#1C1C1E] text-[#1C1C1E] dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#1C1C1E] dark:hover:text-white'
            }`}
          >
            Grafik &amp; Batas Aman
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'table'
                ? 'bg-white dark:bg-[#1C1C1E] text-[#1C1C1E] dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#1C1C1E] dark:hover:text-white'
            }`}
          >
            <TableIcon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tabel Tahunan</span>
          </button>
        </div>
      </div>

      {/* Top KPI Strip: Average BEP & Margin of Safety */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.1] bg-[#F9F9FB] dark:bg-[#2C2C2E]/60 p-3.5">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            Rata-rata Pendapatan / Thn
          </span>
          <span className="mt-1 block text-base font-bold font-mono tabular-nums text-[#1C1C1E] dark:text-white">
            {fmtMoney(report.avgProjectedRevenue, { compact: true })}
          </span>
          <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
            Proyeksi Thn 1–{state.general.duration}
          </span>
        </div>

        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.1] bg-[#F9F9FB] dark:bg-[#2C2C2E]/60 p-3.5">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            BEP Kas (EBITDA = 0)
          </span>
          <span className="mt-1 block text-base font-bold font-mono tabular-nums text-[#007AFF] dark:text-[#64D2FF]">
            {report.avgBepEbitdaRevenue !== null
              ? fmtMoney(report.avgBepEbitdaRevenue, { compact: true })
              : '—'}
          </span>
          <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
            Menutup biaya operasional / thn
          </span>
        </div>

        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.1] bg-[#F9F9FB] dark:bg-[#2C2C2E]/60 p-3.5">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            BEP Akuntansi (EBIT = 0)
          </span>
          <span className="mt-1 block text-base font-bold font-mono tabular-nums text-[#AF52DE] dark:text-[#BF5AF2]">
            {report.avgBepEbitRevenue !== null
              ? fmtMoney(report.avgBepEbitRevenue, { compact: true })
              : '—'}
          </span>
          <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
            Menutup OpEx + penyusutan
          </span>
        </div>

        <div
          className={`rounded-2xl border p-3.5 ${
            report.avgMarginOfSafetyEbitdaPct !== null && report.avgMarginOfSafetyEbitdaPct >= 20
              ? 'border-[#34C759]/35 bg-[#EFFAF3] dark:border-[#30D158]/35 dark:bg-[#11281B]'
              : report.avgMarginOfSafetyEbitdaPct !== null && report.avgMarginOfSafetyEbitdaPct >= 0
                ? 'border-[#FF9500]/35 bg-[#FFFBEB] dark:border-[#FF9F0A]/35 dark:bg-[#2B2111]'
                : 'border-[#FF3B30]/35 bg-[#FEF2F2] dark:border-[#FF453A]/35 dark:bg-[#2B1416]'
          }`}
        >
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            Margin of Safety (Kas)
          </span>
          <span className="mt-1 block text-base font-bold font-mono tabular-nums text-[#1C1C1E] dark:text-white">
            {report.avgMarginOfSafetyEbitdaPct !== null
              ? formatPercent(report.avgMarginOfSafetyEbitdaPct, 1)
              : '—'}
          </span>
          <span className="mt-1 block text-xs text-slate-600 dark:text-slate-300">
            {report.avgMarginOfSafetyEbitdaPct !== null && report.avgMarginOfSafetyEbitdaPct >= 0
              ? 'Bantalan di atas titik impas kas'
              : 'Pendapatan di bawah biaya kas'}
          </span>
        </div>
      </div>

      {/* Optional Unit BEP Strip when Unit Pricing is active */}
      {report.unitSummary && (
        <div className="rounded-2xl border border-[#007AFF]/20 dark:border-[#0A84FF]/30 bg-[#EFF6FF]/70 dark:bg-[#112036]/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div>
            <span className="font-semibold text-[#1C1C1E] dark:text-white">
              Titik Impas Berbasis Unit ({report.unitSummary.itemName})
            </span>
            <p className="text-slate-600 dark:text-slate-300 mt-0.5">
              Target Tahun 1:{' '}
              <strong className="font-mono tabular-nums">
                {Math.round(report.unitSummary.plannedYear1Volume).toLocaleString('id-ID')}{' '}
                {report.unitSummary.unitLabel}/{report.unitSummary.frequencyLabel}
              </strong>{' '}
              · Harga efektif{' '}
              <strong className="font-mono tabular-nums">
                {fmtMoney(report.unitSummary.effectiveUnitPriceIdr)}
              </strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums shrink-0">
            {report.unitSummary.bepEbitdaVolume !== null && (
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">BEP Kas</span>
                <strong className="text-sm text-[#007AFF] dark:text-[#64D2FF]">
                  {Math.ceil(report.unitSummary.bepEbitdaVolume).toLocaleString('id-ID')}{' '}
                  {report.unitSummary.unitLabel}/{report.unitSummary.frequencyLabel}
                </strong>
              </div>
            )}
            {report.unitSummary.bepEbitVolume !== null && (
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">BEP Laba Usaha</span>
                <strong className="text-sm text-[#AF52DE] dark:text-[#BF5AF2]">
                  {Math.ceil(report.unitSummary.bepEbitVolume).toLocaleString('id-ID')}{' '}
                  {report.unitSummary.unitLabel}/{report.unitSummary.frequencyLabel}
                </strong>
              </div>
            )}
          </div>
        </div>
      )}

      {viewMode === 'overview' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left: BEP Chart */}
          <div className="lg:col-span-6 flex flex-col">
            <div className="mb-2">
              <h4 className="text-sm font-semibold text-[#1C1C1E] dark:text-white">
                Proyeksi Pendapatan vs Titik Impas Tahunan
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Selama batang biru melampaui target BEP, operasi menghasilkan surplus kas &amp; laba usaha.
              </p>
            </div>
            <div className="h-[280px] w-full flex-1" data-testid="chart-bep-yearly">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 10, left: 6, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStrokeColor} vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: axisTickColor }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: axisTickColor }}
                    width={76}
                    tickFormatter={(val: number) => fmtMoney(val, { compact: true })}
                  />
                  <RechartsTooltip
                    formatter={(value) => fmtMoney(Number(value ?? 0))}
                    labelFormatter={(label) => `Periode ${label}`}
                    contentStyle={tooltipStyle}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="Pendapatan Rencana"
                    fill="#34C759"
                    radius={[5, 5, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="BEP Kas (EBITDA = 0)"
                    fill="#007AFF"
                    radius={[5, 5, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="BEP Akuntansi (EBIT = 0)"
                    fill="#AF52DE"
                    radius={[5, 5, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Right: Switching Values (NPV = 0) */}
          <div className="lg:col-span-6 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-[#1C1C1E] dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#059669] dark:text-[#30D158]" aria-hidden="true" />
                  <span>Batas Aman Kelayakan (Switching Value, NPV = 0)</span>
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ambang kritis masing-masing variabel sebelum status proyek berbalik.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="switching-values-grid">
              {report.switchingValues.map((item) => {
                const isSafeBuffer =
                  item.status === 'always_feasible' ||
                  (item.status === 'found' &&
                    item.deltaPct !== null &&
                    ((item.key === 'revenue' && item.deltaPct < 0) ||
                      (item.key !== 'revenue' && item.deltaPct > 0)));

                const badgeText = (() => {
                  if (item.status === 'not_applicable') return 'N/A';
                  if (item.status === 'never_feasible') return 'Di luar rentang';
                  if (item.status === 'always_feasible') {
                    if (item.key === 'revenue') return '-100%';
                    if (item.key === 'wacc') return '> 300%';
                    return '> +400%';
                  }
                  if (item.key === 'wacc' && item.thresholdValuePct !== null) {
                    return `Maks ${item.thresholdValuePct.toFixed(1)}%`;
                  }
                  if (item.deltaPct !== null) {
                    return item.deltaPct >= 0
                      ? `+${item.deltaPct.toFixed(1)}%`
                      : `${item.deltaPct.toFixed(1)}%`;
                  }
                  return '—';
                })();

                return (
                  <div
                    key={item.key}
                    data-testid={`switching-card-${item.key}`}
                    className={`rounded-2xl border p-3.5 transition-colors ${
                      item.status === 'not_applicable'
                        ? 'border-black/[0.06] dark:border-white/[0.08] bg-[#F9F9FB] dark:bg-[#2C2C2E]/50'
                        : isSafeBuffer
                          ? 'border-[#34C759]/30 bg-[#EFFAF3]/70 dark:border-[#30D158]/30 dark:bg-[#11281B]/70'
                          : 'border-[#FF3B30]/30 bg-[#FEF2F2]/70 dark:border-[#FF453A]/30 dark:bg-[#2B1416]/70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {item.label}
                      </span>
                      <span className="text-xs text-slate-400 dark:text-slate-500 shrink-0 font-mono tabular-nums">
                        Basis {item.baselineDisplay}
                      </span>
                    </div>
                    <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-[#1C1C1E] dark:text-white">
                      {badgeText}
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {item.interpretation}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto border border-black/[0.06] dark:border-white/[0.1] rounded-2xl">
          <table className="w-full border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-[#F9F9FB] dark:bg-[#2C2C2E] border-b border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300">
                <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">Periode</th>
                <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                  Pendapatan Rencana
                </th>
                <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                  Biaya Ops Tetap
                </th>
                <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                  Penyusutan
                </th>
                <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                  BEP Kas (EBITDA=0)
                </th>
                <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                  BEP EBIT (=0)
                </th>
                <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                  MoS Kas
                </th>
                <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                  MoS Laba Usaha
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {report.yearlyRows.map((row) => (
                <tr
                  key={row.yearIndex}
                  className="hover:bg-[#F9F9FB] dark:hover:bg-[#2C2C2E]/50"
                >
                  <td className="py-2 px-3 font-medium text-[#1C1C1E] dark:text-white whitespace-nowrap">
                    Thn {row.yearIndex}{' '}
                    <span className="text-slate-400 font-normal">({row.calendarYear})</span>
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                    {fmtMoney(row.projectedRevenue)}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {fmtMoney(row.fixedOpex)}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {fmtMoney(row.depreciation)}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#007AFF] dark:text-[#64D2FF] whitespace-nowrap">
                    {row.bepEbitdaRevenue !== null ? fmtMoney(row.bepEbitdaRevenue) : '—'}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#AF52DE] dark:text-[#BF5AF2] whitespace-nowrap">
                    {row.bepEbitRevenue !== null ? fmtMoney(row.bepEbitRevenue) : '—'}
                  </td>
                  <td
                    className={`py-2 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                      row.marginOfSafetyEbitdaPct !== null && row.marginOfSafetyEbitdaPct >= 0
                        ? 'text-[#15803D] dark:text-[#30D158]'
                        : 'text-[#C81E1E] dark:text-[#FF6961]'
                    }`}
                  >
                    {row.marginOfSafetyEbitdaPct !== null
                      ? formatPercent(row.marginOfSafetyEbitdaPct, 1)
                      : '—'}
                  </td>
                  <td
                    className={`py-2 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                      row.marginOfSafetyEbitPct !== null && row.marginOfSafetyEbitPct >= 0
                        ? 'text-[#15803D] dark:text-[#30D158]'
                        : 'text-[#C81E1E] dark:text-[#FF6961]'
                    }`}
                  >
                    {row.marginOfSafetyEbitPct !== null
                      ? formatPercent(row.marginOfSafetyEbitPct, 1)
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
