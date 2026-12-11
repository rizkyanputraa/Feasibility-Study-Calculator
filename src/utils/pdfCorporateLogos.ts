import type { jsPDF } from 'jspdf';

type Rgb = [number, number, number];
export type CorporateLogoKey = 'danantara' | 'ptpn3' | 'ptpn1';

interface LogoSpec {
  key: CorporateLogoKey;
  alias: string;
  src: string;
  naturalWidth: number;
  naturalHeight: number;
  fallbackLabel: string;
}

const CORPORATE_LOGOS: Record<CorporateLogoKey, LogoSpec> = {
  danantara: {
    key: 'danantara',
    alias: 'corp-logo-danantara',
    src: '/assets/aistudio/images_90114be0.png',
    naturalWidth: 1109,
    naturalHeight: 276,
    fallbackLabel: 'Danantara Indonesia',
  },
  ptpn3: {
    key: 'ptpn3',
    alias: 'corp-logo-ptpn3',
    src: '/assets/aistudio/Logo_Holding_Perkebunan_Nusantara_III_d2d2e381.png',
    naturalWidth: 2959,
    naturalHeight: 1466,
    fallbackLabel: 'PTPN III',
  },
  ptpn1: {
    key: 'ptpn1',
    alias: 'corp-logo-ptpn1',
    src: '/assets/aistudio/ptpn-iii-3-holding-perkebunan-nusantara-pabrik-teh-kelapa-sawit-kopi-karet-tebu-indonesia-logo-ptpn-i_1a7ae7dd.png',
    naturalWidth: 1093,
    naturalHeight: 1094,
    fallbackLabel: 'PTPN I',
  },
};

const logoCache: Partial<Record<CorporateLogoKey, string | Uint8Array>> = {};
let preloadPromise: Promise<void> | null = null;

async function loadBrowserLogoAsCrispWhitePng(spec: LogoSpec): Promise<string | Uint8Array | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  // Composite onto pure white canvas at high print resolution (~500 DPI at 9mm height)
  // so indexed PNG transparency never renders black in PDF readers and keeps PDF size compact.
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Failed to load ${spec.src}`));
      el.src = spec.src;
    });

    const natW = img.naturalWidth || spec.naturalWidth;
    const natH = img.naturalHeight || spec.naturalHeight;
    const targetH = 220;
    const targetW = Math.max(1, Math.round((natW / natH) * targetH));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      return canvas.toDataURL('image/png');
    }
  } catch {
    // Fallback to raw fetch below
  }

  try {
    const res = await fetch(spec.src);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

export function registerPdfCorporateLogos(
  logos: Partial<Record<CorporateLogoKey, string | Uint8Array>>,
): void {
  if (logos.danantara) logoCache.danantara = logos.danantara;
  if (logos.ptpn3) logoCache.ptpn3 = logos.ptpn3;
  if (logos.ptpn1) logoCache.ptpn1 = logos.ptpn1;
}

export function ensurePdfCorporateLogosLoaded(): Promise<void> {
  if (logoCache.danantara && logoCache.ptpn3 && logoCache.ptpn1) {
    return Promise.resolve();
  }
  if (typeof window === 'undefined') {
    return Promise.resolve();
  }
  if (!preloadPromise) {
    preloadPromise = Promise.all(
      (Object.keys(CORPORATE_LOGOS) as CorporateLogoKey[]).map(async (key) => {
        if (logoCache[key]) return;
        const loaded = await loadBrowserLogoAsCrispWhitePng(CORPORATE_LOGOS[key]);
        if (loaded) {
          logoCache[key] = loaded;
        }
      }),
    ).then(() => undefined);
  }
  return preloadPromise;
}

// Start preloading silently in browser so exports are instantaneous
if (typeof window !== 'undefined') {
  void ensurePdfCorporateLogosLoaded();
}

function drawLogoSlot(
  doc: jsPDF,
  spec: LogoSpec,
  x: number,
  centerY: number,
  targetH: number,
): number {
  const ratio = spec.naturalWidth / spec.naturalHeight;
  const targetW = targetH * ratio;
  const y = centerY - targetH / 2;
  const cached = logoCache[spec.key];

  if (cached) {
    try {
      doc.addImage(cached, 'PNG', x, y, targetW, targetH, spec.alias, 'FAST');
      return targetW;
    } catch {
      // Fall through to text label if invalid image payload
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(15, 23, 42);
  doc.text(spec.fallbackLabel, x, centerY + 1);
  return Math.max(targetW, doc.getTextWidth(spec.fallbackLabel) + 2);
}

export function drawPdfCorporateLogoBar(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  options?: { rightBadgeText?: string; rightBadgeFill?: Rgb },
): number {
  const barH = 11.5;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, barH, 2.5, 2.5, 'FD');

  const compact = w < 210;
  const centerY = y + barH / 2;
  const gap = compact ? 5.5 : 9;
  let cursorX = x + (compact ? 4 : 5);

  // 1. Danantara Indonesia
  const danantaraH = compact ? 5.6 : 6.4;
  cursorX += drawLogoSlot(doc, CORPORATE_LOGOS.danantara, cursorX, centerY, danantaraH) + gap;

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(cursorX - gap / 2, y + 2.2, cursorX - gap / 2, y + barH - 2.2);

  // 2. PT Perkebunan Nusantara III (Holding Perkebunan Nusantara)
  const ptpn3H = compact ? 8.2 : 9.0;
  cursorX += drawLogoSlot(doc, CORPORATE_LOGOS.ptpn3, cursorX, centerY, ptpn3H) + gap;

  doc.setDrawColor(226, 232, 240);
  doc.line(cursorX - gap / 2, y + 2.2, cursorX - gap / 2, y + barH - 2.2);

  // 3. PT Perkebunan Nusantara I
  const ptpn1H = compact ? 8.4 : 9.2;
  drawLogoSlot(doc, CORPORATE_LOGOS.ptpn1, cursorX, centerY, ptpn1H);

  if (options?.rightBadgeText) {
    const label = options.rightBadgeText;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    const pillW = doc.getTextWidth(label) + 5.5;
    const pillX = x + w - 4 - pillW;
    const fill: Rgb = options.rightBadgeFill ?? [241, 245, 249];
    const isDarkFill = fill[0] + fill[1] + fill[2] < 450;
    doc.setFillColor(...fill);
    doc.roundedRect(pillX, y + 3.2, pillW, 5.1, 1.5, 1.5, 'F');
    doc.setTextColor(isDarkFill ? 255 : 51, isDarkFill ? 255 : 65, isDarkFill ? 255 : 85);
    doc.text(label, pillX + pillW / 2, y + 6.6, { align: 'center' });
  }

  return barH;
}
