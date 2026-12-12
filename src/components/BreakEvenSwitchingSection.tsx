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
import { RotateCcw, Scale, ShieldCheck, SlidersHorizontal, Table as TableIcon } from 'lucide-react';
import type { CurrencyCode, FeasibilityResult, ProjectState } from '../types/feasibility';
import { normalizeCurrencyCode } from '../utils/currencies';
import {
  computeBreakEvenAndSwitching,
  type SwitchingCriterionKey,
  type SwitchingCriterionThreshold,
  type SwitchingValueItem,
} from '../utils/advancedAnalysis';
import { formatDisplayCurrency, formatPercent } from '../utils/formatters';
import { InfoTooltip } from './InfoTooltip';
import { AnimatePresence, motion } from 'motion/react';
import { AnimatedNumber, CollapsibleContent, IOS_SPRING, SMOOTH_EASE } from './MotionPrimitives';

interface BreakEvenSwitchingSectionProps {
  state: ProjectState;
  result: FeasibilityResult;
  isDark: boolean;
}

type BepViewMode = 'overview' | 'table';
type SwitchingFocusMode = 'combined' | SwitchingCriterionKey;

function formatSwitchingValueBadge(
  key: SwitchingValueItem['key'],
  entry: Pick<SwitchingCriterionThreshold, 'status' | 'deltaPct' | 'thresholdValuePct'>,
): string {
  if (entry.status === 'not_applicable') return 'N/A';
  if (entry.status === 'never_feasible') return 'Di luar rentang';
  if (entry.status === 'always_feasible') {
    if (key === 'revenue') return '-100%';
    if (key === 'wacc') return '> 300%';
    return '> +400%';
  }
  if (key === 'wacc' && entry.thresholdValuePct !== null) {
    return `Maks ${entry.thresholdValuePct.toFixed(1).replace('.', ',')}%`;
  }
  if (entry.deltaPct !== null) {
    const formatted = Math.abs(entry.deltaPct).toFixed(1).replace('.', ',');
    return entry.deltaPct >= 0 ? `+${formatted}%` : `-${formatted}%`;
  }
  return '—';
}

export const BreakEvenSwitchingSection: React.FC<BreakEvenSwitchingSectionProps> = ({
  state,
  result,
  isDark,
}) => {
  const [viewMode, setViewMode] = useState<BepViewMode>('overview');
  const [focusMode, setFocusMode] = useState<SwitchingFocusMode>('combined');
  const [showCustomTargets, setShowCustomTargets] = useState<boolean>(false);
  const [irrSpreadBuffer, setIrrSpreadBuffer] = useState<number>(0);
  const [targetPiInput, setTargetPiInput] = useState<number>(1.0);
  const [targetNpvInput, setTargetNpvInput] = useState<number>(0);

  const displayCurrency: CurrencyCode = normalizeCurrencyCode(state.general.displayCurrency);
  const fmtMoney = (amountInIdr: number, options?: { compact?: boolean }) =>
    formatDisplayCurrency(amountInIdr, displayCurrency, state.general, options);

  const effectiveTargetIrrPct = Math.max(0, state.general.discountRate + irrSpreadBuffer);
  const effectiveTargetPi = Math.max(0.5, Number.isFinite(targetPiInput) ? targetPiInput : 1.0);
  const effectiveTargetNpv = Number.isFinite(targetNpvInput) ? targetNpvInput : 0;

  const isDefaultTargets =
    Math.abs(irrSpreadBuffer) < 1e-6 &&
    Math.abs(effectiveTargetPi - 1.0) < 1e-6 &&
    Math.abs(effectiveTargetNpv) < 1;

  const report = useMemo(
    () =>
      computeBreakEvenAndSwitching(state, result, {
        targetNpv: effectiveTargetNpv,
        targetIrrPct: effectiveTargetIrrPct,
        targetPi: effectiveTargetPi,
      }),
    [state, result, effectiveTargetNpv, effectiveTargetIrrPct, effectiveTargetPi],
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
                term="Break-Even & Switching Value (NPV, IRR & PI)"
                description="BEP mengukur pendapatan minimal agar operasi tidak merugi (EBITDA=0 dan EBIT=0). Switching Value kini mengukur batas toleransi perubahan Pendapatan, OpEx, CapEx, dan WACC dari tiga sisi sekaligus: NPV, IRR, dan Profitability Index (PI)."
              />
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Mengukur Margin of Safety pendapatan tahunan dan batas aman kelayakan dari sisi NPV, IRR, dan Profitability Index.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-[11px] bg-[#F2F2F7] dark:bg-[#2C2C2E] self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('overview')}
            className={`relative px-3 py-1.5 rounded-[8px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'overview'
                ? 'text-[#1C1C1E] dark:text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#1C1C1E] dark:hover:text-white'
            }`}
          >
            {viewMode === 'overview' && (
              <motion.span
                layoutId="bep-view-mode-pill"
                transition={IOS_SPRING}
                aria-hidden="true"
                className="absolute inset-0 rounded-[8px] bg-white dark:bg-[#1C1C1E] shadow-xs"
              />
            )}
            <span className="relative z-10">Grafik &amp; Batas Aman</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'table'
                ? 'text-[#1C1C1E] dark:text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#1C1C1E] dark:hover:text-white'
            }`}
          >
            {viewMode === 'table' && (
              <motion.span
                layoutId="bep-view-mode-pill"
                transition={IOS_SPRING}
                aria-hidden="true"
                className="absolute inset-0 rounded-[8px] bg-white dark:bg-[#1C1C1E] shadow-xs"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              <TableIcon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tabel Tahunan</span>
            </span>
          </button>
        </div>
      </div>

      {/* Top KPI Strip: Average BEP & Margin of Safety */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.1] bg-[#F9F9FB] dark:bg-[#2C2C2E]/60 p-3.5">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            Rata-rata Pendapatan / Thn
          </span>
          <span className="mt-1 block text-base sm:text-lg font-bold font-kpi text-[#1C1C1E] dark:text-white">
            <AnimatedNumber
              value={report.avgProjectedRevenue}
              format={(v) => fmtMoney(v, { compact: true })}
            />
          </span>
          <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
            Proyeksi Thn 1–{state.general.duration}
          </span>
        </div>

        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.1] bg-[#F9F9FB] dark:bg-[#2C2C2E]/60 p-3.5">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            BEP Kas (EBITDA = 0)
          </span>
          <span className="mt-1 block text-base sm:text-lg font-bold font-kpi text-[#007AFF] dark:text-[#64D2FF]">
            <AnimatedNumber
              value={report.avgBepEbitdaRevenue}
              format={(v) => fmtMoney(v, { compact: true })}
              fallback="—"
            />
          </span>
          <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
            Menutup biaya operasional / thn
          </span>
        </div>

        <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.1] bg-[#F9F9FB] dark:bg-[#2C2C2E]/60 p-3.5">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">
            BEP Akuntansi (EBIT = 0)
          </span>
          <span className="mt-1 block text-base sm:text-lg font-bold font-kpi text-[#AF52DE] dark:text-[#BF5AF2]">
            <AnimatedNumber
              value={report.avgBepEbitRevenue}
              format={(v) => fmtMoney(v, { compact: true })}
              fallback="—"
            />
          </span>
          <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
            Menutup OpEx + penyusutan
          </span>
        </div>

        <div
          className={`rounded-2xl border p-3.5 transition-colors duration-200 ${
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
          <span className="mt-1 block text-base sm:text-lg font-bold font-kpi text-[#1C1C1E] dark:text-white">
            <AnimatedNumber
              value={report.avgMarginOfSafetyEbitdaPct}
              format={(v) => formatPercent(v, 1)}
              fallback="—"
            />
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
              <strong className="tabular-nums">
                {Math.round(report.unitSummary.plannedYear1Volume).toLocaleString('id-ID')}{' '}
                {report.unitSummary.unitLabel}/{report.unitSummary.frequencyLabel}
              </strong>{' '}
              · Harga efektif{' '}
              <strong className="tabular-nums">
                {fmtMoney(report.unitSummary.effectiveUnitPriceIdr)}
              </strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 tabular-nums shrink-0">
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

      <AnimatePresence mode="wait" initial={false}>
        {viewMode === 'overview' ? (
          <motion.div
            key="bep-overview"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: SMOOTH_EASE }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch"
          >
          {/* Left: BEP Chart */}
          <div className="lg:col-span-5 flex flex-col">
            <div className="mb-2">
              <h4 className="text-sm font-semibold text-[#1C1C1E] dark:text-white">
                Proyeksi Pendapatan vs Titik Impas Tahunan
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Selama batang hijau melampaui target BEP, operasi menghasilkan surplus kas &amp; laba usaha.
              </p>
            </div>
            <div className="h-[310px] w-full flex-1" data-testid="chart-bep-yearly">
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

          {/* Right: Multi-Criterion Switching Values (NPV, IRR, PI) */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
              <div>
                <h4 className="text-sm font-semibold text-[#1C1C1E] dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#059669] dark:text-[#30D158]" aria-hidden="true" />
                  <span>Batas Aman Kelayakan (Switching Value: NPV, IRR &amp; PI)</span>
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ambang batas tiap variabel sebelum kriteria NPV, IRR, atau Profitability Index tidak lagi terpenuhi.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowCustomTargets((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[9px] text-xs font-medium bg-[#F2F2F7] dark:bg-[#2C2C2E] text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-[#3A3A3C] transition-colors shrink-0 self-start cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Atur Target Hurdle</span>
              </button>
            </div>

            {/* Focus Mode Tabs + Quick Target Presets */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className="flex items-center gap-1 p-1 rounded-[10px] bg-[#F2F2F7] dark:bg-[#2C2C2E]"
                role="tablist"
                aria-label="Fokus kriteria batas aman"
              >
                {(
                  [
                    { id: 'combined', label: 'Gabungan' },
                    { id: 'npv', label: 'Sisi NPV' },
                    { id: 'irr', label: 'Sisi IRR' },
                    { id: 'pi', label: 'Sisi PI' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={focusMode === tab.id}
                    data-testid={`switching-focus-${tab.id}`}
                    onClick={() => setFocusMode(tab.id)}
                    className={`relative px-2.5 py-1 rounded-[7px] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      focusMode === tab.id
                        ? 'text-[#1C1C1E] dark:text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-[#1C1C1E] dark:hover:text-white'
                    }`}
                  >
                    {focusMode === tab.id && (
                      <motion.span
                        layoutId="bep-focus-tab-pill"
                        transition={IOS_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-[7px] bg-white dark:bg-[#1C1C1E] shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span>
                  Target:{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    NPV {fmtMoney(effectiveTargetNpv, { compact: true })}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="text-slate-700 dark:text-slate-200">
                    IRR {effectiveTargetIrrPct.toFixed(1).replace('.', ',')}%
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="text-slate-700 dark:text-slate-200">
                    PI {effectiveTargetPi.toFixed(2).replace('.', ',')}x
                  </strong>
                </span>
              </div>
            </div>

            <CollapsibleContent isOpen={showCustomTargets}>
              <div
                data-testid="switching-target-controls"
                className="rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-[#F9F9FB] dark:bg-[#2C2C2E]/70 p-3 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setTargetNpvInput(0);
                        setIrrSpreadBuffer(0);
                        setTargetPiInput(1.0);
                      }}
                      className={`px-2.5 py-1 rounded-[7px] text-xs font-medium border transition-colors cursor-pointer ${
                        isDefaultTargets
                          ? 'border-[#007AFF]/40 bg-[#EFF6FF] text-[#0055B3] dark:border-[#0A84FF]/50 dark:bg-[#112036] dark:text-[#64D2FF]'
                          : 'border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1C1C1E] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Impas Standar (WACC · PI 1,00x)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTargetNpvInput(0);
                        setIrrSpreadBuffer(3);
                        setTargetPiInput(1.15);
                      }}
                      className={`px-2.5 py-1 rounded-[7px] text-xs font-medium border transition-colors cursor-pointer ${
                        Math.abs(irrSpreadBuffer - 3) < 1e-6 && Math.abs(targetPiInput - 1.15) < 1e-6
                          ? 'border-[#007AFF]/40 bg-[#EFF6FF] text-[#0055B3] dark:border-[#0A84FF]/50 dark:bg-[#112036] dark:text-[#64D2FF]'
                          : 'border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1C1C1E] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Margin Ketat (IRR +3% · PI 1,15x)
                    </button>
                  </div>
                  {!isDefaultTargets && (
                    <button
                      type="button"
                      onClick={() => {
                        setTargetNpvInput(0);
                        setIrrSpreadBuffer(0);
                        setTargetPiInput(1.0);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#007AFF] dark:text-[#64D2FF] hover:underline cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>Reset Impas</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <label className="block">
                    <span className="text-slate-600 dark:text-slate-300 block mb-1">
                      Target Min. NPV (Rp)
                    </span>
                    <input
                      type="number"
                      step={10_000_000}
                      value={targetNpvInput}
                      onChange={(e) => setTargetNpvInput(Number(e.target.value) || 0)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-black/[0.1] dark:border-white/[0.14] bg-white dark:bg-[#1C1C1E] text-[#1C1C1E] dark:text-white tabular-nums text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="text-slate-600 dark:text-slate-300 block mb-1">
                      Target Min. IRR (% · WACC {state.general.discountRate.toFixed(1)}%)
                    </span>
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      max={200}
                      value={Number(effectiveTargetIrrPct.toFixed(2))}
                      onChange={(e) => {
                        const nextIrr = Math.max(0, Number(e.target.value) || 0);
                        setIrrSpreadBuffer(nextIrr - state.general.discountRate);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-black/[0.1] dark:border-white/[0.14] bg-white dark:bg-[#1C1C1E] text-[#1C1C1E] dark:text-white tabular-nums text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="text-slate-600 dark:text-slate-300 block mb-1">
                      Target Min. PI (x)
                    </span>
                    <input
                      type="number"
                      step={0.05}
                      min={0.5}
                      max={10}
                      value={targetPiInput}
                      onChange={(e) =>
                        setTargetPiInput(Math.max(0.5, Number(e.target.value) || 1.0))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-black/[0.1] dark:border-white/[0.14] bg-white dark:bg-[#1C1C1E] text-[#1C1C1E] dark:text-white tabular-nums text-xs"
                    />
                  </label>
                </div>
              </div>
            </CollapsibleContent>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="switching-values-grid">
              {report.switchingValues.map((item) => {
                const activeView =
                  focusMode === 'combined'
                    ? {
                        status: item.status,
                        deltaPct: item.deltaPct,
                        thresholdValuePct: item.thresholdValuePct,
                        interpretation: item.interpretation,
                        isSafeBuffer:
                          item.status === 'always_feasible' ||
                          (item.status === 'found' &&
                            item.deltaPct !== null &&
                            ((item.key === 'revenue' && item.deltaPct < 0) ||
                              (item.key !== 'revenue' && item.deltaPct > 0))),
                      }
                    : item.criteria[focusMode];

                const badgeText = formatSwitchingValueBadge(item.key, activeView);
                const criterionList = [
                  item.criteria.npv,
                  item.criteria.irr,
                  item.criteria.pi,
                ];

                const bindingHint =
                  focusMode === 'combined' && item.bindingCriteria.length > 0
                    ? item.bindingCriteria.length === 3
                      ? 'Seluruh sisi (NPV · IRR · PI) serempak'
                      : `Pembatas terketat: ${item.bindingCriteria.map((c) => c.toUpperCase()).join(' · ')}`
                    : focusMode !== 'combined'
                      ? `Fokus ${item.criteria[focusMode].targetDisplay}`
                      : '';

                return (
                  <div
                    key={item.key}
                    data-testid={`switching-card-${item.key}`}
                    className={`rounded-2xl border p-3.5 transition-colors flex flex-col justify-between ${
                      activeView.status === 'not_applicable'
                        ? 'border-black/[0.06] dark:border-white/[0.08] bg-[#F9F9FB] dark:bg-[#2C2C2E]/50'
                        : activeView.isSafeBuffer
                          ? 'border-[#34C759]/30 bg-[#EFFAF3]/70 dark:border-[#30D158]/30 dark:bg-[#11281B]/70'
                          : 'border-[#FF3B30]/30 bg-[#FEF2F2]/70 dark:border-[#FF453A]/30 dark:bg-[#2B1416]/70'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                          {item.label}
                        </span>
                        <span className="text-xs text-slate-400 dark:text-slate-500 shrink-0 tabular-nums">
                          Basis {item.baselineDisplay}
                        </span>
                      </div>

                      <div className="mt-1.5 flex items-baseline justify-between gap-2">
                        <span className="text-base sm:text-lg font-bold font-kpi text-[#1C1C1E] dark:text-white">
                          {badgeText}
                        </span>
                        {bindingHint && (
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 text-right">
                            {bindingHint}
                          </span>
                        )}
                      </div>

                      {/* 3-Criterion Breakdown: NPV · IRR · PI */}
                      <div className="mt-2.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.05] dark:divide-white/[0.06] text-xs">
                        {criterionList.map((crit) => {
                          const isFocused = focusMode === crit.criterion;
                          const isBinding =
                            focusMode === 'combined' && item.bindingCriteria.includes(crit.criterion);
                          const valText = formatSwitchingValueBadge(item.key, crit);
                          return (
                            <div
                              key={crit.criterion}
                              className={`py-1 flex items-center justify-between gap-2 ${
                                isFocused
                                  ? 'font-semibold text-[#1C1C1E] dark:text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <span className="truncate">
                                Sisi {crit.label} ({crit.targetDisplay})
                                {isBinding && item.bindingCriteria.length < 3 ? ' · Terketat' : ''}
                              </span>
                              <span
                                className={`tabular-nums shrink-0 font-semibold ${
                                  crit.status === 'not_applicable'
                                    ? 'text-slate-400 dark:text-slate-500'
                                    : crit.isSafeBuffer
                                      ? 'text-[#15803D] dark:text-[#30D158]'
                                      : 'text-[#C81E1E] dark:text-[#FF6961]'
                                }`}
                              >
                                {valText}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <p className="mt-2 pt-1.5 border-t border-black/[0.05] dark:border-white/[0.06] text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {activeView.interpretation}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </motion.div>
      ) : (
        <motion.div
          key="bep-table"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16, ease: SMOOTH_EASE }}
          className="overflow-x-auto border border-black/[0.06] dark:border-white/[0.1] rounded-2xl"
        >
          <table className="w-full border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-[#F9F9FB] dark:bg-[#2C2C2E] border-b border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300">
                <th className="sticky left-0 z-10 bg-[#F9F9FB] dark:bg-[#2C2C2E] py-2.5 px-2.5 sm:px-3 text-left font-semibold border-r border-slate-200 dark:border-white/[0.1]">
                  <div className="w-[74px] sm:w-auto whitespace-normal sm:whitespace-nowrap leading-snug">
                    Periode
                  </div>
                </th>
                <th className="py-2.5 px-2.5 sm:px-3 text-right font-semibold whitespace-nowrap">
                  Pendapatan Rencana
                </th>
                <th className="py-2.5 px-2.5 sm:px-3 text-right font-semibold whitespace-nowrap">
                  Biaya Ops Tetap
                </th>
                <th className="py-2.5 px-2.5 sm:px-3 text-right font-semibold whitespace-nowrap">
                  Penyusutan
                </th>
                <th className="py-2.5 px-2.5 sm:px-3 text-right font-semibold whitespace-nowrap">
                  BEP Kas (EBITDA=0)
                </th>
                <th className="py-2.5 px-2.5 sm:px-3 text-right font-semibold whitespace-nowrap">
                  BEP EBIT (=0)
                </th>
                <th className="py-2.5 px-2.5 sm:px-3 text-right font-semibold whitespace-nowrap">
                  MoS Kas
                </th>
                <th className="py-2.5 px-2.5 sm:px-3 text-right font-semibold whitespace-nowrap">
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
                  <td className="sticky left-0 z-10 bg-white dark:bg-[#1C1C1E] py-2 px-2.5 sm:px-3 font-medium text-[#1C1C1E] dark:text-white border-r border-slate-100 dark:border-white/[0.08]">
                    <div className="w-[74px] sm:w-auto whitespace-normal sm:whitespace-nowrap leading-snug">
                      Thn {row.yearIndex}{' '}
                      <span className="text-slate-400 font-normal">({row.calendarYear})</span>
                    </div>
                  </td>
                  <td className="py-2 px-2.5 sm:px-3 text-right tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                    {fmtMoney(row.projectedRevenue)}
                  </td>
                  <td className="py-2 px-2.5 sm:px-3 text-right tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {fmtMoney(row.fixedOpex)}
                  </td>
                  <td className="py-2 px-2.5 sm:px-3 text-right tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {fmtMoney(row.depreciation)}
                  </td>
                  <td className="py-2 px-2.5 sm:px-3 text-right tabular-nums font-semibold text-[#007AFF] dark:text-[#64D2FF] whitespace-nowrap">
                    {row.bepEbitdaRevenue !== null ? fmtMoney(row.bepEbitdaRevenue) : '—'}
                  </td>
                  <td className="py-2 px-2.5 sm:px-3 text-right tabular-nums font-semibold text-[#AF52DE] dark:text-[#BF5AF2] whitespace-nowrap">
                    {row.bepEbitRevenue !== null ? fmtMoney(row.bepEbitRevenue) : '—'}
                  </td>
                  <td
                    className={`py-2 px-2.5 sm:px-3 text-right tabular-nums font-semibold whitespace-nowrap ${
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
                    className={`py-2 px-2.5 sm:px-3 text-right tabular-nums font-semibold whitespace-nowrap ${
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
        </motion.div>
      )}
      </AnimatePresence>
    </section>
  );
};
