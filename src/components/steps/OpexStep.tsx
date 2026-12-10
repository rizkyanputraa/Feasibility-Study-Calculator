import React from 'react';
import { Percent } from 'lucide-react';
import type { OperatingLineItem } from '../../types/feasibility';
import { formatPercent, formatRupiah } from '../../utils/formatters';
import { CurrencyInput } from '../CurrencyInput';
import { InfoTooltip } from '../InfoTooltip';
import { IOSSwitch } from '../IOSSwitch';
import { OperatingItemsEditor } from '../OperatingItemsEditor';

interface OpexStepProps {
  opex: OperatingLineItem[];
  duration: number;
  baseYear: number;
  errors: Record<string, string[]>;
  enableRevenueSharing: boolean;
  revenueSharingRate: number;
  revenueSharingError?: string;
  revenueSharingYearly: number[];
  grossRevenueYearly: number[];
  onChange: (opex: OperatingLineItem[]) => void;
  onRevenueSharingChange: (enabled: boolean, rate: number) => void;
}

export const OpexStep: React.FC<OpexStepProps> = ({
  opex,
  duration,
  baseYear,
  errors,
  enableRevenueSharing,
  revenueSharingRate,
  revenueSharingError,
  revenueSharingYearly,
  grossRevenueYearly,
  onChange,
  onRevenueSharingChange,
}) => {
  const totalRevenueSharing = revenueSharingYearly.reduce((sum, v) => sum + v, 0);

  const revenueSharingCard = (
    <div
      data-testid="revenue-sharing-card"
      className="bg-white dark:bg-[#1C1C1E] rounded-[20px] border border-black/[0.06] dark:border-white/[0.1] shadow-[0_2px_12px_rgba(0,0,0,0.03)] dark:shadow-none p-5 sm:p-6 space-y-4 transition-colors"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#AF52DE] to-[#EC4899] text-white flex items-center justify-center shrink-0">
            <Percent className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center">
              <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
                Biaya Revenue Sharing (% Pendapatan Kotor)
              </h3>
              <InfoTooltip
                term="Biaya Revenue Sharing"
                description="Bagi hasil, royalti, atau komisi mitra yang dihitung otomatis sebesar persentase manual dari total seluruh pendapatan kotor setiap tahun, dan mengurangi laba kena pajak."
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Aktifkan jika terdapat skema bagi hasil berdasarkan persentase total pendapatan kotor (omzet) dari seluruh sumber pendapatan.
            </p>
          </div>
        </div>

        <div className="shrink-0">
          <IOSSwitch
            id="revenue-sharing-switch"
            checked={enableRevenueSharing}
            onChange={(checked) => onRevenueSharingChange(checked, revenueSharingRate)}
            label={enableRevenueSharing ? 'Aktif' : 'Nonaktif'}
          />
        </div>
      </div>

      {enableRevenueSharing && (
        <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08] space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-5">
              <label
                htmlFor="revenue-sharing-rate"
                className="block text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
              >
                Persentase Revenue Sharing (%)
              </label>
              <CurrencyInput
                id="revenue-sharing-rate"
                value={revenueSharingRate}
                onChange={(val) => onRevenueSharingChange(true, val)}
                ariaLabel="Persentase revenue sharing dari pendapatan kotor"
                prefix=""
                suffix="%"
                allowDecimal
                min={0}
                max={100}
                error={revenueSharingError}
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Dihitung dari total pendapatan kotor semua sumber (0%–100%).
              </p>
            </div>

            <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-[#F9F9FB] dark:bg-[#2C2C2E]/70 border border-black/[0.04] dark:border-white/[0.08] p-3">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  Tarif Aktif
                </span>
                <span className="text-sm font-bold font-mono tabular-nums text-[#AF52DE] dark:text-[#D8B4FE]">
                  {formatPercent(revenueSharingRate, 2)}
                </span>
              </div>
              <div className="rounded-2xl bg-[#F9F9FB] dark:bg-[#2C2C2E]/70 border border-black/[0.04] dark:border-white/[0.08] p-3">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  Tahun 1 ({baseYear + 1})
                </span>
                <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatRupiah(revenueSharingYearly[0] ?? 0)}
                </span>
              </div>
              <div className="col-span-2 sm:col-span-1 rounded-2xl bg-[#F5F3FF] dark:bg-[#2B1F3D] border border-[#AF52DE]/25 p-3">
                <span className="text-[11px] text-[#7E22CE] dark:text-[#D8B4FE] block">
                  Total {duration} Tahun
                </span>
                <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatRupiah(totalRevenueSharing)}
                </span>
              </div>
            </div>
          </div>

          {/* Per-Year Preview Table */}
          <div className="overflow-x-auto border border-black/[0.06] dark:border-white/[0.08] rounded-xl">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-[#F9F9FB] dark:bg-[#2C2C2E] border-b border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-slate-400">
                  <th className="py-2 px-3 text-left font-medium whitespace-nowrap">
                    Komponen Perhitungan
                  </th>
                  {Array.from({ length: duration }, (_, idx) => (
                    <th key={idx} className="py-2 px-3 text-right font-medium whitespace-nowrap">
                      Thn {idx + 1} ({baseYear + idx + 1})
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                <tr>
                  <td className="py-2 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    Total Pendapatan Kotor
                  </td>
                  {grossRevenueYearly.map((rev, idx) => (
                    <td
                      key={idx}
                      className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap"
                    >
                      {formatRupiah(rev)}
                    </td>
                  ))}
                </tr>
                <tr className="bg-[#F5F3FF]/60 dark:bg-[#2B1F3D]/50 font-semibold">
                  <td className="py-2 px-3 text-slate-900 dark:text-white whitespace-nowrap">
                    Biaya Revenue Sharing ({formatPercent(revenueSharingRate, 1)})
                  </td>
                  {revenueSharingYearly.map((rs, idx) => (
                    <td
                      key={idx}
                      className="py-2 px-3 text-right font-mono tabular-nums text-[#7E22CE] dark:text-[#D8B4FE] whitespace-nowrap"
                    >
                      {formatRupiah(rs)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <OperatingItemsEditor
      kicker="Langkah 4 dari 5 · Operasional Rutin"
      title="4. Biaya Operasional (Multi-Item)"
      subtitle="Tambahkan komponen biaya operasional (gaji, bahan baku, listrik, pemasaran, perawatan), atur eskalasi biaya, serta aktifkan biaya revenue sharing berbasis pendapatan kotor jika diperlukan."
      theme="violet"
      itemNoun="Biaya Operasional"
      defaultNewName="Biaya Operasional"
      emptyTitle="Belum ada biaya operasional"
      emptyDescription="Tambahkan item biaya operasional seperti Gaji, Bahan Baku, Listrik, Pemasaran, atau Perawatan agar perhitungan laba kena pajak dan arus kas akurat."
      addButtonLabel="Tambah Biaya Operasional"
      items={opex}
      duration={duration}
      baseYear={baseYear}
      errors={errors}
      onChange={onChange}
      additionalYearlyCosts={enableRevenueSharing ? revenueSharingYearly : undefined}
      additionalCostLabel={
        enableRevenueSharing
          ? `Revenue Sharing (${formatPercent(revenueSharingRate, 1)})`
          : undefined
      }
      middleSection={revenueSharingCard}
    />
  );
};
