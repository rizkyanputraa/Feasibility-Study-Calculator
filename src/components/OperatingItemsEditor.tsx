import React, { useState } from 'react';
import { Plus, Trash2, CopyCheck, Layers } from 'lucide-react';
import type { EscalationMode, OperatingLineItem } from '../types/feasibility';
import { computeEscalatedSeries, resizeNumberArray } from '../utils/feasibilityEngine';
import { formatRupiah } from '../utils/formatters';
import { CurrencyInput } from './CurrencyInput';
import { IOSSwitch } from './IOSSwitch';
import { StepVisualBanner, type BannerTheme } from './StepVisualBanner';

interface OperatingItemsEditorProps {
  kicker: string;
  title: string;
  subtitle: string;
  theme: BannerTheme;
  itemNoun: string;
  defaultNewName: string;
  emptyTitle: string;
  emptyDescription: string;
  addButtonLabel: string;
  items: OperatingLineItem[];
  duration: number;
  baseYear: number;
  errors: Record<string, string[]>;
  onChange: (items: OperatingLineItem[]) => void;
  additionalYearlyCosts?: number[];
  additionalCostLabel?: string;
  middleSection?: React.ReactNode;
}

export const OperatingItemsEditor: React.FC<OperatingItemsEditorProps> = ({
  kicker,
  title,
  subtitle,
  theme,
  itemNoun,
  defaultNewName,
  emptyTitle,
  emptyDescription,
  addButtonLabel,
  items,
  duration,
  baseYear,
  errors,
  onChange,
  additionalYearlyCosts,
  additionalCostLabel,
  middleSection,
}) => {
  const [globalMode, setGlobalMode] = useState<EscalationMode>('fixed');
  const [globalFixedRate, setGlobalFixedRate] = useState<number>(5);
  const [globalAppliedMessage, setGlobalAppliedMessage] = useState<string>('');

  const handleAddItem = () => {
    const newId = `${itemNoun.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}`;
    const newItem: OperatingLineItem = {
      id: newId,
      name: `${defaultNewName} ${items.length + 1}`,
      yearlyValues: new Array(duration).fill(0),
      hasManualPerYearEdits: false,
      applyEscalationToManual: false,
      escalationMode: 'fixed',
      fixedEscalationRate: 5,
      customEscalationRates: resizeNumberArray([0], duration, 5),
    };
    onChange([...items, newItem]);
  };

  const handleDeleteItem = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  const updateItem = (id: string, updater: (item: OperatingLineItem) => OperatingLineItem) => {
    onChange(items.map((item) => (item.id === id ? updater(item) : item)));
  };

  const handleQuickFillFromYear1 = (id: string) => {
    updateItem(id, (item) => {
      const year1Val = item.yearlyValues[0] ?? 0;
      return {
        ...item,
        yearlyValues: new Array(duration).fill(year1Val),
        hasManualPerYearEdits: false,
        applyEscalationToManual: false,
      };
    });
  };

  const handleApplyGlobalEscalation = () => {
    const updated = items.map((item) => ({
      ...item,
      escalationMode: globalMode,
      fixedEscalationRate: globalMode === 'fixed' ? globalFixedRate : item.fixedEscalationRate,
      customEscalationRates:
        globalMode === 'fixed'
          ? resizeNumberArray([0], duration, globalFixedRate)
          : resizeNumberArray([0], duration, 0),
    }));
    onChange(updated);
    setGlobalAppliedMessage(
      `Eskalasi "${
        globalMode === 'fixed'
          ? `Tetap ${globalFixedRate}%/thn`
          : globalMode === 'custom'
          ? 'Berbeda tiap tahun'
          : 'Tanpa eskalasi'
      }" diterapkan ke semua ${items.length} item.`,
    );
    window.setTimeout(() => setGlobalAppliedMessage(''), 4000);
  };

  // Compute totals across all items (plus any additional revenue-linked costs) per year
  const escalatedPerItem = items.map((item) => computeEscalatedSeries(item, duration));
  const additionalTotal = additionalYearlyCosts
    ? additionalYearlyCosts.reduce((sum, v) => sum + (v ?? 0), 0)
    : 0;
  const yearlyTotals = Array.from({ length: duration }, (_, idx) => {
    const fixedSum = escalatedPerItem.reduce((sum, series) => sum + (series[idx] ?? 0), 0);
    return fixedSum + (additionalYearlyCosts?.[idx] ?? 0);
  });
  const grandTotal = yearlyTotals.reduce((sum, v) => sum + v, 0);

  return (
    <div className="space-y-5">
      <StepVisualBanner
        kicker={kicker}
        title={title}
        description={subtitle}
        theme={theme}
        metricLabel={`Akumulasi ${duration} Tahun`}
        metricValue={formatRupiah(grandTotal)}
        action={
          <button
            type="button"
            onClick={handleAddItem}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#007AFF] hover:bg-[#0062CC] text-white text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#1C1C1E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{addButtonLabel}</span>
          </button>
        }
      />

      {middleSection}

      {/* Global Escalation Bar */}
      {items.length > 0 && (
        <div className="bg-white dark:bg-[#1C1C1E] rounded-[20px] border border-black/[0.06] dark:border-white/[0.1] shadow-[0_2px_12px_rgba(0,0,0,0.03)] dark:shadow-none p-4 sm:p-5 transition-colors">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 min-w-0">
              <Layers className="w-4 h-4 text-[#007AFF] dark:text-[#0A84FF] shrink-0" aria-hidden="true" />
              <div className="truncate">
                <span className="font-semibold text-slate-900 dark:text-white">Eskalasi Global: </span>
                <span className="text-slate-600 dark:text-slate-400 text-xs sm:text-sm">
                  Samakan kenaikan untuk seluruh item.
                </span>
              </div>
            </div>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
              <select
                aria-label={`Mode eskalasi global untuk ${itemNoun}`}
                value={globalMode}
                onChange={(e) => setGlobalMode(e.target.value as EscalationMode)}
                className="rounded-xl border border-black/[0.08] dark:border-white/[0.12] bg-[#F9F9FB] dark:bg-[#2C2C2E] px-3 py-2 min-h-[44px] text-xs sm:text-sm text-slate-800 dark:text-white focus:outline-none focus:border-[#007AFF]"
              >
                <option value="fixed">Tetap per tahun (%)</option>
                <option value="custom">Berbeda tiap tahun</option>
                <option value="none">Tanpa eskalasi</option>
              </select>

              {globalMode === 'fixed' && (
                <div className="w-24">
                  <CurrencyInput
                    value={globalFixedRate}
                    onChange={(val) => setGlobalFixedRate(val)}
                    ariaLabel="Persentase eskalasi global"
                    prefix=""
                    suffix="%"
                    allowDecimal
                    min={-100}
                    max={500}
                  />
                </div>
              )}

              <button
                type="button"
                onClick={handleApplyGlobalEscalation}
                className="px-4 py-2 min-h-[44px] rounded-xl border border-black/[0.08] dark:border-white/[0.12] bg-[#F2F2F7] dark:bg-[#2C2C2E] text-xs sm:text-sm font-medium text-[#007AFF] dark:text-[#0A84FF] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Terapkan ke Semua Item
              </button>
            </div>
          </div>
          {globalAppliedMessage && (
            <p className="mt-2.5 text-xs text-[#15803D] dark:text-[#30D158] font-medium">
              {globalAppliedMessage}
            </p>
          )}
        </div>
      )}

      {/* Empty State */}
      {items.length === 0 ? (
        <div className="bg-white dark:bg-[#1C1C1E] rounded-[20px] border border-black/[0.06] dark:border-white/[0.1] shadow-[0_2px_12px_rgba(0,0,0,0.03)] dark:shadow-none p-10 text-center">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">{emptyTitle}</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            {emptyDescription}
          </p>
          <button
            type="button"
            onClick={handleAddItem}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#007AFF] text-white text-sm font-medium hover:bg-[#0062CC] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{addButtonLabel}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item, itemIdx) => {
            const effectiveSeries = escalatedPerItem[itemIdx] ?? [];
            const itemTotal = effectiveSeries.reduce((sum, v) => sum + v, 0);
            const itemErrors = errors[item.id] ?? [];

            return (
              <div
                key={item.id}
                className="bg-white dark:bg-[#1C1C1E] rounded-[20px] border border-black/[0.06] dark:border-white/[0.1] shadow-[0_2px_12px_rgba(0,0,0,0.03)] dark:shadow-none p-5 sm:p-6 transition-colors"
              >
                {/* Item Header Row */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor={`item-name-${item.id}`}
                      className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Nama {itemNoun} #{itemIdx + 1}
                    </label>
                    <input
                      id={`item-name-${item.id}`}
                      type="text"
                      value={item.name}
                      onChange={(e) =>
                        updateItem(item.id, (prev) => ({ ...prev, name: e.target.value }))
                      }
                      placeholder={`Nama ${itemNoun.toLowerCase()}`}
                      className="w-full max-w-md rounded-xl border border-black/[0.08] dark:border-white/[0.12] bg-[#F9F9FB] dark:bg-[#2C2C2E] focus:bg-white dark:focus:bg-[#3A3A3C] px-3.5 py-2.5 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/20 transition-colors"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="text-right">
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Total Proyeksi ({duration} Thn)
                      </span>
                      <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatRupiah(itemTotal)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleQuickFillFromYear1(item.id)}
                      title="Salin nilai Tahun 1 ke seluruh tahun berikutnya"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl border border-black/[0.08] dark:border-white/[0.12] bg-[#F2F2F7] dark:bg-[#2C2C2E] text-xs font-medium text-[#007AFF] dark:text-[#0A84FF] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <CopyCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Isi Cepat dari Thn 1</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item.id)}
                      aria-label={`Hapus ${item.name || itemNoun}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl border border-[#FF3B30]/25 bg-[#FF3B30]/[0.08] text-[#C81E1E] dark:text-[#FF6961] text-xs font-medium hover:bg-[#FF3B30]/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>

                {itemErrors.length > 0 && (
                  <div className="mt-3 rounded-xl bg-[#FF3B30]/[0.08] border border-[#FF3B30]/25 px-3.5 py-2.5 text-xs text-[#C81E1E] dark:text-[#FF6961]">
                    {itemErrors.map((err, i) => (
                      <p key={i}>{err}</p>
                    ))}
                  </div>
                )}

                {/* Escalation Controls (iOS Segmented Control) */}
                <div className="mt-4 flex flex-col gap-3 bg-[#F9F9FB] dark:bg-[#2C2C2E]/60 rounded-2xl px-4 py-3.5 border border-black/[0.04] dark:border-white/[0.06]">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      Mode Eskalasi:
                    </span>
                    <div className="inline-flex items-center gap-1 p-1 bg-[#E5E5EA]/90 dark:bg-[#1C1C1E] rounded-[12px]">
                      {(
                        [
                          { id: 'fixed', label: 'Tetap / thn' },
                          { id: 'custom', label: 'Berbeda tiap thn' },
                          { id: 'none', label: 'Tanpa eskalasi' },
                        ] as const
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() =>
                            updateItem(item.id, (prev) => ({
                              ...prev,
                              escalationMode: mode.id,
                            }))
                          }
                          className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-[9px] transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                            item.escalationMode === mode.id
                              ? 'bg-white dark:bg-[#3A3A3C] text-slate-900 dark:text-white shadow-[0_1px_3px_rgba(0,0,0,0.12)]'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>

                    {item.escalationMode === 'fixed' && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-600 dark:text-slate-300">
                          Kenaikan:
                        </span>
                        <div className="w-24">
                          <CurrencyInput
                            value={item.fixedEscalationRate}
                            onChange={(val) =>
                              updateItem(item.id, (prev) => ({
                                ...prev,
                                fixedEscalationRate: val,
                              }))
                            }
                            ariaLabel={`Persentase eskalasi tetap untuk ${item.name}`}
                            prefix=""
                            suffix="%"
                            allowDecimal
                            min={-100}
                            max={500}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {item.hasManualPerYearEdits && item.escalationMode !== 'none' && (
                    <div className="pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
                      <IOSSwitch
                        id={`manual-esc-${item.id}`}
                        checked={item.applyEscalationToManual}
                        onChange={(checked) =>
                          updateItem(item.id, (prev) => ({
                            ...prev,
                            applyEscalationToManual: checked,
                          }))
                        }
                        label="Tetap terapkan eskalasi pada input manual"
                        description={
                          item.applyEscalationToManual
                            ? 'Eskalasi diterapkan di atas nilai manual.'
                            : 'Nonaktif untuk menghindari eskalasi ganda.'
                        }
                      />
                    </div>
                  )}
                </div>

                {/* Per-Year Horizontal Table */}
                <div className="mt-4 overflow-x-auto pb-1">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-slate-400">
                        <th className="py-2 pr-3 text-left font-medium whitespace-nowrap min-w-[130px]">
                          Komponen
                        </th>
                        {Array.from({ length: duration }, (_, i) => (
                          <th
                            key={i}
                            className="py-2 px-2 text-right font-medium whitespace-nowrap min-w-[140px]"
                          >
                            Thn {i + 1} ({baseYear + i + 1})
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                      <tr>
                        <td className="py-2.5 pr-3 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          Nilai Dasar (Rp)
                        </td>
                        {Array.from({ length: duration }, (_, idx) => {
                          const val = item.yearlyValues[idx] ?? 0;
                          return (
                            <td key={idx} className="py-2 px-1.5">
                              <CurrencyInput
                                value={val}
                                onChange={(newVal) =>
                                  updateItem(item.id, (prev) => {
                                    const nextValues = resizeNumberArray(
                                      prev.yearlyValues,
                                      duration,
                                      0,
                                    );
                                    if (idx === 0 && !prev.hasManualPerYearEdits) {
                                      nextValues.fill(newVal);
                                    } else {
                                      nextValues[idx] = newVal;
                                    }
                                    return {
                                      ...prev,
                                      yearlyValues: nextValues,
                                      hasManualPerYearEdits:
                                        idx > 0 ? true : prev.hasManualPerYearEdits,
                                    };
                                  })
                                }
                                ariaLabel={`${item.name} Tahun ${idx + 1}`}
                                min={0}
                              />
                            </td>
                          );
                        })}
                      </tr>

                      {item.escalationMode === 'custom' && (
                        <tr>
                          <td className="py-2.5 pr-3 font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            Eskalasi (%)
                          </td>
                          {Array.from({ length: duration }, (_, idx) => (
                            <td key={idx} className="py-2 px-1.5">
                              {idx === 0 ? (
                                <div className="text-right pr-3 py-2 text-slate-400 dark:text-slate-500 font-mono tabular-nums">
                                  Dasar (0%)
                                </div>
                              ) : (
                                <CurrencyInput
                                  value={item.customEscalationRates[idx] ?? 0}
                                  onChange={(newRate) =>
                                    updateItem(item.id, (prev) => {
                                      const nextRates = resizeNumberArray(
                                        prev.customEscalationRates,
                                        duration,
                                        0,
                                      );
                                      nextRates[idx] = newRate;
                                      return { ...prev, customEscalationRates: nextRates };
                                    })
                                  }
                                  ariaLabel={`Eskalasi ${item.name} Tahun ${idx + 1}`}
                                  prefix=""
                                  suffix="%"
                                  allowDecimal
                                  min={-100}
                                  max={500}
                                />
                              )}
                            </td>
                          ))}
                        </tr>
                      )}

                      <tr className="bg-[#F9F9FB] dark:bg-[#2C2C2E]/60">
                        <td className="py-2.5 pr-3 font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          Efektif Setelah Eskalasi
                        </td>
                        {effectiveSeries.map((eff, idx) => (
                          <td
                            key={idx}
                            className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap"
                          >
                            {formatRupiah(eff)}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}

          {/* Total Summary Footer Row */}
          <div className="bg-white dark:bg-[#1C1C1E] rounded-[20px] border border-black/[0.06] dark:border-white/[0.1] shadow-[0_2px_12px_rgba(0,0,0,0.03)] dark:shadow-none p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  Total {itemNoun} Efektif per Tahun
                </span>
                {additionalYearlyCosts && additionalCostLabel && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Termasuk {additionalCostLabel}:{' '}
                    <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200">
                      {formatRupiah(additionalTotal)}
                    </span>
                  </p>
                )}
              </div>
              <span className="text-sm font-bold font-mono tabular-nums text-[#15803D] dark:text-[#30D158]">
                Akumulasi {duration} Tahun: {formatRupiah(grandTotal)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-slate-400">
                    {yearlyTotals.map((_, idx) => (
                      <th
                        key={idx}
                        className="py-1.5 px-2 text-right font-medium whitespace-nowrap"
                      >
                        Thn {idx + 1}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    {yearlyTotals.map((tot, idx) => (
                      <td
                        key={idx}
                        className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap"
                      >
                        {formatRupiah(tot)}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
