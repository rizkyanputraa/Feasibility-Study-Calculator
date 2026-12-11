import * as XLSX from 'xlsx';
import type {
  FeasibilityResult,
  InvestmentItem,
  OperatingLineItem,
  ProjectState,
} from '../types/feasibility.ts';
import {
  calculateScenarioComparison,
  calculateSensitivityResult,
  computeEscalatedSeries,
  computeItemDepreciation,
  resizeNumberArray,
} from './feasibilityEngine.ts';
import {
  getFrequencyMultiplier,
  getFrequencyShortLabel,
} from './unitPricing.ts';

const SHEET_SUMMARY = '1. Ringkasan Eksekutif';
const SHEET_REVENUE = '2. Rincian Pendapatan';
const SHEET_INVESTMENT = '3. Investasi & Penyusutan';
const SHEET_OPEX = '4. Biaya Operasional';
const SHEET_CASHFLOW = '5. Proyeksi Arus Kas';
const SHEET_SCENARIO = '6. Skenario & Sensitivitas';

const FMT_IDR = '"Rp "#,##0;-"Rp "#,##0;"-"';
const FMT_NUM = '#,##0;-#,##0;"0"';
const FMT_QTY = '#,##0.##;-#,##0.##;"0"';
const FMT_PCT = '0.00%';
const FMT_IDX = '0.00"x"';
const FMT_DF = '0.0000';

type CellInput =
  | string
  | number
  | boolean
  | null
  | undefined
  | XLSX.CellObject;

function qSheet(sheetName: string): string {
  return `'${sheetName.replace(/'/g, "''")}'`;
}

function ref(r: number, c: number, sheetName?: string): string {
  const addr = XLSX.utils.encode_cell({ r, c });
  return sheetName ? `${qSheet(sheetName)}!${addr}` : addr;
}

function range(r1: number, c1: number, r2: number, c2: number, sheetName?: string): string {
  const start = XLSX.utils.encode_cell({ r: r1, c: c1 });
  const end = XLSX.utils.encode_cell({ r: r2, c: c2 });
  return sheetName ? `${qSheet(sheetName)}!${start}:${end}` : `${start}:${end}`;
}

function numCell(v: number, z = FMT_IDR): XLSX.CellObject {
  const safe = Number.isFinite(v) ? v : 0;
  return { t: 'n', v: safe, z };
}

function fmlCell(f: string, v: number, z = FMT_IDR): XLSX.CellObject {
  const safe = Number.isFinite(v) ? v : 0;
  return { t: 'n', f: f.startsWith('=') ? f.slice(1) : f, v: safe, z };
}

function strFmlCell(f: string, v: string): XLSX.CellObject {
  return { t: 's', f: f.startsWith('=') ? f.slice(1) : f, v };
}

function pctCell(pctValue: number): XLSX.CellObject {
  const safe = Number.isFinite(pctValue) ? pctValue / 100 : 0;
  return { t: 'n', v: safe, z: FMT_PCT };
}

function sumRangeFormula(r1: number, c1: number, r2: number, c2: number, sheetName?: string): string {
  return `SUM(${range(r1, c1, r2, c2, sheetName)})`;
}

function sumCellListFormula(refs: string[]): string {
  if (refs.length === 0) return '0';
  if (refs.length === 1) return refs[0];
  return `SUM(${refs.join(',')})`;
}

class SheetBuilder {
  private ws: XLSX.WorkSheet = {};
  private merges: XLSX.Range[] = [];
  private rowsMeta: XLSX.RowInfo[] = [];
  private currentRow = 0;
  private maxCol = 0;

  get nextRow(): number {
    return this.currentRow;
  }

  setCell(r: number, c: number, input: CellInput): void {
    if (input === null || input === undefined) return;
    const addr = XLSX.utils.encode_cell({ r, c });
    let cell: XLSX.CellObject;
    if (typeof input === 'object' && 't' in input) {
      cell = input;
    } else if (typeof input === 'number') {
      cell = numCell(input, FMT_NUM);
    } else if (typeof input === 'boolean') {
      cell = { t: 'b', v: input };
    } else {
      cell = { t: 's', v: String(input) };
    }
    this.ws[addr] = cell;
    if (c > this.maxCol) this.maxCol = c;
    if (r >= this.currentRow) this.currentRow = r + 1;
  }

  addRow(cells: CellInput[], heightPt?: number): number {
    const r = this.currentRow;
    cells.forEach((cell, c) => {
      if (cell !== null && cell !== undefined) {
        this.setCell(r, c, cell);
      }
    });
    if (heightPt) {
      this.rowsMeta[r] = { hpt: heightPt };
    }
    this.currentRow = r + 1;
    return r;
  }

  addBlankRow(heightPt = 10): number {
    const r = this.currentRow;
    this.rowsMeta[r] = { hpt: heightPt };
    this.currentRow = r + 1;
    return r;
  }

  merge(r1: number, c1: number, r2: number, c2: number): void {
    this.merges.push({ s: { r: r1, c: c1 }, e: { r: r2, c: c2 } });
    if (c2 > this.maxCol) this.maxCol = c2;
  }

  addBanner(title: string, subtitle: string, colSpan: number): void {
    const r1 = this.addRow([title], 26);
    if (colSpan > 1) this.merge(r1, 0, r1, colSpan - 1);
    const r2 = this.addRow([subtitle], 18);
    if (colSpan > 1) this.merge(r2, 0, r2, colSpan - 1);
    this.addBlankRow(10);
  }

  addSectionTitle(title: string, colSpan: number): number {
    const r = this.addRow([title], 22);
    if (colSpan > 1) this.merge(r, 0, r, colSpan - 1);
    return r;
  }

  finalize(colWidths: number[], freeze?: { xSplit?: number; ySplit?: number }): XLSX.WorkSheet {
    const lastRow = Math.max(0, this.currentRow - 1);
    const lastCol = Math.max(0, this.maxCol, colWidths.length - 1);
    this.ws['!ref'] = XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: lastRow, c: lastCol },
    });
    if (this.merges.length > 0) {
      this.ws['!merges'] = this.merges;
    }
    this.ws['!cols'] = colWidths.map((wch) => ({ wch }));
    if (this.rowsMeta.length > 0) {
      this.ws['!rows'] = this.rowsMeta;
    }
    if (freeze) {
      (this.ws as XLSX.WorkSheet & { '!freeze'?: unknown })['!freeze'] = freeze;
    }
    return this.ws;
  }
}

function describeEscalationMode(item: OperatingLineItem): string {
  if (item.escalationMode === 'fixed') return 'Tetap / Tahun (%)';
  if (item.escalationMode === 'custom') return 'Berbeda Tiap Tahun';
  return 'Tanpa Eskalasi';
}

function describeFrequency(item: OperatingLineItem): string {
  if (item.unitFrequency === 'monthly') return 'Per Bulan (×12)';
  if (item.unitFrequency === 'daily') return 'Per Hari (×365)';
  return 'Per Tahun (×1)';
}

function isOperatingUnitSynced(item: OperatingLineItem, duration: number): boolean {
  if (item.inputMode !== 'unit_price') return false;
  const unitPrice = Number.isFinite(item.unitPrice) ? Math.max(0, item.unitPrice ?? 0) : 0;
  const mult = getFrequencyMultiplier(item.unitFrequency);
  const volumes = resizeNumberArray(
    item.yearlyVolumes ?? [],
    duration,
    item.yearlyVolumes?.[0] ?? 0,
  );
  for (let i = 0; i < duration; i++) {
    const vol = Number.isFinite(volumes[i]) ? Math.max(0, volumes[i]) : 0;
    const expected = Math.round(vol * mult * unitPrice);
    const actual = Number.isFinite(item.yearlyValues[i]) ? Math.max(0, item.yearlyValues[i]) : 0;
    if (Math.abs(expected - actual) > 1e-6) return false;
  }
  return true;
}

function isInvestmentUnitSynced(item: InvestmentItem, duration: number): boolean {
  if (item.inputMode !== 'unit_price') return false;
  const unitPrice = Number.isFinite(item.unitPrice) ? Math.max(0, item.unitPrice ?? 0) : 0;
  if (item.timingMode === 'upfront') {
    const qty = Number.isFinite(item.upfrontQuantity) ? Math.max(0, item.upfrontQuantity ?? 0) : 0;
    const actual = Number.isFinite(item.upfrontAmount) ? Math.max(0, item.upfrontAmount) : 0;
    return Math.abs(Math.round(qty * unitPrice) - actual) <= 1e-6;
  }
  for (let t = 0; t <= duration; t++) {
    const rawQty = item.stagedQuantities?.[t];
    const qty = Number.isFinite(rawQty) ? Math.max(0, rawQty ?? 0) : 0;
    const rawAmt = item.stagedAmounts[t];
    const actual = Number.isFinite(rawAmt) ? Math.max(0, rawAmt) : 0;
    if (Math.abs(Math.round(qty * unitPrice) - actual) > 1e-6) return false;
  }
  return true;
}

function buildOperatingScheduleSheet(params: {
  sheetName: string;
  bannerTitle: string;
  bannerSubtitle: string;
  sectionATitle: string;
  sectionBTitle: string;
  itemNoun: string;
  unitPriceHeader: string;
  totalLabel: string;
  items: OperatingLineItem[];
  duration: number;
  baseYear: number;
  revenueTotalRow?: { sheetName: string; row: number; startCol: number };
  revenueSharing?: { enabled: boolean; ratePct: number; yearlyAmounts: number[] };
}): {
  ws: XLSX.WorkSheet;
  itemEffectiveRows: number[];
  revenueSharingRow: number | null;
  totalRow: number;
  yearStartCol: number;
  totalCol: number;
} {
  const {
    bannerTitle,
    bannerSubtitle,
    sectionATitle,
    sectionBTitle,
    itemNoun,
    unitPriceHeader,
    totalLabel,
    items,
    duration,
    baseYear,
    revenueTotalRow,
    revenueSharing,
  } = params;

  const sb = new SheetBuilder();
  const yearStartCol = 2; // C = Thn 1
  const totalCol = yearStartCol + duration;
  const maxCols = Math.max(10, totalCol + 1);

  sb.addBanner(bannerTitle, bannerSubtitle, maxCols);

  // Section A: Parameter & Asumsi per Item
  sb.addSectionTitle(sectionATitle, 10);
  sb.addRow(
    [
      'No',
      `Nama ${itemNoun}`,
      'Metode Input',
      'Satuan',
      unitPriceHeader,
      'Periode Volume',
      'Faktor Periode',
      'Mode Eskalasi',
      'Eskalasi Tetap (%)',
      `Akumulasi ${duration} Thn (Rp)`,
    ],
    22,
  );

  // Store param cell coordinates so Section B formulas reference them directly
  const paramRowIndices: number[] = [];
  const UNIT_PRICE_COL = 4; // E
  const FREQ_MULT_COL = 6; // G

  if (items.length === 0) {
    sb.addRow(['-', `Belum ada item ${itemNoun.toLowerCase()}`, '-', '-', 0, '-', 1, '-', 0, 0]);
  } else {
    items.forEach((item, idx) => {
      const isUnit = isOperatingUnitSynced(item, duration);
      const mult = getFrequencyMultiplier(item.unitFrequency);
      const r = sb.addRow([
        idx + 1,
        item.name || `${itemNoun} #${idx + 1}`,
        isUnit ? 'Volume × Harga Satuan' : 'Nominal Langsung (Rp)',
        isUnit ? item.unitLabel?.trim() || 'unit' : '-',
        isUnit ? numCell(item.unitPrice ?? 0, FMT_IDR) : numCell(0, FMT_IDR),
        isUnit ? describeFrequency(item) : '-',
        isUnit ? numCell(mult, FMT_NUM) : numCell(1, FMT_NUM),
        describeEscalationMode(item),
        item.escalationMode === 'fixed'
          ? pctCell(item.fixedEscalationRate)
          : pctCell(0),
        numCell(0, FMT_IDR), // patched below after Section B rows are created
      ]);
      paramRowIndices.push(r);
    });
  }

  let rsParamRow: number | null = null;
  const clampedRsRatePct = revenueSharing
    ? Math.max(0, Math.min(100, revenueSharing.ratePct))
    : 0;
  if (revenueSharing?.enabled) {
    rsParamRow = sb.addRow([
      items.length + 1,
      'Biaya Revenue Sharing (% Pendapatan Kotor)',
      'Persentase Omzet',
      '% Pendapatan',
      '-',
      'Tahunan',
      1,
      'Otomatis dari Omzet',
      pctCell(clampedRsRatePct),
      numCell(0, FMT_IDR),
    ]);
  }

  sb.addBlankRow(14);

  // Section B: Per-Year Schedule
  sb.addSectionTitle(sectionBTitle, totalCol + 1);
  const yearHeaders: CellInput[] = ['Komponen / Item', 'Keterangan'];
  for (let t = 1; t <= duration; t++) {
    yearHeaders.push(`Thn ${t} (${baseYear + t})`);
  }
  yearHeaders.push(`Total ${duration} Thn`);
  sb.addRow(yearHeaders, 22);

  const itemEffectiveRows: number[] = [];

  if (items.length === 0) {
    const emptyCells: CellInput[] = [`Belum ada ${itemNoun.toLowerCase()}`, '-'];
    for (let t = 1; t <= duration; t++) emptyCells.push(numCell(0, FMT_IDR));
    emptyCells.push(fmlCell(sumRangeFormula(sb.nextRow, yearStartCol, sb.nextRow, yearStartCol + duration - 1), 0, FMT_IDR));
    const rEmpty = sb.addRow(emptyCells);
    itemEffectiveRows.push(rEmpty);
  } else {
    items.forEach((item, idx) => {
      const paramRow = paramRowIndices[idx];
      const isUnit = isOperatingUnitSynced(item, duration);
      const shouldEscalate =
        item.escalationMode !== 'none' &&
        (!item.hasManualPerYearEdits || item.applyEscalationToManual);
      const effectiveSeries = computeEscalatedSeries(item, duration);

      let baseRow: number;

      if (isUnit) {
        const volumes = resizeNumberArray(
          item.yearlyVolumes ?? [],
          duration,
          item.yearlyVolumes?.[0] ?? 0,
        );
        const unitLabel = item.unitLabel?.trim() || 'unit';
        const freqLabel = getFrequencyShortLabel(item.unitFrequency);
        const volCells: CellInput[] = [
          `${idx + 1}. ${item.name || itemNoun}`,
          `Volume (${unitLabel}/${freqLabel})`,
        ];
        volumes.forEach((vol) => volCells.push(numCell(vol, FMT_QTY)));
        const volRow = sb.nextRow;
        const volTotal = volumes.reduce((s, v) => s + v, 0);
        volCells.push(
          fmlCell(
            sumRangeFormula(volRow, yearStartCol, volRow, yearStartCol + duration - 1),
            volTotal,
            FMT_QTY,
          ),
        );
        sb.addRow(volCells);

        const baseCells: CellInput[] = ['', 'Nilai Dasar (Vol × Periode × Harga)'];
        baseRow = sb.nextRow;
        let baseSum = 0;
        for (let i = 0; i < duration; i++) {
          const c = yearStartCol + i;
          const val = Math.round(
            (volumes[i] ?? 0) *
              getFrequencyMultiplier(item.unitFrequency) *
              (item.unitPrice ?? 0),
          );
          baseSum += val;
          baseCells.push(
            fmlCell(
              `ROUND(${ref(volRow, c)}*${ref(paramRow, FREQ_MULT_COL)}*${ref(paramRow, UNIT_PRICE_COL)},0)`,
              val,
              FMT_IDR,
            ),
          );
        }
        baseCells.push(
          fmlCell(
            sumRangeFormula(baseRow, yearStartCol, baseRow, yearStartCol + duration - 1),
            baseSum,
            FMT_IDR,
          ),
        );
        sb.addRow(baseCells);
      } else {
        const baseCells: CellInput[] = [
          `${idx + 1}. ${item.name || itemNoun}`,
          'Nilai Dasar (Rp)',
        ];
        baseRow = sb.nextRow;
        let baseSum = 0;
        for (let i = 0; i < duration; i++) {
          const val = Number.isFinite(item.yearlyValues[i])
            ? Math.max(0, item.yearlyValues[i])
            : 0;
          baseSum += val;
          baseCells.push(numCell(val, FMT_IDR));
        }
        baseCells.push(
          fmlCell(
            sumRangeFormula(baseRow, yearStartCol, baseRow, yearStartCol + duration - 1),
            baseSum,
            FMT_IDR,
          ),
        );
        sb.addRow(baseCells);
      }

      // Escalation Rate & Cumulative Factor rows
      const escRateCells: CellInput[] = [
        '',
        shouldEscalate ? 'Tingkat Eskalasi Tahunan (%)' : 'Eskalasi (Tidak Diterapkan)',
      ];
      const escRateRow = sb.nextRow;
      const escRates: number[] = [];
      for (let i = 0; i < duration; i++) {
        let rate = 0;
        if (i >= 1 && shouldEscalate) {
          rate =
            item.escalationMode === 'fixed'
              ? item.fixedEscalationRate
              : item.customEscalationRates[i] ?? 0;
        }
        escRates.push(rate);
        if (i >= 1 && shouldEscalate && item.escalationMode === 'fixed') {
          escRateCells.push(fmlCell(ref(paramRow, 8), rate / 100, FMT_PCT));
        } else {
          escRateCells.push(pctCell(rate));
        }
      }
      escRateCells.push('-');
      sb.addRow(escRateCells);

      const factorCells: CellInput[] = ['', 'Faktor Pengali Kumulatif'];
      const factorRow = sb.nextRow;
      let runningFactor = 1;
      for (let i = 0; i < duration; i++) {
        const c = yearStartCol + i;
        if (i === 0) {
          factorCells.push(numCell(1, FMT_DF));
        } else {
          runningFactor *= Math.max(0, 1 + (escRates[i] ?? 0) / 100);
          factorCells.push(
            fmlCell(`${ref(factorRow, c - 1)}*MAX(0,1+${ref(escRateRow, c)})`, runningFactor, FMT_DF),
          );
        }
      }
      factorCells.push('-');
      sb.addRow(factorCells);

      // Effective Value Row
      const effRow = sb.nextRow;
      const effCells: CellInput[] = ['', `${item.name || itemNoun} — Efektif (Rp)`];
      let effTotal = 0;
      for (let i = 0; i < duration; i++) {
        const c = yearStartCol + i;
        const val = effectiveSeries[i] ?? 0;
        effTotal += val;
        effCells.push(fmlCell(`${ref(baseRow, c)}*${ref(factorRow, c)}`, val, FMT_IDR));
      }
      effCells.push(
        fmlCell(
          sumRangeFormula(effRow, yearStartCol, effRow, yearStartCol + duration - 1),
          effTotal,
          FMT_IDR,
        ),
      );
      sb.addRow(effCells, 20);
      itemEffectiveRows.push(effRow);

      // Patch Section A accumulation cell to point to effRow total
      sb.setCell(paramRow, 9, fmlCell(ref(effRow, totalCol), effTotal, FMT_IDR));

      sb.addBlankRow(6);
    });
  }

  let revenueSharingRow: number | null = null;
  if (revenueSharing?.enabled && rsParamRow !== null && revenueTotalRow) {
    revenueSharingRow = sb.nextRow;
    const rsCells: CellInput[] = [
      'Biaya Revenue Sharing',
      `${clampedRsRatePct.toFixed(2)}% × Total Pendapatan Kotor`,
    ];
    let rsSum = 0;
    for (let i = 0; i < duration; i++) {
      const c = yearStartCol + i;
      const revCol = revenueTotalRow.startCol + i;
      const val = revenueSharing.yearlyAmounts[i] ?? 0;
      rsSum += val;
      rsCells.push(
        fmlCell(
          `${ref(revenueTotalRow.row, revCol, revenueTotalRow.sheetName)}*${ref(rsParamRow, 8)}`,
          val,
          FMT_IDR,
        ),
      );
    }
    rsCells.push(
      fmlCell(
        sumRangeFormula(revenueSharingRow, yearStartCol, revenueSharingRow, yearStartCol + duration - 1),
        rsSum,
        FMT_IDR,
      ),
    );
    sb.addRow(rsCells, 20);
    sb.setCell(rsParamRow, 9, fmlCell(ref(revenueSharingRow, totalCol), rsSum, FMT_IDR));
    sb.addBlankRow(6);
  }

  // Grand Total Row
  const totalRow = sb.nextRow;
  const totalCells: CellInput[] = [totalLabel, 'Akumulasi Seluruh Item'];
  let grandSum = 0;
  for (let i = 0; i < duration; i++) {
    const c = yearStartCol + i;
    const refs = itemEffectiveRows.map((r) => ref(r, c));
    if (revenueSharingRow !== null) refs.push(ref(revenueSharingRow, c));

    const colSum =
      items.reduce(
        (acc, item) => acc + (computeEscalatedSeries(item, duration)[i] ?? 0),
        0,
      ) + (revenueSharing?.enabled ? revenueSharing.yearlyAmounts[i] ?? 0 : 0);
    grandSum += colSum;
    totalCells.push(fmlCell(sumCellListFormula(refs), colSum, FMT_IDR));
  }
  totalCells.push(
    fmlCell(
      sumRangeFormula(totalRow, yearStartCol, totalRow, yearStartCol + duration - 1),
      grandSum,
      FMT_IDR,
    ),
  );
  sb.addRow(totalCells, 22);

  const colWidths: number[] = [30, 30];
  for (let i = 0; i < duration; i++) colWidths.push(18);
  colWidths.push(22);

  const ws = sb.finalize(colWidths);
  return {
    ws,
    itemEffectiveRows,
    revenueSharingRow,
    totalRow,
    yearStartCol,
    totalCol,
  };
}

function buildInvestmentSheet(
  state: ProjectState,
  result: FeasibilityResult,
): {
  ws: XLSX.WorkSheet;
  capexTotalRow: number;
  wcOutflowRow: number;
  salvageInflowRow: number;
  wcReturnInflowRow: number;
  depTotalRow: number;
  yearStartCol: number;
  totalCol: number;
} {
  const duration = Math.max(1, Math.min(30, Math.round(state.general.duration || 1)));
  const baseYear = Math.round(state.general.baseYear || new Date().getFullYear());
  const investments: InvestmentItem[] = state.investments;

  const sb = new SheetBuilder();
  const yearStartCol = 2; // C = Thn 0
  const totalCol = yearStartCol + duration + 1;
  const maxCols = Math.max(11, totalCol + 1);

  sb.addBanner(
    'KERTAS KERJA INVESTASI (CAPEX) & PENYUSUTAN ASET',
    `Proyek: ${state.general.projectName || 'Tanpa Nama'} · Horizon Tahun 0 s.d. Tahun ${duration} (${baseYear}–${baseYear + duration})`,
    maxCols,
  );

  // Bagian A: Daftar Aset & Kebijakan Penyusutan
  sb.addSectionTitle('A. Daftar Item Investasi & Kebijakan Penyusutan Garis Lurus', 11);
  sb.addRow(
    [
      'No',
      'Nama Aset / Investasi',
      'Metode Input',
      'Satuan',
      'Harga Satuan (Rp)',
      'Pola Pengeluaran',
      'Disusutkan?',
      'Umur Ekonomis (Thn)',
      'Nilai Sisa (Rp)',
      'Total Investasi (Rp)',
      'Penyusutan Thn 1 (Rp)',
    ],
    22,
  );

  const UNIT_PRICE_COL = 4; // E
  const assetParamRows: number[] = [];
  const schedules = investments.map((item) => computeItemDepreciation(item, duration));

  if (investments.length === 0) {
    sb.addRow(['-', 'Belum ada item investasi', '-', '-', 0, '-', '-', 0, 0, 0, 0]);
  } else {
    investments.forEach((item, idx) => {
      const isUnit = isInvestmentUnitSynced(item, duration);
      const r = sb.addRow([
        idx + 1,
        item.name || `Investasi #${idx + 1}`,
        isUnit ? 'Jumlah Unit × Harga Satuan' : 'Nominal Langsung (Rp)',
        isUnit ? item.unitLabel?.trim() || 'unit' : '-',
        isUnit ? numCell(item.unitPrice ?? 0, FMT_IDR) : numCell(0, FMT_IDR),
        item.timingMode === 'staged' ? 'Bertahap per Tahun' : 'Sekaligus di Awal (Thn 0)',
        item.isDepreciable ? 'Ya' : 'Tidak',
        item.isDepreciable ? item.usefulLife : 0,
        numCell(item.salvageValue, FMT_IDR),
        numCell(0, FMT_IDR),
        numCell(0, FMT_IDR),
      ]);
      assetParamRows.push(r);
    });
  }

  sb.addBlankRow(14);

  // Bagian B: Jadwal Pengeluaran Investasi & Modal Kerja (Thn 0 .. Thn N)
  sb.addSectionTitle('B. Jadwal Arus Keluar Investasi, Modal Kerja & Nilai Residu', totalCol + 1);
  const yearHeaders: CellInput[] = ['Item Investasi / Pos', 'Keterangan'];
  for (let t = 0; t <= duration; t++) {
    yearHeaders.push(`Thn ${t} (${baseYear + t})`);
  }
  yearHeaders.push(`Total`);
  sb.addRow(yearHeaders, 22);

  const assetOutflowRows: number[] = [];

  if (investments.length === 0) {
    const rowCells: CellInput[] = ['Belum ada item investasi', '-'];
    for (let t = 0; t <= duration; t++) rowCells.push(numCell(0, FMT_IDR));
    const r0 = sb.nextRow;
    rowCells.push(fmlCell(sumRangeFormula(r0, yearStartCol, r0, yearStartCol + duration), 0, FMT_IDR));
    sb.addRow(rowCells);
    assetOutflowRows.push(r0);
  } else {
    investments.forEach((item, idx) => {
      const paramRow = assetParamRows[idx];
      const sched = schedules[idx];
      const isUnit = isInvestmentUnitSynced(item, duration);

      if (isUnit) {
        const unitLabel = item.unitLabel?.trim() || 'unit';
        const qtyRow = sb.nextRow;
        const qtyCells: CellInput[] = [
          `${idx + 1}. ${item.name || 'Investasi'}`,
          `Jumlah (${unitLabel})`,
        ];
        let qtySum = 0;
        for (let t = 0; t <= duration; t++) {
          const qty =
            item.timingMode === 'upfront'
              ? t === 0
                ? item.upfrontQuantity ?? 0
                : 0
              : item.stagedQuantities?.[t] ?? 0;
          qtySum += qty;
          qtyCells.push(numCell(qty, FMT_QTY));
        }
        qtyCells.push(
          fmlCell(sumRangeFormula(qtyRow, yearStartCol, qtyRow, yearStartCol + duration), qtySum, FMT_QTY),
        );
        sb.addRow(qtyCells);

        const amtRow = sb.nextRow;
        const amtCells: CellInput[] = ['', 'Nominal Investasi (Unit × Harga)'];
        let amtSum = 0;
        for (let t = 0; t <= duration; t++) {
          const c = yearStartCol + t;
          const val = sched.investmentOutflowByYear[t] ?? 0;
          amtSum += val;
          amtCells.push(
            fmlCell(`ROUND(${ref(qtyRow, c)}*${ref(paramRow, UNIT_PRICE_COL)},0)`, val, FMT_IDR),
          );
        }
        amtCells.push(
          fmlCell(sumRangeFormula(amtRow, yearStartCol, amtRow, yearStartCol + duration), amtSum, FMT_IDR),
        );
        sb.addRow(amtCells);
        assetOutflowRows.push(amtRow);
        sb.setCell(paramRow, 9, fmlCell(ref(amtRow, totalCol), amtSum, FMT_IDR));
      } else {
        const amtRow = sb.nextRow;
        const amtCells: CellInput[] = [
          `${idx + 1}. ${item.name || 'Investasi'}`,
          item.timingMode === 'staged' ? 'Investasi Bertahap (Rp)' : 'Investasi Awal Thn 0 (Rp)',
        ];
        let amtSum = 0;
        for (let t = 0; t <= duration; t++) {
          const val = sched.investmentOutflowByYear[t] ?? 0;
          amtSum += val;
          amtCells.push(numCell(val, FMT_IDR));
        }
        amtCells.push(
          fmlCell(sumRangeFormula(amtRow, yearStartCol, amtRow, yearStartCol + duration), amtSum, FMT_IDR),
        );
        sb.addRow(amtCells);
        assetOutflowRows.push(amtRow);
        sb.setCell(paramRow, 9, fmlCell(ref(amtRow, totalCol), amtSum, FMT_IDR));
      }
    });
  }

  // CapEx Subtotal Row
  const capexTotalRow = sb.nextRow;
  const capexCells: CellInput[] = ['TOTAL BELANJA MODAL (CAPEX)', 'Jumlah seluruh aset tetap'];
  let capexGrandTotal = 0;
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const refs = assetOutflowRows.map((r) => ref(r, c));
    const colVal = schedules.reduce((s, sc) => s + (sc.investmentOutflowByYear[t] ?? 0), 0);
    capexGrandTotal += colVal;
    capexCells.push(fmlCell(sumCellListFormula(refs), colVal, FMT_IDR));
  }
  capexCells.push(
    fmlCell(sumRangeFormula(capexTotalRow, yearStartCol, capexTotalRow, yearStartCol + duration), capexGrandTotal, FMT_IDR),
  );
  sb.addRow(capexCells, 22);

  // Modal Kerja Awal Row
  const wcOutflowRow = sb.nextRow;
  const wcCells: CellInput[] = ['Modal Kerja Awal (Tahun 0)', 'Kebutuhan kas operasional awal'];
  const wcInitial = Math.max(0, state.general.initialWorkingCapital || 0);
  for (let t = 0; t <= duration; t++) {
    wcCells.push(numCell(t === 0 ? wcInitial : 0, FMT_IDR));
  }
  wcCells.push(
    fmlCell(sumRangeFormula(wcOutflowRow, yearStartCol, wcOutflowRow, yearStartCol + duration), wcInitial, FMT_IDR),
  );
  sb.addRow(wcCells);

  // Total CapEx + WC Row
  const totalInvNeedRow = sb.nextRow;
  const totalInvCells: CellInput[] = ['TOTAL KEBUTUHAN INVESTASI + MODAL KERJA', 'Total arus kas keluar investasi'];
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const val =
      schedules.reduce((s, sc) => s + (sc.investmentOutflowByYear[t] ?? 0), 0) +
      (t === 0 ? wcInitial : 0);
    totalInvCells.push(
      fmlCell(`${ref(capexTotalRow, c)}+${ref(wcOutflowRow, c)}`, val, FMT_IDR),
    );
  }
  totalInvCells.push(
    fmlCell(
      sumRangeFormula(totalInvNeedRow, yearStartCol, totalInvNeedRow, yearStartCol + duration),
      capexGrandTotal + wcInitial,
      FMT_IDR,
    ),
  );
  sb.addRow(totalInvCells, 22);

  // Terminal Inflows: Salvage Value & Working Capital Return
  const salvageInflowRow = sb.nextRow;
  const totalSalvage = schedules.reduce((s, sc) => s + sc.totalSalvageAtEnd, 0);
  const salvageCells: CellInput[] = ['Nilai Sisa Aset di Akhir Proyek', `Masuk sebagai kas di Tahun ${duration}`];
  const salvageTerms = assetParamRows.map(
    (pr) => `MAX(0,MIN(${ref(pr, 9)},${ref(pr, 8)}))`,
  );
  for (let t = 0; t <= duration; t++) {
    if (t === duration && salvageTerms.length > 0) {
      salvageCells.push(fmlCell(sumCellListFormula(salvageTerms), totalSalvage, FMT_IDR));
    } else {
      salvageCells.push(numCell(0, FMT_IDR));
    }
  }
  salvageCells.push(
    fmlCell(sumRangeFormula(salvageInflowRow, yearStartCol, salvageInflowRow, yearStartCol + duration), totalSalvage, FMT_IDR),
  );
  sb.addRow(salvageCells);

  const wcReturnInflowRow = sb.nextRow;
  const wcReturnAmt = state.general.returnWorkingCapital ? wcInitial : 0;
  const wcRetCells: CellInput[] = [
    'Pengembalian Modal Kerja',
    state.general.returnWorkingCapital ? `Dikembalikan di Tahun ${duration}` : 'Tidak dikembalikan',
  ];
  for (let t = 0; t <= duration; t++) {
    if (t === duration && state.general.returnWorkingCapital) {
      wcRetCells.push(fmlCell(ref(wcOutflowRow, yearStartCol), wcReturnAmt, FMT_IDR));
    } else {
      wcRetCells.push(numCell(0, FMT_IDR));
    }
  }
  wcRetCells.push(
    fmlCell(sumRangeFormula(wcReturnInflowRow, yearStartCol, wcReturnInflowRow, yearStartCol + duration), wcReturnAmt, FMT_IDR),
  );
  sb.addRow(wcRetCells);

  sb.addBlankRow(14);

  // Bagian C: Jadwal Penyusutan Garis Lurus per Aset
  sb.addSectionTitle('C. Jadwal Penyusutan Garis Lurus per Aset (Pengurang Pajak)', totalCol + 1);
  sb.addRow(yearHeaders, 22);

  const depAssetRows: number[] = [];
  if (investments.length === 0) {
    const r0 = sb.nextRow;
    const cells: CellInput[] = ['Tidak ada penyusutan', '-'];
    for (let t = 0; t <= duration; t++) cells.push(numCell(0, FMT_IDR));
    cells.push(fmlCell(sumRangeFormula(r0, yearStartCol, r0, yearStartCol + duration), 0, FMT_IDR));
    sb.addRow(cells);
    depAssetRows.push(r0);
  } else {
    investments.forEach((item, idx) => {
      const sched = schedules[idx];
      const paramRow = assetParamRows[idx];
      const amtRow = assetOutflowRows[idx];
      const isDepCell = ref(paramRow, 6);
      const lifeCell = ref(paramRow, 7);
      const salvCell = ref(paramRow, 8);
      const totalCostCell = ref(paramRow, 9);

      const depRow = sb.nextRow;
      const cells: CellInput[] = [
        `${idx + 1}. ${item.name || 'Aset'}`,
        item.isDepreciable ? `Garis Lurus (${item.usefulLife} thn)` : 'Tidak disusutkan',
      ];
      let depSum = 0;
      for (let t = 0; t <= duration; t++) {
        const d = sched.depreciationByYear[t] ?? 0;
        depSum += d;
        if (t === 0) {
          cells.push(numCell(0, FMT_IDR));
        } else {
          const trancheTerms: string[] = [];
          for (let k = 0; k < t; k++) {
            const trancheRef = ref(amtRow, yearStartCol + k);
            if (k === 0) {
              trancheTerms.push(`IF(${t}<=${lifeCell},${trancheRef},0)`);
            } else {
              trancheTerms.push(`IF(${t}<=${k}+${lifeCell},${trancheRef},0)`);
            }
          }
          const depFormula = `IF(OR(${isDepCell}<>"Ya",${totalCostCell}<=${salvCell},${lifeCell}<=0),0,((${totalCostCell}-MIN(${totalCostCell},${salvCell}))/IF(${totalCostCell}>0,${totalCostCell},1)/IF(${lifeCell}>0,${lifeCell},1))*(${trancheTerms.join('+')}))`;
          cells.push(fmlCell(depFormula, d, FMT_IDR));
        }
      }
      cells.push(
        fmlCell(sumRangeFormula(depRow, yearStartCol, depRow, yearStartCol + duration), depSum, FMT_IDR),
      );
      sb.addRow(cells);
      depAssetRows.push(depRow);

      // Patch Section A "Penyusutan Thn 1" cell
      sb.setCell(
        assetParamRows[idx],
        10,
        fmlCell(ref(depRow, yearStartCol + 1), sched.depreciationByYear[1] ?? 0, FMT_IDR),
      );
    });
  }

  const depTotalRow = sb.nextRow;
  const depTotalCells: CellInput[] = ['TOTAL PENYUSUTAN PER TAHUN', 'Akumulasi penyusutan aset'];
  let depGrandTotal = 0;
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const refs = depAssetRows.map((r) => ref(r, c));
    const colDep = result.cashFlows[t]?.depreciation ?? 0;
    depGrandTotal += colDep;
    depTotalCells.push(fmlCell(sumCellListFormula(refs), colDep, FMT_IDR));
  }
  depTotalCells.push(
    fmlCell(sumRangeFormula(depTotalRow, yearStartCol, depTotalRow, yearStartCol + duration), depGrandTotal, FMT_IDR),
  );
  sb.addRow(depTotalCells, 22);

  const colWidths: number[] = [34, 28];
  for (let t = 0; t <= duration; t++) colWidths.push(18);
  colWidths.push(22);

  return {
    ws: sb.finalize(colWidths),
    capexTotalRow,
    wcOutflowRow,
    salvageInflowRow,
    wcReturnInflowRow,
    depTotalRow,
    yearStartCol,
    totalCol,
  };
}

function buildPaybackYearsFormula(
  cumRow: number,
  yearStartCol: number,
  duration: number,
): string {
  let fallback = '-1';
  for (let t = duration; t >= 1; t--) {
    const prevRef = ref(cumRow, yearStartCol + t - 1);
    const currRef = ref(cumRow, yearStartCol + t);
    const interp = `${t - 1}+ABS(${prevRef})/(${currRef}-${prevRef})`;
    fallback = `IF(AND(${prevRef}<0,${currRef}>=0),${interp},${fallback})`;
  }
  const allRange = range(cumRow, yearStartCol, cumRow, yearStartCol + duration);
  return `IF(MIN(${allRange})>=0,0,${fallback})`;
}

function buildCashFlowSheet(params: {
  state: ProjectState;
  result: FeasibilityResult;
  revMeta: ReturnType<typeof buildOperatingScheduleSheet>;
  opexMeta: ReturnType<typeof buildOperatingScheduleSheet>;
  invMeta: ReturnType<typeof buildInvestmentSheet>;
}): {
  ws: XLSX.WorkSheet;
  yearStartCol: number;
  totalCol: number;
  waccParamCell: string;
  taxRateParamCell: string;
  totalRevenueRow: number;
  totalOpexRow: number;
  ebitdaRow: number;
  depreciationRow: number;
  netIncomeRow: number;
  capexOutflowRow: number;
  wcOutflowRow: number;
  totalInvOutflowRow: number;
  operatingCfRow: number;
  netCashFlowRow: number;
  cumCashFlowRow: number;
  pvOperatingCfRow: number;
  pvInvestmentOutflowRow: number;
  pvCashFlowRow: number;
  cumPvRow: number;
  simplePaybackYearsCell: string;
  discountedPaybackYearsCell: string;
} {
  const { state, result, revMeta, opexMeta, invMeta } = params;
  const duration = Math.max(1, Math.min(30, Math.round(state.general.duration || 1)));
  const baseYear = Math.round(state.general.baseYear || new Date().getFullYear());
  const discountRate = state.general.discountRate / 100;
  const taxRate = Math.max(0, state.general.taxRate) / 100;

  const sb = new SheetBuilder();
  const yearStartCol = 2; // C = Thn 0
  const totalCol = yearStartCol + duration + 1;

  sb.addBanner(
    'KERTAS KERJA PROYEKSI ARUS KAS & VALUASI (CASH FLOW MODEL)',
    `Proyek: ${state.general.projectName || 'Tanpa Nama'} · Seluruh subtotal, pajak, arus kas bersih, dan PV terhubung dengan rumus Excel`,
    totalCol + 1,
  );

  // Top Parameter Reference Strip so Cash Flow formulas are self-contained & transparent
  const paramRow = sb.addRow([
    'Parameter Model:',
    'WACC / Discount Rate',
    pctCell(state.general.discountRate),
    'Tarif Pajak',
    pctCell(state.general.taxRate),
    'Kompensasi Rugi Fiskal:',
    state.general.enableLossCarryForward ? 'Aktif' : 'Nonaktif',
  ]);
  const waccParamCell = ref(paramRow, 2);
  const taxRateParamCell = ref(paramRow, 4);
  sb.addBlankRow(10);

  // Table Headers
  const headers: CellInput[] = ['Komponen Keuangan', 'Catatan / Referensi'];
  for (let t = 0; t <= duration; t++) {
    headers.push(`Thn ${t} (${baseYear + t})`);
  }
  headers.push(`Total ${duration} Thn`);
  sb.addRow(headers, 24);

  // A. Rincian Pendapatan
  sb.addSectionTitle('A. ARUS MASUK PENDAPATAN', totalCol + 1);
  const cfRevRows: number[] = [];
  if (state.revenues.length === 0) {
    const r = sb.nextRow;
    const cells: CellInput[] = ['Pendapatan Operasional', 'Tidak ada item'];
    for (let t = 0; t <= duration; t++) cells.push(numCell(0, FMT_IDR));
    cells.push(fmlCell(sumRangeFormula(r, yearStartCol, r, yearStartCol + duration), 0, FMT_IDR));
    sb.addRow(cells);
    cfRevRows.push(r);
  } else {
    state.revenues.forEach((rev, idx) => {
      const r = sb.nextRow;
      const srcRow = revMeta.itemEffectiveRows[idx];
      const cells: CellInput[] = [
        `Pendapatan: ${rev.name || `Sumber #${idx + 1}`}`,
        `Ref: ${SHEET_REVENUE}`,
      ];
      let sum = 0;
      for (let t = 0; t <= duration; t++) {
        const val = result.cashFlows[t]?.revenuesBySource[idx]?.amount ?? 0;
        sum += val;
        if (t === 0) {
          cells.push(numCell(0, FMT_IDR));
        } else {
          const srcCol = revMeta.yearStartCol + (t - 1);
          cells.push(fmlCell(ref(srcRow, srcCol, SHEET_REVENUE), val, FMT_IDR));
        }
      }
      cells.push(fmlCell(sumRangeFormula(r, yearStartCol, r, yearStartCol + duration), sum, FMT_IDR));
      sb.addRow(cells);
      cfRevRows.push(r);
    });
  }

  const totalRevenueRow = sb.nextRow;
  const totRevCells: CellInput[] = ['TOTAL PENDAPATAN KOTOR', 'Jumlah seluruh sumber pendapatan'];
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    totRevCells.push(
      fmlCell(
        sumCellListFormula(cfRevRows.map((r) => ref(r, c))),
        result.cashFlows[t]?.totalRevenue ?? 0,
        FMT_IDR,
      ),
    );
  }
  totRevCells.push(
    fmlCell(
      sumRangeFormula(totalRevenueRow, yearStartCol, totalRevenueRow, yearStartCol + duration),
      result.totalRevenueNominal,
      FMT_IDR,
    ),
  );
  sb.addRow(totRevCells, 21);

  sb.addBlankRow(8);

  // B. Rincian Biaya Operasional
  sb.addSectionTitle('B. BIAYA OPERASIONAL (OPEX)', totalCol + 1);
  const cfOpexRows: number[] = [];
  if (state.opex.length === 0 && !state.general.enableRevenueSharing) {
    const r = sb.nextRow;
    const cells: CellInput[] = ['Biaya Operasional', 'Tidak ada item'];
    for (let t = 0; t <= duration; t++) cells.push(numCell(0, FMT_IDR));
    cells.push(fmlCell(sumRangeFormula(r, yearStartCol, r, yearStartCol + duration), 0, FMT_IDR));
    sb.addRow(cells);
    cfOpexRows.push(r);
  } else {
    state.opex.forEach((cost, idx) => {
      const r = sb.nextRow;
      const srcRow = opexMeta.itemEffectiveRows[idx];
      const cells: CellInput[] = [
        `Biaya: ${cost.name || `Item #${idx + 1}`}`,
        `Ref: ${SHEET_OPEX}`,
      ];
      let sum = 0;
      for (let t = 0; t <= duration; t++) {
        const val = result.cashFlows[t]?.opexByItem[idx]?.amount ?? 0;
        sum += val;
        if (t === 0) {
          cells.push(numCell(0, FMT_IDR));
        } else {
          const srcCol = opexMeta.yearStartCol + (t - 1);
          cells.push(fmlCell(ref(srcRow, srcCol, SHEET_OPEX), val, FMT_IDR));
        }
      }
      cells.push(fmlCell(sumRangeFormula(r, yearStartCol, r, yearStartCol + duration), sum, FMT_IDR));
      sb.addRow(cells);
      cfOpexRows.push(r);
    });

    if (state.general.enableRevenueSharing && opexMeta.revenueSharingRow !== null) {
      const r = sb.nextRow;
      const srcRow = opexMeta.revenueSharingRow;
      const cells: CellInput[] = [
        `Biaya: Revenue Sharing (${(state.general.revenueSharingRate ?? 0).toFixed(1)}%)`,
        `Ref: ${SHEET_OPEX}`,
      ];
      let sum = 0;
      for (let t = 0; t <= duration; t++) {
        const val = result.cashFlows[t]?.revenueSharing ?? 0;
        sum += val;
        if (t === 0) {
          cells.push(numCell(0, FMT_IDR));
        } else {
          const srcCol = opexMeta.yearStartCol + (t - 1);
          cells.push(fmlCell(ref(srcRow, srcCol, SHEET_OPEX), val, FMT_IDR));
        }
      }
      cells.push(fmlCell(sumRangeFormula(r, yearStartCol, r, yearStartCol + duration), sum, FMT_IDR));
      sb.addRow(cells);
      cfOpexRows.push(r);
    }
  }

  const totalOpexRow = sb.nextRow;
  const totOpexCells: CellInput[] = ['TOTAL BIAYA OPERASIONAL', 'Jumlah seluruh biaya operasional'];
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    totOpexCells.push(
      fmlCell(
        sumCellListFormula(cfOpexRows.map((r) => ref(r, c))),
        result.cashFlows[t]?.totalOpex ?? 0,
        FMT_IDR,
      ),
    );
  }
  totOpexCells.push(
    fmlCell(
      sumRangeFormula(totalOpexRow, yearStartCol, totalOpexRow, yearStartCol + duration),
      result.totalOpexNominal,
      FMT_IDR,
    ),
  );
  sb.addRow(totOpexCells, 21);

  sb.addBlankRow(8);

  // C. Laba Rugi & Pajak
  sb.addSectionTitle('C. LAPORAN LABA RUGI & PERHITUNGAN PAJAK', totalCol + 1);

  const ebitdaRow = sb.nextRow;
  const ebitdaCells: CellInput[] = ['EBITDA', 'Pendapatan Kotor − Total Biaya Ops'];
  let ebitdaSum = 0;
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const val = result.cashFlows[t]?.ebitda ?? 0;
    ebitdaSum += val;
    ebitdaCells.push(
      fmlCell(`${ref(totalRevenueRow, c)}-${ref(totalOpexRow, c)}`, val, FMT_IDR),
    );
  }
  ebitdaCells.push(
    fmlCell(sumRangeFormula(ebitdaRow, yearStartCol, ebitdaRow, yearStartCol + duration), ebitdaSum, FMT_IDR),
  );
  sb.addRow(ebitdaCells, 20);

  const depreciationRow = sb.nextRow;
  const depCells: CellInput[] = ['(-) Penyusutan Aset', `Ref: ${SHEET_INVESTMENT}`];
  let depSum = 0;
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const invCol = invMeta.yearStartCol + t;
    const val = result.cashFlows[t]?.depreciation ?? 0;
    depSum += val;
    depCells.push(fmlCell(ref(invMeta.depTotalRow, invCol, SHEET_INVESTMENT), val, FMT_IDR));
  }
  depCells.push(
    fmlCell(sumRangeFormula(depreciationRow, yearStartCol, depreciationRow, yearStartCol + duration), depSum, FMT_IDR),
  );
  sb.addRow(depCells);

  const ebtRow = sb.nextRow;
  const ebtCells: CellInput[] = ['Laba Sebelum Pajak (EBT)', 'EBITDA − Penyusutan'];
  let ebtSum = 0;
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const val = result.cashFlows[t]?.ebtBeforeCarry ?? 0;
    ebtSum += val;
    ebtCells.push(
      t === 0 ? numCell(0, FMT_IDR) : fmlCell(`${ref(ebitdaRow, c)}-${ref(depreciationRow, c)}`, val, FMT_IDR),
    );
  }
  ebtCells.push(
    fmlCell(sumRangeFormula(ebtRow, yearStartCol, ebtRow, yearStartCol + duration), ebtSum, FMT_IDR),
  );
  sb.addRow(ebtCells);

  let lossAppliedRow: number | null = null;
  if (state.general.enableLossCarryForward) {
    lossAppliedRow = sb.nextRow;
    const lossBalanceRow = lossAppliedRow + 1;
    const lossCells: CellInput[] = ['(-) Kompensasi Kerugian Fiskal', 'Pengurang laba kena pajak'];
    const balCells: CellInput[] = ['Saldo Kerugian Fiskal (Akhir Thn)', 'Akumulasi rugi belum terkompensasi'];

    let lossSum = 0;
    let runningLossBal = 0;
    for (let t = 0; t <= duration; t++) {
      const c = yearStartCol + t;
      const ebtVal = result.cashFlows[t]?.ebtBeforeCarry ?? 0;
      const appliedVal = result.cashFlows[t]?.lossCarriedApplied ?? 0;
      lossSum += appliedVal;

      if (t === 0) {
        lossCells.push(numCell(0, FMT_IDR));
        balCells.push(numCell(0, FMT_IDR));
      } else {
        runningLossBal = Math.max(0, runningLossBal - ebtVal);
        if (t === 1) {
          lossCells.push(numCell(0, FMT_IDR));
        } else {
          lossCells.push(
            fmlCell(`MIN(MAX(0,${ref(ebtRow, c)}),${ref(lossBalanceRow, c - 1)})`, appliedVal, FMT_IDR),
          );
        }
        balCells.push(
          fmlCell(`MAX(0,${ref(lossBalanceRow, c - 1)}-${ref(ebtRow, c)})`, runningLossBal, FMT_IDR),
        );
      }
    }
    lossCells.push(
      fmlCell(sumRangeFormula(lossAppliedRow, yearStartCol, lossAppliedRow, yearStartCol + duration), lossSum, FMT_IDR),
    );
    balCells.push(fmlCell(ref(lossBalanceRow, yearStartCol + duration), runningLossBal, FMT_IDR));
    sb.addRow(lossCells);
    sb.addRow(balCells);
  }

  const taxableRow = sb.nextRow;
  const taxableCells: CellInput[] = ['Laba Kena Pajak (Taxable Income)', 'Dasar pengenaan pajak'];
  let taxableSum = 0;
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const val = result.cashFlows[t]?.taxableIncome ?? 0;
    taxableSum += val;
    if (t === 0) {
      taxableCells.push(numCell(0, FMT_IDR));
    } else if (lossAppliedRow !== null) {
      taxableCells.push(fmlCell(`${ref(ebtRow, c)}-${ref(lossAppliedRow, c)}`, val, FMT_IDR));
    } else {
      taxableCells.push(fmlCell(ref(ebtRow, c), val, FMT_IDR));
    }
  }
  taxableCells.push(
    fmlCell(sumRangeFormula(taxableRow, yearStartCol, taxableRow, yearStartCol + duration), taxableSum, FMT_IDR),
  );
  sb.addRow(taxableCells);

  const taxRow = sb.nextRow;
  const taxCells: CellInput[] = [
    `(-) Pajak Penghasilan (${state.general.taxRate}%)`,
    'MAX(0, Laba Kena Pajak × Tarif Pajak)',
  ];
  let taxSum = 0;
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const val = result.cashFlows[t]?.tax ?? 0;
    taxSum += val;
    taxCells.push(
      t === 0
        ? numCell(0, FMT_IDR)
        : fmlCell(`MAX(0,${ref(taxableRow, c)}*${taxRateParamCell})`, val, FMT_IDR),
    );
  }
  taxCells.push(
    fmlCell(sumRangeFormula(taxRow, yearStartCol, taxRow, yearStartCol + duration), taxSum, FMT_IDR),
  );
  sb.addRow(taxCells);

  const netIncomeRow = sb.nextRow;
  const niCells: CellInput[] = ['LABA BERSIH (NET INCOME)', 'EBT − Pajak Penghasilan'];
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const val = result.cashFlows[t]?.netIncome ?? 0;
    niCells.push(
      t === 0 ? numCell(0, FMT_IDR) : fmlCell(`${ref(ebtRow, c)}-${ref(taxRow, c)}`, val, FMT_IDR),
    );
  }
  niCells.push(
    fmlCell(
      sumRangeFormula(netIncomeRow, yearStartCol, netIncomeRow, yearStartCol + duration),
      result.totalNetProfitNominal,
      FMT_IDR,
    ),
  );
  sb.addRow(niCells, 21);

  sb.addBlankRow(8);

  // D. Rekonsiliasi Arus Kas Investasi & Terminal
  sb.addSectionTitle('D. ARUS KAS OPERASIONAL, INVESTASI & TERMINAL', totalCol + 1);

  const salvageRow = sb.nextRow;
  const salvageCells: CellInput[] = ['(+) Nilai Sisa Aset (Salvage)', `Ref: ${SHEET_INVESTMENT}`];
  let salvageSum = 0;
  for (let t = 0; t <= duration; t++) {
    const invCol = invMeta.yearStartCol + t;
    const val = result.cashFlows[t]?.salvageInflow ?? 0;
    salvageSum += val;
    salvageCells.push(fmlCell(ref(invMeta.salvageInflowRow, invCol, SHEET_INVESTMENT), val, FMT_IDR));
  }
  salvageCells.push(
    fmlCell(sumRangeFormula(salvageRow, yearStartCol, salvageRow, yearStartCol + duration), salvageSum, FMT_IDR),
  );
  sb.addRow(salvageCells);

  const wcRetRow = sb.nextRow;
  const wcRetCells: CellInput[] = ['(+) Pengembalian Modal Kerja', `Ref: ${SHEET_INVESTMENT}`];
  let wcRetSum = 0;
  for (let t = 0; t <= duration; t++) {
    const invCol = invMeta.yearStartCol + t;
    const val = result.cashFlows[t]?.workingCapitalReturnInflow ?? 0;
    wcRetSum += val;
    wcRetCells.push(fmlCell(ref(invMeta.wcReturnInflowRow, invCol, SHEET_INVESTMENT), val, FMT_IDR));
  }
  wcRetCells.push(
    fmlCell(sumRangeFormula(wcRetRow, yearStartCol, wcRetRow, yearStartCol + duration), wcRetSum, FMT_IDR),
  );
  sb.addRow(wcRetCells);

  const operatingCfRow = sb.nextRow;
  const ocfCells: CellInput[] = [
    'ARUS KAS OPERASIONAL (OCF)',
    'Laba Bersih + Penyusutan + Nilai Sisa + Modal Kerja',
  ];
  let ocfSum = 0;
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const val = result.cashFlows[t]?.operatingCashFlow ?? 0;
    ocfSum += val;
    ocfCells.push(
      t === 0
        ? numCell(0, FMT_IDR)
        : fmlCell(
            `${ref(netIncomeRow, c)}+${ref(depreciationRow, c)}+${ref(salvageRow, c)}+${ref(wcRetRow, c)}`,
            val,
            FMT_IDR,
          ),
    );
  }
  ocfCells.push(
    fmlCell(sumRangeFormula(operatingCfRow, yearStartCol, operatingCfRow, yearStartCol + duration), ocfSum, FMT_IDR),
  );
  sb.addRow(ocfCells, 20);

  const capexOutflowRow = sb.nextRow;
  const capexCells: CellInput[] = ['(-) Pengeluaran CapEx Aset', `Ref: ${SHEET_INVESTMENT}`];
  let capexSum = 0;
  for (let t = 0; t <= duration; t++) {
    const invCol = invMeta.yearStartCol + t;
    const val = result.cashFlows[t]?.investmentOutflow ?? 0;
    const capexOnly = t === 0 ? Math.max(0, val - state.general.initialWorkingCapital) : val;
    capexSum += capexOnly;
    capexCells.push(fmlCell(ref(invMeta.capexTotalRow, invCol, SHEET_INVESTMENT), capexOnly, FMT_IDR));
  }
  capexCells.push(
    fmlCell(sumRangeFormula(capexOutflowRow, yearStartCol, capexOutflowRow, yearStartCol + duration), capexSum, FMT_IDR),
  );
  sb.addRow(capexCells);

  const wcOutflowRow = sb.nextRow;
  const wcOutCells: CellInput[] = ['(-) Modal Kerja Awal', `Ref: ${SHEET_INVESTMENT}`];
  const wcInitial = Math.max(0, state.general.initialWorkingCapital || 0);
  for (let t = 0; t <= duration; t++) {
    const invCol = invMeta.yearStartCol + t;
    wcOutCells.push(
      fmlCell(ref(invMeta.wcOutflowRow, invCol, SHEET_INVESTMENT), t === 0 ? wcInitial : 0, FMT_IDR),
    );
  }
  wcOutCells.push(
    fmlCell(sumRangeFormula(wcOutflowRow, yearStartCol, wcOutflowRow, yearStartCol + duration), wcInitial, FMT_IDR),
  );
  sb.addRow(wcOutCells);

  const totalInvOutflowRow = sb.nextRow;
  const totInvOutCells: CellInput[] = ['TOTAL PENGELUARAN INVESTASI', 'CapEx + Modal Kerja Awal'];
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const val = result.cashFlows[t]?.investmentOutflow ?? 0;
    totInvOutCells.push(
      fmlCell(`${ref(capexOutflowRow, c)}+${ref(wcOutflowRow, c)}`, val, FMT_IDR),
    );
  }
  totInvOutCells.push(
    fmlCell(
      sumRangeFormula(totalInvOutflowRow, yearStartCol, totalInvOutflowRow, yearStartCol + duration),
      result.totalInvestmentNominal,
      FMT_IDR,
    ),
  );
  sb.addRow(totInvOutCells);

  sb.addBlankRow(8);

  // E. Ringkasan Arus Kas Bersih & Present Value
  sb.addSectionTitle('E. ARUS KAS BERSIH & NILAI SEKARANG (DISCOUNTED CASH FLOW)', totalCol + 1);

  const netCashFlowRow = sb.nextRow;
  const ncfCells: CellInput[] = ['ARUS KAS BERSIH (NET CASH FLOW)', 'OCF − Total Pengeluaran Investasi'];
  let ncfSum = 0;
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const val = result.cashFlows[t]?.netCashFlow ?? 0;
    ncfSum += val;
    ncfCells.push(
      fmlCell(`${ref(operatingCfRow, c)}-${ref(totalInvOutflowRow, c)}`, val, FMT_IDR),
    );
  }
  ncfCells.push(
    fmlCell(sumRangeFormula(netCashFlowRow, yearStartCol, netCashFlowRow, yearStartCol + duration), ncfSum, FMT_IDR),
  );
  sb.addRow(ncfCells, 22);

  const cumCashFlowRow = sb.nextRow;
  const cumCfCells: CellInput[] = ['Arus Kas Kumulatif', 'Saldo kas kumulatif proyek'];
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const val = result.cashFlows[t]?.cumulativeCashFlow ?? 0;
    cumCfCells.push(
      t === 0
        ? fmlCell(ref(netCashFlowRow, c), val, FMT_IDR)
        : fmlCell(`${ref(cumCashFlowRow, c - 1)}+${ref(netCashFlowRow, c)}`, val, FMT_IDR),
    );
  }
  cumCfCells.push(fmlCell(ref(cumCashFlowRow, yearStartCol + duration), result.cashFlows[duration]?.cumulativeCashFlow ?? 0, FMT_IDR));
  sb.addRow(cumCfCells);

  const dfRow = sb.nextRow;
  const dfCells: CellInput[] = [`Faktor Diskonto (WACC ${state.general.discountRate}%)`, '1 / (1 + WACC)^t'];
  for (let t = 0; t <= duration; t++) {
    const val = discountRate > -1 ? 1 / Math.pow(1 + discountRate, t) : 0;
    dfCells.push(fmlCell(`1/((1+${waccParamCell})^${t})`, val, FMT_DF));
  }
  dfCells.push('-');
  sb.addRow(dfCells);

  const pvOperatingCfRow = sb.nextRow;
  const pvOcfCells: CellInput[] = ['PV Arus Kas Operasional', 'OCF × Faktor Diskonto (Untuk PI)'];
  let pvOcfSum = 0;
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const cf = result.cashFlows[t];
    const val = (cf?.operatingCashFlow ?? 0) * (cf?.discountFactor ?? 0);
    pvOcfSum += val;
    pvOcfCells.push(fmlCell(`${ref(operatingCfRow, c)}*${ref(dfRow, c)}`, val, FMT_IDR));
  }
  pvOcfCells.push(
    fmlCell(sumRangeFormula(pvOperatingCfRow, yearStartCol, pvOperatingCfRow, yearStartCol + duration), pvOcfSum, FMT_IDR),
  );
  sb.addRow(pvOcfCells);

  const pvInvestmentOutflowRow = sb.nextRow;
  const pvInvCells: CellInput[] = ['PV Pengeluaran Investasi', 'Investasi × Faktor Diskonto (Untuk PI)'];
  let pvInvSum = 0;
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const cf = result.cashFlows[t];
    const val = (cf?.investmentOutflow ?? 0) * (cf?.discountFactor ?? 0);
    pvInvSum += val;
    pvInvCells.push(fmlCell(`${ref(totalInvOutflowRow, c)}*${ref(dfRow, c)}`, val, FMT_IDR));
  }
  pvInvCells.push(
    fmlCell(sumRangeFormula(pvInvestmentOutflowRow, yearStartCol, pvInvestmentOutflowRow, yearStartCol + duration), pvInvSum, FMT_IDR),
  );
  sb.addRow(pvInvCells);

  const pvCashFlowRow = sb.nextRow;
  const pvCells: CellInput[] = ['PRESENT VALUE (PV) ARUS KAS BERSIH', 'NCF × Faktor Diskonto'];
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const val = result.cashFlows[t]?.pvCashFlow ?? 0;
    pvCells.push(fmlCell(`${ref(netCashFlowRow, c)}*${ref(dfRow, c)}`, val, FMT_IDR));
  }
  pvCells.push(
    fmlCell(sumRangeFormula(pvCashFlowRow, yearStartCol, pvCashFlowRow, yearStartCol + duration), result.npv, FMT_IDR),
  );
  sb.addRow(pvCells, 22);

  const cumPvRow = sb.nextRow;
  const cumPvCells: CellInput[] = ['PV ARUS KAS KUMULATIF', 'Saldo PV kumulatif (= NPV di akhir)'];
  for (let t = 0; t <= duration; t++) {
    const c = yearStartCol + t;
    const val = result.cashFlows[t]?.cumulativePv ?? 0;
    cumPvCells.push(
      t === 0
        ? fmlCell(ref(pvCashFlowRow, c), val, FMT_IDR)
        : fmlCell(`${ref(cumPvRow, c - 1)}+${ref(pvCashFlowRow, c)}`, val, FMT_IDR),
    );
  }
  cumPvCells.push(fmlCell(ref(cumPvRow, yearStartCol + duration), result.npv, FMT_IDR));
  sb.addRow(cumPvCells, 22);

  sb.addBlankRow(8);
  const simplePbRow = sb.nextRow;
  const simplePbNum = result.simplePayback.achieved && result.simplePayback.totalYears !== null
    ? result.simplePayback.totalYears
    : -1;
  sb.addRow([
    'Payback Period Sederhana (Tahun)',
    'Interpolasi arus kas kumulatif (-1 = belum tercapai)',
    fmlCell(buildPaybackYearsFormula(cumCashFlowRow, yearStartCol, duration), simplePbNum, '0.0000'),
  ]);
  const simplePaybackYearsCell = ref(simplePbRow, yearStartCol);

  const discPbRow = sb.nextRow;
  const discPbNum = result.discountedPayback.achieved && result.discountedPayback.totalYears !== null
    ? result.discountedPayback.totalYears
    : -1;
  sb.addRow([
    'Payback Period Terdiskonto (Tahun)',
    'Interpolasi PV kumulatif (-1 = belum tercapai)',
    fmlCell(buildPaybackYearsFormula(cumPvRow, yearStartCol, duration), discPbNum, '0.0000'),
  ]);
  const discountedPaybackYearsCell = ref(discPbRow, yearStartCol);

  const colWidths: number[] = [38, 34];
  for (let t = 0; t <= duration; t++) colWidths.push(18);
  colWidths.push(22);

  return {
    ws: sb.finalize(colWidths),
    yearStartCol,
    totalCol,
    waccParamCell,
    taxRateParamCell,
    totalRevenueRow,
    totalOpexRow,
    ebitdaRow,
    depreciationRow,
    netIncomeRow,
    capexOutflowRow,
    wcOutflowRow,
    totalInvOutflowRow,
    operatingCfRow,
    netCashFlowRow,
    cumCashFlowRow,
    pvOperatingCfRow,
    pvInvestmentOutflowRow,
    pvCashFlowRow,
    cumPvRow,
    simplePaybackYearsCell,
    discountedPaybackYearsCell,
  };
}

function buildSummarySheet(params: {
  state: ProjectState;
  result: FeasibilityResult;
  cfMeta: ReturnType<typeof buildCashFlowSheet>;
}): XLSX.WorkSheet {
  const { state, result, cfMeta } = params;
  const duration = Math.max(1, Math.min(30, Math.round(state.general.duration || 1)));
  const baseYear = Math.round(state.general.baseYear || new Date().getFullYear());
  const sb = new SheetBuilder();

  const exportedAt = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  sb.addBanner(
    'KERTAS KERJA STUDI KELAYAKAN BISNIS & PROYEK',
    `Nama Proyek: ${state.general.projectName || 'Tanpa Nama'} · Tanggal Ekspor: ${exportedAt}`,
    4,
  );

  // Bagian A: Parameter Umum & Kebijakan
  sb.addSectionTitle('A. PARAMETER UMUM & ASUMSI MODEL', 4);
  sb.addRow(['Parameter', 'Nilai', 'Satuan / Ketentuan', 'Keterangan'], 22);
  sb.addRow(['Nama Proyek / Bisnis', state.general.projectName || '-', 'Identitas', '']);
  sb.addRow(['Tahun Dasar (Tahun ke-0)', baseYear, 'Tahun Kalender', 'Awal periode investasi']);
  const durationRow = sb.addRow([
    'Horizon Analisis',
    duration,
    'Tahun',
    `Periode ${baseYear} – ${baseYear + duration}`,
  ]);
  const waccRow = sb.addRow([
    'Discount Rate / WACC',
    fmlCell(`${qSheet(SHEET_CASHFLOW)}!${cfMeta.waccParamCell}`, state.general.discountRate / 100, FMT_PCT),
    'Per Tahun',
    'Biaya modal / tingkat pengembalian minimum',
  ]);
  sb.addRow([
    'Tarif Pajak Penghasilan',
    fmlCell(`${qSheet(SHEET_CASHFLOW)}!${cfMeta.taxRateParamCell}`, Math.max(0, state.general.taxRate) / 100, FMT_PCT),
    'Dari Laba Kena Pajak',
    state.general.enableLossCarryForward
      ? 'Dengan kompensasi kerugian fiskal'
      : 'Tanpa kompensasi kerugian fiskal',
  ]);
  sb.addRow([
    'Modal Kerja Awal',
    fmlCell(
      ref(cfMeta.wcOutflowRow, cfMeta.yearStartCol, SHEET_CASHFLOW),
      state.general.initialWorkingCapital,
      FMT_IDR,
    ),
    'Rupiah (Thn 0)',
    state.general.returnWorkingCapital
      ? `Dikembalikan di Tahun ${duration}`
      : 'Tidak dikembalikan di akhir proyek',
  ]);
  sb.addRow([
    'Skema Revenue Sharing',
    state.general.enableRevenueSharing
      ? pctCell(state.general.revenueSharingRate ?? 0)
      : 'Tidak Aktif',
    '% Pendapatan Kotor',
    state.general.enableRevenueSharing
      ? `Total ${duration} Thn: Rp ${Math.round(result.totalRevenueSharingNominal).toLocaleString('id-ID')}`
      : 'Komisi/bagi hasil tidak diaktifkan',
  ]);

  sb.addBlankRow(14);

  // Bagian B: Ringkasan Keuangan Proyek
  sb.addSectionTitle('B. RINGKASAN KINERJA KEUANGAN (AKUMULASI SELAMA PROYEK)', 4);
  sb.addRow(['Pos Keuangan', 'Nilai Akumulasi (Rp)', 'Sumber Sheet', 'Catatan'], 22);

  const totalCapexNominal =
    result.totalInvestmentNominal - Math.max(0, state.general.initialWorkingCapital || 0);
  sb.addRow([
    'Total Belanja Modal Aset (CapEx)',
    fmlCell(ref(cfMeta.capexOutflowRow, cfMeta.totalCol, SHEET_CASHFLOW), totalCapexNominal, FMT_IDR),
    SHEET_INVESTMENT,
    `${state.investments.length} item investasi`,
  ]);
  const totalInvRow = sb.addRow([
    'Total Investasi + Modal Kerja',
    fmlCell(ref(cfMeta.totalInvOutflowRow, cfMeta.totalCol, SHEET_CASHFLOW), result.totalInvestmentNominal, FMT_IDR),
    SHEET_CASHFLOW,
    'Total arus kas keluar investasi',
  ]);
  sb.addRow([
    'Total Pendapatan Kotor',
    fmlCell(ref(cfMeta.totalRevenueRow, cfMeta.totalCol, SHEET_CASHFLOW), result.totalRevenueNominal, FMT_IDR),
    SHEET_REVENUE,
    `${state.revenues.length} sumber pendapatan`,
  ]);
  sb.addRow([
    'Total Biaya Operasional',
    fmlCell(ref(cfMeta.totalOpexRow, cfMeta.totalCol, SHEET_CASHFLOW), result.totalOpexNominal, FMT_IDR),
    SHEET_OPEX,
    `${state.opex.length} item biaya operasional`,
  ]);
  sb.addRow([
    'Total EBITDA',
    fmlCell(
      ref(cfMeta.ebitdaRow, cfMeta.totalCol, SHEET_CASHFLOW),
      result.totalRevenueNominal - result.totalOpexNominal,
      FMT_IDR,
    ),
    SHEET_CASHFLOW,
    'Laba sebelum penyusutan & pajak',
  ]);
  sb.addRow([
    'Total Penyusutan Aset',
    fmlCell(
      ref(cfMeta.depreciationRow, cfMeta.totalCol, SHEET_CASHFLOW),
      result.cashFlows.reduce((s, c) => s + c.depreciation, 0),
      FMT_IDR,
    ),
    SHEET_INVESTMENT,
    'Beban non-kas pengurang pajak',
  ]);
  sb.addRow([
    'Total Laba Bersih (Net Income)',
    fmlCell(ref(cfMeta.netIncomeRow, cfMeta.totalCol, SHEET_CASHFLOW), result.totalNetProfitNominal, FMT_IDR),
    SHEET_CASHFLOW,
    'Akumulasi laba bersih setelah pajak',
  ]);
  sb.addRow([
    'Saldo Arus Kas Kumulatif Akhir',
    fmlCell(
      ref(cfMeta.cumCashFlowRow, cfMeta.totalCol, SHEET_CASHFLOW),
      result.cashFlows[duration]?.cumulativeCashFlow ?? 0,
      FMT_IDR,
    ),
    SHEET_CASHFLOW,
    'Posisi kas bersih akhir proyek (tanpa diskonto)',
  ]);

  sb.addBlankRow(14);

  // Bagian C: Indikator Kelayakan Investasi
  sb.addSectionTitle('C. INDIKATOR KELAYAKAN INVESTASI & KEPUTUSAN', 4);
  sb.addRow(['Indikator Kelayakan', 'Hasil Hitungan', 'Kriteria Layak', 'Status'], 22);

  const ncfStartCol = cfMeta.yearStartCol;
  const ncfYear1Col = cfMeta.yearStartCol + 1;
  const ncfEndCol = cfMeta.yearStartCol + duration;

  const npvRow = sb.nextRow;
  sb.addRow([
    'Net Present Value (NPV)',
    fmlCell(
      `NPV(${ref(waccRow, 1)},${range(cfMeta.netCashFlowRow, ncfYear1Col, cfMeta.netCashFlowRow, ncfEndCol, SHEET_CASHFLOW)})+${ref(cfMeta.netCashFlowRow, ncfStartCol, SHEET_CASHFLOW)}`,
      result.npv,
      FMT_IDR,
    ),
    '> Rp 0',
    strFmlCell(
      `IF(${ref(npvRow, 1)}>0,"LAYAK","TIDAK LAYAK")`,
      result.isNpvFeasible ? 'LAYAK' : 'TIDAK LAYAK',
    ),
  ]);

  let irrRow: number | null = null;
  if (result.irr.value !== null) {
    irrRow = sb.nextRow;
    const irrRange = range(cfMeta.netCashFlowRow, ncfStartCol, cfMeta.netCashFlowRow, ncfEndCol, SHEET_CASHFLOW);
    const irrHintDecimal = Math.max(
      -0.95,
      Math.min(5, Number((result.irr.value / 100).toFixed(4))),
    );
    sb.addRow([
      'Internal Rate of Return (IRR)',
      fmlCell(
        `IFERROR(IRR(${irrRange},${ref(waccRow, 1)}),IFERROR(IRR(${irrRange},0.25),IFERROR(IRR(${irrRange},-0.2),IRR(${irrRange},${irrHintDecimal}))))`,
        result.irr.value / 100,
        FMT_PCT,
      ),
      `> WACC (${state.general.discountRate}%)`,
      strFmlCell(
        `IF(${ref(irrRow, 1)}>${ref(waccRow, 1)},"LAYAK","TIDAK LAYAK")`,
        result.isIrrFeasible ? 'LAYAK' : 'TIDAK LAYAK',
      ),
    ]);
  } else {
    sb.addRow([
      'Internal Rate of Return (IRR)',
      result.irr.message,
      `> WACC (${state.general.discountRate}%)`,
      'TIDAK LAYAK',
    ]);
  }

  let piRow: number | null = null;
  if (result.pi !== null) {
    piRow = sb.nextRow;
    const pvOcfTotalRef = ref(cfMeta.pvOperatingCfRow, cfMeta.totalCol, SHEET_CASHFLOW);
    const pvInvTotalRef = ref(cfMeta.pvInvestmentOutflowRow, cfMeta.totalCol, SHEET_CASHFLOW);
    sb.addRow([
      'Profitability Index (PI)',
      fmlCell(
        `IF(${pvInvTotalRef}>0.000001,${pvOcfTotalRef}/${pvInvTotalRef},0)`,
        result.pi,
        FMT_IDX,
      ),
      '> 1,00x',
      strFmlCell(
        `IF(${ref(piRow, 1)}>1,"LAYAK","TIDAK LAYAK")`,
        result.isPiFeasible ? 'LAYAK' : 'TIDAK LAYAK',
      ),
    ]);
  } else {
    sb.addRow(['Profitability Index (PI)', 'N/A', '> 1,00x', result.isPiFeasible ? 'LAYAK' : 'TIDAK LAYAK']);
  }

  const durCellRef = ref(durationRow, 1);
  const simplePbRef = `${qSheet(SHEET_CASHFLOW)}!${cfMeta.simplePaybackYearsCell}`;
  const simplePbYrs = `(INT(${simplePbRef})+IF(ROUND((${simplePbRef}-INT(${simplePbRef}))*12,0)>=12,1,0))`;
  const simplePbMths = `IF(ROUND((${simplePbRef}-INT(${simplePbRef}))*12,0)>=12,0,ROUND((${simplePbRef}-INT(${simplePbRef}))*12,0))`;
  sb.addRow([
    'Payback Period (Sederhana)',
    strFmlCell(
      `IF(${simplePbRef}<0,"Tidak tercapai (> "&${durCellRef}&" thn)",${simplePbYrs}&" tahun "&${simplePbMths}&" bulan")`,
      result.simplePayback.formatted,
    ),
    `<= ${duration} tahun`,
    strFmlCell(
      `IF(AND(${simplePbRef}>=0,${simplePbRef}<=${durCellRef}),"TERCAPAI","MELEBIHI PERIODE")`,
      result.isPaybackFeasible ? 'TERCAPAI' : 'MELEBIHI PERIODE',
    ),
  ]);

  const discPbRef = `${qSheet(SHEET_CASHFLOW)}!${cfMeta.discountedPaybackYearsCell}`;
  const discPbYrs = `(INT(${discPbRef})+IF(ROUND((${discPbRef}-INT(${discPbRef}))*12,0)>=12,1,0))`;
  const discPbMths = `IF(ROUND((${discPbRef}-INT(${discPbRef}))*12,0)>=12,0,ROUND((${discPbRef}-INT(${discPbRef}))*12,0))`;
  sb.addRow([
    'Payback Period (Terdiskonto)',
    strFmlCell(
      `IF(${discPbRef}<0,"Tidak tercapai (> "&${durCellRef}&" thn)",${discPbYrs}&" tahun "&${discPbMths}&" bulan")`,
      result.discountedPayback.formatted,
    ),
    `<= ${duration} tahun`,
    strFmlCell(
      `IF(${discPbRef}>=0,"TERCAPAI","MELEBIHI PERIODE")`,
      result.discountedPayback.achieved ? 'TERCAPAI' : 'MELEBIHI PERIODE',
    ),
  ]);

  const verdictChecks: string[] = [`${ref(npvRow, 3)}="LAYAK"`];
  if (irrRow !== null) verdictChecks.push(`${ref(irrRow, 3)}="LAYAK"`);
  if (piRow !== null) verdictChecks.push(`${ref(piRow, 3)}="LAYAK"`);

  sb.addRow(
    [
      'STATUS KELAYAKAN KESELURUHAN',
      strFmlCell(
        `IF(AND(${verdictChecks.join(',')}),"LAYAK DIJALANKAN","TIDAK LAYAK")`,
        result.overallFeasible ? 'LAYAK DIJALANKAN' : 'TIDAK LAYAK',
      ),
      'NPV > 0, IRR > WACC, PI > 1',
      result.conclusion,
    ],
    26,
  );
  // Reference totalInvRow cleanly so no unused var warning if linter checks
  void totalInvRow;

  return sb.finalize([34, 28, 24, 48]);
}

function buildScenarioAndSensitivitySheet(state: ProjectState): XLSX.WorkSheet {
  const sb = new SheetBuilder();
  const scenarios = calculateScenarioComparison(state);

  sb.addBanner(
    'ANALISIS SKENARIO, MATRIKS SENSITIVITAS & PROFIL RISIKO',
    `Proyek: ${state.general.projectName || 'Tanpa Nama'} · Pengujian ketahanan kelayakan terhadap perubahan pendapatan dan biaya operasional`,
    10,
  );

  // Bagian A: Perbandingan Skenario
  sb.addSectionTitle('A. Perbandingan Skenario (Pesimis, Moderat/Dasar, Optimis)', 10);
  sb.addRow(
    [
      'Skenario',
      'Perubahan Pendapatan',
      'Perubahan Biaya Ops',
      'Total Pendapatan (Rp)',
      'Total Biaya Ops (Rp)',
      'NPV (Rp)',
      'IRR (%)',
      'PI (x)',
      'Payback Sederhana',
      'Status Kelayakan',
    ],
    22,
  );

  scenarios.forEach(({ config, result: res }) => {
    sb.addRow([
      config.label,
      pctCell(config.revenueDeltaPct),
      pctCell(config.opexDeltaPct),
      numCell(res.totalRevenueNominal, FMT_IDR),
      numCell(res.totalOpexNominal, FMT_IDR),
      numCell(res.npv, FMT_IDR),
      res.irr.value !== null ? pctCell(res.irr.value) : res.irr.message,
      res.pi !== null ? numCell(res.pi, FMT_IDX) : 'N/A',
      res.simplePayback.formatted,
      res.overallFeasible ? 'LAYAK' : 'TIDAK LAYAK',
    ]);
  });

  sb.addBlankRow(14);

  // Bagian B: Matriks Sensitivitas NPV 2D
  const revDeltas = [-20, -10, 0, 10, 20];
  const opexDeltas = [-20, -10, 0, 10, 20];

  sb.addSectionTitle('B. Matriks Sensitivitas NPV (Perubahan Pendapatan vs Perubahan Biaya Operasional)', 6);
  const matrixHeader: CellInput[] = ['Pendapatan \\ Biaya Ops'];
  opexDeltas.forEach((opexPct) => {
    matrixHeader.push(`OpEx ${opexPct > 0 ? `+${opexPct}%` : `${opexPct}%`}`);
  });
  sb.addRow(matrixHeader, 22);

  revDeltas.forEach((revPct) => {
    const rowCells: CellInput[] = [
      `Pendapatan ${revPct > 0 ? `+${revPct}%` : `${revPct}%`}`,
    ];
    opexDeltas.forEach((opexPct) => {
      const sens = calculateSensitivityResult(state, revPct, opexPct);
      rowCells.push(numCell(sens.npv, FMT_IDR));
    });
    sb.addRow(rowCells);
  });

  sb.addBlankRow(14);

  // Bagian C: Catatan Asumsi, Target Pasar & Risiko
  sb.addSectionTitle('C. Catatan Asumsi Bisnis, Target Pasar & Profil Risiko', 10);
  const notes = state.notes;
  const rAssump = sb.addRow([
    'Asumsi Utama Bisnis',
    notes?.businessAssumptions.trim() || 'Belum diisi.',
  ]);
  sb.merge(rAssump, 1, rAssump, 9);

  const rMarket = sb.addRow([
    'Target Pasar & Strategi',
    notes?.targetMarket.trim() || 'Belum diisi.',
  ]);
  sb.merge(rMarket, 1, rMarket, 9);

  sb.addBlankRow(8);
  sb.addRow(['No', 'Risiko Bisnis', 'Tingkat Dampak', 'Rencana Mitigasi'], 22);
  if (!notes || notes.risks.length === 0) {
    sb.addRow(['-', 'Belum ada daftar risiko yang dicatat.', '-', '-']);
  } else {
    notes.risks.forEach((riskItem, idx) => {
      const rRisk = sb.addRow([
        idx + 1,
        riskItem.risk || '-',
        riskItem.level,
        riskItem.mitigation || '-',
      ]);
      sb.merge(rRisk, 3, rRisk, 9);
    });
  }

  return sb.finalize([26, 20, 20, 22, 22, 22, 16, 14, 22, 20]);
}

export function buildFeasibilityExcelWorkbook(
  state: ProjectState,
  result: FeasibilityResult,
): XLSX.WorkBook {
  const duration = Math.max(1, Math.min(30, Math.round(state.general.duration || 1)));
  const baseYear = Math.round(state.general.baseYear || new Date().getFullYear());

  // 1. Build Revenue Sheet (Sheet 2)
  const revMeta = buildOperatingScheduleSheet({
    sheetName: SHEET_REVENUE,
    bannerTitle: 'KERTAS KERJA RINCIAN PENDAPATAN PROYEK',
    bannerSubtitle: `Proyek: ${state.general.projectName || 'Tanpa Nama'} · Proyeksi Pendapatan Tahun 1 s.d. Tahun ${duration} (${baseYear + 1}–${baseYear + duration})`,
    sectionATitle: 'A. Daftar Sumber Pendapatan, Harga Satuan & Mode Eskalasi',
    sectionBTitle: 'B. Kertas Kerja Proyeksi Pendapatan per Tahun (Dengan Rumus Eskalasi)',
    itemNoun: 'Sumber Pendapatan',
    unitPriceHeader: 'Harga Jual Satuan (Rp)',
    totalLabel: 'TOTAL PENDAPATAN KOTOR PER TAHUN',
    items: state.revenues,
    duration,
    baseYear,
  });

  // 2. Build Investment & Depreciation Sheet (Sheet 3)
  const invMeta = buildInvestmentSheet(state, result);

  // 3. Build OpEx Sheet (Sheet 4)
  const opexMeta = buildOperatingScheduleSheet({
    sheetName: SHEET_OPEX,
    bannerTitle: 'KERTAS KERJA RINCIAN BIAYA OPERASIONAL (OPEX)',
    bannerSubtitle: `Proyek: ${state.general.projectName || 'Tanpa Nama'} · Proyeksi Biaya Operasional Tahun 1 s.d. Tahun ${duration} (${baseYear + 1}–${baseYear + duration})`,
    sectionATitle: 'A. Daftar Biaya Operasional, Biaya Satuan & Mode Eskalasi',
    sectionBTitle: 'B. Kertas Kerja Proyeksi Biaya Operasional per Tahun',
    itemNoun: 'Biaya Operasional',
    unitPriceHeader: 'Biaya Satuan (Rp)',
    totalLabel: 'TOTAL BIAYA OPERASIONAL PER TAHUN',
    items: state.opex,
    duration,
    baseYear,
    revenueTotalRow: {
      sheetName: SHEET_REVENUE,
      row: revMeta.totalRow,
      startCol: revMeta.yearStartCol,
    },
    revenueSharing: {
      enabled: Boolean(state.general.enableRevenueSharing),
      ratePct: state.general.revenueSharingRate ?? 0,
      yearlyAmounts: result.cashFlows.slice(1).map((cf) => cf.revenueSharing),
    },
  });

  // 4. Build Cash Flow Sheet (Sheet 5) referencing Sheets 2, 3, 4
  const cfMeta = buildCashFlowSheet({
    state,
    result,
    revMeta,
    opexMeta,
    invMeta,
  });

  // 5. Build Executive Summary Sheet (Sheet 1) referencing Sheet 5
  const summarySheet = buildSummarySheet({
    state,
    result,
    cfMeta,
  });

  // 6. Build Scenario, Sensitivity Matrix & Notes Sheet (Sheet 6)
  const scenarioSheet = buildScenarioAndSensitivitySheet(state);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, summarySheet, SHEET_SUMMARY);
  XLSX.utils.book_append_sheet(workbook, revMeta.ws, SHEET_REVENUE);
  XLSX.utils.book_append_sheet(workbook, invMeta.ws, SHEET_INVESTMENT);
  XLSX.utils.book_append_sheet(workbook, opexMeta.ws, SHEET_OPEX);
  XLSX.utils.book_append_sheet(workbook, cfMeta.ws, SHEET_CASHFLOW);
  XLSX.utils.book_append_sheet(workbook, scenarioSheet, SHEET_SCENARIO);

  return workbook;
}
