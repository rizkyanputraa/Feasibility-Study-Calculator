import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { AiExtractedPayload } from './src/utils/aiDocumentMapper.ts';
import { mapExtractedPayloadToProjectState } from './src/utils/aiDocumentMapper.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB decoded payload limit
const MAX_TEXT_CHARS = 120_000;

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'text/plain',
  'text/csv',
  'text/markdown',
]);

interface ExtractDocumentBody {
  fileName?: string;
  mimeType?: string;
  dataBase64?: string;
  textContent?: string;
  userHint?: string;
}

const EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description: 'Ringkasan singkat berbahasa Indonesia mengenai data yang berhasil dideteksi dari dokumen.',
    },
    warnings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Catatan atau peringatan jika ada parameter penting yang tidak tercantum sehingga diasumsikan (misal WACC, pajak, umur proyek, atau satuan mata uang).',
    },
    general: {
      type: Type.OBJECT,
      properties: {
        projectName: { type: Type.STRING },
        duration: { type: Type.INTEGER, description: 'Umur proyek dalam tahun (1 sampai 30).' },
        baseYear: { type: Type.INTEGER, description: 'Tahun dasar awal investasi (Tahun ke-0), misal 2026.' },
        discountRate: { type: Type.NUMBER, description: 'Discount rate / WACC dalam persen (misal 12 untuk 12%).' },
        taxRate: { type: Type.NUMBER, description: 'Tarif pajak penghasilan dalam persen (default 22).' },
        enableLossCarryForward: { type: Type.BOOLEAN },
        initialWorkingCapital: { type: Type.NUMBER, description: 'Modal kerja awal dalam Rupiah penuh.' },
        returnWorkingCapital: { type: Type.BOOLEAN },
        enableRevenueSharing: { type: Type.BOOLEAN },
        revenueSharingRate: { type: Type.NUMBER, description: 'Persentase biaya bagi hasil dari total pendapatan kotor (0-100).' },
      },
    },
    revenues: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          yearlyValues: {
            type: Type.ARRAY,
            items: { type: Type.NUMBER },
            description: 'Nilai pendapatan tahunan (Tahun 1 s.d. Tahun ke-duration) dalam Rupiah penuh.',
          },
          escalationMode: {
            type: Type.STRING,
            description: 'Salah satu dari: fixed, custom, none.',
          },
          fixedEscalationRate: { type: Type.NUMBER, description: 'Persentase kenaikan per tahun jika mode fixed.' },
          hasManualPerYearEdits: { type: Type.BOOLEAN },
        },
      },
    },
    investments: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          timingMode: { type: Type.STRING, description: 'upfront atau staged' },
          upfrontAmount: { type: Type.NUMBER, description: 'Nominal investasi sekaligus di Tahun 0 dalam Rupiah penuh.' },
          stagedAmounts: {
            type: Type.ARRAY,
            items: { type: Type.NUMBER },
            description: 'Nominal investasi per tahun dimulai dari Tahun 0, Tahun 1, dst. jika bertahap.',
          },
          isDepreciable: { type: Type.BOOLEAN, description: 'False untuk tanah atau biaya non-susut; true untuk bangunan/mesin/peralatan.' },
          usefulLife: { type: Type.INTEGER, description: 'Umur ekonomis aset dalam tahun (>= 1).' },
          salvageValue: { type: Type.NUMBER, description: 'Nilai sisa di akhir umur proyek dalam Rupiah penuh.' },
        },
      },
    },
    opex: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          yearlyValues: {
            type: Type.ARRAY,
            items: { type: Type.NUMBER },
            description: 'Nilai biaya operasional tahunan (Tahun 1 s.d. Tahun ke-duration) dalam Rupiah penuh.',
          },
          escalationMode: { type: Type.STRING, description: 'Salah satu dari: fixed, custom, none.' },
          fixedEscalationRate: { type: Type.NUMBER },
          hasManualPerYearEdits: { type: Type.BOOLEAN },
        },
      },
    },
    notes: {
      type: Type.OBJECT,
      properties: {
        businessAssumptions: { type: Type.STRING },
        targetMarket: { type: Type.STRING },
        risks: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              risk: { type: Type.STRING },
              level: { type: Type.STRING, description: 'Rendah, Sedang, atau Tinggi' },
              mitigation: { type: Type.STRING },
            },
          },
        },
      },
    },
  },
};

function createAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isTransientError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (status === 503 || status === 502 || status === 504) return true;
  const rawMessage = (err instanceof Error ? err.message : String(err)).toUpperCase();
  return (
    rawMessage.includes('UNAVAILABLE') ||
    rawMessage.includes('HIGH DEMAND') ||
    rawMessage.includes('ETIMEDOUT') ||
    rawMessage.includes('ECONNRESET') ||
    rawMessage.includes('503')
  );
}

function classifyGeminiError(err: unknown): { status: number; message: string } {
  const status = (err as { status?: number })?.status;
  const rawMessage = err instanceof Error ? err.message : String(err);
  const upper = rawMessage.toUpperCase();

  if (upper.includes('API_KEY_INVALID') || upper.includes('PERMISSION_DENIED') || status === 403 || upper.includes('403')) {
    return {
      status: 403,
      message: 'API key Gemini tidak valid atau belum memiliki izin. Periksa konfigurasi di panel Settings > Secrets.',
    };
  }
  if (upper.includes('RESOURCE_EXHAUSTED') || status === 429 || upper.includes('429')) {
    return {
      status: 429,
      message: 'Batas kuota permintaan AI sedang penuh. Silakan coba beberapa saat lagi.',
    };
  }
  if (status === 503 || upper.includes('UNAVAILABLE') || upper.includes('HIGH DEMAND')) {
    return {
      status: 503,
      message: 'Server AI sedang mengalami lonjakan permintaan sementara. Silakan klik Analisis & Ekstrak Data kembali dalam beberapa detik.',
    };
  }
  if (upper.includes('NOT_FOUND') || status === 404 || upper.includes('404')) {
    return {
      status: 502,
      message: 'Layanan model AI sedang tidak tersedia. Silakan coba lagi.',
    };
  }
  return {
    status: 500,
    message: 'Gagal memproses dokumen dengan AI. Pastikan isi dokumen terbaca jelas dan coba kembali.',
  };
}

async function generateExtractionWithRetry(
  ai: GoogleGenAI,
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>,
  systemInstruction: string,
) {
  const attempts: Array<{ model: string; useThinkingLow: boolean; delayBeforeMs: number }> = [
    { model: 'gemini-4-hydrogen', useThinkingLow: true, delayBeforeMs: 0 },
    { model: 'gemini-4-hydrogen', useThinkingLow: true, delayBeforeMs: 900 },
    { model: 'gemini-3.5-flash-lite', useThinkingLow: false, delayBeforeMs: 300 },
  ];

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const { model, useThinkingLow, delayBeforeMs } = attempts[i];
    if (delayBeforeMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayBeforeMs));
    }
    try {
      return await ai.models.generateContent({
        model,
        contents: { parts },
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: EXTRACTION_SCHEMA,
          ...(useThinkingLow
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });
    } catch (err) {
      lastError = err;
      if (i < attempts.length - 1 && isTransientError(err)) {
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/extract-document', async (req, res) => {
    const body = (req.body ?? {}) as ExtractDocumentBody;
    const fileName = typeof body.fileName === 'string' ? body.fileName.slice(0, 180) : 'dokumen';
    const userHint = typeof body.userHint === 'string' ? body.userHint.trim().slice(0, 1000) : '';
    const textContent = typeof body.textContent === 'string' ? body.textContent.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase().trim() : '';
    const dataBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64.trim() : '';

    if (!textContent && !dataBase64) {
      res.status(400).json({
        error: 'Dokumen kosong. Unggah file atau tempelkan teks dokumen terlebih dahulu.',
      });
      return;
    }

    if (textContent.length > MAX_TEXT_CHARS) {
      res.status(413).json({
        error: `Isi teks dokumen terlalu panjang (maksimal ${MAX_TEXT_CHARS.toLocaleString('id-ID')} karakter).`,
      });
      return;
    }

    if (dataBase64) {
      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({
          error: 'Format file tidak didukung. Gunakan Excel (.xlsx/.xls/.csv), PDF, gambar (PNG/JPG/WEBP), atau teks.',
        });
        return;
      }
      if (!/^[A-Za-z0-9+/=\s]+$/.test(dataBase64)) {
        res.status(400).json({ error: 'Format data file tidak valid.' });
        return;
      }
      const estimatedBytes = Math.floor((dataBase64.replace(/\s+/g, '').length * 3) / 4);
      if (estimatedBytes > MAX_UPLOAD_BYTES) {
        res.status(413).json({ error: 'Ukuran file melebihi batas maksimal 10 MB.' });
        return;
      }
    }

    const ai = createAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY belum dikonfigurasi di server. Tambahkan secret GEMINI_API_KEY di Settings > Secrets untuk mengaktifkan impor AI.',
      });
      return;
    }

    const systemInstruction = [
      'Anda adalah analis keuangan dan studi kelayakan bisnis profesional di Indonesia.',
      'Tugas Anda: mengekstrak data dari dokumen bisnis/keuangan/RAB/Excel/PDF/gambar ke dalam struktur JSON studi kelayakan dalam satuan Rupiah penuh (IDR).',
      'Aturan konversi angka:',
      '- Konversi seluruh singkatan atau skala tabel menjadi Rupiah penuh (contoh: "150 juta" -> 150000000; "dalam ribuan Rp" angka 2500 -> 2500000; "1,5 M" -> 1500000000).',
      '- Jika terdapat data bulanan tanpa total tahunan, setahunkan (x 12) dan catat di warnings.',
      '- Jika tabel sudah memuat angka per tahun (Tahun 1, Tahun 2, dst.), isi yearlyValues sesuai urutan tahun dan set hasManualPerYearEdits: true, escalationMode: "none".',
      '- Jika hanya ada nilai Tahun 1 dan persentase kenaikan tahunan (eskalasi/inflasi/pertumbuhan), isi yearlyValues dengan nilai Tahun 1, set hasManualPerYearEdits: false, escalationMode: "fixed", dan fixedEscalationRate sesuai persennya.',
      '- Pisahkan secara tepat antara Pendapatan (revenues), Biaya Investasi/CapEx (investments), Modal Kerja Awal (initialWorkingCapital), dan Biaya Operasional/OpEx (opex).',
      '- Jangan masukkan penyusutan sebagai item opex (penyusutan dihitung otomatis dari item investments).',
      '- Jika dokumen menyebut skema revenue sharing / bagi hasil berbasis persentase omzet/pendapatan kotor, aktifkan enableRevenueSharing: true dan isi revenueSharingRate.',
      '- Untuk aset tanah atau perizinan tak berwujud tanpa penyusutan, set isDepreciable: false; untuk mesin, peralatan, bangunan, kendaraan, set isDepreciable: true beserta estimasi usefulLife.',
      '- Jika ada parameter wajib (misal WACC, tarif pajak, atau umur proyek) yang tidak disebutkan di dokumen, gunakan default wajar (WACC 12%, pajak 22%, durasi 5 tahun) dan jelaskan di warnings dalam Bahasa Indonesia.',
    ].join('\n');

    const promptLines = [
      `Nama dokumen: ${fileName}`,
      userHint ? `Catatan tambahan pengguna: ${userHint}` : '',
      textContent
        ? `Berikut isi dokumen yang diekstrak:\n\n${textContent}`
        : 'Ekstrak seluruh komponen studi kelayakan dari file terlampir secara akurat.',
    ].filter(Boolean);

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (dataBase64) {
      const normalizedMime = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
      parts.push({
        inlineData: {
          mimeType: normalizedMime,
          data: dataBase64.replace(/\s+/g, ''),
        },
      });
    }
    parts.push({ text: promptLines.join('\n\n') });

    try {
      const response = await generateExtractionWithRetry(ai, parts, systemInstruction);

      const rawJson = (response.text ?? '{}').trim();
      const parsedPayload = JSON.parse(rawJson) as AiExtractedPayload;
      const mapped = mapExtractedPayloadToProjectState(parsedPayload, fileName);

      res.json(mapped);
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({ error: classified.message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
