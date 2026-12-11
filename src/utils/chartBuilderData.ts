import type {
  CustomChartConfig,
  CustomChartPalette,
  CustomChartPreset,
  CustomChartType,
  FeasibilityResult,
  ProjectState,
} from '../types/feasibility';
import { computeItemDepreciation } from './feasibilityEngine';

export interface ChartMetricOption {
  key: string;
  label: string;
  group: 'Ringkasan Arus Kas' | 'Sumber Pendapatan' | 'Biaya Operasional' | 'Investasi (CapEx)';
}

export const CHART_PALETTES: Record<
  CustomChartPalette,
  { label: string; colors: string[] }
> = {
  ios: {
    label: 'iOS Finansial',
    colors: ['#007AFF', '#34C759', '#FF9500', '#AF52DE', '#00C7BE', '#FF3B30', '#5856D6'],
  },
  emerald: {
    label: 'Zamrud & Teal',
    colors: ['#10B981', '#0D9488', '#0284C7', '#6366F1', '#84CC16', '#14B8A6', '#059669'],
  },
  sunset: {
    label: 'Hangat & Amber',
    colors: ['#F59E0B', '#EA580C', '#EC4899', '#8B5CF6', '#EF4444', '#F97316', '#D97706'],
  },
  ocean: {
    label: 'Biru Samudra',
    colors: ['#2563EB', '#0EA5E9', '#6366F1', '#06B6D4', '#3B82F6', '#4F46E5', '#0284C7'],
  },
};

export const CHART_PRESET_METADATA: Record<
  CustomChartPreset,
  {
    label: string;
    description: string;
    defaultTitle: string;
    defaultType: CustomChartType;
    includeYearZero: boolean;
  }
> = {
  cashflow_overview: {
    label: 'Kinerja Arus Kas',
    description: 'Pendapatan, Biaya Operasional, EBITDA & Laba Bersih per tahun',
    defaultTitle: 'Kinerja Pendapatan, EBITDA & Laba Bersih',
    defaultType: 'bar',
    includeYearZero: false,
  },
  revenue_breakdown: {
    label: 'Komposisi Pendapatan',
    description: 'Kontribusi masing-masing sumber pendapatan proyek',
    defaultTitle: 'Komposisi Pendapatan per Sumber',
    defaultType: 'stacked_bar',
    includeYearZero: false,
  },
  opex_breakdown: {
    label: 'Struktur Biaya Operasional',
    description: 'Rincian pos biaya operasional & revenue sharing',
    defaultTitle: 'Struktur Biaya Operasional per Pos',
    defaultType: 'donut',
    includeYearZero: false,
  },
  investment_breakdown: {
    label: 'Alokasi Modal & Investasi',
    description: 'Proporsi belanja aset (CapEx) dan modal kerja awal',
    defaultTitle: 'Alokasi Investasi Aset & Modal Kerja',
    defaultType: 'donut',
    includeYearZero: true,
  },
  pv_analysis: {
    label: 'Nilai Waktu Uang (PV)',
    description: 'Arus Kas Bersih, Present Value & NPV Berjalan (Thn 0–N)',
    defaultTitle: 'Tren Arus Kas Bersih & PV Kumulatif',
    defaultType: 'area',
    includeYearZero: true,
  },
  custom: {
    label: 'Pilih Seri Bebas',
    description: 'Kombinasikan metrik keuangan apa pun sesuai kebutuhan',
    defaultTitle: 'Grafik Analisis Kustom',
    defaultType: 'bar',
    includeYearZero: false,
  },
};

export function getAvailableChartMetrics(state: ProjectState): ChartMetricOption[] {
  const summaryMetrics: ChartMetricOption[] = [
    { key: 'totalRevenue', label: 'Total Pendapatan', group: 'Ringkasan Arus Kas' },
    { key: 'totalOpex', label: 'Total Biaya Operasional', group: 'Ringkasan Arus Kas' },
    { key: 'ebitda', label: 'EBITDA', group: 'Ringkasan Arus Kas' },
    { key: 'depreciation', label: 'Penyusutan', group: 'Ringkasan Arus Kas' },
    { key: 'tax', label: 'Pajak Penghasilan', group: 'Ringkasan Arus Kas' },
    { key: 'netIncome', label: 'Laba Bersih', group: 'Ringkasan Arus Kas' },
    { key: 'investmentOutflow', label: 'Pengeluaran Investasi & Modal Kerja', group: 'Ringkasan Arus Kas' },
    { key: 'operatingCashFlow', label: 'Arus Kas Operasional', group: 'Ringkasan Arus Kas' },
    { key: 'netCashFlow', label: 'Arus Kas Bersih (Net CF)', group: 'Ringkasan Arus Kas' },
    { key: 'cumulativeCashFlow', label: 'Arus Kas Kumulatif', group: 'Ringkasan Arus Kas' },
    { key: 'pvCashFlow', label: 'PV Arus Kas', group: 'Ringkasan Arus Kas' },
    { key: 'cumulativePv', label: 'PV Kumulatif (NPV Berjalan)', group: 'Ringkasan Arus Kas' },
  ];

  const revenueMetrics: ChartMetricOption[] = state.revenues.map((item, idx) => ({
    key: `rev:${item.id}`,
    label: item.name.trim() || `Sumber Pendapatan ${idx + 1}`,
    group: 'Sumber Pendapatan',
  }));

  const opexMetrics: ChartMetricOption[] = state.opex.map((item, idx) => ({
    key: `opex:${item.id}`,
    label: item.name.trim() || `Biaya Operasional ${idx + 1}`,
    group: 'Biaya Operasional',
  }));

  if (state.general.enableRevenueSharing) {
    opexMetrics.push({
      key: 'revenueSharing',
      label: 'Biaya Revenue Sharing',
      group: 'Biaya Operasional',
    });
  }

  const investmentMetrics: ChartMetricOption[] = state.investments.map((item, idx) => ({
    key: `inv:${item.id}`,
    label: item.name.trim() || `Investasi ${idx + 1}`,
    group: 'Investasi (CapEx)',
  }));

  if ((state.general.initialWorkingCapital ?? 0) > 0) {
    investmentMetrics.push({
      key: 'workingCapitalInitial',
      label: 'Modal Kerja Awal',
      group: 'Investasi (CapEx)',
    });
  }

  return [...summaryMetrics, ...revenueMetrics, ...opexMetrics, ...investmentMetrics];
}

export function getPresetSeriesKeys(
  preset: CustomChartPreset,
  state: ProjectState,
): string[] {
  switch (preset) {
    case 'cashflow_overview':
      return ['totalRevenue', 'totalOpex', 'ebitda', 'netIncome'];
    case 'revenue_breakdown': {
      const keys = state.revenues.map((r) => `rev:${r.id}`);
      return keys.length > 0 ? keys : ['totalRevenue'];
    }
    case 'opex_breakdown': {
      const keys = state.opex.map((o) => `opex:${o.id}`);
      if (state.general.enableRevenueSharing) keys.push('revenueSharing');
      return keys.length > 0 ? keys : ['totalOpex'];
    }
    case 'investment_breakdown': {
      const keys = state.investments.map((inv) => `inv:${inv.id}`);
      if ((state.general.initialWorkingCapital ?? 0) > 0) {
        keys.push('workingCapitalInitial');
      }
      return keys.length > 0 ? keys : ['investmentOutflow'];
    }
    case 'pv_analysis':
      return ['netCashFlow', 'pvCashFlow', 'cumulativePv'];
    case 'custom':
    default:
      return ['totalRevenue', 'totalOpex', 'netCashFlow'];
  }
}

export function createCustomChartFromPreset(
  preset: CustomChartPreset,
  state: ProjectState,
  overrides?: Partial<CustomChartConfig>,
): CustomChartConfig {
  const meta = CHART_PRESET_METADATA[preset];
  return {
    id: `chart-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: meta.defaultTitle,
    chartType: meta.defaultType,
    preset,
    seriesKeys: getPresetSeriesKeys(preset, state),
    includeYearZero: meta.includeYearZero,
    palette: 'ios',
    showGrid: true,
    showLegend: true,
    ...overrides,
  };
}

function getInvestmentOutflowsMap(
  state: ProjectState,
): Map<string, number[]> {
  const duration = Math.max(1, Math.min(30, Math.round(state.general.duration || 1)));
  const map = new Map<string, number[]>();
  for (const item of state.investments) {
    const sched = computeItemDepreciation(item, duration);
    map.set(`inv:${item.id}`, sched.investmentOutflowByYear);
  }
  const wc = new Array(duration + 1).fill(0);
  wc[0] = Math.max(0, state.general.initialWorkingCapital || 0);
  map.set('workingCapitalInitial', wc);
  return map;
}

export interface BuiltSeriesMeta {
  key: string;
  label: string;
  color: string;
}

export interface BuiltChartDataset {
  series: BuiltSeriesMeta[];
  timeSeriesData: Array<Record<string, string | number>>;
  donutData: Array<{ name: string; value: number; color: string }>;
}

export function buildCustomChartDataset(
  config: CustomChartConfig,
  state: ProjectState,
  result: FeasibilityResult,
): BuiltChartDataset {
  const available = getAvailableChartMetrics(state);
  const labelMap = new Map(available.map((m) => [m.key, m.label]));
  const paletteColors = (CHART_PALETTES[config.palette] ?? CHART_PALETTES.ios).colors;
  const invMap = getInvestmentOutflowsMap(state);

  const activeKeys = config.seriesKeys.filter((key) => labelMap.has(key));
  const series: BuiltSeriesMeta[] = activeKeys.map((key, idx) => ({
    key,
    label: labelMap.get(key) ?? key,
    color: paletteColors[idx % paletteColors.length],
  }));

  const rowsToUse = config.includeYearZero
    ? result.cashFlows
    : result.cashFlows.filter((cf) => cf.yearIndex >= 1);

  const timeSeriesData = rowsToUse.map((cf) => {
    const row: Record<string, string | number> = {
      name: `Thn ${cf.yearIndex}`,
      calendarYear: String(cf.calendarYear),
    };

    for (const s of series) {
      let rawVal = 0;
      if (s.key.startsWith('rev:')) {
        const id = s.key.slice(4);
        rawVal = cf.revenuesBySource.find((r) => r.id === id)?.amount ?? 0;
      } else if (s.key.startsWith('opex:')) {
        const id = s.key.slice(5);
        rawVal = cf.opexByItem.find((o) => o.id === id)?.amount ?? 0;
      } else if (s.key.startsWith('inv:') || s.key === 'workingCapitalInitial') {
        rawVal = invMap.get(s.key)?.[cf.yearIndex] ?? 0;
      } else {
        const val = cf[s.key as keyof typeof cf];
        rawVal = typeof val === 'number' && Number.isFinite(val) ? val : 0;
      }
      row[s.key] = Math.round(rawVal);
    }

    return row;
  });

  // Donut breakdown sums each series across selected rows (using positive values)
  const donutData = series
    .map((s) => {
      const total = timeSeriesData.reduce((sum, row) => {
        const val = Number(row[s.key] ?? 0);
        return sum + Math.max(0, val);
      }, 0);
      return {
        name: s.label,
        value: Math.round(total),
        color: s.color,
      };
    })
    .filter((item) => item.value > 0);

  return {
    series,
    timeSeriesData,
    donutData,
  };
}

export function exportChartSvgToPng(
  containerEl: HTMLElement | null,
  title: string,
  isDark: boolean,
): Promise<boolean> {
  return new Promise((resolve) => {
    if (!containerEl) {
      resolve(false);
      return;
    }

    const svgEl = containerEl.querySelector('svg.recharts-surface') ?? containerEl.querySelector('svg');
    if (!svgEl) {
      resolve(false);
      return;
    }

    const rect = svgEl.getBoundingClientRect();
    const width = Math.max(640, Math.round(rect.width) || 800);
    const height = Math.max(340, Math.round(rect.height) || 380);
    const headerPad = 56;
    const padX = 24;
    const padBottom = 24;
    const totalW = width + padX * 2;
    const totalH = height + headerPad + padBottom;

    const cloned = svgEl.cloneNode(true) as SVGSVGElement;
    cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    cloned.setAttribute('width', String(width));
    cloned.setAttribute('height', String(height));

    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(cloned);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = totalW * scale;
      canvas.height = totalH * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        resolve(false);
        return;
      }

      ctx.scale(scale, scale);
      ctx.fillStyle = isDark ? '#1C1C1E' : '#FFFFFF';
      ctx.fillRect(0, 0, totalW, totalH);

      // Draw chart title at top
      ctx.fillStyle = isDark ? '#FFFFFF' : '#1C1C1E';
      ctx.font = 'bold 17px -apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", sans-serif';
      ctx.fillText(title.trim() || 'Grafik Studi Kelayakan', padX, 34);

      ctx.drawImage(img, padX, headerPad, width, height);
      URL.revokeObjectURL(url);

      const safeFilename = (title.trim() || 'grafik-kelayakan')
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '');

      const pngUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = pngUrl;
      link.download = `${safeFilename || 'grafik'}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      resolve(true);
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(false);
    };

    img.src = url;
  });
}
