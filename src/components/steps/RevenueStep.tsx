import React from 'react';
import type { ForeignCurrencyCode, OperatingLineItem } from '../../types/feasibility';
import { OperatingItemsEditor } from '../OperatingItemsEditor';

interface RevenueStepProps {
  revenues: OperatingLineItem[];
  duration: number;
  baseYear: number;
  errors: Record<string, string[]>;
  usdToIdrRate?: number;
  exchangeRates?: Partial<Record<ForeignCurrencyCode, number>>;
  onChange: (revenues: OperatingLineItem[]) => void;
}

export const RevenueStep: React.FC<RevenueStepProps> = ({
  revenues,
  duration,
  baseYear,
  errors,
  usdToIdrRate,
  exchangeRates,
  onChange,
}) => {
  return (
    <OperatingItemsEditor
      kicker="Langkah 2 dari 5 · Pemasukan Usaha"
      title="2. Proyeksi Pendapatan"
      subtitle="Catat sumber pemasukan usaha Anda beserta perkiraan kenaikan tiap tahun."
      theme="emerald"
      itemNoun="Sumber Pendapatan"
      defaultNewName="Sumber Pendapatan"
      emptyTitle="Belum ada sumber pendapatan"
      emptyDescription="Tambahkan minimal satu sumber pendapatan (misalnya Penjualan Produk, Jasa, atau Sewa) untuk mulai menghitung kelayakan usaha."
      addButtonLabel="Tambah Sumber Pendapatan"
      items={revenues}
      duration={duration}
      baseYear={baseYear}
      errors={errors}
      onChange={onChange}
      unitPriceLabel="Harga Jual Satuan (Rp)"
      unitPlaceholder="cup, porsi, unit, pelanggan"
      usdToIdrRate={usdToIdrRate}
      exchangeRates={exchangeRates}
    />
  );
};
