import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type {
  InvestmentItem,
  InvestmentTimingMode,
  ItemInputMode,
} from '../../types/feasibility';
import { computeItemDepreciation, resizeNumberArray } from '../../utils/feasibilityEngine';
import { computeInvestmentAmountsFromUnits } from '../../utils/unitPricing';
import { formatRupiah } from '../../utils/formatters';
import { CurrencyInput } from '../CurrencyInput';
import { InfoTooltip } from '../InfoTooltip';
import { IOSSwitch } from '../IOSSwitch';
import { StepVisualBanner } from '../StepVisualBanner';

interface InvestmentStepProps {
  investments: InvestmentItem[];
  initialWorkingCapital: number;
  returnWorkingCapital: boolean;
  duration: number;
  baseYear: number;
  workingCapitalError?: string;
  errors: Record<string, string[]>;
  onInvestmentsChange: (items: InvestmentItem[]) => void;
  onWorkingCapitalChange: (amount: number, returnAtEnd: boolean) => void;
}

export const InvestmentStep: React.FC<InvestmentStepProps> = ({
  investments,
  initialWorkingCapital,
  returnWorkingCapital,
  duration,
  baseYear,
  workingCapitalError,
  errors,
  onInvestmentsChange,
  onWorkingCapitalChange,
}) => {
  const handleAddInvestment = () => {
    const newItem: InvestmentItem = {
      id: `inv-${Date.now()}`,
      name: `Item Investasi ${investments.length + 1}`,
      timingMode: 'upfront',
      upfrontAmount: 0,
      stagedAmounts: new Array(duration + 1).fill(0),
      isDepreciable: true,
      usefulLife: duration,
      salvageValue: 0,
    };
    onInvestmentsChange([...investments, newItem]);
  };

  const handleDelete = (id: string) => {
    onInvestmentsChange(investments.filter((item) => item.id !== id));
  };

  const updateItem = (id: string, updater: (item: InvestmentItem) => InvestmentItem) => {
    onInvestmentsChange(investments.map((item) => (item.id === id ? updater(item) : item)));
  };

  const schedules = investments.map((item) => computeItemDepreciation(item, duration));
  const totalCapex = schedules.reduce(
    (sum, s) => sum + s.investmentOutflowByYear.reduce((a, b) => a + b, 0),
    0,
  );
  const totalAnnualDepYear1 = schedules.reduce((sum, s) => sum + (s.depreciationByYear[1] ?? 0), 0);

  return (
    <div className="space-y-5">
      <StepVisualBanner
        kicker="Langkah 3 dari 5 · Belanja Modal (CapEx)"
        title="3. Biaya Investasi & Modal Kerja"
        description="Catat aset tetap atau investasi awal (sekaligus di Tahun 0 atau bertahap per tahun), atur penyusutan garis lurus sebagai pengurang pajak, nilai sisa, serta modal kerja."
        theme="amber"
        metricLabel="Total Investasi + Modal Kerja"
        metricValue={formatRupiah(totalCapex + initialWorkingCapital)}
        action={
          <button
            type="button"
            onClick={handleAddInvestment}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#007AFF] text-white text-sm font-medium hover:bg-[#0062CC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#1C1C1E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Tambah Item Investasi</span>
          </button>
        }
      />

      {/* Working Capital Section */}
      <div className="ios-surface p-5 sm:p-6 transition-colors">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-center">
          <div>
            <label
              htmlFor="working-capital"
              className="flex items-center text-sm font-semibold text-[#1C1C1E] dark:text-slate-100 mb-1.5"
            >
              Modal Kerja Awal (Opsional — Tahun ke-0)
              <InfoTooltip
                term="Modal Kerja Awal"
                description="Dana kas awal yang dibutuhkan untuk membiayai operasional harian (stok bahan baku, piutang, kas operasional) sebelum pendapatan masuk."
              />
            </label>
            <CurrencyInput
              id="working-capital"
              value={initialWorkingCapital}
              onChange={(val) => onWorkingCapitalChange(val, returnWorkingCapital)}
              ariaLabel="Modal kerja awal tahun ke-0"
              min={0}
              error={workingCapitalError}
            />
          </div>

          <div className="md:pt-5">
            <IOSSwitch
              id="return-wc-switch"
              checked={returnWorkingCapital}
              onChange={(checked) => onWorkingCapitalChange(initialWorkingCapital, checked)}
              label={`Modal kerja dikembalikan di akhir proyek (Tahun ${duration})`}
              description="Jika aktif, nilai modal kerja awal masuk kembali sebagai arus kas positif pada tahun terakhir."
            />
          </div>
        </div>
      </div>

      {/* Investment Items */}
      {investments.length === 0 ? (
        <div className="ios-surface p-10 text-center">
          <h3 className="text-base font-semibold text-[#1C1C1E] dark:text-white">
            Belum ada item investasi
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            Tambahkan item investasi seperti Tanah, Bangunan, Mesin, atau Perizinan untuk menghitung kebutuhan modal dan penyusutan.
          </p>
          <button
            type="button"
            onClick={handleAddInvestment}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-[13px] bg-[#007AFF] text-white text-sm font-semibold hover:bg-[#0062CC] active:scale-[0.98] transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Tambah Item Investasi</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {investments.map((item, idx) => {
            const sched = schedules[idx];
            const itemTotal = sched.investmentOutflowByYear.reduce((a, b) => a + b, 0);
            const itemErrors = errors[item.id] ?? [];

            return (
              <div
                key={item.id}
                className="ios-surface p-5 sm:p-6 transition-colors"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor={`inv-name-${item.id}`}
                      className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Nama Aset / Investasi #{idx + 1}
                    </label>
                    <input
                      id={`inv-name-${item.id}`}
                      type="text"
                      value={item.name}
                      onChange={(e) =>
                        updateItem(item.id, (prev) => ({ ...prev, name: e.target.value }))
                      }
                      placeholder="Contoh: Mesin Produksi, Tanah, Bangunan"
                      className="w-full max-w-md rounded-[13px] border border-black/[0.07] dark:border-white/[0.11] bg-[#F5F5F7] dark:bg-[#2C2C2E] focus:bg-white dark:focus:bg-[#3A3A3C] px-3.5 py-2.5 text-sm font-semibold text-[#1C1C1E] dark:text-white focus:outline-none focus:border-[#007AFF] focus:ring-[3px] focus:ring-[#007AFF]/20 transition-all"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <div className="text-right">
                      <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Total Investasi Item
                      </span>
                      <span className="text-sm sm:text-[15px] font-bold font-mono tabular-nums text-[#1C1C1E] dark:text-white">
                        {formatRupiah(itemTotal)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      aria-label={`Hapus ${item.name || 'Item Investasi'}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-[12px] bg-[#FF3B30]/[0.09] dark:bg-[#FF453A]/[0.15] text-[#C81E1E] dark:text-[#FF6961] text-xs font-semibold hover:bg-[#FF3B30]/16 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>

                {itemErrors.length > 0 && (
                  <div className="mt-3 rounded-[13px] bg-[#FF3B30]/[0.08] border border-[#FF3B30]/25 px-3.5 py-2.5 text-xs text-[#C81E1E] dark:text-[#FF6961]">
                    {itemErrors.map((err, i) => (
                      <p key={i}>{err}</p>
                    ))}
                  </div>
                )}

                {/* Input Mode: Direct vs Unit x Price */}
                <div className="mt-4 bg-[#F5F5F7]/85 dark:bg-[#2C2C2E]/65 rounded-[16px] px-4 py-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Metode Input:
                      </span>
                      <div className="inline-flex items-center gap-1 p-1 bg-[#E5E5EA]/90 dark:bg-[#1C1C1E] rounded-[12px]">
                        {(
                          [
                            { id: 'direct', label: 'Nominal Langsung (Rp)' },
                            { id: 'unit_price', label: 'Jumlah Unit × Harga Satuan' },
                          ] as { id: ItemInputMode; label: string }[]
                        ).map((opt) => {
                          const active = (item.inputMode ?? 'direct') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                updateItem(item.id, (prev) => {
                                  if (opt.id === 'unit_price') {
                                    const unitPrice = prev.unitPrice ?? 0;
                                    const hasNonZeroUpfrontQty = (prev.upfrontQuantity ?? 0) > 0;
                                    const upfrontQty = hasNonZeroUpfrontQty
                                      ? prev.upfrontQuantity ?? 0
                                      : unitPrice > 0
                                      ? Math.round(prev.upfrontAmount / unitPrice)
                                      : 0;
                                    const hasNonZeroStagedQtys = Boolean(
                                      prev.stagedQuantities &&
                                        prev.stagedQuantities.some((q) => q > 0),
                                    );
                                    const stagedQtys = hasNonZeroStagedQtys
                                      ? resizeNumberArray(
                                          prev.stagedQuantities!,
                                          duration + 1,
                                          0,
                                        )
                                      : unitPrice > 0
                                      ? resizeNumberArray(
                                          prev.stagedAmounts.map((v) =>
                                            Math.round(v / unitPrice),
                                          ),
                                          duration + 1,
                                          0,
                                        )
                                      : new Array(duration + 1).fill(0);
                                    return {
                                      ...prev,
                                      inputMode: 'unit_price',
                                      unitLabel: prev.unitLabel ?? 'unit',
                                      unitPrice,
                                      upfrontQuantity: upfrontQty,
                                      stagedQuantities: stagedQtys,
                                      upfrontAmount: Math.round(upfrontQty * unitPrice),
                                      stagedAmounts: computeInvestmentAmountsFromUnits(
                                        stagedQtys,
                                        unitPrice,
                                        duration,
                                      ),
                                    };
                                  }
                                  return {
                                    ...prev,
                                    inputMode: 'direct',
                                  };
                                })
                              }
                              className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-[9px] transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                                active
                                  ? 'bg-white dark:bg-[#3A3A3C] text-slate-900 dark:text-white shadow-[0_1px_3px_rgba(0,0,0,0.12)]'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {item.inputMode === 'unit_price' && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Total Investasi = Jumlah Unit × Harga Satuan Aset
                      </span>
                    )}
                  </div>

                  {item.inputMode === 'unit_price' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-200/70 dark:border-white/[0.08]">
                      <div>
                        <label
                          htmlFor={`inv-unit-price-${item.id}`}
                          className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                        >
                          Harga Satuan Aset (Rp)
                        </label>
                        <CurrencyInput
                          id={`inv-unit-price-${item.id}`}
                          value={item.unitPrice ?? 0}
                          onChange={(newPrice) =>
                            updateItem(item.id, (prev) => {
                              const upfrontQty = prev.upfrontQuantity ?? 0;
                              const stagedQtys = resizeNumberArray(
                                prev.stagedQuantities ?? [],
                                duration + 1,
                                0,
                              );
                              return {
                                ...prev,
                                unitPrice: newPrice,
                                upfrontQuantity: upfrontQty,
                                stagedQuantities: stagedQtys,
                                upfrontAmount: Math.round(upfrontQty * newPrice),
                                stagedAmounts: computeInvestmentAmountsFromUnits(
                                  stagedQtys,
                                  newPrice,
                                  duration,
                                ),
                              };
                            })
                          }
                          ariaLabel={`Harga satuan aset ${item.name}`}
                          min={0}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`inv-unit-label-${item.id}`}
                          className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                        >
                          Nama Satuan (Opsional)
                        </label>
                        <input
                          id={`inv-unit-label-${item.id}`}
                          type="text"
                          value={item.unitLabel ?? ''}
                          onChange={(e) =>
                            updateItem(item.id, (prev) => ({
                              ...prev,
                              unitLabel: e.target.value,
                            }))
                          }
                          placeholder="unit, mesin, m², lisensi"
                          className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1C1C1E] px-3.5 py-2.5 min-h-[44px] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/20 transition-colors"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Timing Mode & Depreciation Options */}
                <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-5">
                    <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                      Waktu Pengeluaran Investasi
                    </span>
                    <div className="inline-flex items-center gap-1 p-1 bg-[#E5E5EA]/90 dark:bg-[#2C2C2E] rounded-[12px]">
                      {(
                        [
                          { id: 'upfront', label: 'Sekaligus di awal (Thn 0)' },
                          { id: 'staged', label: 'Bertahap (per tahun)' },
                        ] as { id: InvestmentTimingMode; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updateItem(item.id, (prev) => ({
                              ...prev,
                              timingMode: opt.id,
                              stagedAmounts: resizeNumberArray(
                                prev.stagedAmounts,
                                duration + 1,
                                0,
                              ),
                              stagedQuantities: resizeNumberArray(
                                prev.stagedQuantities ?? [],
                                duration + 1,
                                0,
                              ),
                            }))
                          }
                          className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-[9px] transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                            item.timingMode === opt.id
                              ? 'bg-white dark:bg-[#3A3A3C] text-slate-900 dark:text-white shadow-[0_1px_3px_rgba(0,0,0,0.12)]'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {item.timingMode === 'upfront' &&
                      (item.inputMode === 'unit_price' ? (
                        <div className="mt-3 space-y-2.5 max-w-xs">
                          <div>
                            <label
                              htmlFor={`inv-upfront-qty-${item.id}`}
                              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                            >
                              Jumlah Unit (Tahun 0)
                            </label>
                            <CurrencyInput
                              id={`inv-upfront-qty-${item.id}`}
                              value={item.upfrontQuantity ?? 0}
                              onChange={(newQty) =>
                                updateItem(item.id, (prev) => ({
                                  ...prev,
                                  upfrontQuantity: newQty,
                                  upfrontAmount: Math.round(newQty * (prev.unitPrice ?? 0)),
                                }))
                              }
                              ariaLabel={`Jumlah unit awal ${item.name}`}
                              prefix=""
                              suffix={item.unitLabel?.trim() || 'unit'}
                              allowDecimal
                              min={0}
                            />
                          </div>
                          <div className="rounded-xl bg-[#F9F9FB] dark:bg-[#2C2C2E]/70 border border-black/[0.05] dark:border-white/[0.08] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                            <span className="text-slate-500 dark:text-slate-400">
                              Total Awal (Thn 0):
                            </span>
                            <span className="font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                              {formatRupiah(item.upfrontAmount)}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3 max-w-xs">
                          <label
                            htmlFor={`inv-upfront-${item.id}`}
                            className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                          >
                            Nominal Investasi Awal (Tahun 0)
                          </label>
                          <CurrencyInput
                            id={`inv-upfront-${item.id}`}
                            value={item.upfrontAmount}
                            onChange={(val) =>
                              updateItem(item.id, (prev) => ({
                                ...prev,
                                upfrontAmount: val,
                              }))
                            }
                            ariaLabel={`Nominal investasi awal ${item.name}`}
                            min={0}
                          />
                        </div>
                      ))}
                  </div>

                  {/* Depreciation Settings */}
                  <div className="lg:col-span-7 bg-[#F5F5F7]/85 dark:bg-[#2C2C2E]/65 rounded-[16px] p-4 space-y-3">
                    <IOSSwitch
                      id={`dep-switch-${item.id}`}
                      checked={item.isDepreciable}
                      onChange={(checked) =>
                        updateItem(item.id, (prev) => ({
                          ...prev,
                          isDepreciable: checked,
                        }))
                      }
                      label="Hitung Penyusutan Garis Lurus (Pengurang Pajak)"
                      description={
                        item.isDepreciable
                          ? `Estimasi penyusutan Thn 1: ${formatRupiah(sched.depreciationByYear[1] ?? 0)}/thn`
                          : 'Aset tidak disusutkan (misalnya Tanah atau Perizinan).'
                      }
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
                      <div>
                        <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                          Umur Ekonomis (Tahun)
                        </label>
                        <CurrencyInput
                          value={item.usefulLife}
                          onChange={(val) =>
                            updateItem(item.id, (prev) => ({
                              ...prev,
                              usefulLife: Math.max(1, Math.round(val || 1)),
                            }))
                          }
                          ariaLabel={`Umur ekonomis ${item.name}`}
                          prefix=""
                          suffix="thn"
                          min={1}
                          max={50}
                          disabled={!item.isDepreciable}
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                          Nilai Sisa / Residu (Opsional, Thn {duration})
                        </label>
                        <CurrencyInput
                          value={item.salvageValue}
                          onChange={(val) =>
                            updateItem(item.id, (prev) => ({
                              ...prev,
                              salvageValue: val,
                            }))
                          }
                          ariaLabel={`Nilai sisa ${item.name}`}
                          min={0}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Staged Investment Yearly Table */}
                {item.timingMode === 'staged' && (
                  <div className="mt-4 overflow-x-auto pb-1">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-slate-400">
                          <th className="py-2 pr-3 text-left font-medium whitespace-nowrap min-w-[130px]">
                            Investasi Bertahap
                          </th>
                          {Array.from({ length: duration + 1 }, (_, t) => (
                            <th
                              key={t}
                              className="py-2 px-2 text-right font-medium whitespace-nowrap min-w-[140px]"
                            >
                              Thn {t} ({baseYear + t})
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                        {item.inputMode === 'unit_price' ? (
                          <>
                            <tr>
                              <td className="py-2.5 pr-3 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                Jumlah ({item.unitLabel?.trim() || 'unit'})
                              </td>
                              {Array.from({ length: duration + 1 }, (_, t) => (
                                <td key={t} className="py-2 px-1.5">
                                  <CurrencyInput
                                    value={item.stagedQuantities?.[t] ?? 0}
                                    onChange={(newQty) =>
                                      updateItem(item.id, (prev) => {
                                        const nextQtys = resizeNumberArray(
                                          prev.stagedQuantities ?? [],
                                          duration + 1,
                                          0,
                                        );
                                        nextQtys[t] = newQty;
                                        return {
                                          ...prev,
                                          stagedQuantities: nextQtys,
                                          stagedAmounts: computeInvestmentAmountsFromUnits(
                                            nextQtys,
                                            prev.unitPrice ?? 0,
                                            duration,
                                          ),
                                        };
                                      })
                                    }
                                    ariaLabel={`Jumlah ${item.name} bertahap Tahun ${t}`}
                                    prefix=""
                                    suffix={item.unitLabel?.trim() || undefined}
                                    allowDecimal
                                    min={0}
                                  />
                                </td>
                              ))}
                            </tr>
                            <tr className="bg-[#F9F9FB] dark:bg-[#2C2C2E]/60">
                              <td className="py-2.5 pr-3 font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                Nominal (Unit × Harga)
                              </td>
                              {Array.from({ length: duration + 1 }, (_, t) => (
                                <td
                                  key={t}
                                  className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap"
                                >
                                  {formatRupiah(item.stagedAmounts[t] ?? 0)}
                                </td>
                              ))}
                            </tr>
                          </>
                        ) : (
                          <tr>
                            <td className="py-2.5 pr-3 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              Nominal (Rp)
                            </td>
                            {Array.from({ length: duration + 1 }, (_, t) => (
                              <td key={t} className="py-2 px-1.5">
                                <CurrencyInput
                                  value={item.stagedAmounts[t] ?? 0}
                                  onChange={(val) =>
                                    updateItem(item.id, (prev) => {
                                      const next = resizeNumberArray(
                                        prev.stagedAmounts,
                                        duration + 1,
                                        0,
                                      );
                                      next[t] = val;
                                      return { ...prev, stagedAmounts: next };
                                    })
                                  }
                                  ariaLabel={`${item.name} bertahap Tahun ${t}`}
                                  min={0}
                                />
                              </td>
                            ))}
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}

          {/* Investment Summary Strip */}
          <div className="ios-surface p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-xs text-slate-500 dark:text-slate-400 block">
                Total Investasi Aset + Modal Kerja
              </span>
              <span className="text-base font-bold font-mono tabular-nums text-[#1C1C1E] dark:text-white">
                {formatRupiah(totalCapex + initialWorkingCapital)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-xs text-slate-500 dark:text-slate-400 block">
                Estimasi Penyusutan Tahun 1
              </span>
              <span className="text-base font-bold font-mono tabular-nums text-[#1C1C1E] dark:text-white">
                {formatRupiah(totalAnnualDepYear1)} / thn
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
