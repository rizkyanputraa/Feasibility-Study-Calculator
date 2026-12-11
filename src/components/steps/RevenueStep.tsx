import React from 'react';
import type { OperatingLineItem } from '../../types/feasibility';
import { OperatingItemsEditor } from '../OperatingItemsEditor';

interface RevenueStepProps {
  revenues: OperatingLineItem[];
  duration: number;
  baseYear: number;
  errors: Record<string, string[]>;
  onChange: (revenues: OperatingLineItem[]) => void;
}

export const RevenueStep: React.FC<RevenueStepProps> = ({
  revenues,
  duration,
  baseYear,
  errors,
  onChange,
}) => {
  return (
    <OperatingItemsEditor
      kicker="Langkah 2 dari 5 · Arus Masuk"
      title="2. Proyeksi Pendapatan (Multi-Sumber)"
      subtitle="Tambahkan sumber pendapatan proyek, isi nilai per tahun atau gunakan isi cepat dari Tahun 1, dan atur eskalasi kenaikan."
      theme="emerald"
      itemNoun="Sumber Pendapatan"
      defaultNewName="Sumber Pendapatan"
      emptyTitle="Belum ada sumber pendapatan"
      emptyDescription="Tambahkan minimal satu sumber pendapatan (misalnya Penjualan Produk, Jasa, atau Sewa) untuk memproyeksikan arus kas masuk."
      addButtonLabel="Tambah Sumber Pendapatan"
      items={revenues}
      duration={duration}
      baseYear={baseYear}
      errors={errors}
      onChange={onChange}
      unitPriceLabel="Harga Jual Satuan (Rp)"
      unitPlaceholder="cup, porsi, unit, pelanggan"
    />
  );
};
