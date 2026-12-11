import React from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Wallet,
  TrendingUp,
  Clock,
  BarChart3,
} from 'lucide-react';
import type { FeasibilityResult } from '../types/feasibility';
import { formatIndex, formatPercent, formatRupiah } from '../utils/formatters';
import { InfoTooltip } from './InfoTooltip';

interface SummaryBarProps {
  result: FeasibilityResult;
  discountRate: number;
  projectName: string;
}

const StatusTag: React.FC<{ feasible: boolean; labelOverride?: string }> = ({
  feasible,
  labelOverride,
}) => {
  const label = labelOverride ?? (feasible ? 'LAYAK' : 'TIDAK LAYAK');
  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 ${
        feasible
          ? 'text-[#15803D] dark:text-[#30D158]'
          : 'text-[#C81E1E] dark:text-[#FF6961]'
      }`}
    >
      {feasible ? (
        <CheckCircle2 className="w-3.5 h-3.5 text-[#34C759] dark:text-[#30D158] shrink-0" aria-hidden="true" />
      ) : (
        <AlertCircle className="w-3.5 h-3.5 text-[#FF3B30] dark:text-[#FF453A] shrink-0" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
};

export const SummaryBar: React.FC<SummaryBarProps> = ({
  result,
  discountRate,
  projectName,
}) => {
  return (
    <section
      aria-label="Ringkasan Indikator Kelayakan Real-Time"
      className="bg-white/85 dark:bg-[#1C1C1E]/85 backdrop-blur-2xl border-b border-black/[0.06] dark:border-white/[0.08] md:sticky md:top-0 md:z-30 print:hidden transition-colors"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 sm:py-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-[#1C1C1E] dark:text-white truncate max-w-[240px] sm:max-w-md tracking-tight">
              {projectName.trim() || 'Proyek Tanpa Nama'}
            </span>
            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
              •
            </span>
            <span className="font-kpi tabular-nums text-[11px] font-medium text-slate-500 dark:text-slate-400">
              WACC {formatPercent(discountRate, 1)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Status Proyek:</span>
            <StatusTag feasible={result.overallFeasible} />
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          {/* 1. NPV */}
          <div
            data-testid="kpi-npv"
            className={`rounded-[18px] border px-3 py-2.5 sm:px-4 sm:py-3 transition-all duration-150 ${
              result.isNpvFeasible
                ? 'border-[#34C759]/30 bg-gradient-to-br from-[#F2FBF5] to-white dark:border-[#30D158]/30 dark:from-[#12261B] dark:to-[#1C1C1E] shadow-[0_2px_10px_rgba(52,199,89,0.06)] dark:shadow-none'
                : 'border-[#FF3B30]/30 bg-gradient-to-br from-[#FFF5F5] to-white dark:border-[#FF453A]/30 dark:from-[#291517] dark:to-[#1C1C1E] shadow-[0_2px_10px_rgba(255,59,48,0.06)] dark:shadow-none'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 shrink-0">
                <span className="hidden sm:inline-flex items-center justify-center w-6 h-6 rounded-[8px] bg-gradient-to-br from-[#007AFF] to-[#0055D4] text-white shadow-xs">
                  <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <span>NPV</span>
                <InfoTooltip
                  term="Net Present Value (NPV)"
                  description="Selisih antara nilai sekarang arus kas masuk bersih dan nilai sekarang investasi awal. Proyek layak jika NPV > Rp 0."
                />
              </span>
              <StatusTag feasible={result.isNpvFeasible} />
            </div>
            <p className="mt-1.5 text-sm sm:text-[17px] leading-snug font-bold font-kpi tabular-nums tracking-tight text-[#1C1C1E] dark:text-white truncate">
              {formatRupiah(result.npv)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              Ambang batas: &gt; Rp 0
            </p>
          </div>

          {/* 2. IRR */}
          <div
            data-testid="kpi-irr"
            className={`rounded-[18px] border px-3 py-2.5 sm:px-4 sm:py-3 transition-all duration-150 ${
              result.isIrrFeasible
                ? 'border-[#34C759]/30 bg-gradient-to-br from-[#F2FBF5] to-white dark:border-[#30D158]/30 dark:from-[#12261B] dark:to-[#1C1C1E] shadow-[0_2px_10px_rgba(52,199,89,0.06)] dark:shadow-none'
                : 'border-[#FF3B30]/30 bg-gradient-to-br from-[#FFF5F5] to-white dark:border-[#FF453A]/30 dark:from-[#291517] dark:to-[#1C1C1E] shadow-[0_2px_10px_rgba(255,59,48,0.06)] dark:shadow-none'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 shrink-0">
                <span className="hidden sm:inline-flex items-center justify-center w-6 h-6 rounded-[8px] bg-gradient-to-br from-[#AF52DE] to-[#7C3AED] text-white shadow-xs">
                  <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <span>IRR</span>
                <InfoTooltip
                  term="Internal Rate of Return (IRR)"
                  description="Tingkat pengembalian tahunan proyek yang membuat NPV tepat sama dengan nol. Proyek layak jika IRR lebih tinggi dari Discount Rate / WACC."
                />
              </span>
              <StatusTag
                feasible={result.isIrrFeasible}
                labelOverride={
                  result.irr.value === null
                    ? 'TIDAK LAYAK'
                    : result.isIrrFeasible
                    ? 'LAYAK'
                    : 'TIDAK LAYAK'
                }
              />
            </div>
            <p className="mt-1.5 text-sm sm:text-[17px] leading-snug font-bold font-kpi tabular-nums tracking-tight text-[#1C1C1E] dark:text-white truncate">
              {result.irr.value !== null ? formatPercent(result.irr.value) : 'Tidak ditemukan'}
            </p>
            <p
              className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate"
              title={result.irr.message}
            >
              {result.irr.value !== null
                ? `WACC ${formatPercent(discountRate, 1)}`
                : 'Arus kas belum konvergen'}
            </p>
          </div>

          {/* 3. Payback Period */}
          <div
            data-testid="kpi-payback"
            className={`rounded-[18px] border px-3 py-2.5 sm:px-4 sm:py-3 transition-all duration-150 ${
              result.isPaybackFeasible
                ? 'border-[#34C759]/30 bg-gradient-to-br from-[#F2FBF5] to-white dark:border-[#30D158]/30 dark:from-[#12261B] dark:to-[#1C1C1E] shadow-[0_2px_10px_rgba(52,199,89,0.06)] dark:shadow-none'
                : 'border-[#FF3B30]/30 bg-gradient-to-br from-[#FFF5F5] to-white dark:border-[#FF453A]/30 dark:from-[#291517] dark:to-[#1C1C1E] shadow-[0_2px_10px_rgba(255,59,48,0.06)] dark:shadow-none'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 shrink-0">
                <span className="hidden sm:inline-flex items-center justify-center w-6 h-6 rounded-[8px] bg-gradient-to-br from-[#FF9500] to-[#E67700] text-white shadow-xs">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <span className="sm:hidden">Payback</span>
                <span className="hidden sm:inline">Payback Period</span>
                <InfoTooltip
                  term="Payback Period (Sederhana & Terdiskonto)"
                  description="Waktu yang dibutuhkan hingga akumulasi arus kas bersih menutup modal investasi awal. Terdiskonto memperhitungkan nilai waktu uang (WACC)."
                />
              </span>
              <StatusTag feasible={result.isPaybackFeasible} />
            </div>
            <p className="mt-1.5 text-sm sm:text-[17px] leading-snug font-bold font-kpi tabular-nums tracking-tight text-[#1C1C1E] dark:text-white truncate">
              {result.simplePayback.formatted}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              Terdiskonto:{' '}
              <span className="font-kpi tabular-nums">{result.discountedPayback.formatted}</span>
            </p>
          </div>

          {/* 4. Profitability Index */}
          <div
            data-testid="kpi-pi"
            className={`rounded-[18px] border px-3 py-2.5 sm:px-4 sm:py-3 transition-all duration-150 ${
              result.isPiFeasible
                ? 'border-[#34C759]/30 bg-gradient-to-br from-[#F2FBF5] to-white dark:border-[#30D158]/30 dark:from-[#12261B] dark:to-[#1C1C1E] shadow-[0_2px_10px_rgba(52,199,89,0.06)] dark:shadow-none'
                : 'border-[#FF3B30]/30 bg-gradient-to-br from-[#FFF5F5] to-white dark:border-[#FF453A]/30 dark:from-[#291517] dark:to-[#1C1C1E] shadow-[0_2px_10px_rgba(255,59,48,0.06)] dark:shadow-none'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 shrink-0">
                <span className="hidden sm:inline-flex items-center justify-center w-6 h-6 rounded-[8px] bg-gradient-to-br from-[#34C759] to-[#16A34A] text-white shadow-xs">
                  <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <span className="sm:hidden">PI</span>
                <span className="hidden sm:inline">Profitability Index</span>
                <InfoTooltip
                  term="Profitability Index (PI)"
                  description="Rasio nilai sekarang arus kas masuk operasional terhadap nilai sekarang total investasi. Proyek layak jika PI > 1,00x."
                />
              </span>
              <StatusTag feasible={result.isPiFeasible} />
            </div>
            <p className="mt-1.5 text-sm sm:text-[17px] leading-snug font-bold font-kpi tabular-nums tracking-tight text-[#1C1C1E] dark:text-white truncate">
              {formatIndex(result.pi)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              Ambang batas: &gt; 1,00x
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
