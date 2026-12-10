import * as XLSX from 'xlsx';

export interface PreparedDocumentPayload {
  fileName: string;
  fileSizeBytes: number;
  kindLabel: string;
  mimeType?: string;
  dataBase64?: string;
  textContent?: string;
}

const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB client limit
const MAX_SHEETS = 8;
const MAX_ROWS_PER_SHEET = 200;
const MAX_TEXT_CHARS = 100_000;

export const ACCEPTED_FILE_EXTENSIONS =
  '.xlsx,.xls,.csv,.pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.json';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file dari perangkat.'));
    reader.readAsDataURL(file);
  });
}

function getExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 ? fileName.slice(dot).toLowerCase() : '';
}

export async function prepareDocumentForAi(file: File): Promise<PreparedDocumentPayload> {
  if (file.size === 0) {
    throw new Error('File yang dipilih kosong.');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Ukuran file maksimal 8 MB agar pemrosesan AI tetap cepat.');
  }

  const ext = getExtension(file.name);
  const mime = (file.type || '').toLowerCase();

  // 1. Excel / CSV spreadsheets -> structured sheet CSV text
  if (
    ext === '.xlsx' ||
    ext === '.xls' ||
    ext === '.csv' ||
    mime.includes('spreadsheet') ||
    mime.includes('excel') ||
    mime === 'text/csv'
  ) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const sheetNames = workbook.SheetNames.slice(0, MAX_SHEETS);

    if (sheetNames.length === 0) {
      throw new Error('File spreadsheet tidak memiliki lembar kerja (sheet) yang terbaca.');
    }

    const sections: string[] = [];
    for (const sheetName of sheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
      const lines = csv
        .split(/\r?\n/)
        .filter((line) => line.replace(/,/g, '').trim().length > 0)
        .slice(0, MAX_ROWS_PER_SHEET);
      if (lines.length > 0) {
        sections.push(`=== SHEET: ${sheetName} ===\n${lines.join('\n')}`);
      }
    }

    const combinedText = sections.join('\n\n').slice(0, MAX_TEXT_CHARS).trim();
    if (!combinedText) {
      throw new Error('Tidak ada sel data yang terisi pada dokumen spreadsheet ini.');
    }

    return {
      fileName: file.name,
      fileSizeBytes: file.size,
      kindLabel: ext === '.csv' ? 'Spreadsheet CSV' : `Excel (${sheetNames.length} sheet)`,
      textContent: combinedText,
    };
  }

  // 2. Plain text / Markdown / JSON
  if (
    ext === '.txt' ||
    ext === '.md' ||
    ext === '.json' ||
    mime.startsWith('text/')
  ) {
    const rawText = (await file.text()).trim();
    if (!rawText) {
      throw new Error('Isi dokumen teks kosong.');
    }
    return {
      fileName: file.name,
      fileSizeBytes: file.size,
      kindLabel: 'Dokumen Teks',
      textContent: rawText.slice(0, MAX_TEXT_CHARS),
    };
  }

  // 3. PDF documents
  if (ext === '.pdf' || mime === 'application/pdf') {
    const dataBase64 = await readFileAsBase64(file);
    return {
      fileName: file.name,
      fileSizeBytes: file.size,
      kindLabel: 'Dokumen PDF',
      mimeType: 'application/pdf',
      dataBase64,
    };
  }

  // 4. Images / Photos / Scans
  const imageMimeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
  };
  const resolvedImageMime = imageMimeMap[ext] || (mime.startsWith('image/') ? mime : '');
  if (
    resolvedImageMime === 'image/png' ||
    resolvedImageMime === 'image/jpeg' ||
    resolvedImageMime === 'image/webp'
  ) {
    const dataBase64 = await readFileAsBase64(file);
    return {
      fileName: file.name,
      fileSizeBytes: file.size,
      kindLabel: 'Gambar / Scan Dokumen',
      mimeType: resolvedImageMime,
      dataBase64,
    };
  }

  throw new Error(
    'Format file belum didukung. Gunakan Excel (.xlsx, .xls, .csv), PDF, gambar (PNG/JPG/WEBP), atau file teks (.txt/.md). Untuk file Word (.docx), salin isinya ke tab Tempel Teks atau ekspor ke PDF.',
  );
}
