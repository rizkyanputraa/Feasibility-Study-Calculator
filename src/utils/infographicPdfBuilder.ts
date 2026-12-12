import { jsPDF } from 'jspdf';
import type {
  CurrencyCode,
  FeasibilityResult,
  GeneralParams,
  ProjectState,
  RiskLevel,
  RiskNote,
} from '../types/feasibility';
import { CURRENCY_META, normalizeCurrencyCode, resolveCurrencyRateToIdr } from './currencies';
import { computeExecutiveMetrics, type DriverShareItem } from './executiveMetrics';
import { computeAnnualFinancialRatios } from './financialRatios';
import {
  computeBreakEvenAndSwitching,
  type BreakEvenAndSwitchingReport,
  type SwitchingValueItem,
} from './advancedAnalysis';
import { formatIndex, formatPercent } from './formatters';
import { drawPdfCorporateLogoBar } from './pdfCorporateLogos';

type Rgb = [number, number, number];

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN_X = 11;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 188mm

const COLORS = {
  bgCanvas: [248, 250, 252] as Rgb,
  white: [255, 255, 255] as Rgb,
  border: [226, 232, 240] as Rgb,
  borderSoft: [241, 245, 249] as Rgb,
  ink: [15, 23, 42] as Rgb,
  inkSub: [51, 65, 85] as Rgb,
  inkMuted: [100, 116, 139] as Rgb,
  track: [241, 245, 249] as Rgb,

  emerald: [5, 150, 105] as Rgb,
  emeraldDark: [6, 95, 70] as Rgb,
  emeraldLight: [236, 253, 245] as Rgb,
  emeraldBright: [16, 185, 129] as Rgb,

  rose: [225, 29, 72] as Rgb,
  roseDark: [159, 18, 57] as Rgb,
  roseLight: [255, 241, 242] as Rgb,

  blue: [0, 122, 255] as Rgb,
  blueLight: [239, 246, 255] as Rgb,

  purple: [124, 58, 237] as Rgb,
  purpleLight: [245, 243, 255] as Rgb,

  amber: [217, 119, 6] as Rgb,
  amberBright: [245, 158, 11] as Rgb,
  amberLight: [255, 251, 235] as Rgb,

  cyan: [14, 165, 233] as Rgb,
  slateDark: [30, 41, 59] as Rgb,
};

const SLICE_PALETTE: Rgb[] = [
  [0, 122, 255],
  [16, 185, 129],
  [245, 158, 11],
  [124, 58, 237],
  [236, 72, 153],
  [100, 116, 139],
];

function sanitizePdfText(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2248/g, '~')
    .replace(/[\u00B7\u2022]/g, '|')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatPdfMoney(
  amountInIdr: number,
  general: GeneralParams,
  options?: { compact?: boolean },
): string {
  const code: CurrencyCode = normalizeCurrencyCode(general.displayCurrency);
  if (!Number.isFinite(amountInIdr)) {
    return code === 'IDR' ? 'Rp 0' : `${code} 0`;
  }
  const sign = amountInIdr < 0 ? '-' : '';

  if (code === 'IDR') {
    const abs = Math.abs(amountInIdr);
    if (options?.compact) {
      if (abs >= 1_000_000_000_000) {
        return `${sign}Rp ${(abs / 1_000_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} T`;
      }
      if (abs >= 1_000_000_000) {
        return `${sign}Rp ${(abs / 1_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} M`;
      }
      if (abs >= 1_000_000) {
        return `${sign}Rp ${(abs / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} Jt`;
      }
      if (abs >= 1_000) {
        return `${sign}Rp ${(abs / 1_000).toLocaleString('id-ID', { maximumFractionDigits: 0 })} Rb`;
      }
    }
    const formatted = Math.round(abs).toLocaleString('id-ID', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });
    return `${sign}Rp ${formatted}`;
  }

  const rateToIdr = resolveCurrencyRateToIdr(code, general);
  const converted = amountInIdr / rateToIdr;
  const abs = Math.abs(converted);

  if (options?.compact) {
    if (abs >= 1_000_000_000) {
      return `${sign}${code} ${(abs / 1_000_000_000).toLocaleString('en-US', { maximumFractionDigits: 2 })}B`;
    }
    if (abs >= 1_000_000) {
      return `${sign}${code} ${(abs / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 2 })}M`;
    }
    if (abs >= 1_000) {
      return `${sign}${code} ${(abs / 1_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}K`;
    }
  }

  const hasFraction = Math.abs(abs - Math.round(abs)) > 1e-4;
  const useDecimals = code !== 'JPY' && hasFraction;
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: useDecimals ? 2 : 0,
    maximumFractionDigits: useDecimals ? 2 : 0,
  });
  return `${sign}${code} ${formatted}`;
}

function formatPdfPercent(val: number | null, decimals = 1): string {
  if (val === null || !Number.isFinite(val)) return '-';
  return sanitizePdfText(formatPercent(val, decimals));
}

function formatPdfIndex(val: number | null, decimals = 2): string {
  if (val === null || !Number.isFinite(val)) return 'N/A';
  return sanitizePdfText(formatIndex(val, decimals));
}

function truncateTextToWidth(doc: jsPDF, text: string, maxWidth: number): string {
  const clean = sanitizePdfText(text);
  if (!clean) return '-';
  if (doc.getTextWidth(clean) <= maxWidth) return clean;
  let trimmed = clean;
  while (trimmed.length > 3 && doc.getTextWidth(`${trimmed}...`) > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed.trimEnd()}...`;
}

function wrapClampedLines(
  doc: jsPDF,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = sanitizePdfText(text);
  if (!clean) return ['-'];
  const lines = doc.splitTextToSize(clean, maxWidth) as string[];
  if (lines.length <= maxLines) return lines;
  const clamped = lines.slice(0, maxLines);
  clamped[maxLines - 1] = truncateTextToWidth(doc, clamped[maxLines - 1], maxWidth);
  return clamped;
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

function drawCheckIcon(doc: jsPDF, cx: number, cy: number, r: number, bgRgb: Rgb): void {
  doc.setFillColor(...bgRgb);
  doc.circle(cx, cy, r, 'F');
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(r * 0.24);
  doc.line(cx - r * 0.42, cy + r * 0.04, cx - r * 0.1, cy + r * 0.36);
  doc.line(cx - r * 0.1, cy + r * 0.36, cx + r * 0.45, cy - r * 0.32);
}

function drawAlertIcon(doc: jsPDF, cx: number, cy: number, r: number, bgRgb: Rgb): void {
  doc.setFillColor(...bgRgb);
  doc.circle(cx, cy, r, 'F');
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(r * 0.24);
  doc.line(cx, cy - r * 0.42, cx, cy + r * 0.12);
  doc.setFillColor(255, 255, 255);
  doc.circle(cx, cy + r * 0.4, r * 0.12, 'F');
}

function drawCard(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  options?: { fill?: Rgb; border?: Rgb; radius?: number; topAccent?: Rgb },
): void {
  const radius = options?.radius ?? 3;
  doc.setFillColor(...(options?.fill ?? COLORS.white));
  doc.setDrawColor(...(options?.border ?? COLORS.border));
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, radius, radius, 'FD');

  if (options?.topAccent) {
    doc.setFillColor(...options.topAccent);
    doc.roundedRect(x + 0.2, y + 0.2, w - 0.4, 1.8, 0.9, 0.9, 'F');
  }
}

function drawPill(
  doc: jsPDF,
  x: number,
  y: number,
  text: string,
  fillRgb: Rgb,
  textRgb: Rgb,
  options?: { fontSize?: number; padX?: number; h?: number },
): number {
  const fontSize = options?.fontSize ?? 6.5;
  const padX = options?.padX ?? 2.6;
  const h = options?.h ?? 4.6;
  const clean = sanitizePdfText(text);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fontSize);
  const w = doc.getTextWidth(clean) + padX * 2;
  doc.setFillColor(...fillRgb);
  doc.roundedRect(x, y, w, h, h / 2, h / 2, 'F');
  doc.setTextColor(...textRgb);
  doc.text(clean, x + w / 2, y + h * 0.68, { align: 'center' });
  return w;
}

function drawCanvasBackground(doc: jsPDF): void {
  doc.setFillColor(...COLORS.bgCanvas);
  doc.rect(0, 0, PAGE_W, PAGE_H, 'F');
}

function drawFooter(
  doc: jsPDF,
  state: ProjectState,
  pageNumber: number,
  totalPages: number,
): void {
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.25);
  doc.line(MARGIN_X, PAGE_H - 11.5, PAGE_W - MARGIN_X, PAGE_H - 11.5);

  const code = normalizeCurrencyCode(state.general.displayCurrency);
  const fxNote =
    code === 'IDR'
      ? 'Mata uang tampilan: IDR'
      : `Tampilan: ${code} (1 ${code} = Rp ${Math.round(resolveCurrencyRateToIdr(code, state.general)).toLocaleString('id-ID')})`;

  const dateText = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text(
    sanitizePdfText(`Danantara Indonesia | PTPN III (Persero) | PTPN I | ${fxNote} | ${dateText}`),
    MARGIN_X,
    PAGE_H - 6.5,
  );
  doc.setFont('helvetica', 'bold');
  doc.text(`Halaman ${pageNumber} dari ${totalPages}`, PAGE_W - MARGIN_X, PAGE_H - 6.5, {
    align: 'right',
  });
}

function drawRevenueVsCostChart(
  doc: jsPDF,
  state: ProjectState,
  result: FeasibilityResult,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  drawCard(doc, x, y, w, h, { radius: 3 });

  const operationalFlows = result.cashFlows.filter((cf) => cf.yearIndex >= 1);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.ink);
  doc.text('Pendapatan vs Biaya & Laba', x + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text(`Kinerja operasional per tahun (Thn 1-${Math.max(1, operationalFlows.length)})`, x + 4, y + 10);

  // Compact Legend
  const legendItems: Array<{ label: string; color: Rgb }> = [
    { label: 'Pendapatan', color: COLORS.emeraldBright },
    { label: 'Biaya Ops', color: COLORS.amberBright },
    { label: 'Laba Bersih', color: COLORS.blue },
  ];
  let lx = x + 4;
  legendItems.forEach((item) => {
    doc.setFillColor(...item.color);
    doc.roundedRect(lx, y + 12.6, 2.5, 2, 0.4, 0.4, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(...COLORS.inkSub);
    doc.text(item.label, lx + 3.4, y + 14.3);
    lx += doc.getTextWidth(item.label) + 7.5;
  });

  if (operationalFlows.length === 0) return;

  const allVals = operationalFlows.flatMap((cf) => [cf.totalRevenue, cf.totalOpex, cf.netIncome]);
  const scale = computeNiceAxisScale(Math.min(...allVals), Math.max(...allVals), 4);
  const valRange = scale.max - scale.min || 1;

  const plotX = x + 19.5;
  const plotY = y + 18;
  const plotW = w - 23;
  const plotH = h - 25.5;
  const valueToY = (val: number): number =>
    plotY + plotH - ((val - scale.min) / valRange) * plotH;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.8);
  for (const tick of scale.ticks) {
    const ty = valueToY(tick);
    if (tick === 0) {
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.32);
    } else {
      doc.setDrawColor(...COLORS.borderSoft);
      doc.setLineWidth(0.2);
    }
    doc.line(plotX, ty, plotX + plotW, ty);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(formatPdfMoney(tick, state.general, { compact: true }), plotX - 1.5, ty + 0.9, {
      align: 'right',
    });
  }

  const zeroY = valueToY(0);
  const groupW = plotW / operationalFlows.length;
  const barGap = Math.min(0.9, groupW * 0.06);
  const barW = Math.min(4.8, Math.max(0.9, (groupW * 0.72 - barGap * 2) / 3));
  const clusterW = barW * 3 + barGap * 2;
  const labelStride = Math.max(1, Math.ceil(operationalFlows.length / 7));

  operationalFlows.forEach((cf, idx) => {
    const groupCenterX = plotX + (idx + 0.5) * groupW;
    const startX = groupCenterX - clusterW / 2;
    const series: Array<{ val: number; color: Rgb }> = [
      { val: cf.totalRevenue, color: COLORS.emeraldBright },
      { val: cf.totalOpex, color: COLORS.amberBright },
      { val: cf.netIncome, color: COLORS.blue },
    ];
    series.forEach((s, sIdx) => {
      const bx = startX + sIdx * (barW + barGap);
      const valY = valueToY(s.val);
      const top = Math.min(valY, zeroY);
      const barH = Math.max(0.4, Math.abs(zeroY - valY));
      doc.setFillColor(...s.color);
      doc.roundedRect(bx, top, barW, barH, 0.35, 0.35, 'F');
    });

    if (idx % labelStride === 0 || idx === operationalFlows.length - 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.8);
      doc.setTextColor(...COLORS.inkSub);
      doc.text(`T${cf.yearIndex}`, groupCenterX, plotY + plotH + 3.8, { align: 'center' });
    }
  });
}

function drawCumulativeCurveChart(
  doc: jsPDF,
  state: ProjectState,
  result: FeasibilityResult,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  drawCard(doc, x, y, w, h, { radius: 3 });

  const duration = state.general.duration;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.ink);
  doc.text('Kurva Pemulihan Modal (Kumulatif)', x + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text(`Arus kas nominal vs Present Value (Thn 0-${duration})`, x + 4, y + 10);

  // Legend
  doc.setFillColor(...COLORS.emeraldBright);
  doc.roundedRect(x + 4, y + 12.6, 2.5, 2, 0.4, 0.4, 'F');
  doc.setFontSize(6.2);
  doc.setTextColor(...COLORS.inkSub);
  doc.text('Kumulatif Nominal', x + 7.4, y + 14.3);

  doc.setDrawColor(...COLORS.purple);
  doc.setLineWidth(0.55);
  doc.line(x + 33, y + 13.6, x + 36.2, y + 13.6);
  doc.text('PV Kumulatif (Diskonto)', x + 37.2, y + 14.3);

  const flows = result.cashFlows;
  if (flows.length === 0) return;

  const allVals = flows.flatMap((cf) => [cf.cumulativeCashFlow, cf.cumulativePv]);
  const scale = computeNiceAxisScale(Math.min(...allVals), Math.max(...allVals), 4);
  const valRange = scale.max - scale.min || 1;

  const plotX = x + 19.5;
  const plotY = y + 18;
  const plotW = w - 23.5;
  const plotH = h - 25.5;

  const valueToY = (val: number): number =>
    plotY + plotH - ((val - scale.min) / valRange) * plotH;
  const indexToX = (yearIdx: number): number =>
    plotX + (duration > 0 ? (yearIdx / duration) * plotW : 0);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.8);
  for (const tick of scale.ticks) {
    const ty = valueToY(tick);
    if (tick === 0) {
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.35);
    } else {
      doc.setDrawColor(...COLORS.borderSoft);
      doc.setLineWidth(0.2);
    }
    doc.line(plotX, ty, plotX + plotW, ty);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(formatPdfMoney(tick, state.general, { compact: true }), plotX - 1.5, ty + 0.9, {
      align: 'right',
    });
  }

  // Payback vertical dashed guide & label pill
  if (result.simplePayback.achieved && result.simplePayback.totalYears !== null) {
    const pbYears = Math.min(duration, Math.max(0, result.simplePayback.totalYears));
    const pbX = indexToX(pbYears);
    doc.setDrawColor(...COLORS.emerald);
    doc.setLineWidth(0.32);
    doc.setLineDashPattern([1.1, 1.1], 0);
    doc.line(pbX, plotY, pbX, plotY + plotH);
    doc.setLineDashPattern([], 0);

    const badgeText = sanitizePdfText(`BEP: ${result.simplePayback.formatted}`);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    const badgeW = doc.getTextWidth(badgeText) + 3.5;
    const badgeX = Math.min(plotX + plotW - badgeW, Math.max(plotX, pbX - badgeW / 2));
    doc.setFillColor(...COLORS.emeraldLight);
    doc.setDrawColor(...COLORS.emeraldBright);
    doc.setLineWidth(0.22);
    doc.roundedRect(badgeX, plotY + 0.6, badgeW, 4.3, 1, 1, 'FD');
    doc.setTextColor(...COLORS.emeraldDark);
    doc.text(badgeText, badgeX + badgeW / 2, plotY + 3.5, { align: 'center' });
  }

  // PV Cumulative dashed purple line
  doc.setDrawColor(...COLORS.purple);
  doc.setLineWidth(0.55);
  doc.setLineDashPattern([1.4, 1], 0);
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
  doc.setDrawColor(...COLORS.emeraldBright);
  doc.setLineWidth(0.75);
  for (let i = 0; i < flows.length - 1; i++) {
    doc.line(
      indexToX(flows[i].yearIndex),
      valueToY(flows[i].cumulativeCashFlow),
      indexToX(flows[i + 1].yearIndex),
      valueToY(flows[i + 1].cumulativeCashFlow),
    );
  }

  const labelStride = Math.max(1, Math.ceil(flows.length / 7));
  flows.forEach((cf, idx) => {
    const px = indexToX(cf.yearIndex);
    doc.setFillColor(...COLORS.purple);
    doc.circle(px, valueToY(cf.cumulativePv), 0.75, 'F');
    doc.setFillColor(...COLORS.emeraldBright);
    doc.circle(px, valueToY(cf.cumulativeCashFlow), 0.95, 'F');

    if (idx % labelStride === 0 || idx === flows.length - 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.8);
      doc.setTextColor(...COLORS.inkSub);
      doc.text(`T${cf.yearIndex}`, px, plotY + plotH + 3.8, { align: 'center' });
    }
  });
}

function drawPaybackTimelineCard(
  doc: jsPDF,
  state: ProjectState,
  result: FeasibilityResult,
  paybackRatioPct: number | null,
  remainingYears: number | null,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  drawCard(doc, x, y, w, h, { radius: 3 });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.9);
  doc.setTextColor(...COLORS.ink);
  doc.text('Jalur Balik Modal vs Horizon', x + 4, y + 5.8);

  const duration = Math.max(1, state.general.duration);
  const rightPillText =
    result.simplePayback.achieved && remainingYears !== null
      ? `Sisa ${remainingYears.toFixed(1).replace('.', ',')} thn profit`
      : `Lewat ${duration} thn`;
  const pillFill = result.simplePayback.achieved ? COLORS.emeraldLight : COLORS.roseLight;
  const pillTextRgb = result.simplePayback.achieved ? COLORS.emeraldDark : COLORS.roseDark;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.8);
  const pillW = doc.getTextWidth(rightPillText) + 4.4;
  drawPill(doc, x + w - 4 - pillW, y + 2.4, rightPillText, pillFill, pillTextRgb, {
    fontSize: 5.8,
    padX: 2.2,
    h: 4.4,
  });

  const trackX = x + 5;
  const trackW = w - 10;
  const trackY = y + 13.4;
  const trackH = 3.8;

  // Base full track (Profit Zone)
  doc.setFillColor(...(result.simplePayback.achieved ? COLORS.emeraldLight : COLORS.track));
  doc.roundedRect(trackX, trackY, trackW, trackH, 1.9, 1.9, 'F');

  // Payback fill bar
  const ratio = paybackRatioPct !== null ? Math.min(100, Math.max(4, paybackRatioPct)) : 100;
  const fillW = (ratio / 100) * trackW;
  doc.setFillColor(...(result.simplePayback.achieved ? COLORS.amberBright : COLORS.rose));
  doc.roundedRect(trackX, trackY, fillW, trackH, 1.9, 1.9, 'F');

  // Milestone marker at payback end
  if (result.simplePayback.achieved) {
    const pinX = trackX + fillW;
    doc.setFillColor(...COLORS.white);
    doc.setDrawColor(...COLORS.emerald);
    doc.setLineWidth(0.5);
    doc.circle(pinX, trackY + trackH / 2, 2.3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.7);
    doc.setTextColor(...COLORS.emeraldDark);
    const label = sanitizePdfText(`Balik Modal (${result.simplePayback.formatted})`);
    const lx = Math.min(trackX + trackW - 22, Math.max(trackX + 20, pinX));
    doc.text(label, lx, trackY - 1.5, { align: 'center' });
  }

  // Year markers beneath track
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.6);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text(`Thn 0 (${state.general.baseYear})`, trackX, y + 22);
  const midYear = Math.round(duration / 2);
  if (duration >= 3) {
    doc.text(
      `Thn ${midYear} (${state.general.baseYear + midYear})`,
      trackX + (midYear / duration) * trackW,
      y + 22,
      { align: 'center' },
    );
  }
  doc.text(
    `Thn ${duration} (${state.general.baseYear + duration})`,
    trackX + trackW,
    y + 22,
    { align: 'right' },
  );
}

function drawOperationalBepCard(
  doc: jsPDF,
  state: ProjectState,
  bepReport: BreakEvenAndSwitchingReport,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const g = state.general;
  drawCard(doc, x, y, w, h, { radius: 3, topAccent: COLORS.cyan });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...COLORS.ink);
  doc.text('Target BEP Operasional', x + 3.5, y + 6);

  const mosPct = bepReport.avgMarginOfSafetyEbitdaPct;
  const mosPositive = mosPct !== null && mosPct >= 0;
  const mosBadge = mosPct !== null ? `MoS ${formatPdfPercent(mosPct, 1)}` : 'MoS -';
  const mosPillBg =
    mosPct === null ? COLORS.track : mosPositive ? COLORS.emeraldLight : COLORS.roseLight;
  const mosPillTxt =
    mosPct === null ? COLORS.inkMuted : mosPositive ? COLORS.emeraldDark : COLORS.roseDark;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.4);
  const pillW = doc.getTextWidth(mosBadge) + 3.6;
  drawPill(doc, x + w - 3.5 - pillW, y + 2.8, mosBadge, mosPillBg, mosPillTxt, {
    fontSize: 5.4,
    padX: 1.8,
    h: 4.1,
  });

  // Row 1: BEP Kas (EBITDA = 0)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.1);
  doc.setTextColor(...COLORS.inkSub);
  doc.text('BEP Kas (EBITDA=0)', x + 3.5, y + 11.4);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...COLORS.emeraldDark);
  const bepKasStr =
    bepReport.avgBepEbitdaRevenue !== null
      ? `${formatPdfMoney(bepReport.avgBepEbitdaRevenue, g, { compact: true })}/thn`
      : '-';
  doc.text(truncateTextToWidth(doc, bepKasStr, 30), x + w - 3.5, y + 11.4, { align: 'right' });

  doc.setDrawColor(...COLORS.borderSoft);
  doc.setLineWidth(0.2);
  doc.line(x + 3.5, y + 12.8, x + w - 3.5, y + 12.8);

  // Row 2: BEP Laba Usaha (EBIT = 0)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.1);
  doc.setTextColor(...COLORS.inkSub);
  doc.text('BEP Laba (EBIT=0)', x + 3.5, y + 16.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...COLORS.ink);
  const bepEbitStr =
    bepReport.avgBepEbitRevenue !== null
      ? `${formatPdfMoney(bepReport.avgBepEbitRevenue, g, { compact: true })}/thn`
      : '-';
  doc.text(truncateTextToWidth(doc, bepEbitStr, 30), x + w - 3.5, y + 16.2, { align: 'right' });

  // Bottom highlight strip (Unit BEP if unit_price mode, else Average Planned Revenue)
  doc.setFillColor(...COLORS.blueLight);
  doc.roundedRect(x + 3.5, y + 18.4, w - 7, 5.1, 1.2, 1.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.6);
  doc.setTextColor(...COLORS.blue);

  const us = bepReport.unitSummary;
  const bottomStripText =
    us && us.bepEbitdaVolume !== null
      ? `Target Unit: ${Math.ceil(us.bepEbitdaVolume).toLocaleString('id-ID')} ${us.unitLabel}/${us.frequencyLabel} (Rencana ${Math.round(us.plannedYear1Volume).toLocaleString('id-ID')})`
      : `Rencana Omzet: ${formatPdfMoney(bepReport.avgProjectedRevenue, g, { compact: true })}/thn`;

  doc.text(truncateTextToWidth(doc, bottomStripText, w - 11), x + 5.2, y + 21.8);
}

function drawDonutChartVector(
  doc: jsPDF,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  slices: Array<{ sharePct: number; color: Rgb }>,
  centerTop: string,
  centerBottom: string,
): void {
  if (slices.length === 0) {
    doc.setFillColor(...COLORS.track);
    doc.circle(cx, cy, outerR, 'F');
    doc.setFillColor(...COLORS.white);
    doc.circle(cx, cy, innerR, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text('Belum ada', cx, cy + 1, { align: 'center' });
    return;
  }

  const totalPct = slices.reduce((s, item) => s + Math.max(0, item.sharePct), 0) || 100;
  let currentAngle = -Math.PI / 2; // Start at 12 o'clock

  slices.forEach((slice) => {
    const sweep = (Math.max(0, slice.sharePct) / totalPct) * Math.PI * 2;
    if (sweep <= 0.001) return;

    const steps = Math.max(2, Math.ceil((sweep / (Math.PI * 2)) * 90));
    doc.setFillColor(...slice.color);
    for (let i = 0; i < steps; i++) {
      const a1 = currentAngle + (sweep * i) / steps;
      const a2 = currentAngle + (sweep * (i + 1)) / steps;
      const x1 = cx + Math.cos(a1) * outerR;
      const y1 = cy + Math.sin(a1) * outerR;
      const x2 = cx + Math.cos(a2) * outerR;
      const y2 = cy + Math.sin(a2) * outerR;
      doc.triangle(cx, cy, x1, y1, x2, y2, 'F');
    }
    currentAngle += sweep;
  });

  // White separators between slices
  if (slices.length > 1) {
    currentAngle = -Math.PI / 2;
    doc.setDrawColor(...COLORS.white);
    doc.setLineWidth(0.5);
    slices.forEach((slice) => {
      const sweep = (Math.max(0, slice.sharePct) / totalPct) * Math.PI * 2;
      if (sweep <= 0.001) return;
      doc.line(
        cx + Math.cos(currentAngle) * innerR,
        cy + Math.sin(currentAngle) * innerR,
        cx + Math.cos(currentAngle) * outerR,
        cy + Math.sin(currentAngle) * outerR,
      );
      currentAngle += sweep;
    });
  }

  // Hollow inner circle
  doc.setFillColor(...COLORS.white);
  doc.circle(cx, cy, innerR, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.ink);
  doc.text(sanitizePdfText(centerTop), cx, cy - 0.3, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.5);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text(sanitizePdfText(centerBottom), cx, cy + 3.2, { align: 'center' });
}

function drawDriverDonutCard(
  doc: jsPDF,
  title: string,
  subtitle: string,
  drivers: DriverShareItem[],
  general: GeneralParams,
  accentColor: Rgb,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  drawCard(doc, x, y, w, h, { radius: 3, topAccent: accentColor });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...COLORS.ink);
  doc.text(title, x + 4, y + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text(subtitle, x + 4, y + 10.2);

  // Group top 3 + Lainnya
  const top = drivers.slice(0, 3);
  const rest = drivers.slice(3);
  const grouped: Array<{ name: string; amount: number; sharePct: number; color: Rgb }> = top.map(
    (d, i) => ({
      name: d.name,
      amount: d.amount,
      sharePct: d.sharePct,
      color: SLICE_PALETTE[i % SLICE_PALETTE.length],
    }),
  );
  if (rest.length > 0) {
    grouped.push({
      name: `Lainnya (${rest.length})`,
      amount: rest.reduce((s, r) => s + r.amount, 0),
      sharePct: rest.reduce((s, r) => s + r.sharePct, 0),
      color: SLICE_PALETTE[5],
    });
  }

  const totalAmount = drivers.reduce((s, d) => s + d.amount, 0);
  const cx = x + w / 2;
  const cy = y + 20.5;
  drawDonutChartVector(
    doc,
    cx,
    cy,
    9.8,
    5.5,
    grouped.map((g) => ({ sharePct: g.sharePct, color: g.color })),
    drivers.length > 0 ? `${drivers.length} Item` : '0',
    drivers.length > 0 ? formatPdfMoney(totalAmount, general, { compact: true }) : 'Kosong',
  );

  // Legend rows at bottom half
  let rowY = y + 33.8;
  if (grouped.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text('Belum ada komponen tercatat.', x + w / 2, y + 44, { align: 'center' });
    return;
  }

  grouped.forEach((item) => {
    doc.setFillColor(...item.color);
    doc.roundedRect(x + 4, rowY - 2.1, 2.2, 2.2, 0.5, 0.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(...COLORS.ink);
    const pctText = `${item.sharePct.toFixed(0)}%`;
    doc.text(pctText, x + w - 4, rowY, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.9);
    doc.setTextColor(...COLORS.inkSub);
    const label = truncateTextToWidth(doc, item.name, w - 18);
    doc.text(label, x + 7.4, rowY);

    doc.setFontSize(5.4);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(formatPdfMoney(item.amount, general, { compact: true }), x + 7.4, rowY + 2.6);

    rowY += 5.9;
  });
}

function drawScenarioNpvMiniChart(
  doc: jsPDF,
  state: ProjectState,
  scenarios: ReturnType<typeof computeExecutiveMetrics>['scenarios'],
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  doc.setFillColor(...COLORS.bgCanvas);
  doc.setDrawColor(...COLORS.borderSoft);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 2.2, 2.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.1);
  doc.setTextColor(...COLORS.ink);
  doc.text('Grafik Sensitivitas NPV', x + 3.5, y + 5);

  const npvs = scenarios.map((s) => s.result.npv);
  const scale = computeNiceAxisScale(Math.min(...npvs), Math.max(...npvs), 3);
  const valRange = scale.max - scale.min || 1;

  const plotX = x + 16.5;
  const plotY = y + 9.2;
  const plotW = w - 20;
  const plotH = h - 16.5;
  const valueToY = (v: number): number => plotY + plotH - ((v - scale.min) / valRange) * plotH;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.4);
  for (const tick of scale.ticks) {
    const ty = valueToY(tick);
    if (tick === 0) {
      doc.setDrawColor(100, 116, 139);
      doc.setLineWidth(0.32);
    } else {
      doc.setDrawColor(...COLORS.border);
      doc.setLineWidth(0.18);
    }
    doc.line(plotX, ty, plotX + plotW, ty);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(formatPdfMoney(tick, state.general, { compact: true }), plotX - 1.2, ty + 0.8, {
      align: 'right',
    });
  }

  const zeroY = valueToY(0);
  const barColors: Record<string, Rgb> = {
    pessimistic: COLORS.rose,
    moderate: COLORS.blue,
    optimistic: COLORS.emeraldBright,
  };
  const slotW = plotW / Math.max(1, scenarios.length);
  const barW = Math.min(11, slotW * 0.56);

  scenarios.forEach(({ config, result: sRes }, idx) => {
    const cx = plotX + (idx + 0.5) * slotW;
    const bx = cx - barW / 2;
    const valY = valueToY(sRes.npv);
    const rectTop = Math.min(valY, zeroY);
    const rectH = Math.max(0.8, Math.abs(zeroY - valY));

    doc.setFillColor(...(barColors[config.key] ?? COLORS.blue));
    doc.roundedRect(bx, rectTop, barW, rectH, 1, 1, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.4);
    doc.setTextColor(...COLORS.ink);
    const valStr = formatPdfMoney(sRes.npv, state.general, { compact: true });
    const ly = sRes.npv >= 0 ? Math.max(plotY - 1, rectTop - 1.2) : Math.min(plotY + plotH + 2.4, rectTop + rectH + 2.6);
    doc.text(valStr, cx, ly, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.9);
    doc.setTextColor(...COLORS.inkSub);
    doc.text(config.label, cx, y + h - 2.2, { align: 'center' });
  });
}

function buildAutoWatchpoints(
  state: ProjectState,
  result: FeasibilityResult,
  operatingRatioPct: number,
  irrSpreadPct: number | null,
): Array<{ level: RiskLevel; title: string; mitigation: string }> {
  const list: Array<{ level: RiskLevel; title: string; mitigation: string }> = [];

  if (!result.overallFeasible) {
    list.push({
      level: 'Tinggi',
      title: 'Kriteria Kelayakan Belum Terpenuhi',
      mitigation: 'Evaluasi efisiensi CapEx awal, naikkan harga/volume penjualan, atau tunda investasi bertahap.',
    });
  }
  if (operatingRatioPct > 75) {
    list.push({
      level: 'Tinggi',
      title: `Rasio Biaya Ops Tinggi (${operatingRatioPct.toFixed(0)}%)`,
      mitigation: 'Kunci kontrak pemasok jangka panjang dan otomatisasi proses untuk menjaga margin laba.',
    });
  } else {
    list.push({
      level: 'Sedang',
      title: 'Fluktuasi Pendapatan & Permintaan Pasar',
      mitigation: 'Diversifikasi kanal penjualan dan siapkan cadangan kas operasional minimal 3-6 bulan.',
    });
  }
  if (irrSpreadPct !== null && irrSpreadPct < 5) {
    list.push({
      level: 'Sedang',
      title: 'Margin IRR Tipis di Atas WACC',
      mitigation: 'Amankan pendanaan berbunga tetap agar kenaikan suku bunga tidak menekan kelayakan.',
    });
  } else {
    list.push({
      level: 'Rendah',
      title: 'Disiplin Jadwal Proyek & Pengendalian Biaya',
      mitigation: 'Lakukan tinjauan realisasi anggaran vs proyeksi secara kuartalan.',
    });
  }
  return list;
}

function formatSwitchingHeadline(
  sw: Pick<SwitchingValueItem, 'key' | 'status' | 'deltaPct' | 'thresholdValuePct'> | undefined,
): string {
  if (!sw || sw.status === 'not_applicable') return 'N/A';
  if (sw.status === 'never_feasible') return 'Di luar uji';
  if (sw.status === 'always_feasible') {
    if (sw.key === 'revenue') return '-100,0%';
    if (sw.key === 'wacc') return '> 300,0%';
    return '> +400,0%';
  }
  if (sw.key === 'wacc' && sw.thresholdValuePct !== null) {
    return formatPdfPercent(sw.thresholdValuePct, 1);
  }
  if (sw.deltaPct !== null) {
    return `${sw.deltaPct >= 0 ? '+' : ''}${formatPdfPercent(sw.deltaPct, 1)}`;
  }
  return '-';
}

function formatSwitchingCriteriaTriplet(sw: SwitchingValueItem | undefined): string {
  if (!sw) return '-';
  const fmtCrit = (crit: SwitchingValueItem['criteria']['npv']) =>
    formatSwitchingHeadline({
      key: sw.key,
      status: crit.status,
      deltaPct: crit.deltaPct,
      thresholdValuePct: crit.thresholdValuePct,
    });
  return `NPV:${fmtCrit(sw.criteria.npv)} | IRR:${fmtCrit(sw.criteria.irr)} | PI:${fmtCrit(sw.criteria.pi)}`;
}

function isSwitchingSafe(sw: SwitchingValueItem | undefined): boolean {
  if (!sw || sw.status === 'not_applicable') return false;
  if (sw.status === 'always_feasible') return true;
  if (sw.status !== 'found' || sw.deltaPct === null) return false;
  return sw.key === 'revenue' ? sw.deltaPct < 0 : sw.deltaPct > 0;
}

function drawSafetyThresholdCard(
  doc: jsPDF,
  state: ProjectState,
  result: FeasibilityResult,
  bepReport: BreakEvenAndSwitchingReport,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const g = state.general;
  drawCard(doc, x, y, w, h, {
    radius: 2.8,
    topAccent: result.overallFeasible ? COLORS.emeraldBright : COLORS.amberBright,
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.ink);
  doc.text('Batas Aman Proyek (Switching Value: NPV, IRR & PI + MoS)', x + 4.5, y + 5.3);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.5);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text('Toleransi deviasi s.d. NPV=0, IRR=WACC, & PI=1,00x', x + w - 4.5, y + 5.3, {
    align: 'right',
  });

  const swRev = bepReport.switchingValues.find((s) => s.key === 'revenue');
  const swWacc = bepReport.switchingValues.find((s) => s.key === 'wacc');
  const swOpex = bepReport.switchingValues.find((s) => s.key === 'opex');
  const swCapex = bepReport.switchingValues.find((s) => s.key === 'capex');

  const revSafe = isSwitchingSafe(swRev);
  const waccSafe = isSwitchingSafe(swWacc);
  const useCapexMain = swOpex?.status === 'not_applicable' && swCapex && swCapex.status !== 'not_applicable';
  const costMain = useCapexMain ? swCapex : swOpex;
  const costSafe = isSwitchingSafe(costMain);

  const mosKas = bepReport.avgMarginOfSafetyEbitdaPct;
  const mosKasSafe = mosKas !== null && mosKas >= 0;

  const waccSub =
    swWacc?.status === 'found' && swWacc.deltaPct !== null
      ? swWacc.deltaPct >= 0
        ? `Ruang aman +${swWacc.deltaPct.toFixed(1).replace('.', ',')}% vs ${formatPdfPercent(g.discountRate, 1)}`
        : `Perlu WACC <= ${formatPdfPercent(swWacc.thresholdValuePct, 1)}`
      : `Basis WACC saat ini ${formatPdfPercent(g.discountRate, 1)}`;

  const costSub = useCapexMain
    ? 'Tidak ada OpEx tetap'
    : swCapex && swCapex.status !== 'not_applicable'
      ? `Batas CapEx: ${formatSwitchingHeadline(swCapex)}`
      : 'Batas terketat NPV, IRR & PI';

  const boxes = [
    {
      label: 'Toleransi Pendapatan',
      val: formatSwitchingHeadline(swRev),
      mid: formatSwitchingCriteriaTriplet(swRev),
      sub:
        swRev?.status === 'found' && swRev.deltaPct !== null && swRev.deltaPct < 0
          ? `Aman turun s.d. ${Math.abs(swRev.deltaPct).toFixed(1).replace('.', ',')}%`
          : swRev?.status === 'always_feasible'
            ? 'Tetap layak walau omzet -100%'
            : 'Batas terketat NPV, IRR & PI',
      accent: revSafe ? COLORS.emeraldDark : COLORS.roseDark,
      bg: revSafe ? COLORS.emeraldLight : COLORS.roseLight,
    },
    {
      label: 'Batas Maksimal WACC',
      val: formatSwitchingHeadline(swWacc),
      mid: formatSwitchingCriteriaTriplet(swWacc),
      sub: waccSub,
      accent: waccSafe ? COLORS.blue : COLORS.roseDark,
      bg: waccSafe ? COLORS.blueLight : COLORS.roseLight,
    },
    {
      label: useCapexMain ? 'Batas Kenaikan CapEx' : 'Batas Kenaikan Biaya Ops',
      val: formatSwitchingHeadline(costMain),
      mid: formatSwitchingCriteriaTriplet(costMain),
      sub: costSub,
      accent: costSafe ? COLORS.amber : COLORS.roseDark,
      bg: costSafe ? COLORS.amberLight : COLORS.roseLight,
    },
    {
      label: 'Margin of Safety (Kas)',
      val: formatPdfPercent(mosKas, 1),
      mid: `MoS Laba (EBIT): ${formatPdfPercent(bepReport.avgMarginOfSafetyEbitPct, 1)}`,
      sub: mosKasSafe ? 'Bantalan di atas BEP kas' : 'Pendapatan di bawah BEP kas',
      accent: mosKasSafe ? COLORS.purple : COLORS.roseDark,
      bg: mosKasSafe ? COLORS.purpleLight : COLORS.roseLight,
    },
  ];

  const gap = 2.4;
  const boxW = (w - 9 - gap * 3) / 4;
  const boxY = y + 7.6;
  const boxH = h - 9.5;

  boxes.forEach((b, idx) => {
    const bx = x + 4.5 + idx * (boxW + gap);
    drawCard(doc, bx, boxY, boxW, boxH, { radius: 2, border: COLORS.borderSoft });

    doc.setFillColor(...b.bg);
    doc.roundedRect(bx + 2, boxY + 1.5, boxW - 4, 3.4, 0.8, 0.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.2);
    doc.setTextColor(...b.accent);
    doc.text(truncateTextToWidth(doc, b.label, boxW - 5), bx + boxW / 2, boxY + 3.9, {
      align: 'center',
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(...COLORS.ink);
    doc.text(truncateTextToWidth(doc, b.val, boxW - 4), bx + boxW / 2, boxY + 8.7, {
      align: 'center',
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.45);
    doc.setTextColor(...COLORS.inkSub);
    doc.text(truncateTextToWidth(doc, b.mid, boxW - 3), bx + boxW / 2, boxY + 12.1, {
      align: 'center',
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(4.8);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(truncateTextToWidth(doc, b.sub, boxW - 4), bx + boxW / 2, boxY + 15.1, {
      align: 'center',
    });
  });
}

export function buildInfographicPdfDocument(
  state: ProjectState,
  result: FeasibilityResult,
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const metrics = computeExecutiveMetrics(state, result);
  const ratiosReport = computeAnnualFinancialRatios(state, result);
  const bepReport = computeBreakEvenAndSwitching(state, result);
  const g = state.general;
  const projectTitle = sanitizePdfText(g.projectName.trim() || 'Proyek Investasi Tanpa Nama');
  const displayCurrency = normalizeCurrencyCode(g.displayCurrency);
  const unitModalLabel = displayCurrency === 'IDR' ? 'Rp 1' : `1 ${displayCurrency}`;
  const heroBg: Rgb = result.overallFeasible ? COLORS.emeraldDark : COLORS.roseDark;
  const heroAccent: Rgb = result.overallFeasible ? COLORS.emeraldBright : COLORS.rose;

  // ============================================================================
  // HALAMAN 1: INFOGRAFIS RINGKASAN EKSEKUTIF & KINERJA KEUANGAN
  // ============================================================================
  drawCanvasBackground(doc);

  // 0. CORPORATE PARTNER LOGO STRIP (y = 7.5..18)
  drawPdfCorporateLogoBar(doc, MARGIN_X, 7.5, CONTENT_W, {
    rightBadgeText: 'INFOGRAFIS KELAYAKAN',
    rightBadgeFill: heroBg,
  });

  // 1. HERO BANNER (y = 20.5..57.5, h = 37mm)
  const heroX = MARGIN_X;
  const heroY = 20.5;
  const heroW = CONTENT_W;
  const heroH = 37;
  doc.setFillColor(...heroBg);
  doc.roundedRect(heroX, heroY, heroW, heroH, 3.8, 3.8, 'F');

  // Subtle decorative circles strictly inside right side of banner
  doc.setFillColor(...heroAccent);
  doc.circle(heroX + heroW - 18, heroY + 12, 10, 'F');
  doc.setFillColor(...heroBg);
  doc.circle(heroX + heroW - 18, heroY + 12, 6.4, 'F');

  // Top Pill & Period
  const heroPillW = drawPill(
    doc,
    heroX + 5,
    heroY + 3.8,
    'INFOGRAFIS STUDI KELAYAKAN',
    heroAccent,
    COLORS.white,
    { fontSize: 6.2, padX: 2.5, h: 4.3 },
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(226, 232, 240);
  doc.text(
    truncateTextToWidth(
      doc,
      `Periode ${g.baseYear}-${g.baseYear + g.duration} (${g.duration} Thn) | Mata Uang: ${CURRENCY_META[displayCurrency].code}`,
      118 - heroPillW,
    ),
    heroX + 5 + heroPillW + 3,
    heroY + 6.9,
  );

  // Project Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.8);
  doc.setTextColor(...COLORS.white);
  doc.text(truncateTextToWidth(doc, projectTitle, 118), heroX + 5, heroY + 15);

  // Verdict Pill Box on Right Side of Hero
  const verdictBoxW = 54;
  const verdictBoxH = 20;
  const verdictBoxX = heroX + heroW - verdictBoxW - 5;
  const verdictBoxY = heroY + 3.8;
  doc.setFillColor(...COLORS.white);
  doc.roundedRect(verdictBoxX, verdictBoxY, verdictBoxW, verdictBoxH, 2.8, 2.8, 'F');

  if (result.overallFeasible) {
    drawCheckIcon(doc, verdictBoxX + 7.5, verdictBoxY + 7.2, 3.8, COLORS.emerald);
  } else {
    drawAlertIcon(doc, verdictBoxX + 7.5, verdictBoxY + 7.2, 3.8, COLORS.rose);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(...(result.overallFeasible ? COLORS.emeraldDark : COLORS.roseDark));
  doc.text(
    result.overallFeasible ? 'PROYEK LAYAK' : 'TIDAK LAYAK',
    verdictBoxX + 14,
    verdictBoxY + 7.2,
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.4);
  doc.setTextColor(...COLORS.inkSub);
  doc.text(
    `${metrics.feasibleCriteriaCount}/4 Kriteria Terpenuhi`,
    verdictBoxX + 14,
    verdictBoxY + 11.4,
  );

  // 4 mini criteria status chips inside verdict box
  const criteriaDots = [
    { label: 'NPV', ok: result.isNpvFeasible },
    { label: 'IRR', ok: result.isIrrFeasible },
    { label: 'PB', ok: result.isPaybackFeasible },
    { label: 'PI', ok: result.isPiFeasible },
  ];
  criteriaDots.forEach((c, idx) => {
    const cx = verdictBoxX + 4 + idx * 12;
    const cy = verdictBoxY + 14.3;
    doc.setFillColor(...(c.ok ? COLORS.emeraldLight : COLORS.roseLight));
    doc.roundedRect(cx, cy, 10.6, 4.1, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.4);
    doc.setTextColor(...(c.ok ? COLORS.emeraldDark : COLORS.roseDark));
    doc.text(c.label, cx + 5.3, cy + 2.8, { align: 'center' });
  });

  // Hero Bottom Strip (4 Key Parameter Chips)
  const heroChips = [
    { label: 'Total Investasi', val: formatPdfMoney(result.totalInvestmentNominal, g, { compact: true }) },
    { label: 'WACC / Diskonto', val: formatPdfPercent(g.discountRate, 1) },
    { label: 'Tarif Pajak', val: formatPdfPercent(g.taxRate, 1) },
    { label: 'Total Pendapatan', val: formatPdfMoney(result.totalRevenueNominal, g, { compact: true }) },
  ];
  const chipW = (heroW - 10 - 9) / 4;
  heroChips.forEach((chip, idx) => {
    const cx = heroX + 5 + idx * (chipW + 3);
    const cy = heroY + 25.6;
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(cx, cy, chipW, 8.9, 1.8, 1.8, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.7);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(chip.label, cx + 2.8, cy + 3.4);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(...COLORS.ink);
    doc.text(chip.val, cx + 2.8, cy + 7.2);
  });

  // 2. FOUR KPI SPOTLIGHT CARDS (y = 60..91.5, h = 31.5mm)
  const kpiY = 60;
  const kpiH = 31.5;
  const kpiGap = 3;
  const kpiW = (CONTENT_W - kpiGap * 3) / 4;

  const kpiCards = [
    {
      title: 'NET PRESENT VALUE',
      value: formatPdfMoney(result.npv, g, { compact: true }),
      fullVal: formatPdfMoney(result.npv, g),
      sub: 'Nilai tambah bersih saat ini',
      ok: result.isNpvFeasible,
      badge: result.isNpvFeasible ? 'NPV > 0 (LAYAK)' : 'NPV <= 0 (RUGI)',
      accent: COLORS.blue,
      pillFill: result.isNpvFeasible ? COLORS.blueLight : COLORS.roseLight,
      pillText: result.isNpvFeasible ? COLORS.blue : COLORS.roseDark,
    },
    {
      title: 'INTERNAL RATE (IRR)',
      value: formatPdfPercent(result.irr.value, 1),
      fullVal:
        metrics.irrSpreadPct !== null
          ? `${metrics.irrSpreadPct >= 0 ? '+' : ''}${metrics.irrSpreadPct.toFixed(1).replace('.', ',')}% vs WACC`
          : 'Tidak konvergen',
      sub: `Batas minimum WACC ${formatPdfPercent(g.discountRate, 1)}`,
      ok: result.isIrrFeasible,
      badge: result.isIrrFeasible ? 'DI ATAS WACC' : 'DI BAWAH WACC',
      accent: COLORS.purple,
      pillFill: result.isIrrFeasible ? COLORS.purpleLight : COLORS.roseLight,
      pillText: result.isIrrFeasible ? COLORS.purple : COLORS.roseDark,
    },
    {
      title: 'PAYBACK PERIOD',
      value: sanitizePdfText(result.simplePayback.formatted),
      fullVal: `Terdiskonto: ${sanitizePdfText(result.discountedPayback.formatted)}`,
      sub: `Horizon proyek ${g.duration} tahun`,
      ok: result.isPaybackFeasible,
      badge: result.isPaybackFeasible ? 'TERCAPAI' : 'MELEWATI',
      accent: COLORS.amberBright,
      pillFill: result.isPaybackFeasible ? COLORS.amberLight : COLORS.roseLight,
      pillText: result.isPaybackFeasible ? COLORS.amber : COLORS.roseDark,
    },
    {
      title: 'PROFITABILITY INDEX',
      value: formatPdfIndex(result.pi, 2),
      fullVal:
        result.pi !== null
          ? `${unitModalLabel} modal -> ${displayCurrency === 'IDR' ? 'Rp ' : `${displayCurrency} `}${result.pi.toFixed(2).replace('.', ',')} PV`
          : 'N/A',
      sub: 'Rasio nilai kini arus kas',
      ok: result.isPiFeasible,
      badge: result.isPiFeasible ? 'PI > 1,00x' : 'PI <= 1,00x',
      accent: COLORS.emeraldBright,
      pillFill: result.isPiFeasible ? COLORS.emeraldLight : COLORS.roseLight,
      pillText: result.isPiFeasible ? COLORS.emeraldDark : COLORS.roseDark,
    },
  ];

  kpiCards.forEach((card, idx) => {
    const cx = MARGIN_X + idx * (kpiW + kpiGap);
    drawCard(doc, cx, kpiY, kpiW, kpiH, { radius: 2.8, topAccent: card.accent });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(card.title, cx + 3.5, kpiY + 6.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.2);
    doc.setTextColor(...COLORS.ink);
    doc.text(truncateTextToWidth(doc, card.value, kpiW - 7), cx + 3.5, kpiY + 13.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.1);
    doc.setTextColor(...COLORS.inkSub);
    doc.text(truncateTextToWidth(doc, card.fullVal, kpiW - 7), cx + 3.5, kpiY + 18.4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.6);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(truncateTextToWidth(doc, card.sub, kpiW - 7), cx + 3.5, kpiY + 22.1);

    drawPill(doc, cx + 3.5, kpiY + 24.8, card.badge, card.pillFill, card.pillText, {
      fontSize: 5.6,
      padX: 2.2,
      h: 4.2,
    });
  });

  // 3. KESIMPULAN EKSEKUTIF & 4 PULSE RATIOS (y = 94..123.5, h = 29.5mm)
  const conclY = 94;
  const conclH = 29.5;
  const conclLeftW = 113;
  const conclRightW = CONTENT_W - conclLeftW - 3;

  drawCard(doc, MARGIN_X, conclY, conclLeftW, conclH, { radius: 2.8 });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.ink);
  doc.text('Kesimpulan Analisis Otomatis', MARGIN_X + 4, conclY + 5.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...COLORS.inkSub);
  const conclLines = wrapClampedLines(doc, result.conclusion, conclLeftW - 8, 3);
  doc.text(conclLines, MARGIN_X + 4, conclY + 10.6);

  // Peak highlight chip inside bottom of conclusion card
  const peakRevText = metrics.peakRevenueYear
    ? `Puncak Pendapatan: Thn ${metrics.peakRevenueYear.yearIndex} (${formatPdfMoney(metrics.peakRevenueYear.amount, g, { compact: true })})`
    : 'Puncak Pendapatan: -';
  const peakCfText = metrics.peakNetCashFlowYear
    ? `Arus Kas Tertinggi: Thn ${metrics.peakNetCashFlowYear.yearIndex} (${formatPdfMoney(metrics.peakNetCashFlowYear.amount, g, { compact: true })})`
    : '';
  doc.setFillColor(...COLORS.bgCanvas);
  doc.roundedRect(MARGIN_X + 4, conclY + 21.8, conclLeftW - 8, 5.4, 1.4, 1.4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.1);
  doc.setTextColor(...COLORS.emeraldDark);
  doc.text(
    truncateTextToWidth(doc, `${peakRevText}${peakCfText ? `  |  ${peakCfText}` : ''}`, conclLeftW - 12),
    MARGIN_X + 6.5,
    conclY + 25.3,
  );

  // Right 2x2 Health Pulse Grid
  const pulseX = MARGIN_X + conclLeftW + 3;
  const pulseCellW = (conclRightW - 2.5) / 2;
  const pulseCellH = (conclH - 2.5) / 2;
  const pulseItems = [
    {
      label: 'Margin EBITDA',
      val: formatPdfPercent(metrics.avgEbitdaMarginPct, 1),
      color: COLORS.emerald,
      bg: COLORS.emeraldLight,
    },
    {
      label: 'Margin Laba Bersih',
      val: formatPdfPercent(metrics.avgNetMarginPct, 1),
      color: metrics.avgNetMarginPct >= 0 ? COLORS.blue : COLORS.roseDark,
      bg: metrics.avgNetMarginPct >= 0 ? COLORS.blueLight : COLORS.roseLight,
    },
    {
      label: 'ROI Kumulatif',
      val: formatPdfPercent(metrics.roiPct, 1),
      color: metrics.roiPct >= 0 ? COLORS.purple : COLORS.roseDark,
      bg: metrics.roiPct >= 0 ? COLORS.purpleLight : COLORS.roseLight,
    },
    {
      label: 'CAGR Pendapatan',
      val:
        metrics.revenueCagrPct !== null
          ? `${metrics.revenueCagrPct >= 0 ? '+' : ''}${formatPdfPercent(metrics.revenueCagrPct, 1)}`
          : '-',
      color: COLORS.amber,
      bg: COLORS.amberLight,
    },
  ];
  pulseItems.forEach((p, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const px = pulseX + col * (pulseCellW + 2.5);
    const py = conclY + row * (pulseCellH + 2.5);
    drawCard(doc, px, py, pulseCellW, pulseCellH, { radius: 2.2 });
    doc.setFillColor(...p.bg);
    doc.roundedRect(px + 2.5, py + 2.3, pulseCellW - 5, 4, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.6);
    doc.setTextColor(...p.color);
    doc.text(p.label, px + pulseCellW / 2, py + 5.1, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.2);
    doc.setTextColor(...COLORS.ink);
    doc.text(p.val, px + pulseCellW / 2, py + 11.3, { align: 'center' });
  });

  // 4. PAYBACK TIMELINE METER & TARGET BEP OPERASIONAL (y = 126..151.5, h = 25.5mm)
  drawPaybackTimelineCard(
    doc,
    state,
    result,
    metrics.paybackHorizonRatioPct,
    metrics.remainingProductiveYears,
    MARGIN_X,
    126,
    conclLeftW,
    25.5,
  );
  drawOperationalBepCard(
    doc,
    state,
    bepReport,
    MARGIN_X + conclLeftW + 3,
    126,
    conclRightW,
    25.5,
  );

  // 5. TWO VECTOR CHARTS SIDE-BY-SIDE (y = 154..218, h = 64mm)
  const chartW = (CONTENT_W - 3) / 2;
  drawRevenueVsCostChart(doc, state, result, MARGIN_X, 154, chartW, 64);
  drawCumulativeCurveChart(doc, state, result, MARGIN_X + chartW + 3, 154, chartW, 64);

  // 6. AKUMULASI NOMINAL & PROPORSI KEUANGAN (y = 220.5..274.5, h = 54mm)
  const summaryY = 220.5;
  const summaryH = 54;
  drawCard(doc, MARGIN_X, summaryY, CONTENT_W, summaryH, { radius: 3 });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.ink);
  doc.text(`Rekap Nilai Nominal Selama ${g.duration} Tahun Proyeksi`, MARGIN_X + 4.5, summaryY + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text(
    'Perbandingan skala nominal antara modal awal, pendapatan kotor, beban operasional, pajak, dan keuntungan bersih',
    MARGIN_X + 4.5,
    summaryY + 10.2,
  );

  const totalTax = result.cashFlows.reduce((s, cf) => s + cf.tax, 0);
  const endingCumCf = result.cashFlows[result.cashFlows.length - 1]?.cumulativeCashFlow ?? 0;
  const revBase = Math.max(1, result.totalRevenueNominal);
  const summaryRows: Array<{ label: string; value: number; ratioLabel: string; color: Rgb }> = [
    {
      label: 'Total Investasi & Modal Kerja',
      value: result.totalInvestmentNominal,
      ratioLabel: `${((result.totalInvestmentNominal / revBase) * 100).toFixed(1).replace('.', ',')}% dari rev`,
      color: COLORS.amberBright,
    },
    {
      label: 'Total Pendapatan Kotor',
      value: result.totalRevenueNominal,
      ratioLabel: '100,0% basis',
      color: COLORS.emeraldBright,
    },
    {
      label: 'Total Biaya Operasional',
      value: result.totalOpexNominal,
      ratioLabel: `${metrics.operatingRatioPct.toFixed(1).replace('.', ',')}% rasio beban`,
      color: COLORS.purple,
    },
    {
      label: `Total Pajak Penghasilan (${formatPdfPercent(g.taxRate, 1)})`,
      value: totalTax,
      ratioLabel: `${((totalTax / revBase) * 100).toFixed(1).replace('.', ',')}% dari rev`,
      color: COLORS.inkMuted,
    },
    {
      label: 'Total Laba Bersih Kumulatif',
      value: result.totalNetProfitNominal,
      ratioLabel: `Arus Kas Akhir: ${formatPdfMoney(endingCumCf, g, { compact: true })}`,
      color: result.totalNetProfitNominal >= 0 ? COLORS.blue : COLORS.rose,
    },
  ];

  const maxRowAbs = Math.max(1, ...summaryRows.map((r) => Math.abs(r.value)));
  let barRowY = summaryY + 15.8;
  summaryRows.forEach((row) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...COLORS.ink);
    doc.text(row.label, MARGIN_X + 4.5, barRowY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(row.ratioLabel, MARGIN_X + 128, barRowY, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...(row.value < 0 ? COLORS.roseDark : COLORS.ink));
    doc.text(formatPdfMoney(row.value, g), PAGE_W - MARGIN_X - 4.5, barRowY, { align: 'right' });

    const trackX = MARGIN_X + 4.5;
    const trackW = CONTENT_W - 9;
    doc.setFillColor(...COLORS.track);
    doc.roundedRect(trackX, barRowY + 1.4, trackW, 2.2, 0.9, 0.9, 'F');
    const fillW = Math.max(2, (Math.abs(row.value) / maxRowAbs) * trackW);
    doc.setFillColor(...row.color);
    doc.roundedRect(trackX, barRowY + 1.4, fillW, 2.2, 0.9, 0.9, 'F');

    barRowY += 7.5;
  });

  drawFooter(doc, state, 1, 2);

  // ============================================================================
  // HALAMAN 2: STRUKTUR KOMPONEN (DONUT), SKENARIO & MATRIKS RISIKO
  // ============================================================================
  doc.addPage();
  drawCanvasBackground(doc);

  // 0. CORPORATE PARTNER LOGO STRIP (y = 7.5..18)
  drawPdfCorporateLogoBar(doc, MARGIN_X, 7.5, CONTENT_W, {
    rightBadgeText: 'HALAMAN 2 | STRUKTUR & RISIKO',
    rightBadgeFill: COLORS.slateDark,
  });

  // 1. SLIM SECTION BANNER (y = 20..32.5, h = 12.5mm)
  doc.setFillColor(...COLORS.slateDark);
  doc.roundedRect(MARGIN_X, 20, CONTENT_W, 12.5, 3, 3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.setTextColor(...COLORS.cyan);
  doc.text('BEDAH KOMPONEN, SKENARIO, RASIO TAHUNAN & PETA RISIKO', MARGIN_X + 5, 24.4);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...COLORS.white);
  doc.text(truncateTextToWidth(doc, projectTitle, 130), MARGIN_X + 5, 29.9);

  drawPill(
    doc,
    PAGE_W - MARGIN_X - 38,
    23.8,
    result.overallFeasible ? 'PROYEK LAYAK' : 'TIDAK LAYAK',
    result.overallFeasible ? COLORS.emerald : COLORS.rose,
    COLORS.white,
    { fontSize: 6.4, padX: 3.5, h: 4.8 },
  );

  // 2. THREE VECTOR DONUT CARDS (y = 34.5..93.5, h = 59mm)
  const donutY = 34.5;
  const donutH = 59;
  const donutGap = 3;
  const donutW = (CONTENT_W - donutGap * 2) / 3;

  drawDriverDonutCard(
    doc,
    'Sumber Pendapatan',
    'Kontribusi tiap lini usaha',
    metrics.revenueDrivers,
    g,
    COLORS.emeraldBright,
    MARGIN_X,
    donutY,
    donutW,
    donutH,
  );
  drawDriverDonutCard(
    doc,
    'Struktur Biaya Ops',
    'Porsi pengeluaran operasional',
    metrics.opexDrivers,
    g,
    COLORS.amberBright,
    MARGIN_X + donutW + donutGap,
    donutY,
    donutW,
    donutH,
  );
  drawDriverDonutCard(
    doc,
    'Alokasi Investasi',
    'Sebaran CapEx & modal kerja',
    metrics.investmentDrivers,
    g,
    COLORS.blue,
    MARGIN_X + (donutW + donutGap) * 2,
    donutY,
    donutW,
    donutH,
  );

  // 3. ANALISA 3 SKENARIO (y = 95.5..146.5, h = 51mm)
  const scenY = 95.5;
  const scenH = 51;
  drawCard(doc, MARGIN_X, scenY, CONTENT_W, scenH, { radius: 3 });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...COLORS.ink);
  doc.text('Simulasi 3 Skenario (Uji Ketahanan Bisnis)', MARGIN_X + 4.5, scenY + 5.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.1);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text(
    'Dampak perubahan pendapatan & biaya terhadap kelayakan finansial proyek',
    MARGIN_X + 4.5,
    scenY + 8.7,
  );

  drawScenarioNpvMiniChart(
    doc,
    state,
    metrics.scenarios,
    MARGIN_X + 4.5,
    scenY + 10.8,
    63,
    38,
  );

  // 3 Scenario comparison cards on right
  const scenCardsX = MARGIN_X + 71;
  const scenCardW = (CONTENT_W - 75.5 - 4) / 3;
  const scenCardH = 38;
  const scenCardTop = scenY + 10.8;

  metrics.scenarios.forEach(({ config, result: sRes }, idx) => {
    const sx = scenCardsX + idx * (scenCardW + 2);
    const accent: Rgb =
      config.key === 'pessimistic'
        ? COLORS.rose
        : config.key === 'optimistic'
          ? COLORS.emeraldBright
          : COLORS.blue;
    drawCard(doc, sx, scenCardTop, scenCardW, scenCardH, {
      radius: 2.4,
      topAccent: accent,
      fill: config.key === 'moderate' ? COLORS.blueLight : COLORS.white,
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.ink);
    doc.text(config.label, sx + 3, scenCardTop + 5.6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.2);
    doc.setTextColor(...COLORS.inkMuted);
    const revSign = config.revenueDeltaPct >= 0 ? '+' : '';
    const opSign = config.opexDeltaPct >= 0 ? '+' : '';
    doc.text(
      `Rev ${revSign}${config.revenueDeltaPct}% | Cost ${opSign}${config.opexDeltaPct}%`,
      sx + 3,
      scenCardTop + 8.9,
    );

    drawPill(
      doc,
      sx + 3,
      scenCardTop + 10.7,
      sRes.overallFeasible ? 'LAYAK' : 'TIDAK LAYAK',
      sRes.overallFeasible ? COLORS.emeraldLight : COLORS.roseLight,
      sRes.overallFeasible ? COLORS.emeraldDark : COLORS.roseDark,
      { fontSize: 5.1, padX: 1.9, h: 3.4 },
    );

    const rows: Array<{ k: string; v: string }> = [
      { k: 'NPV', v: formatPdfMoney(sRes.npv, g, { compact: true }) },
      { k: 'IRR', v: formatPdfPercent(sRes.irr.value, 1) },
      { k: 'Payback', v: sanitizePdfText(sRes.simplePayback.formatted) },
      { k: 'PI', v: formatPdfIndex(sRes.pi, 2) },
    ];
    let ry = scenCardTop + 18.2;
    rows.forEach((r) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.7);
      doc.setTextColor(...COLORS.inkMuted);
      doc.text(r.k, sx + 3, ry);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6);
      doc.setTextColor(...COLORS.ink);
      doc.text(truncateTextToWidth(doc, r.v, scenCardW - 14), sx + scenCardW - 3, ry, {
        align: 'right',
      });

      doc.setDrawColor(...COLORS.borderSoft);
      doc.setLineWidth(0.2);
      doc.line(sx + 3, ry + 1.4, sx + scenCardW - 3, ry + 1.4);
      ry += 4.9;
    });
  });

  // 3.5 RINGKASAN RASIO KEUANGAN TAHUNAN (y = 148.5..177, h = 28.5mm)
  const ratioY = 148.5;
  const ratioH = 28.5;
  drawCard(doc, MARGIN_X, ratioY, CONTENT_W, ratioH, {
    radius: 2.8,
    topAccent: COLORS.cyan,
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.ink);
  doc.text('Rasio Keuangan Tahunan (Rata-rata Operasional)', MARGIN_X + 4.5, ratioY + 5.4);

  const bestYrLabel = ratiosReport.summary.bestMarginYear
    ? `Margin Terbaik: Thn ${ratiosReport.summary.bestMarginYear.yearIndex} (${formatPdfPercent(ratiosReport.summary.bestMarginYear.netMarginPct, 1)})`
    : 'Margin Terbaik: -';
  const trendVal = ratiosReport.summary.marginTrendDeltaPct;
  const trendLabel =
    trendVal !== null
      ? `Tren Net Margin: ${trendVal >= 0 ? '+' : ''}${formatPdfPercent(trendVal, 1)}`
      : '';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.8);
  doc.setTextColor(...COLORS.inkMuted);
  doc.text(
    truncateTextToWidth(
      doc,
      trendLabel ? `${bestYrLabel}  |  ${trendLabel}` : bestYrLabel,
      98,
    ),
    MARGIN_X + CONTENT_W - 4.5,
    ratioY + 5.4,
    { align: 'right' },
  );

  const ratioBoxes = [
    {
      label: 'EBITDA Margin',
      val: formatPdfPercent(ratiosReport.summary.avgEbitdaMarginPct, 1),
      sub: `EBIT Avg: ${formatPdfPercent(ratiosReport.summary.avgEbitMarginPct, 1)}`,
      accent: COLORS.emerald,
      bg: COLORS.emeraldLight,
    },
    {
      label: 'Net Profit Margin',
      val: formatPdfPercent(ratiosReport.summary.avgNetMarginPct, 1),
      sub:
        trendVal !== null
          ? `Tren: ${trendVal >= 0 ? '+' : ''}${formatPdfPercent(trendVal, 1)}`
          : 'Laba bersih / rev',
      accent:
        (ratiosReport.summary.avgNetMarginPct ?? 0) >= 0 ? COLORS.blue : COLORS.roseDark,
      bg: (ratiosReport.summary.avgNetMarginPct ?? 0) >= 0 ? COLORS.blueLight : COLORS.roseLight,
    },
    {
      label: 'Rasio BOPO',
      val: formatPdfPercent(ratiosReport.summary.avgOperatingRatioPct, 1),
      sub: 'Beban ops / pendapatan',
      accent: COLORS.amber,
      bg: COLORS.amberLight,
    },
    {
      label: 'ROIC Rata-rata',
      val: formatPdfPercent(ratiosReport.summary.avgRoicPct, 1),
      sub: `ROA Avg: ${formatPdfPercent(ratiosReport.summary.avgRoaPct, 1)}`,
      accent: COLORS.purple,
      bg: COLORS.purpleLight,
    },
    {
      label: 'Konversi Kas',
      val: formatPdfPercent(ratiosReport.summary.avgCashConversionPct, 1),
      sub: `CapEx Ret: ${formatPdfPercent(ratiosReport.summary.avgCapexReturnPct, 1)}`,
      accent: COLORS.cyan,
      bg: COLORS.bgCanvas,
    },
  ];
  const rBoxGap = 2.4;
  const rBoxW = (CONTENT_W - 9 - rBoxGap * 4) / 5;
  const rBoxY = ratioY + 8.2;
  const rBoxH = 17.8;

  ratioBoxes.forEach((rb, idx) => {
    const bx = MARGIN_X + 4.5 + idx * (rBoxW + rBoxGap);
    drawCard(doc, bx, rBoxY, rBoxW, rBoxH, { radius: 2, border: COLORS.borderSoft });

    doc.setFillColor(...rb.bg);
    doc.roundedRect(bx + 2, rBoxY + 1.8, rBoxW - 4, 3.6, 0.8, 0.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.3);
    doc.setTextColor(...rb.accent);
    doc.text(rb.label, bx + rBoxW / 2, rBoxY + 4.4, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.6);
    doc.setTextColor(...COLORS.ink);
    doc.text(rb.val, bx + rBoxW / 2, rBoxY + 10.6, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.1);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(truncateTextToWidth(doc, rb.sub, rBoxW - 4), bx + rBoxW / 2, rBoxY + 15.1, {
      align: 'center',
    });
  });

  // 3.75 KARTU BATAS AMAN PROYEK: SWITCHING VALUE & MARGIN OF SAFETY (y = 179..205.5, h = 26.5mm)
  drawSafetyThresholdCard(doc, state, result, bepReport, MARGIN_X, 179, CONTENT_W, 26.5);

  // 4. PROFIL BISNIS & MATRIKS RISIKO (y = 207.5..281.5, h = 74mm)
  const bottomY = 207.5;
  const bottomH = 74;
  const leftNoteW = 86;
  const rightRiskW = CONTENT_W - leftNoteW - 3;

  // Left: Profil Bisnis & Asumsi Strategis
  drawCard(doc, MARGIN_X, bottomY, leftNoteW, bottomH, { radius: 3 });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.ink);
  doc.text('Profil Bisnis & Asumsi Kunci', MARGIN_X + 4.5, bottomY + 5.6);

  const lcfLabel = g.enableLossCarryForward ? 'Aktif (Kompensasi Rugi Fiskal)' : 'Nonaktif';
  const wcLabel = g.returnWorkingCapital ? 'Dikembalikan di akhir proyek' : 'Tidak dikembalikan';
  const revShareLabel = g.enableRevenueSharing
    ? `${formatPdfPercent(g.revenueSharingRate ?? 0, 1)} dari pendapatan`
    : 'Tidak ada';

  const noteSections: Array<{ label: string; body: string; maxLines: number }> = [
    {
      label: 'Asumsi Bisnis & Ruang Lingkup',
      body:
        state.notes?.businessAssumptions?.trim() ||
        `Proyek ${projectTitle} dirancang dengan durasi ${g.duration} tahun, total belanja modal ${formatPdfMoney(result.totalInvestmentNominal, g, { compact: true })}, dan estimasi pendapatan ${formatPdfMoney(result.totalRevenueNominal, g, { compact: true })}.`,
      maxLines: 2,
    },
    {
      label: 'Target Pasar & Posisi Bisnis',
      body:
        state.notes?.targetMarket?.trim() ||
        'Segmen pasar utama sesuai lini pendapatan dan kapasitas operasional yang direncanakan.',
      maxLines: 2,
    },
    {
      label: 'Parameter Finansial & Pajak',
      body: `WACC ${formatPdfPercent(g.discountRate, 1)}, Pajak ${formatPdfPercent(g.taxRate, 1)}, Tax LCF: ${lcfLabel}, Modal Kerja: ${wcLabel}, Bagi Hasil: ${revShareLabel}.`,
      maxLines: 2,
    },
    {
      label: 'Rekomendasi Eksekutif',
      body: result.conclusion,
      maxLines: 2,
    },
  ];

  let ny = bottomY + 10.5;
  noteSections.forEach((sec) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.1);
    doc.setTextColor(...COLORS.blue);
    doc.text(sec.label, MARGIN_X + 4.5, ny);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.9);
    doc.setTextColor(...COLORS.inkSub);
    const lines = wrapClampedLines(doc, sec.body, leftNoteW - 9, sec.maxLines);
    doc.text(lines, MARGIN_X + 4.5, ny + 3.2);
    ny += 3.9 + lines.length * 2.7 + 2.0;
  });

  // Right: Matriks Risiko & Mitigasi
  const rx = MARGIN_X + leftNoteW + 3;
  drawCard(doc, rx, bottomY, rightRiskW, bottomH, { radius: 3 });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.ink);
  doc.text('Peta Risiko & Strategi Mitigasi', rx + 4.5, bottomY + 5.6);

  const userRisks = state.notes?.risks ?? [];
  const severityOrder: Record<RiskLevel, number> = { Tinggi: 0, Sedang: 1, Rendah: 2 };
  const sortedRisks: Array<{ level: RiskLevel; title: string; mitigation: string }> =
    userRisks.length > 0
      ? [...userRisks]
          .sort((a: RiskNote, b: RiskNote) => severityOrder[a.level] - severityOrder[b.level])
          .map((r) => ({
            level: r.level,
            title: (r.risk ?? '').trim() || 'Risiko Proyek',
            mitigation: (r.mitigation ?? '').trim() || 'Pantau berkala & siapkan rencana kontinjensi.',
          }))
      : buildAutoWatchpoints(state, result, metrics.operatingRatioPct, metrics.irrSpreadPct);

  const countHigh =
    userRisks.length > 0
      ? metrics.riskCounts.Tinggi
      : sortedRisks.filter((r) => r.level === 'Tinggi').length;
  const countMed =
    userRisks.length > 0
      ? metrics.riskCounts.Sedang
      : sortedRisks.filter((r) => r.level === 'Sedang').length;
  const countLow =
    userRisks.length > 0
      ? metrics.riskCounts.Rendah
      : sortedRisks.filter((r) => r.level === 'Rendah').length;

  // Risk severity count pills
  let rpx = rx + 4.5;
  rpx += drawPill(doc, rpx, bottomY + 8.1, `Tinggi: ${countHigh}`, COLORS.roseLight, COLORS.roseDark, {
    fontSize: 5.5,
    padX: 2.1,
    h: 3.9,
  }) + 2;
  rpx += drawPill(doc, rpx, bottomY + 8.1, `Sedang: ${countMed}`, COLORS.amberLight, COLORS.amber, {
    fontSize: 5.5,
    padX: 2.1,
    h: 3.9,
  }) + 2;
  drawPill(doc, rpx, bottomY + 8.1, `Rendah: ${countLow}`, COLORS.emeraldLight, COLORS.emeraldDark, {
    fontSize: 5.5,
    padX: 2.1,
    h: 3.9,
  });

  if (userRisks.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(5.3);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text('(Sorotan otomatis sensitivitas model)', rx + rightRiskW - 4.5, bottomY + 10.8, {
      align: 'right',
    });
  }

  // Up to 4 risk cards
  const visibleRisks = sortedRisks.slice(0, 4);
  let rCardY = bottomY + 13.7;
  const rCardH = 13.1;

  visibleRisks.forEach((risk) => {
    const levelBg: Rgb =
      risk.level === 'Tinggi'
        ? COLORS.roseLight
        : risk.level === 'Sedang'
          ? COLORS.amberLight
          : COLORS.emeraldLight;
    const levelTxt: Rgb =
      risk.level === 'Tinggi'
        ? COLORS.roseDark
        : risk.level === 'Sedang'
          ? COLORS.amber
          : COLORS.emeraldDark;
    const stripe: Rgb =
      risk.level === 'Tinggi'
        ? COLORS.rose
        : risk.level === 'Sedang'
          ? COLORS.amberBright
          : COLORS.emeraldBright;

    doc.setFillColor(...COLORS.bgCanvas);
    doc.setDrawColor(...COLORS.borderSoft);
    doc.setLineWidth(0.25);
    doc.roundedRect(rx + 4.5, rCardY, rightRiskW - 9, rCardH, 1.8, 1.8, 'FD');

    // Left colored stripe
    doc.setFillColor(...stripe);
    doc.roundedRect(rx + 4.5, rCardY, 1.7, rCardH, 0.8, 0.8, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(...COLORS.ink);
    doc.text(truncateTextToWidth(doc, risk.title, rightRiskW - 34), rx + 8.2, rCardY + 4.1);

    drawPill(doc, rx + rightRiskW - 22.5, rCardY + 1.3, risk.level.toUpperCase(), levelBg, levelTxt, {
      fontSize: 4.9,
      padX: 1.9,
      h: 3.4,
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.6);
    doc.setTextColor(...COLORS.inkSub);
    const mitLines = wrapClampedLines(doc, `Mitigasi: ${risk.mitigation}`, rightRiskW - 15, 2);
    doc.text(mitLines, rx + 8.2, rCardY + 7.6);

    rCardY += rCardH + 1.1;
  });

  if (sortedRisks.length > 4) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(5.4);
    doc.setTextColor(...COLORS.inkMuted);
    doc.text(
      `+ ${sortedRisks.length - 4} risiko lainnya terdokumentasi di Laporan PDF lengkap.`,
      rx + 4.5,
      bottomY + bottomH - 1.9,
    );
  }

  drawFooter(doc, state, 2, 2);

  return doc;
}
