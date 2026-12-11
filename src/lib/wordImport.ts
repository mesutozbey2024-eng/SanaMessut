import { normalizeFinnish, type Category, type Word, type WordFormValues } from '@/lib/vocabulary';

export type ImportFormat = 'txt' | 'csv' | 'json';

export type ImportTarget = 'finnish' | 'turkish' | 'exampleFi' | 'exampleTr' | 'category';

export interface ImportTargetMeta {
  key: ImportTarget;
  label: string;
  required: boolean;
}

export const IMPORT_TARGETS: ImportTargetMeta[] = [
  { key: 'finnish', label: 'Fince kelime', required: true },
  { key: 'turkish', label: 'Türkçe anlamı', required: true },
  { key: 'exampleFi', label: 'Örnek Fince cümle', required: false },
  { key: 'exampleTr', label: 'Örnek cümlenin Türkçe anlamı', required: false },
];

export interface ParsedTable {
  headers: string[];
  rows: string[][];
}

export interface ColumnMapping {
  finnish?: number;
  turkish?: number;
  category?: number;
  exampleFi?: number;
  exampleTr?: number;
}

export interface ImportDefaults {
  categoryId: string | null;
}

export type ImportRowStatus = 'ready' | 'duplicate' | 'invalid';

export interface ImportPreviewRow {
  recordNumber: number;
  status: ImportRowStatus;
  values: WordFormValues | null;
  issues: string[];
  duplicateKind?: 'sameList' | 'otherList';
}

export interface ImportStatusCounts {
  ready: number;
  duplicate: number;
  invalid: number;
}

const DELIMITERS = /[\t|;,\-–—]/;

const HEADER_KEYWORDS = new Set([
  'finnish', 'fin', 'fi', 'fince', 'suomi',
  'turkish', 'tur', 'tr', 'türkçe', 'anlam', 'anlami', 'anlamı',
  'category', 'kategori', 'ana kategori', 'konu',
  'example_fi', 'örnek fince cümle', 'örnek cümle', 'fince cümle',
  'example_tr', 'örnek cümlenin türkçe anlamı', 'türkçe cümle',
]);

function splitDelimitedLine(line: string, preserveMeaningCommas = false): string[] {
  if (!preserveMeaningCommas) return line.split(DELIMITERS).map((cell) => cell.trim());

  const structuredParts = line.split(/[\t|;]/);
  if (structuredParts.length > 1) return structuredParts.map((cell) => cell.trim());

  const spacedDash = line.search(/\s[-–—]\s/);
  if (spacedDash !== -1) {
    return [line.slice(0, spacedDash).trim(), line.slice(spacedDash + 3).trim()];
  }

  return line.split(/[,-]/, 2).map((cell) => cell.trim());
}

function parseBasicDelimitedLines(lines: string[], preserveMeaningCommas = false): ParsedTable {
  if (lines.length === 0) return { headers: ['Fince', 'Türkçe'], rows: [] };
  const firstSplit = splitDelimitedLine(lines[0], preserveMeaningCommas);
  const isHeaderLine = firstSplit.some((cell) => HEADER_KEYWORDS.has(cell.toLowerCase()));
  return isHeaderLine
    ? { headers: firstSplit, rows: lines.slice(1).map((line) => splitDelimitedLine(line, preserveMeaningCommas)) }
    : { headers: ['Fince', 'Türkçe'], rows: lines.map((line) => splitDelimitedLine(line, preserveMeaningCommas)) };
}

function parseDelimitedText(text: string, preserveMeaningCommas = false): ParsedTable {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return { headers: ['Fince', 'Türkçe'], rows: [] };

  const exampleMarker = lines.findIndex((line) => line.toLocaleUpperCase('tr-TR') === 'ÖRNEK CÜMLELER');
  if (exampleMarker === -1) return parseBasicDelimitedLines(lines, preserveMeaningCommas);

  const vocabulary = parseBasicDelimitedLines(lines.slice(0, exampleMarker), preserveMeaningCommas);
  const exampleLines = lines.slice(exampleMarker + 1);
  const firstExample = splitDelimitedLine(exampleLines[0] ?? '', preserveMeaningCommas);
  const hasExampleHeader = firstExample.some((cell) => HEADER_KEYWORDS.has(cell.toLowerCase()));
  const examples = (hasExampleHeader ? exampleLines.slice(1) : exampleLines).map((line) => splitDelimitedLine(line, preserveMeaningCommas));
  return {
    headers: [...vocabulary.headers, 'Örnek Fince cümle', 'Örnek cümlenin Türkçe anlamı'],
    rows: vocabulary.rows.map((row, index) => [...row, examples[index]?.[0] ?? '', examples[index]?.[1] ?? '']),
  };
}

function parseCsvText(text: string): ParsedTable {
  return parseDelimitedText(text);
}

interface JsonWordEntry {
  finnish?: unknown;
  turkish?: unknown;
  category?: unknown;
  example_fi?: unknown;
  example_tr?: unknown;
}

function parseJsonText(text: string): ParsedTable {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('JSON dosyası okunamadı. Geçerli bir JSON yapısı girin.');
  }

  let entries: JsonWordEntry[];
  if (Array.isArray(data)) {
    entries = data as JsonWordEntry[];
  } else if (typeof data === 'object' && data !== null && Array.isArray((data as { words?: unknown }).words)) {
    entries = (data as { words: JsonWordEntry[] }).words;
  } else {
    throw new Error('JSON bir kelime listesi içermiyor.');
  }

  const headers = ['finnish', 'turkish', 'category', 'example_fi', 'example_tr'];
  const rows = entries.map((entry) => [
    typeof entry.finnish === 'string' ? entry.finnish : '',
    typeof entry.turkish === 'string' ? entry.turkish : '',
    typeof entry.category === 'string' ? entry.category : '',
    typeof entry.example_fi === 'string' ? entry.example_fi : '',
    typeof entry.example_tr === 'string' ? entry.example_tr : '',
  ]);
  return { headers, rows };
}

export function parseImportFile(text: string, format: ImportFormat): ParsedTable {
  const trimmed = text.trim();
  if (trimmed === '') {
    throw new Error('Dosya boş veya okunamadı.');
  }
  if (format === 'json') return parseJsonText(trimmed);
  if (format === 'csv') return parseCsvText(trimmed);
  return parseDelimitedText(trimmed, true);
}

export function guessMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const lowerHeaders = headers.map((header) => header.toLowerCase().trim());

  const finnishIndex = lowerHeaders.findIndex((header) =>
    ['finnish', 'fin', 'fi', 'fince', 'suomi'].includes(header),
  );
  if (finnishIndex !== -1) mapping.finnish = finnishIndex;

  const turkishIndex = lowerHeaders.findIndex((header) =>
    ['turkish', 'tur', 'tr', 'türkçe', 'anlam', 'anlami', 'anlamı'].includes(header),
  );
  if (turkishIndex !== -1) mapping.turkish = turkishIndex;

  const categoryIndex = lowerHeaders.findIndex((header) =>
    ['category', 'kategori', 'ana kategori', 'konu'].includes(header),
  );
  if (categoryIndex !== -1) mapping.category = categoryIndex;

  const exampleFiIndex = lowerHeaders.findIndex((header) =>
    ['example_fi', 'örnek fince cümle', 'örnek cümle', 'fince cümle'].includes(header),
  );
  if (exampleFiIndex !== -1) mapping.exampleFi = exampleFiIndex;

  const exampleTrIndex = lowerHeaders.findIndex((header) =>
    ['example_tr', 'örnek cümlenin türkçe anlamı', 'türkçe cümle'].includes(header),
  );
  if (exampleTrIndex !== -1) mapping.exampleTr = exampleTrIndex;

  if (mapping.finnish === undefined && mapping.turkish === undefined) {
    if (headers.length >= 2) {
      mapping.finnish = 0;
      mapping.turkish = 1;
    } else if (headers.length === 1) {
      mapping.finnish = 0;
    }
  }

  return mapping;
}

function findExistingWords(words: Word[], finnish: string): Word[] {
  const key = normalizeFinnish(finnish);
  return words.filter((word) => normalizeFinnish(word.finnish) === key);
}

function resolveCategoryId(
  cellValue: string,
  defaults: ImportDefaults,
  categories: Category[],
): string | null {
  const trimmed = cellValue.trim();
  if (trimmed) {
    const match = categories.find(
      (category) => category.name.toLocaleLowerCase('tr-TR') === trimmed.toLocaleLowerCase('tr-TR'),
    );
    if (match) return match.id;
  }
  return defaults.categoryId;
}

export function buildImportPreview(
  table: ParsedTable,
  mapping: ColumnMapping,
  defaults: ImportDefaults,
  categories: Category[],
  words: Word[],
): ImportPreviewRow[] {
  const seenFinnish = new Set<string>();
  const rows: ImportPreviewRow[] = [];

  table.rows.forEach((cells, index) => {
    const recordNumber = index + 1;
    const issues: string[] = [];

    const finnishRaw = mapping.finnish !== undefined ? (cells[mapping.finnish] ?? '').trim() : '';
    const turkishRaw = mapping.turkish !== undefined ? (cells[mapping.turkish] ?? '').trim() : '';
    const categoryCell = mapping.category !== undefined ? (cells[mapping.category] ?? '').trim() : '';
    const exampleFi = mapping.exampleFi !== undefined ? (cells[mapping.exampleFi] ?? '').trim() : '';
    const exampleTr = mapping.exampleTr !== undefined ? (cells[mapping.exampleTr] ?? '').trim() : '';

    if (!finnishRaw) issues.push('Fince kelime boş');
    if (!turkishRaw) issues.push('Türkçe anlam boş');

    const categoryId = resolveCategoryId(categoryCell, defaults, categories);
    if (!categoryId && !categoryCell) {
      if (mapping.category === undefined && !defaults.categoryId) {
        issues.push('Liste seçilmedi');
      }
    }

    if (issues.length > 0) {
      rows.push({ recordNumber, status: 'invalid', values: null, issues });
      return;
    }

    const normalizedFinnish = normalizeFinnish(finnishRaw);
    if (seenFinnish.has(normalizedFinnish)) {
      rows.push({
        recordNumber,
        status: 'invalid',
        values: null,
        issues: ['Bu kelime dosyada tekrar ediyor'],
      });
      return;
    }
    seenFinnish.add(normalizedFinnish);

    const values: WordFormValues = {
      finnish: finnishRaw,
      turkish: turkishRaw,
      category_id: categoryId,
      image_url: null,
      image_source: null,
      image_credit: null,
      example_fi: exampleFi || null,
      example_tr: exampleTr || null,
      grammar_note: null,
    };

    const existingWords = findExistingWords(words, finnishRaw);
    const existingInTarget = categoryId ? existingWords.find((word) => word.category_id === categoryId) : undefined;
    if (existingInTarget) {
      rows.push({
        recordNumber,
        status: 'duplicate',
        values,
        duplicateKind: 'sameList',
        issues: [`Zaten kayıtlı: ${existingInTarget.finnish} - ${existingInTarget.turkish}`],
      });
      return;
    }

    rows.push({
      recordNumber,
      status: 'ready',
      values,
      ...(existingWords.length > 0
        ? {
            duplicateKind: 'otherList' as const,
            issues: [`Başka listede kayıtlı: ${existingWords.map((word) => `${word.finnish} - ${word.turkish}`).join(' / ')}`],
          }
        : { issues: [] }),
    });
  });

  return rows;
}

export function countByStatus(rows: ImportPreviewRow[]): ImportStatusCounts {
  return rows.reduce(
    (counts, row) => {
      counts[row.status] += 1;
      return counts;
    },
    { ready: 0, duplicate: 0, invalid: 0 } as ImportStatusCounts,
  );
}
