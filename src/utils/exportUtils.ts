import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { FeasibilityResult, OperatingLineItem, ProjectState } from '../types/feasibility';
import { calculateScenarioComparison, computeItemDepreciation } from './feasibilityEngine';
import { formatIndex, formatPercent, formatRupiah } from './formatters';

function buildTableRows(state: ProjectState, result: FeasibilityResult): Record<string, string | number>[] {
  const revenueNames = state.revenues.map((r) => r.name || 'Pendapatan');
  const opexNames = state.opex.map((o) => o.name || 'Biaya Operasional');

  return result.cashFlows.map((cf) => {
    const row: Record<string, string | number> = {
      'Tahun Ke': cf.yearIndex,
      'Tahun Kalender': cf.calendarYear,
    };

    cf.revenuesBySource.forEach((rev, idx) => {
      row[`Pendapatan - ${revenueNames[idx] ?? rev.name}`] = Math.round(rev.amount);
    });
    row['Total Pendapatan'] = Math.round(cf.totalRevenue);

    cf.opexByItem.forEach((cost, idx) => {
      row[`Biaya - ${opexNames[idx] ?? cost.name}`] = Math.round(cost.amount);
    });
    if (state.general.enableRevenueSharing) {
      row[`Biaya - Revenue Sharing (${formatPercent(state.general.revenueSharingRate ?? 0, 1)})`] =
        Math.round(cf.revenueSharing);
    }
    row['Total Biaya Operasional'] = Math.round(cf.totalOpex);
    row['EBITDA'] = Math.round(cf.ebitda);
    row['Penyusutan'] = Math.round(cf.depreciation);
    row['Laba Kena Pajak'] = Math.round(cf.taxableIncome);
    row['Pajak'] = Math.round(cf.tax);
    row['Laba Bersih'] = Math.round(cf.netIncome);
    row['Investasi'] = Math.round(cf.investmentOutflow);
    row['Nilai Sisa & Pengembalian Modal Kerja'] = Math.round(
      cf.salvageInflow + cf.workingCapitalReturnInflow,
    );
    row['Arus Kas Bersih'] = Math.round(cf.netCashFlow);
    row['Arus Kas Kumulatif'] = Math.round(cf.cumulativeCashFlow);
    row['Faktor Diskonto'] = Number(cf.discountFactor.toFixed(4));
    row['PV Arus Kas'] = Math.round(cf.pvCashFlow);
    row['PV Kumulatif'] = Math.round(cf.cumulativePv);

    return row;
  });
}

function sanitizeFileSlug(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'studi-kelayakan';
}

export function exportToCsv(state: ProjectState, result: FeasibilityResult): void {
  const rows = buildTableRows(state, result);
  if (rows.length === 0) return;

  const headers = Object.keys(rows[0]);
  const escapeCsv = (val: string | number): string => {
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const summaryLines = [
    ['Laporan Studi Kelayakan Bisnis', state.general.projectName],
    ['Status Kelayakan', result.overallFeasible ? 'LAYAK' : 'TIDAK LAYAK'],
    ['NPV', formatRupiah(result.npv)],
    ['IRR', result.irr.value !== null ? formatPercent(result.irr.value) : 'Tidak ditemukan'],
    ['Discount Rate / WACC', formatPercent(state.general.discountRate)],
    ['Profitability Index (PI)', formatIndex(result.pi)],
    ['Payback Period (Sederhana)', result.simplePayback.formatted],
    ['Payback Period (Terdiskonto)', result.discountedPayback.formatted],
    [],
  ];

  const csvContent = [
    ...summaryLines.map((line) => line.map(escapeCsv).join(',')),
    headers.map(escapeCsv).join(','),
    ...rows.map((row) => headers.map((h) => escapeCsv(row[h])).join(',')),
  ].join('\n');

  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${sanitizeFileSlug(state.general.projectName)}-arus-kas.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportToExcel(state: ProjectState, result: FeasibilityResult): void {
  const workbook = XLSX.utils.book_new();

  // Sheet 1: Ringkasan Kelayakan
  const summaryData = [
    ['Parameter / Indikator', 'Nilai', 'Keterangan / Status'],
    ['Nama Proyek', state.general.projectName, ''],
    ['Periode Analisis', `${state.general.duration} tahun`, `Tahun ${state.general.baseYear} - ${state.general.baseYear + state.general.duration}`],
    ['Discount Rate / WACC', `${state.general.discountRate}%`, ''],
    ['Tarif Pajak Penghasilan', `${state.general.taxRate}%`, state.general.enableLossCarryForward ? 'Dengan kompensasi kerugian' : 'Tanpa kompensasi kerugian'],
    ['Revenue Sharing (% Pendapatan Kotor)', state.general.enableRevenueSharing ? `${state.general.revenueSharingRate ?? 0}%` : 'Tidak aktif', state.general.enableRevenueSharing ? `Total ${formatRupiah(result.totalRevenueSharingNominal)}` : ''],
    ['Modal Kerja Awal', Math.round(state.general.initialWorkingCapital), state.general.returnWorkingCapital ? 'Dikembalikan di akhir proyek' : 'Tidak dikembalikan'],
    ['', '', ''],
    ['Net Present Value (NPV)', Math.round(result.npv), result.isNpvFeasible ? 'LAYAK (NPV > 0)' : 'TIDAK LAYAK (NPV <= 0)'],
    ['Internal Rate of Return (IRR)', result.irr.value !== null ? `${result.irr.value.toFixed(2)}%` : result.irr.message, result.isIrrFeasible ? 'LAYAK (IRR > WACC)' : 'TIDAK LAYAK'],
    ['Profitability Index (PI)', result.pi !== null ? Number(result.pi.toFixed(2)) : 'N/A', result.isPiFeasible ? 'LAYAK (PI > 1)' : 'TIDAK LAYAK'],
    ['Payback Period (Sederhana)', result.simplePayback.formatted, result.isPaybackFeasible ? 'Tercapai' : 'Melebihi periode'],
    ['Payback Period (Terdiskonto)', result.discountedPayback.formatted, result.discountedPayback.achieved ? 'Tercapai' : 'Melebihi periode'],
    ['Kesimpulan Otomatis', result.conclusion, result.overallFeasible ? 'LAYAK' : 'TIDAK LAYAK'],
  ];

  const summarySheet = XLSX.utils.aoa_to_sheet(summaryData);
  summarySheet['!cols'] = [{ wch: 30 }, { wch: 28 }, { wch: 52 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Ringkasan Kelayakan');

  // Sheet 2: Proyeksi Arus Kas
  const rows = buildTableRows(state, result);
  const cashFlowSheet = XLSX.utils.json_to_sheet(rows);
  cashFlowSheet['!cols'] = Object.keys(rows[0] || {}).map(() => ({ wch: 22 }));
  XLSX.utils.book_append_sheet(workbook, cashFlowSheet, 'Proyeksi Arus Kas');

  // Sheet 3: Asumsi & Profil Risiko (jika ada)
  const notes = state.notes;
  if (
    notes &&
    (notes.businessAssumptions.trim() || notes.targetMarket.trim() || notes.risks.length > 0)
  ) {
    const notesRows: (string | number)[][] = [
      ['Catatan Asumsi Bisnis', notes.businessAssumptions || '-'],
      ['Target Pasar & Strategi', notes.targetMarket || '-'],
      ['', ''],
      ['Risiko', 'Tingkat Dampak', 'Rencana Mitigasi'],
      ...notes.risks.map((r) => [r.risk || '-', r.level, r.mitigation || '-']),
    ];
    const notesSheet = XLSX.utils.aoa_to_sheet(notesRows);
    notesSheet['!cols'] = [{ wch: 36 }, { wch: 22 }, { wch: 52 }];
    XLSX.utils.book_append_sheet(workbook, notesSheet, 'Asumsi & Risiko');
  }

  XLSX.writeFile(workbook, `${sanitizeFileSlug(state.general.projectName)}-feasibility-study.xlsx`);
}

function getLastAutoTableFinalY(doc: jsPDF, fallback: number): number {
  const internal = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
  return typeof internal.lastAutoTable?.finalY === 'number'
    ? internal.lastAutoTable.finalY
    : fallback;
}

function formatPdfRupiah(value: number, options?: { compact?: boolean }): string {
  return formatRupiah(value, options).replace(/ /g, '\u00A0');
}

interface AxisScale {
  min: number;
  max: number;
  step: number;
  ticks: number[];
}

function computeNiceAxisScale(rawMin: number, rawMax: number, targetSegments = 4): AxisScale {
  let minVal = Math.min(0, rawMin);
  let maxVal = Math.max(0, rawMax);

  if (maxVal - minVal < 1) {
    maxVal = minVal === 0 ? 100 : Math.abs(minVal);
    minVal = Math.min(0, minVal);
  }

  const span = maxVal - minVal;
  const roughStep = span / targetSegments;
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const fraction = roughStep / magnitude;

  let niceFraction = 10;
  if (fraction <= 1) niceFraction = 1;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 2.5) niceFraction = 2.5;
  else if (fraction <= 5) niceFraction = 5;

  const step = niceFraction * magnitude;
  const niceMin = Math.floor(minVal / step) * step;
  const niceMax = Math.ceil(maxVal / step) * step;

  const ticks: number[] = [];
  for (let v = niceMin; v <= niceMax + step * 0.001; v += step) {
    ticks.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  }
  if (!ticks.some((t) => t === 0) && niceMin < 0 && niceMax > 0) {
    ticks.push(0);
    ticks.sort((a, b) => a - b);
  }

  return { min: niceMin, max: niceMax, step, ticks };
}

function drawChartCardFrame(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  subtitle: string,
): void {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(title, x + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle, x + 4, y + 10.2);
}

function drawLegendItems(
  doc: jsPDF,
  rightX: number,
  y: number,
  items: { label: string; color: [number, number, number]; dashed?: boolean }[],
): void {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  let cursorX = rightX;

  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    const labelW = doc.getTextWidth(item.label);
    cursorX -= labelW;
    doc.setTextColor(51, 65, 85);
    doc.text(item.label, cursorX, y);

    cursorX -= 4.2;
    if (item.dashed) {
      doc.setDrawColor(...item.color);
      doc.setLineWidth(0.6);
      doc.line(cursorX, y - 1.1, cursorX + 3.2, y - 1.1);
    } else {
      doc.setFillColor(...item.color);
      doc.roundedRect(cursorX, y - 2.2, 2.8, 2.3, 0.5, 0.5, 'F');
    }
    cursorX -= 4;
  }
}

function drawRevenueVsCostChart(
  doc: jsPDF,
  result: FeasibilityResult,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const operationalFlows = result.cashFlows.filter((cf) => cf.yearIndex >= 1);
  drawChartCardFrame(
    doc,
    x,
    y,
    w,
    h,
    'Pendapatan vs Biaya Operasional per Tahun',
    `Perbandingan pendapatan, biaya operasional, dan laba bersih (Tahun 1-${Math.max(1, operationalFlows.length)})`,
  );

  drawLegendItems(doc, x + w - 4, y + 15.5, [
    { label: 'Pendapatan', color: [16, 185, 129] },
    { label: 'Biaya Ops', color: [245, 158, 11] },
    { label: 'Laba Bersih', color: [0, 122, 255] },
  ]);

  if (operationalFlows.length === 0) return;

  const allVals = operationalFlows.flatMap((cf) => [cf.totalRevenue, cf.totalOpex, cf.netIncome]);
  const scale = computeNiceAxisScale(Math.min(...allVals), Math.max(...allVals), 4);
  const valRange = scale.max - scale.min || 1;

  const plotX = x + 23;
  const plotY = y + 19;
  const plotW = w - 27;
  const plotH = h - 27;

  const valueToY = (val: number): number =>
    plotY + plotH - ((val - scale.min) / valRange) * plotH;

  // Grid & Y-axis ticks
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  for (const tick of scale.ticks) {
    const ty = valueToY(tick);
    if (tick === 0) {
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.35);
    } else {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
    }
    doc.line(plotX, ty, plotX + plotW, ty);
    doc.setTextColor(100, 116, 139);
    doc.text(formatPdfRupiah(tick, { compact: true }), plotX - 1.8, ty + 1, { align: 'right' });
  }

  const zeroY = valueToY(0);
  const groupW = plotW / operationalFlows.length;
  const barGap = Math.min(1.1, groupW * 0.06);
  const barW = Math.min(6.5, Math.max(1.2, (groupW * 0.74 - barGap * 2) / 3));
  const clusterW = barW * 3 + barGap * 2;
  const labelStride = Math.max(1, Math.ceil(operationalFlows.length / 10));

  operationalFlows.forEach((cf, idx) => {
    const groupCenterX = plotX + (idx + 0.5) * groupW;
    const startX = groupCenterX - clusterW / 2;

    const series: { val: number; color: [number, number, number] }[] = [
      { val: cf.totalRevenue, color: [16, 185, 129] },
      { val: cf.totalOpex, color: [245, 158, 11] },
      { val: cf.netIncome, color: [0, 122, 255] },
    ];

    series.forEach((s, sIdx) => {
      const bx = startX + sIdx * (barW + barGap);
      const valY = valueToY(s.val);
      const rectTop = Math.min(valY, zeroY);
      const rectH = Math.max(0.4, Math.abs(zeroY - valY));
      doc.setFillColor(...s.color);
      doc.rect(bx, rectTop, barW, rectH, 'F');
    });

    if (idx % labelStride === 0 || idx === operationalFlows.length - 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`Thn ${cf.yearIndex}`, groupCenterX, plotY + plotH + 4, { align: 'center' });
    }
  });
}

function drawCumulativeCashFlowChart(
  doc: jsPDF,
  result: FeasibilityResult,
  duration: number,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  drawChartCardFrame(
    doc,
    x,
    y,
    w,
    h,
    'Arus Kas Kumulatif & Titik Payback',
    `Pemulihan modal nominal & Present Value (Tahun 0-${duration})`,
  );

  drawLegendItems(doc, x + w - 4, y + 15.5, [
    { label: 'Arus Kas Kumulatif', color: [16, 185, 129] },
    { label: 'PV Kumulatif', color: [139, 92, 246], dashed: true },
  ]);

  const flows = result.cashFlows;
  if (flows.length === 0) return;

  const allVals = flows.flatMap((cf) => [cf.cumulativeCashFlow, cf.cumulativePv]);
  const scale = computeNiceAxisScale(Math.min(...allVals), Math.max(...allVals), 4);
  const valRange = scale.max - scale.min || 1;

  const plotX = x + 23;
  const plotY = y + 19;
  const plotW = w - 28;
  const plotH = h - 27;

  const valueToY = (val: number): number =>
    plotY + plotH - ((val - scale.min) / valRange) * plotH;
  const indexToX = (yearIdx: number): number =>
    plotX + (duration > 0 ? (yearIdx / duration) * plotW : 0);

  // Horizontal grid & Y ticks
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  for (const tick of scale.ticks) {
    const ty = valueToY(tick);
    if (tick === 0) {
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.35);
    } else {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
    }
    doc.line(plotX, ty, plotX + plotW, ty);
    doc.setTextColor(100, 116, 139);
    doc.text(formatPdfRupiah(tick, { compact: true }), plotX - 1.8, ty + 1, { align: 'right' });
  }

  // Payback vertical dashed line & badge
  if (result.simplePayback.achieved && result.simplePayback.totalYears !== null) {
    const pbYears = Math.min(duration, Math.max(0, result.simplePayback.totalYears));
    const pbX = indexToX(pbYears);
    doc.setDrawColor(5, 150, 105);
    doc.setLineWidth(0.35);
    doc.setLineDashPattern([1.2, 1.2], 0);
    doc.line(pbX, plotY, pbX, plotY + plotH);
    doc.setLineDashPattern([], 0);

    const badgeText = `Payback: ${result.simplePayback.formatted}`;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    const badgeW = doc.getTextWidth(badgeText) + 4;
    const badgeX = Math.min(plotX + plotW - badgeW, Math.max(plotX, pbX - badgeW / 2));
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(16, 185, 129);
    doc.setLineWidth(0.25);
    doc.roundedRect(badgeX, plotY + 1, badgeW, 4.8, 1, 1, 'FD');
    doc.setTextColor(6, 95, 70);
    doc.text(badgeText, badgeX + badgeW / 2, plotY + 4.3, { align: 'center' });
  }

  // PV Cumulative dashed purple line
  doc.setDrawColor(139, 92, 246);
  doc.setLineWidth(0.55);
  doc.setLineDashPattern([1.6, 1.1], 0);
  for (let i = 0; i < flows.length - 1; i++) {
    doc.line(
      indexToX(flows[i].yearIndex),
      valueToY(flows[i].cumulativePv),
      indexToX(flows[i + 1].yearIndex),
      valueToY(flows[i + 1].cumulativePv),
    );
  }
  doc.setLineDashPattern([], 0);

  // Cumulative Cash Flow solid emerald line
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.75);
  for (let i = 0; i < flows.length - 1; i++) {
    doc.line(
      indexToX(flows[i].yearIndex),
      valueToY(flows[i].cumulativeCashFlow),
      indexToX(flows[i + 1].yearIndex),
      valueToY(flows[i + 1].cumulativeCashFlow),
    );
  }

  // Data points & X ticks
  const labelStride = Math.max(1, Math.ceil(flows.length / 9));
  flows.forEach((cf, idx) => {
    const px = indexToX(cf.yearIndex);
    const pyNom = valueToY(cf.cumulativeCashFlow);
    const pyPv = valueToY(cf.cumulativePv);

    doc.setFillColor(139, 92, 246);
    doc.circle(px, pyPv, 0.85, 'F');

    doc.setFillColor(16, 185, 129);
    doc.circle(px, pyNom, 1.05, 'F');

    if (idx % labelStride === 0 || idx === flows.length - 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`Thn ${cf.yearIndex}`, px, plotY + plotH + 4, { align: 'center' });
    }
  });
}

function drawScenarioNpvChart(
  doc: jsPDF,
  scenarios: ReturnType<typeof calculateScenarioComparison>,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  drawChartCardFrame(
    doc,
    x,
    y,
    w,
    h,
    'Perbandingan NPV Antar Skenario',
    'Net Present Value pada skenario Pesimis, Moderat (Dasar), dan Optimis',
  );

  const npvs = scenarios.map((s) => s.result.npv);
  const scale = computeNiceAxisScale(Math.min(...npvs), Math.max(...npvs), 4);
  const valRange = scale.max - scale.min || 1;

  const plotX = x + 23;
  const plotY = y + 20;
  const plotW = w - 28;
  const plotH = h - 30;

  const valueToY = (val: number): number =>
    plotY + plotH - ((val - scale.min) / valRange) * plotH;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  for (const tick of scale.ticks) {
    const ty = valueToY(tick);
    if (tick === 0) {
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.35);
    } else {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
    }
    doc.line(plotX, ty, plotX + plotW, ty);
    doc.setTextColor(100, 116, 139);
    doc.text(formatPdfRupiah(tick, { compact: true }), plotX - 1.8, ty + 1, { align: 'right' });
  }

  const zeroY = valueToY(0);
  const barColors: Record<string, [number, number, number]> = {
    pessimistic: [239, 68, 68],
    moderate: [0, 122, 255],
    optimistic: [16, 185, 129],
  };

  const slotW = plotW / Math.max(1, scenarios.length);
  const barW = Math.min(22, slotW * 0.48);

  scenarios.forEach(({ config, result: sRes }, idx) => {
    const centerX = plotX + (idx + 0.5) * slotW;
    const bx = centerX - barW / 2;
    const valY = valueToY(sRes.npv);
    const rectTop = Math.min(valY, zeroY);
    const rectH = Math.max(0.8, Math.abs(zeroY - valY));

    doc.setFillColor(...(barColors[config.key] ?? [0, 122, 255]));
    doc.roundedRect(bx, rectTop, barW, rectH, 1.2, 1.2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    const valLabel = formatPdfRupiah(sRes.npv, { compact: true });
    const labelY = sRes.npv >= 0 ? rectTop - 1.6 : rectTop + rectH + 3.2;
    doc.text(valLabel, centerX, labelY, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(51, 65, 85);
    doc.text(config.label, centerX, plotY + plotH + 7, { align: 'center' });
  });
}

function drawFinancialSummaryCard(
  doc: jsPDF,
  state: ProjectState,
  result: FeasibilityResult,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  drawChartCardFrame(
    doc,
    x,
    y,
    w,
    h,
    'Ringkasan Struktur Keuangan',
    `Akumulasi nilai nominal selama ${state.general.duration} tahun proyeksi`,
  );

  const totalTax = result.cashFlows.reduce((sum, cf) => sum + cf.tax, 0);
  const items: { label: string; value: number; color: [number, number, number] }[] = [
    { label: 'Total Investasi & Modal Kerja', value: result.totalInvestmentNominal, color: [245, 158, 11] },
    { label: 'Total Pendapatan', value: result.totalRevenueNominal, color: [16, 185, 129] },
    { label: 'Total Biaya Operasional', value: result.totalOpexNominal, color: [99, 102, 241] },
    { label: `Total Pajak (${state.general.taxRate}%)`, value: totalTax, color: [100, 116, 139] },
    {
      label: 'Total Laba Bersih Kumulatif',
      value: result.totalNetProfitNominal,
      color: result.totalNetProfitNominal >= 0 ? [5, 150, 105] : [225, 29, 72],
    },
  ];

  const maxAbs = Math.max(1, ...items.map((item) => Math.abs(item.value)));
  let rowY = y + 17;
  const rowStep = (h - 21) / items.length;

  items.forEach((item) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(51, 65, 85);
    doc.text(item.label, x + 4.5, rowY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(formatPdfRupiah(item.value), x + w - 4.5, rowY, { align: 'right' });

    const trackY = rowY + 1.6;
    const trackW = w - 9;
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(x + 4.5, trackY, trackW, 2.2, 0.8, 0.8, 'F');

    const fillW = Math.max(2, (Math.abs(item.value) / maxAbs) * trackW);
    doc.setFillColor(...item.color);
    doc.roundedRect(x + 4.5, trackY, fillW, 2.2, 0.8, 0.8, 'F');

    rowY += rowStep;
  });
}

function formatEscalationSummary(item: OperatingLineItem): string {
  if (item.hasManualPerYearEdits && !item.applyEscalationToManual) {
    return 'Input manual/thn';
  }
  if (item.escalationMode === 'none') {
    return 'Tanpa eskalasi';
  }
  if (item.escalationMode === 'fixed') {
    return `Tetap ${formatPercent(item.fixedEscalationRate, 1)}/thn`;
  }
  return 'Kustom per tahun';
}

function addSectionHeader(doc: jsPDF, title: string, marginX: number, contentWidth: number, y = 14): number {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(title, marginX, y);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.35);
  doc.line(marginX, y + 2.5, marginX + contentWidth, y + 2.5);
  return y + 7;
}

export function buildPdfDocument(state: ProjectState, result: FeasibilityResult): jsPDF {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2; // 273mm on A4 landscape
  const headerRgb: [number, number, number] = result.overallFeasible
    ? [5, 150, 105]
    : [225, 29, 72];

  // ==========================================
  // HALAMAN 1: RINGKASAN EKSEKUTIF & SKENARIO
  // ==========================================
  doc.setFillColor(...headerRgb);
  doc.roundedRect(marginX, 11, contentWidth, 21, 3, 3, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('LAPORAN RINGKAS STUDI KELAYAKAN BISNIS', marginX + 5, 16.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  const title = state.general.projectName.trim() || 'Proyek Tanpa Nama';
  doc.text(title, marginX + 5, 23);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const metaLine = `Periode ${state.general.baseYear}-${state.general.baseYear + state.general.duration} (${state.general.duration} tahun) | WACC ${formatPercent(state.general.discountRate, 1)} | Pajak ${formatPercent(state.general.taxRate, 1)}`;
  doc.text(metaLine, marginX + 5, 28.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(
    `STATUS: ${result.overallFeasible ? 'PROYEK LAYAK' : 'TIDAK LAYAK'}`,
    pageWidth - marginX - 5,
    23,
    { align: 'right' },
  );

  // KPI Summary Table (4 equal wide columns -> 68.25mm each, zero wrap)
  const kpiColW = contentWidth / 4;
  autoTable(doc, {
    startY: 35.5,
    margin: { left: marginX, right: marginX },
    head: [['Net Present Value (NPV)', 'Internal Rate of Return (IRR)', 'Payback Period', 'Profitability Index (PI)']],
    body: [
      [
        `${formatPdfRupiah(result.npv)}\n(${result.isNpvFeasible ? 'LAYAK' : 'TIDAK LAYAK'})`,
        `${result.irr.value !== null ? formatPercent(result.irr.value) : 'Tidak ditemukan'}\n(WACC ${formatPercent(state.general.discountRate, 1)} - ${result.isIrrFeasible ? 'LAYAK' : 'TIDAK LAYAK'})`,
        `${result.simplePayback.formatted}\n(Terdiskonto: ${result.discountedPayback.formatted})`,
        `${formatIndex(result.pi)}\n(${result.isPiFeasible ? 'LAYAK' : 'TIDAK LAYAK'})`,
      ],
    ],
    theme: 'grid',
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [51, 65, 85],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    bodyStyles: {
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 9.2,
      cellPadding: 3,
    },
    columnStyles: {
      0: { cellWidth: kpiColW },
      1: { cellWidth: kpiColW },
      2: { cellWidth: kpiColW },
      3: { cellWidth: kpiColW },
    },
  });

  // Conclusion Box
  let cursorY = getLastAutoTableFinalY(doc, 57) + 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Kesimpulan Analisis Otomatis', marginX, cursorY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.setTextColor(51, 65, 85);
  const conclusionLines = doc.splitTextToSize(result.conclusion, contentWidth - 6) as string[];
  const boxHeight = conclusionLines.length * 4.1 + 4.8;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, cursorY + 2, contentWidth, boxHeight, 2, 2, 'FD');
  doc.text(conclusionLines, marginX + 3, cursorY + 6.2);

  cursorY += boxHeight + 6.5;

  // Scenario Comparison Table (explicit column widths summing to 273mm so NPV never wraps)
  const scenarios = calculateScenarioComparison(state);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Perbandingan Skenario (Pesimis, Moderat, Optimis)', marginX, cursorY);

  autoTable(doc, {
    startY: cursorY + 2.5,
    margin: { left: marginX, right: marginX },
    head: [['Skenario', 'Asumsi (Pend/Biaya)', 'NPV', 'IRR', 'Payback Sederhana', 'Payback Terdiskonto', 'PI', 'Status']],
    body: scenarios.map(({ config, result: sRes }) => [
      config.label,
      `${config.revenueDeltaPct >= 0 ? `+${config.revenueDeltaPct}%` : `${config.revenueDeltaPct}%`} / ${config.opexDeltaPct >= 0 ? `+${config.opexDeltaPct}%` : `${config.opexDeltaPct}%`}`,
      formatPdfRupiah(sRes.npv),
      sRes.irr.value !== null ? formatPercent(sRes.irr.value) : '-',
      sRes.simplePayback.formatted,
      sRes.discountedPayback.formatted,
      formatIndex(sRes.pi),
      sRes.overallFeasible ? 'LAYAK' : 'TIDAK LAYAK',
    ]),
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontSize: 8, cellPadding: 2.2 },
    bodyStyles: { fontSize: 8, textColor: [15, 23, 42], cellPadding: 2.2 },
    columnStyles: {
      0: { cellWidth: 27, halign: 'left', fontStyle: 'bold' },
      1: { cellWidth: 36, halign: 'right' },
      2: { cellWidth: 49, halign: 'right', fontStyle: 'bold' },
      3: { cellWidth: 22, halign: 'right' },
      4: { cellWidth: 43, halign: 'right' },
      5: { cellWidth: 43, halign: 'right' },
      6: { cellWidth: 20, halign: 'right' },
      7: { cellWidth: 33, halign: 'center', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section === 'head') {
        if (data.column.index >= 1 && data.column.index <= 6) {
          data.cell.styles.halign = 'right';
        } else if (data.column.index === 7) {
          data.cell.styles.halign = 'center';
        }
      }
      if (data.section === 'body' && data.column.index === 7) {
        const text = String(data.cell.raw ?? '');
        data.cell.styles.textColor = text === 'LAYAK' ? [21, 128, 61] : [185, 28, 28];
      }
    },
  });

  cursorY = getLastAutoTableFinalY(doc, cursorY + 25) + 6;

  // Notes & Risks (if populated)
  const notes = state.notes;
  if (
    notes &&
    (notes.businessAssumptions.trim() || notes.targetMarket.trim() || notes.risks.length > 0)
  ) {
    if (cursorY > 170) {
      doc.addPage();
      cursorY = 14;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Catatan Asumsi Bisnis & Profil Risiko', marginX, cursorY);

    const noteRows: string[][] = [];
    if (notes.businessAssumptions.trim()) {
      noteRows.push(['Asumsi Utama Bisnis', notes.businessAssumptions.trim()]);
    }
    if (notes.targetMarket.trim()) {
      noteRows.push(['Target Pasar & Strategi', notes.targetMarket.trim()]);
    }

    if (noteRows.length > 0) {
      autoTable(doc, {
        startY: cursorY + 2.5,
        margin: { left: marginX, right: marginX },
        body: noteRows,
        theme: 'grid',
        columnStyles: {
          0: { cellWidth: 48, fontStyle: 'bold', fillColor: [248, 250, 252] },
          1: { cellWidth: contentWidth - 48 },
        },
        bodyStyles: { fontSize: 7.8, textColor: [30, 41, 59], cellPadding: 2.2 },
      });
      cursorY = getLastAutoTableFinalY(doc, cursorY + 18) + 4;
    }

    if (notes.risks.length > 0) {
      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX },
        head: [['Risiko Bisnis', 'Tingkat Dampak', 'Rencana Mitigasi']],
        body: notes.risks.map((r) => [r.risk || '-', r.level, r.mitigation || '-']),
        theme: 'striped',
        headStyles: { fillColor: [88, 86, 214], textColor: [255, 255, 255], fontSize: 8 },
        bodyStyles: { fontSize: 7.8, textColor: [15, 23, 42], cellPadding: 2 },
        columnStyles: {
          0: { cellWidth: 78 },
          1: { cellWidth: 32, halign: 'center', fontStyle: 'bold' },
          2: { cellWidth: contentWidth - 110 },
        },
      });
    }
  }

  // ==========================================
  // HALAMAN 2: VISUALISASI GRAFIK KEUANGAN
  // ==========================================
  doc.addPage();
  addSectionHeader(doc, 'Visualisasi Grafik Keuangan & Kelayakan', marginX, contentWidth, 14);

  const topChartW = (contentWidth - 6) / 2;
  drawRevenueVsCostChart(doc, result, marginX, 20, topChartW, 86);
  drawCumulativeCashFlowChart(
    doc,
    result,
    state.general.duration,
    marginX + topChartW + 6,
    20,
    topChartW,
    86,
  );

  const bottomLeftW = 148;
  const bottomRightW = contentWidth - bottomLeftW - 6;
  drawScenarioNpvChart(doc, scenarios, marginX, 112, bottomLeftW, 76);
  drawFinancialSummaryCard(doc, state, result, marginX + bottomLeftW + 6, 112, bottomRightW, 76);

  // ==========================================
  // HALAMAN 3: RINCIAN PENDAPATAN, INVESTASI & BIAYA OPERASIONAL
  // ==========================================
  doc.addPage();
  let detailY = addSectionHeader(
    doc,
    'Rincian Struktur Pendapatan, Investasi & Biaya Operasional',
    marginX,
    contentWidth,
    14,
  );

  const opFlows = result.cashFlows.filter((cf) => cf.yearIndex >= 1);
  const firstOpFlow = opFlows[0];
  const lastOpFlow = opFlows[opFlows.length - 1];
  const firstYrLabel = `Tahun 1 (${state.general.baseYear + 1})`;
  const lastYrLabel = `Tahun ${state.general.duration} (${state.general.baseYear + state.general.duration})`;

  // 3A. Rincian Sumber Pendapatan
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(5, 150, 105);
  doc.text(`1. Rincian Sumber Pendapatan (${state.revenues.length} sumber)`, marginX, detailY);

  const revTotalNominal = Math.max(0, result.totalRevenueNominal);
  const revDetailRows = state.revenues.map((item, idx) => {
    const y1 = firstOpFlow?.revenuesBySource[idx]?.amount ?? 0;
    const yN = lastOpFlow?.revenuesBySource[idx]?.amount ?? 0;
    const itemTotal = opFlows.reduce(
      (sum, cf) => sum + (cf.revenuesBySource[idx]?.amount ?? 0),
      0,
    );
    const sharePct = revTotalNominal > 0 ? (itemTotal / revTotalNominal) * 100 : 0;
    return [
      item.name.trim() || `Sumber Pendapatan #${idx + 1}`,
      formatEscalationSummary(item),
      formatPdfRupiah(y1),
      formatPdfRupiah(yN),
      formatPdfRupiah(itemTotal),
      formatPercent(sharePct, 1),
    ];
  });
  revDetailRows.push([
    'Total Pendapatan',
    '',
    formatPdfRupiah(firstOpFlow?.totalRevenue ?? 0),
    formatPdfRupiah(lastOpFlow?.totalRevenue ?? 0),
    formatPdfRupiah(result.totalRevenueNominal),
    revTotalNominal > 0 ? '100,0%' : '0,0%',
  ]);

  autoTable(doc, {
    startY: detailY + 2,
    margin: { left: marginX, right: marginX },
    head: [['Sumber Pendapatan', 'Pola Eskalasi', firstYrLabel, lastYrLabel, `Total (${state.general.duration} Thn)`, 'Porsi']],
    body: revDetailRows,
    theme: 'grid',
    headStyles: { fillColor: [5, 150, 105], textColor: [255, 255, 255], fontSize: 7.8, cellPadding: 2 },
    bodyStyles: { fontSize: 7.8, textColor: [15, 23, 42], cellPadding: 1.9 },
    columnStyles: {
      0: { cellWidth: 83, halign: 'left' },
      1: { cellWidth: 40, halign: 'left' },
      2: { cellWidth: 42, halign: 'right' },
      3: { cellWidth: 42, halign: 'right' },
      4: { cellWidth: 46, halign: 'right', fontStyle: 'bold' },
      5: { cellWidth: 20, halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section === 'head' && data.column.index >= 2) {
        data.cell.styles.halign = 'right';
      }
      if (data.section === 'body' && data.row.index === revDetailRows.length - 1) {
        data.cell.styles.fillColor = [236, 253, 245];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  detailY = getLastAutoTableFinalY(doc, detailY + 30) + 6;
  if (detailY > 155) {
    doc.addPage();
    detailY = 14;
  }

  // 3B. Rincian Biaya Investasi (CapEx) & Penyusutan
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(180, 83, 9);
  const invCountLabel = `${state.investments.length} item${state.general.initialWorkingCapital > 0 ? ' + Modal Kerja' : ''}`;
  doc.text(`2. Rincian Biaya Investasi (CapEx) & Modal Kerja (${invCountLabel})`, marginX, detailY);

  const invSchedules = state.investments.map((item) =>
    computeItemDepreciation(item, state.general.duration),
  );
  const invTotalWithWc = Math.max(0, result.totalInvestmentNominal);
  let totalDepAnnualRef = 0;
  let totalSalvage = 0;
  const invDetailRows = state.investments.map((item, idx) => {
    const sched = invSchedules[idx];
    const totalItemOutflow = sched.investmentOutflowByYear.reduce((s, v) => s + v, 0);
    const annualDep = item.isDepreciable
      ? Math.max(0, totalItemOutflow - sched.totalSalvageAtEnd) / Math.max(1, item.usefulLife)
      : 0;
    totalDepAnnualRef += annualDep;
    totalSalvage += sched.totalSalvageAtEnd;

    const lifeDesc = item.isDepreciable ? `Susut ${item.usefulLife} thn` : 'Non-susut';
    let schemeDesc = `Sekaligus (Thn 0) · ${lifeDesc}`;
    if (item.timingMode !== 'upfront') {
      const nonZeroStages = sched.investmentOutflowByYear
        .map((amt, yIdx) => ({ yIdx, amt }))
        .filter((entry) => entry.amt > 0);
      if (nonZeroStages.length > 0 && nonZeroStages.length <= 4) {
        const stageLines = nonZeroStages.map(
          (entry) => `Thn ${entry.yIdx}: ${formatPdfRupiah(entry.amt)}`,
        );
        schemeDesc = `Bertahap · ${lifeDesc}\n${stageLines.join('\n')}`;
      } else {
        schemeDesc = `Bertahap (${nonZeroStages.length} tahap) · ${lifeDesc}`;
      }
    }
    const sharePct = invTotalWithWc > 0 ? (totalItemOutflow / invTotalWithWc) * 100 : 0;

    return [
      item.name.trim() || `Item Investasi #${idx + 1}`,
      schemeDesc,
      formatPdfRupiah(totalItemOutflow),
      item.isDepreciable ? formatPdfRupiah(annualDep) : 'Rp\u00A00',
      formatPdfRupiah(sched.totalSalvageAtEnd),
      formatPercent(sharePct, 1),
    ];
  });

  if (state.general.initialWorkingCapital > 0) {
    const wcShare =
      invTotalWithWc > 0 ? (state.general.initialWorkingCapital / invTotalWithWc) * 100 : 0;
    invDetailRows.push([
      'Modal Kerja Awal',
      state.general.returnWorkingCapital ? 'Thn 0 · Kembali akhir proyek' : 'Thn 0 · Tidak dikembalikan',
      formatPdfRupiah(state.general.initialWorkingCapital),
      'Rp\u00A00',
      state.general.returnWorkingCapital
        ? formatPdfRupiah(state.general.initialWorkingCapital)
        : 'Rp\u00A00',
      formatPercent(wcShare, 1),
    ]);
  }

  invDetailRows.push([
    'Total Investasi & Modal Kerja',
    '',
    formatPdfRupiah(result.totalInvestmentNominal),
    formatPdfRupiah(totalDepAnnualRef),
    formatPdfRupiah(
      totalSalvage + (state.general.returnWorkingCapital ? state.general.initialWorkingCapital : 0),
    ),
    invTotalWithWc > 0 ? '100,0%' : '0,0%',
  ]);

  autoTable(doc, {
    startY: detailY + 2,
    margin: { left: marginX, right: marginX },
    head: [['Item Investasi', 'Skema, Umur & Jadwal', 'Total Investasi', 'Penyusutan / Thn', 'Nilai Sisa / Kembali', 'Porsi']],
    body: invDetailRows,
    theme: 'grid',
    headStyles: { fillColor: [217, 119, 6], textColor: [255, 255, 255], fontSize: 7.8, cellPadding: 2 },
    bodyStyles: { fontSize: 7.8, textColor: [15, 23, 42], cellPadding: 1.9 },
    columnStyles: {
      0: { cellWidth: 74, halign: 'left' },
      1: { cellWidth: 53, halign: 'left' },
      2: { cellWidth: 44, halign: 'right', fontStyle: 'bold' },
      3: { cellWidth: 41, halign: 'right' },
      4: { cellWidth: 41, halign: 'right' },
      5: { cellWidth: 20, halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section === 'head' && data.column.index >= 2) {
        data.cell.styles.halign = 'right';
      }
      if (data.section === 'body' && data.row.index === invDetailRows.length - 1) {
        data.cell.styles.fillColor = [255, 247, 237];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  detailY = getLastAutoTableFinalY(doc, detailY + 32) + 6;
  if (detailY > 155) {
    doc.addPage();
    detailY = 14;
  }

  // 3C. Rincian Biaya Operasional (OpEx)
  const revSharingActive = Boolean(state.general.enableRevenueSharing);
  const revSharingRate = state.general.revenueSharingRate ?? 0;
  const opexCountDisplay = state.opex.length + (revSharingActive ? 1 : 0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(79, 70, 229);
  doc.text(`3. Rincian Biaya Operasional (${opexCountDisplay} item)`, marginX, detailY);

  const opexTotalNominal = Math.max(0, result.totalOpexNominal);
  const opexDetailRows = state.opex.map((item, idx) => {
    const y1 = firstOpFlow?.opexByItem[idx]?.amount ?? 0;
    const yN = lastOpFlow?.opexByItem[idx]?.amount ?? 0;
    const itemTotal = opFlows.reduce(
      (sum, cf) => sum + (cf.opexByItem[idx]?.amount ?? 0),
      0,
    );
    const sharePct = opexTotalNominal > 0 ? (itemTotal / opexTotalNominal) * 100 : 0;
    return [
      item.name.trim() || `Biaya Operasional #${idx + 1}`,
      formatEscalationSummary(item),
      formatPdfRupiah(y1),
      formatPdfRupiah(yN),
      formatPdfRupiah(itemTotal),
      formatPercent(sharePct, 1),
    ];
  });
  if (revSharingActive) {
    const y1Rs = firstOpFlow?.revenueSharing ?? 0;
    const yNRs = lastOpFlow?.revenueSharing ?? 0;
    const rsShare = opexTotalNominal > 0 ? (result.totalRevenueSharingNominal / opexTotalNominal) * 100 : 0;
    opexDetailRows.push([
      `Revenue Sharing (${formatPercent(revSharingRate, 1)} Pend. Kotor)`,
      'Persentase pend. kotor',
      formatPdfRupiah(y1Rs),
      formatPdfRupiah(yNRs),
      formatPdfRupiah(result.totalRevenueSharingNominal),
      formatPercent(rsShare, 1),
    ]);
  }
  opexDetailRows.push([
    'Total Biaya Operasional',
    '',
    formatPdfRupiah(firstOpFlow?.totalOpex ?? 0),
    formatPdfRupiah(lastOpFlow?.totalOpex ?? 0),
    formatPdfRupiah(result.totalOpexNominal),
    opexTotalNominal > 0 ? '100,0%' : '0,0%',
  ]);

  autoTable(doc, {
    startY: detailY + 2,
    margin: { left: marginX, right: marginX },
    head: [['Item Biaya Operasional', 'Pola Eskalasi', firstYrLabel, lastYrLabel, `Total (${state.general.duration} Thn)`, 'Porsi']],
    body: opexDetailRows,
    theme: 'grid',
    headStyles: { fillColor: [79, 70, 229], textColor: [255, 255, 255], fontSize: 7.8, cellPadding: 2 },
    bodyStyles: { fontSize: 7.8, textColor: [15, 23, 42], cellPadding: 1.9 },
    columnStyles: {
      0: { cellWidth: 83, halign: 'left' },
      1: { cellWidth: 40, halign: 'left' },
      2: { cellWidth: 42, halign: 'right' },
      3: { cellWidth: 42, halign: 'right' },
      4: { cellWidth: 46, halign: 'right', fontStyle: 'bold' },
      5: { cellWidth: 20, halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section === 'head' && data.column.index >= 2) {
        data.cell.styles.halign = 'right';
      }
      if (data.section === 'body' && data.row.index === opexDetailRows.length - 1) {
        data.cell.styles.fillColor = [238, 242, 255];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  // ==========================================
  // HALAMAN 4+: TABEL PROYEKSI ARUS KAS LENGKAP PER ITEM (TANPA POTONG ANGKA)
  // ==========================================
  const allRows: { label: string; values: string[]; highlight?: 'subtle' | 'strong'; isSubItem?: boolean }[] = [
    ...state.revenues.map((rev, idx) => ({
      label: `Pendapatan: ${rev.name.trim() || `Sumber #${idx + 1}`}`,
      values: result.cashFlows.map((cf) => formatPdfRupiah(cf.revenuesBySource[idx]?.amount ?? 0)),
      isSubItem: true,
    })),
    { label: 'Total Pendapatan', values: result.cashFlows.map((cf) => formatPdfRupiah(cf.totalRevenue)), highlight: 'subtle' },
    ...state.opex.map((cost, idx) => ({
      label: `Biaya: ${cost.name.trim() || `Item #${idx + 1}`}`,
      values: result.cashFlows.map((cf) => formatPdfRupiah(cf.opexByItem[idx]?.amount ?? 0)),
      isSubItem: true,
    })),
    ...(revSharingActive
      ? [
          {
            label: `Biaya: Revenue Sharing (${formatPercent(revSharingRate, 1)})`,
            values: result.cashFlows.map((cf) => formatPdfRupiah(cf.revenueSharing)),
            isSubItem: true,
          },
        ]
      : []),
    { label: 'Total Biaya Operasional', values: result.cashFlows.map((cf) => formatPdfRupiah(cf.totalOpex)), highlight: 'subtle' },
    { label: 'EBITDA', values: result.cashFlows.map((cf) => formatPdfRupiah(cf.ebitda)), highlight: 'subtle' },
    { label: 'Penyusutan (Garis Lurus)', values: result.cashFlows.map((cf) => formatPdfRupiah(cf.depreciation)) },
    { label: 'Laba Kena Pajak', values: result.cashFlows.map((cf) => formatPdfRupiah(cf.taxableIncome)) },
    { label: `Pajak (${state.general.taxRate}%)`, values: result.cashFlows.map((cf) => formatPdfRupiah(cf.tax)) },
    { label: 'Laba Bersih', values: result.cashFlows.map((cf) => formatPdfRupiah(cf.netIncome)), highlight: 'subtle' },
    ...state.investments.map((item, idx) => ({
      label: `Investasi: ${item.name.trim() || `Item #${idx + 1}`}`,
      values: result.cashFlows.map((_, yIdx) => {
        const amt = invSchedules[idx]?.investmentOutflowByYear[yIdx] ?? 0;
        return amt > 0 ? formatPdfRupiah(-amt) : 'Rp\u00A00';
      }),
      isSubItem: true,
    })),
    ...(state.general.initialWorkingCapital > 0
      ? [
          {
            label: 'Investasi: Modal Kerja Awal',
            values: result.cashFlows.map((cf) =>
              cf.yearIndex === 0
                ? formatPdfRupiah(-state.general.initialWorkingCapital)
                : 'Rp\u00A00',
            ),
            isSubItem: true,
          },
        ]
      : []),
    {
      label: 'Total Investasi & Modal Kerja',
      values: result.cashFlows.map((cf) =>
        cf.investmentOutflow > 0 ? formatPdfRupiah(-cf.investmentOutflow) : 'Rp\u00A00',
      ),
      highlight: 'subtle',
    },
    {
      label: 'Nilai Sisa & Pengembalian MK',
      values: result.cashFlows.map((cf) =>
        formatPdfRupiah(cf.salvageInflow + cf.workingCapitalReturnInflow),
      ),
    },
    { label: 'Arus Kas Bersih (NCF)', values: result.cashFlows.map((cf) => formatPdfRupiah(cf.netCashFlow)), highlight: 'strong' },
    { label: 'Arus Kas Kumulatif', values: result.cashFlows.map((cf) => formatPdfRupiah(cf.cumulativeCashFlow)) },
    { label: 'Faktor Diskonto', values: result.cashFlows.map((cf) => cf.discountFactor.toFixed(4)) },
    { label: 'PV Arus Kas', values: result.cashFlows.map((cf) => formatPdfRupiah(cf.pvCashFlow)) },
    { label: 'PV Kumulatif (NPV)', values: result.cashFlows.map((cf) => formatPdfRupiah(cf.cumulativePv)), highlight: 'strong' },
  ];

  // Measure widest string so no numeric cell ever wraps onto multiple lines
  const tableFontSize = 7.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(tableFontSize);

  const labelPad = 4.5;
  const maxLabelW = Math.max(
    48,
    ...allRows.map((r) => doc.getTextWidth(r.label) + labelPad),
  );
  const labelColWidth = Math.min(62, Math.ceil(maxLabelW));

  const cellPad = 4.2; // left+right cellPadding (1.8 * 2) + 0.6mm safety margin
  let maxValueW = doc.getTextWidth('Thn 30 (2055)') + cellPad;
  for (const row of allRows) {
    for (const val of row.values) {
      const w = doc.getTextWidth(val) + cellPad;
      if (w > maxValueW) maxValueW = w;
    }
  }
  const minDataColWidth = Math.max(30, Math.ceil(maxValueW));
  const availableForYears = contentWidth - labelColWidth;
  const yearsPerChunk = Math.max(1, Math.floor(availableForYears / minDataColWidth));

  const totalYearsCount = result.cashFlows.length;
  for (let startIdx = 0; startIdx < totalYearsCount; startIdx += yearsPerChunk) {
    const endIdx = Math.min(totalYearsCount, startIdx + yearsPerChunk);
    const chunkFlows = result.cashFlows.slice(startIdx, endIdx);

    doc.addPage();
    let tableY = 14;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);

    const chunkSuffix =
      totalYearsCount > yearsPerChunk
        ? ` (Tahun ${chunkFlows[0].yearIndex} - ${chunkFlows[chunkFlows.length - 1].yearIndex})`
        : '';
    doc.text(`Tabel Proyeksi Arus Kas per Tahun${chunkSuffix}`, marginX, tableY);
    tableY += 3;

    const cfHeaders = [
      'Komponen Proyeksi',
      ...chunkFlows.map((cf) => `Thn ${cf.yearIndex}\n(${cf.calendarYear})`),
    ];

    const cfBody = allRows.map((row) => [row.label, ...row.values.slice(startIdx, endIdx)]);

    const dataColWidth = availableForYears / chunkFlows.length;
    const colStyles: Record<
      number,
      { halign?: 'left' | 'right' | 'center'; fontStyle?: 'bold' | 'normal'; cellWidth?: number }
    > = {
      0: { halign: 'left', fontStyle: 'bold', cellWidth: labelColWidth },
    };
    for (let c = 1; c < cfHeaders.length; c++) {
      colStyles[c] = { halign: 'right', cellWidth: dataColWidth };
    }

    autoTable(doc, {
      startY: tableY,
      margin: { left: marginX, right: marginX },
      head: [cfHeaders],
      body: cfBody,
      theme: 'grid',
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontSize: tableFontSize,
        halign: 'right',
        cellPadding: 2.2,
      },
      bodyStyles: {
        fontSize: tableFontSize,
        textColor: [15, 23, 42],
        cellPadding: 1.7,
      },
      columnStyles: colStyles,
      didParseCell: (data) => {
        if (data.section === 'head' && data.column.index === 0) {
          data.cell.styles.halign = 'left';
        }
        if (data.section === 'body') {
          const rowMeta = allRows[data.row.index];
          if (rowMeta?.highlight === 'strong') {
            data.cell.styles.fillColor = [236, 253, 245];
            data.cell.styles.fontStyle = 'bold';
          } else if (rowMeta?.highlight === 'subtle') {
            data.cell.styles.fillColor = [248, 250, 252];
            data.cell.styles.fontStyle = 'bold';
          } else if (rowMeta?.isSubItem && data.column.index === 0) {
            data.cell.styles.fontStyle = 'normal';
            data.cell.styles.textColor = [51, 65, 85];
          }

          if (data.column.index > 0) {
            const rawText = String(data.cell.raw ?? '');
            if (rawText.startsWith('-')) {
              data.cell.styles.textColor = [185, 28, 28];
            } else if (rowMeta?.highlight === 'strong' && rawText !== 'Rp\u00A00') {
              data.cell.styles.textColor = [21, 128, 61];
            }
          }
        }
      },
    });
  }

  // Page footer numbering
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Feasibility Study Calculator | Halaman ${p} dari ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 6,
      { align: 'right' },
    );
  }

  return doc;
}

export function exportToPdf(state: ProjectState, result: FeasibilityResult): void {
  const doc = buildPdfDocument(state, result);
  const filename = `${sanitizeFileSlug(state.general.projectName)}-laporan-kelayakan.pdf`;
  doc.save(filename);
}
