import React from 'react';
import { Plus, ShieldAlert, Sparkles, Trash2 } from 'lucide-react';
import type {
  GeneralParams,
  ProjectNotes,
  RiskLevel,
  RiskNote,
  ValidationErrors,
} from '../../types/feasibility';
import { InfoTooltip } from '../InfoTooltip';
import { CurrencyInput } from '../CurrencyInput';
import { IOSSwitch } from '../IOSSwitch';
import { StepVisualBanner } from '../StepVisualBanner';

interface GeneralParamsStepProps {
  general: GeneralParams;
  notes: ProjectNotes;
  errors: ValidationErrors['general'];
  onChange: (updated: Partial<GeneralParams>) => void;
  onNotesChange: (updated: ProjectNotes) => void;
  onDurationChange: (newDuration: number) => void;
  onOpenAiImport?: () => void;
}

const RISK_LEVEL_BADGE: Record<RiskLevel, string> = {
  Rendah: 'bg-[#34C759]/15 text-[#15803D] dark:bg-[#30D158]/20 dark:text-[#30D158]',
  Sedang: 'bg-[#FF9500]/15 text-[#B45309] dark:bg-[#FF9F0A]/20 dark:text-[#FBBF24]',
  Tinggi: 'bg-[#FF3B30]/15 text-[#C81E1E] dark:bg-[#FF453A]/20 dark:text-[#FF6961]',
};

export const GeneralParamsStep: React.FC<GeneralParamsStepProps> = ({
  general,
  notes,
  errors,
  onChange,
  onNotesChange,
  onDurationChange,
  onOpenAiImport,
}) => {
  const handleAddRisk = () => {
    const newRisk: RiskNote = {
      id: `risk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      risk: '',
      level: 'Sedang',
      mitigation: '',
    };
    onNotesChange({
      ...notes,
      risks: [...notes.risks, newRisk],
    });
  };

  const handleUpdateRisk = (id: string, patch: Partial<RiskNote>) => {
    onNotesChange({
      ...notes,
      risks: notes.risks.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    });
  };

  const handleRemoveRisk = (id: string) => {
    onNotesChange({
      ...notes,
      risks: notes.risks.filter((item) => item.id !== id),
    });
  };

  return (
    <div className="space-y-5">
      <StepVisualBanner
        kicker="Langkah 1 dari 5 · Fondasi Model"
        title="1. Parameter Umum Proyek"
        description="Tentukan identitas proyek, horizon analisis (1–30 tahun), tingkat diskonto (WACC), dan kebijakan pajak penghasilan sebagai dasar perhitungan arus kas."
        theme="blue"
        metricLabel="Horizon Proyeksi"
        metricValue={`${general.baseYear} – ${general.baseYear + general.duration} (${general.duration} Tahun)`}
        action={
          onOpenAiImport ? (
            <button
              type="button"
              onClick={onOpenAiImport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-[#5856D6]/12 dark:bg-[#5E5CE6]/25 text-[#5856D6] dark:text-[#A78BFA] text-xs font-semibold hover:bg-[#5856D6]/20 dark:hover:bg-[#5E5CE6]/35 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Impor Dokumen (Opsional · AI)</span>
            </button>
          ) : undefined
        }
      />

      <div className="bg-white dark:bg-[#1C1C1E] rounded-[20px] border border-black/[0.06] dark:border-white/[0.1] shadow-[0_2px_12px_rgba(0,0,0,0.03)] dark:shadow-none p-5 sm:p-6 transition-colors">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Nama Proyek */}
          <div className="md:col-span-2">
            <label
              htmlFor="project-name"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
            >
              Nama Proyek / Bisnis
            </label>
            <input
              id="project-name"
              type="text"
              value={general.projectName}
              onChange={(e) => onChange({ projectName: e.target.value })}
              placeholder="Contoh: Pabrik Pengolahan Kopi Nusantara"
              className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 dark:text-white bg-[#F9F9FB] dark:bg-[#2C2C2E] focus:bg-white dark:focus:bg-[#3A3A3C] focus:outline-none focus:ring-2 focus:ring-[#007AFF]/25 transition-colors placeholder:text-slate-400 dark:placeholder:text-slate-500 ${
                errors.projectName
                  ? 'border-[#FF3B30] focus:border-[#FF3B30]'
                  : 'border-black/[0.08] dark:border-white/[0.12] focus:border-[#007AFF] dark:focus:border-[#0A84FF]'
              }`}
            />
            {errors.projectName && (
              <p className="mt-1 text-xs text-[#C81E1E] dark:text-[#FF6961]">
                {errors.projectName}
              </p>
            )}
          </div>

          {/* Umur Proyek */}
          <div>
            <label
              htmlFor="project-duration"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
            >
              Umur Proyek / Periode Analisis (Tahun)
            </label>
            <div className="flex items-center gap-3">
              <input
                id="project-duration"
                type="range"
                min={1}
                max={30}
                value={general.duration}
                onChange={(e) => onDurationChange(Number(e.target.value))}
                aria-label="Slider umur proyek"
                className="flex-1 accent-[#007AFF] cursor-pointer"
              />
              <div className="w-24">
                <CurrencyInput
                  value={general.duration}
                  onChange={(val) => {
                    const clamped = Math.max(1, Math.min(30, Math.round(val || 1)));
                    onDurationChange(clamped);
                  }}
                  ariaLabel="Umur proyek dalam tahun"
                  prefix=""
                  suffix="thn"
                  min={1}
                  max={30}
                  error={errors.duration}
                />
              </div>
            </div>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Rentang 1–30 tahun. Tahun ke-0 ({general.baseYear}) adalah awal investasi; operasi berjalan pada Tahun 1–{general.duration}.
            </p>
          </div>

          {/* Tahun Dasar */}
          <div>
            <label
              htmlFor="base-year"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
            >
              Tahun Dasar (Tahun ke-0 = Awal Investasi)
            </label>
            <CurrencyInput
              id="base-year"
              value={general.baseYear}
              onChange={(val) => onChange({ baseYear: Math.round(val) })}
              ariaLabel="Tahun dasar proyek"
              prefix=""
              disableGrouping
              min={1900}
              max={2100}
              error={errors.baseYear}
            />
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Periode proyeksi: {general.baseYear} (Thn 0) s.d. {general.baseYear + general.duration} (Thn {general.duration}).
            </p>
          </div>

          {/* Discount Rate / WACC */}
          <div>
            <label
              htmlFor="discount-rate"
              className="flex items-center text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
            >
              Discount Rate / WACC (%)
              <InfoTooltip
                term="Weighted Average Cost of Capital (WACC)"
                description="Tingkat pengembalian minimum yang disyaratkan investor/kreditor (biaya modal rata-rata tertimbang). Digunakan untuk mendiskontokan arus kas masa depan ke nilai sekarang."
              />
            </label>
            <CurrencyInput
              id="discount-rate"
              value={general.discountRate}
              onChange={(val) => onChange({ discountRate: val })}
              ariaLabel="Discount Rate atau WACC dalam persen"
              prefix=""
              suffix="%"
              allowDecimal
              min={0}
              max={200}
              error={errors.discountRate}
            />
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Acuan kelayakan IRR: IRR harus lebih besar dari nilai WACC ini.
            </p>
          </div>

          {/* Tarif Pajak Penghasilan */}
          <div>
            <label
              htmlFor="tax-rate"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
            >
              Tarif Pajak Penghasilan (%)
            </label>
            <CurrencyInput
              id="tax-rate"
              value={general.taxRate}
              onChange={(val) => onChange({ taxRate: val })}
              ariaLabel="Tarif pajak penghasilan dalam persen"
              prefix=""
              suffix="%"
              allowDecimal
              min={0}
              max={100}
              error={errors.taxRate}
            />
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Default PPh Badan Indonesia adalah 22%. Pajak dikenakan pada laba kena pajak positif.
            </p>
          </div>

          {/* Kompensasi Kerugian */}
          <div className="md:col-span-2 pt-4 border-t border-slate-100 dark:border-white/[0.08]">
            <IOSSwitch
              id="loss-carry-switch"
              checked={general.enableLossCarryForward}
              onChange={(checked) => onChange({ enableLossCarryForward: checked })}
              label="Aktifkan Kompensasi Kerugian Tahun Sebelumnya (Loss Carry-Forward)"
              description="Jika dinonaktifkan, laba kena pajak negatif langsung menghasilkan pajak Rp 0 tanpa mengurangi pajak tahun berikutnya."
              labelSuffix={
                <InfoTooltip
                  term="Kompensasi Kerugian Fiskal"
                  description="Jika tahun sebelumnya mengalami rugi fiskal (laba kena pajak negatif), kerugian tersebut dapat dikompensasikan untuk mengurangi laba kena pajak di tahun-tahun berikutnya hingga habis."
                />
              }
            />
          </div>
        </div>
      </div>

      {/* Catatan Asumsi & Profil Risiko untuk Laporan PDF */}
      <div className="bg-white dark:bg-[#1C1C1E] rounded-[20px] border border-black/[0.06] dark:border-white/[0.1] shadow-[0_2px_12px_rgba(0,0,0,0.03)] dark:shadow-none p-5 sm:p-6 transition-colors space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-white/[0.08] pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#5856D6] to-[#AF52DE] text-white flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Catatan Asumsi Bisnis & Profil Risiko
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Dokumentasikan asumsi kapasitas, target pasar, dan mitigasi risiko agar otomatis tampil di ringkasan hasil dan laporan PDF.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label
              htmlFor="business-assumptions"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
            >
              Asumsi Utama Bisnis & Operasional
            </label>
            <textarea
              id="business-assumptions"
              rows={3}
              value={notes.businessAssumptions}
              onChange={(e) =>
                onNotesChange({ ...notes, businessAssumptions: e.target.value })
              }
              placeholder="Contoh: Kapasitas produksi 1.200 kg/bulan, utilisasi tahun ke-1 65%, harga jual rata-rata..."
              className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.12] bg-[#F9F9FB] dark:bg-[#2C2C2E] focus:bg-white dark:focus:bg-[#3A3A3C] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/20 transition-colors placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />
          </div>

          <div>
            <label
              htmlFor="target-market"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
            >
              Target Pasar & Strategi Penjualan
            </label>
            <textarea
              id="target-market"
              rows={3}
              value={notes.targetMarket}
              onChange={(e) => onNotesChange({ ...notes, targetMarket: e.target.value })}
              placeholder="Contoh: Kafe independen, hotel butik, dan langganan ritel online di area Jabodetabek..."
              className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.12] bg-[#F9F9FB] dark:bg-[#2C2C2E] focus:bg-white dark:focus:bg-[#3A3A3C] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#007AFF] focus:ring-2 focus:ring-[#007AFF]/20 transition-colors placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Daftar Risiko & Rencana Mitigasi ({notes.risks.length})
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Catat potensi hambatan operasional atau pasar beserta langkah pengendaliannya.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddRisk}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-[#007AFF] text-white text-xs font-semibold hover:bg-[#0062CC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Tambah Risiko</span>
            </button>
          </div>

          {notes.risks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 dark:border-white/[0.12] px-4 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
              Belum ada catatan risiko. Klik &ldquo;Tambah Risiko&rdquo; jika ingin menyertakan analisis risiko ke dalam laporan PDF.
            </div>
          ) : (
            <div className="space-y-3">
              {notes.risks.map((riskItem, idx) => (
                <div
                  key={riskItem.id}
                  className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-[#F9F9FB] dark:bg-[#2C2C2E]/60 p-3.5 sm:p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Risiko #{idx + 1}
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${RISK_LEVEL_BADGE[riskItem.level]}`}
                      >
                        {riskItem.level}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveRisk(riskItem.id)}
                      aria-label={`Hapus risiko ${idx + 1}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#C81E1E] dark:text-[#FF6961] hover:bg-[#FF3B30]/10 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Hapus</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-5">
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Deskripsi Risiko
                      </label>
                      <input
                        type="text"
                        value={riskItem.risk}
                        onChange={(e) =>
                          handleUpdateRisk(riskItem.id, { risk: e.target.value })
                        }
                        placeholder="Contoh: Kenaikan harga bahan baku"
                        className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1C1C1E] px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#007AFF]"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Tingkat Dampak
                      </label>
                      <select
                        value={riskItem.level}
                        onChange={(e) =>
                          handleUpdateRisk(riskItem.id, {
                            level: e.target.value as RiskLevel,
                          })
                        }
                        className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1C1C1E] px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#007AFF]"
                      >
                        <option value="Rendah">Rendah</option>
                        <option value="Sedang">Sedang</option>
                        <option value="Tinggi">Tinggi</option>
                      </select>
                    </div>

                    <div className="md:col-span-5">
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Rencana Mitigasi
                      </label>
                      <input
                        type="text"
                        value={riskItem.mitigation}
                        onChange={(e) =>
                          handleUpdateRisk(riskItem.id, { mitigation: e.target.value })
                        }
                        placeholder="Contoh: Kontrak pasokan jangka panjang & stok penyangga"
                        className="w-full rounded-xl border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1C1C1E] px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#007AFF]"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
