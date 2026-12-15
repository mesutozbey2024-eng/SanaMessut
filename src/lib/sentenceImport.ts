import {
  SENTENCE_FINNISH_MAX,
  SENTENCE_FOCUS_MAX,
  SENTENCE_NOTE_MAX,
  SENTENCE_TURKISH_MAX,
  normalizeFinnishSentence,
  type Sentence,
  type SentenceFormValues,
  type SentenceList,
} from '@/lib/sentences';

export type SentenceImportFormat = 'txt' | 'csv' | 'json';

export interface SentenceParsedTable {
  headers: string[];
  rows: string[][];
}

export interface SentenceColumnMapping {
  finnish?: number;
  turkish?: number;
  grammar_note?: number;
  focus_expression?: number;
  list?: number;
}

export interface SentenceImportDefaults {
  listId: string | null;
}

export type SentenceImportRowStatus = 'ready' | 'duplicate' | 'invalid';

export interface SentenceImportPreviewRow {
  recordNumber: number;
  status: SentenceImportRowStatus;
  values: SentenceFormValues | null;
  issues: string[];
}

export interface SentenceImportStatusCounts {
  ready: number;
  duplicate: number;
  invalid: number;
}

// Sentences may contain commas, periods, dashes and colons, so they must never
// run through the word splitter: only tab and pipe are treated as plain separators.
const SENTENCE_DELIMITERS = /[\t|]/;

const SENTENCE_HEADER_KEYWORDS = new Set([
  'finnish', 'fin', 'fi', 'fince', 'suomi', 'fince cümle', 'fince cumle',
  'turkish', 'tur', 'tr', 'türkçe', 'turkce', 'anlam', 'anlami', 'anlamı', 'türkçe anlamı',
  'list', 'liste', 'cümle listesi', 'cumle listesi',
  'grammar_note', 'grammar', 'dilbilgisi notu', 'dilbilgisi',
  'focus_expression', 'focus', 'odak ifade',
]);

// Dışa aktarımda elektronik tablo formül güvenliği için = + - @ \t \r ile başlayan
// hücrelerin önüne apostrof eklenir; içe aktarımda bu işaret geri kaldılır.
function stripFormulaApostrophe(cell: string): string {
  return /^'(?=[=+\-@\t\r])/.test(cell) ? cell.slice(1) : cell;
}

/**
 * Tüm CSV metnini tek geçişte ayrıştırır. Satır bazlı bölme YAPILMAZ:
 * tırnak içindeki gerçek satır sonları kayıt sınırı sayılmaz.
 * - Ayraç içerikten değil, tırnak dışı ayraç sayımıyla otomatik bulunur:
 *   noktalı virgül (uygulamanın dışa aktarma biçimi) ve virgül desteklenir.
 * - Tırnak içinde noktalı virgül, virgül ve satır sonu korunur.
 * - "" çift tırnak kaçışı desteklenir.
 * - CRLF ve LF satır sonları, UTF-8 BOM ve boş hücreler desteklenir.
 * - Kapanmamış tırnak ve tutarsız sütun sayısı hata olarak bildirilir.
 * - Hücre metinleri trim edilmez; yalnız formül güvenliği apostrofu geri alınır.
 */
function detectCsvSeparator(text: string): string {
  let inQuotes = false;
  let semicolons = 0;
  let commas = 0;
  let scanned = 0;
  for (let i = 0; i < text.length && scanned < 20000; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') inQuotes = false;
      continue;
    }
    if (char === '"') inQuotes = true;
    else if (char === ';') semicolons += 1;
    else if (char === ',') commas += 1;
    else if (char === '\n' && ++scanned > 0 && (semicolons > 0 || commas > 0) && scanned > 200) break;
  }
  // Eşitlikte noktalı virgül kazanır: uygulamanın dışa aktarma ayıracı odur.
  return commas > semicolons ? ',' : ';';
}

export function parseSentenceCsv(rawText: string): SentenceParsedTable {
  const text = rawText.replace(/^\uFEFF/, '');
  const separator = detectCsvSeparator(text);
  const records: string[][] = [];
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  let recordStarted = false;

  const pushCell = () => {
    cells.push(stripFormulaApostrophe(current));
    current = '';
  };
  const pushRecord = () => {
    pushCell();
    const record = cells.slice();
    cells.length = 0;
    recordStarted = false;
    // Tamamen boş satırlar (yalnız boşluk dahil) kayıt sayılmaz.
    if (record.every((cell) => cell.trim() === '')) return;
    records.push(record);
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
      continue;
    }
    if (char === '"') {
      if (current === '') {
        inQuotes = true;
        recordStarted = true;
      } else {
        // Tırnak işareti hücre ortasında geçmiş: olduğu gibi korunur.
        current += char;
        recordStarted = true;
      }
      continue;
    }
    if (char === separator) {
      pushCell();
      recordStarted = true;
      continue;
    }
    if (char === '\r' || char === '\n') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      pushRecord();
      continue;
    }
    current += char;
    recordStarted = true;
  }

  if (inQuotes) {
    throw new Error('CSV dosyası bozuk: kapanmamış tırnak işareti var. Tırnak içi metinleri kontrol edin.');
  }
  if (recordStarted || cells.length > 0) pushRecord();

  if (records.length > 0) {
    const expected = records[0].length;
    const mismatchIndex = records.findIndex((record) => record.length !== expected);
    if (mismatchIndex !== -1) {
      throw new Error(
        `CSV dosyasında sütun sayısı tutarsız: ${mismatchIndex + 1}. kayıtta ${records[mismatchIndex].length} sütun var, ${expected} bekleniyordu.`,
      );
    }
  }

  if (records.length === 0) {
    return { headers: ['Fince cümle', 'Türkçe anlamı'], rows: [] };
  }

  const headerKeywords = records[0].map((cell) => cell.toLocaleLowerCase('tr-TR').trim());
  const isHeader = headerKeywords.some((cell) => SENTENCE_HEADER_KEYWORDS.has(cell));
  return isHeader
    ? { headers: records[0], rows: records.slice(1) }
    : { headers: ['Fince cümle', 'Türkçe anlamı'], rows: records };
}

function splitSentenceLine(line: string): string[] {
  const structured = line.split(SENTENCE_DELIMITERS);
  if (structured.length > 1) return structured.map((cell) => cell.trim());
  const spacedDash = line.search(/\s[-–—]\s/);
  if (spacedDash !== -1) {
    return [line.slice(0, spacedDash).trim(), line.slice(spacedDash + 3).trim()];
  }
  return [line.trim()];
}

function parseSentenceLines(lines: string[]): SentenceParsedTable {
  if (lines.length === 0) return { headers: ['Fince cümle', 'Türkçe anlamı'], rows: [] };
  const firstSplit = splitSentenceLine(lines[0]);
  const isHeaderLine = firstSplit.some((cell) => SENTENCE_HEADER_KEYWORDS.has(cell.toLocaleLowerCase('tr-TR')));
  return isHeaderLine
    ? { headers: firstSplit, rows: lines.slice(1).map((line) => splitSentenceLine(line)) }
    : { headers: ['Fince cümle', 'Türkçe anlamı'], rows: lines.map((line) => splitSentenceLine(line)) };
}

interface JsonSentenceEntry {
  finnish?: unknown;
  turkish?: unknown;
  grammar_note?: unknown;
  focus_expression?: unknown;
  list?: unknown;
}

function parseSentenceJson(text: string): SentenceParsedTable {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('JSON dosyası okunamadı. Geçerli bir JSON yapısı girin.');
  }

  let entries: JsonSentenceEntry[];
  if (Array.isArray(data)) {
    entries = data as JsonSentenceEntry[];
  } else if (typeof data === 'object' && data !== null && Array.isArray((data as { sentences?: unknown }).sentences)) {
    entries = (data as { sentences: JsonSentenceEntry[] }).sentences;
  } else {
    throw new Error('JSON bir cümle listesi içermiyor.');
  }

  const headers = ['finnish', 'turkish', 'grammar_note', 'focus_expression', 'list'];
  const rows = entries.map((entry) => [
    typeof entry.finnish === 'string' ? entry.finnish : '',
    typeof entry.turkish === 'string' ? entry.turkish : '',
    typeof entry.grammar_note === 'string' ? entry.grammar_note : '',
    typeof entry.focus_expression === 'string' ? entry.focus_expression : '',
    typeof entry.list === 'string' ? entry.list : '',
  ]);
  return { headers, rows };
}

export function parseSentenceImportFile(text: string, format: SentenceImportFormat): SentenceParsedTable {
  if (text.replace(/^\uFEFF/, '').trim() === '') {
    throw new Error('Metin boş veya okunamadı.');
  }
  if (format === 'json') return parseSentenceJson(text.trim());
  // CSV açıkça seçildiyse içerikten tahmin yapılmaz; ayrıştırıcı doğrudan kullanılır.
  if (format === 'csv') return parseSentenceCsv(text);
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return parseSentenceLines(lines);
}

export function guessSentenceMapping(headers: string[]): SentenceColumnMapping {
  const mapping: SentenceColumnMapping = {};
  const lowerHeaders = headers.map((header) => header.toLocaleLowerCase('tr-TR').trim());

  const finnishIndex = lowerHeaders.findIndex((header) =>
    ['finnish', 'fin', 'fi', 'fince', 'suomi', 'fince cümle', 'fince cumle'].includes(header),
  );
  if (finnishIndex !== -1) mapping.finnish = finnishIndex;

  const turkishIndex = lowerHeaders.findIndex((header) =>
    ['turkish', 'tur', 'tr', 'türkçe', 'turkce', 'anlam', 'anlami', 'anlamı', 'türkçe anlamı'].includes(header),
  );
  if (turkishIndex !== -1) mapping.turkish = turkishIndex;

  const grammarIndex = lowerHeaders.findIndex((header) =>
    ['grammar_note', 'grammar', 'dilbilgisi notu', 'dilbilgisi'].includes(header),
  );
  if (grammarIndex !== -1) mapping.grammar_note = grammarIndex;

  const focusIndex = lowerHeaders.findIndex((header) =>
    ['focus_expression', 'focus', 'odak ifade'].includes(header),
  );
  if (focusIndex !== -1) mapping.focus_expression = focusIndex;

  const listIndex = lowerHeaders.findIndex((header) =>
    ['list', 'liste', 'cümle listesi', 'cumle listesi'].includes(header),
  );
  if (listIndex !== -1) mapping.list = listIndex;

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

function resolveRowListId(
  cells: string[],
  mapping: SentenceColumnMapping,
  defaults: SentenceImportDefaults,
  lists: SentenceList[],
): { listId: string | null; issue: string | null } {
  if (mapping.list !== undefined) {
    const listName = (cells[mapping.list] ?? '').trim();
    if (listName !== '') {
      const lower = listName.toLocaleLowerCase('tr-TR');
      const match = lists.find((list) => list.name.toLocaleLowerCase('tr-TR') === lower);
      if (match) return { listId: match.id, issue: null };
      return { listId: null, issue: `Liste bulunamadı: ${listName}` };
    }
  }
  if (defaults.listId) return { listId: defaults.listId, issue: null };
  return { listId: null, issue: 'Liste seçilmedi' };
}

export function buildSentenceImportPreview(
  table: SentenceParsedTable,
  mapping: SentenceColumnMapping,
  defaults: SentenceImportDefaults,
  sentences: Sentence[],
  lists: SentenceList[],
): SentenceImportPreviewRow[] {
  const seenFinnish = new Set<string>();
  const rows: SentenceImportPreviewRow[] = [];

  table.rows.forEach((cells, index) => {
    const recordNumber = index + 1;
    const issues: string[] = [];

    const finnishRaw = mapping.finnish !== undefined ? (cells[mapping.finnish] ?? '').trim() : '';
    const turkishRaw = mapping.turkish !== undefined ? (cells[mapping.turkish] ?? '').trim() : '';
    const grammarRaw = mapping.grammar_note !== undefined ? (cells[mapping.grammar_note] ?? '').trim() : '';
    const focusRaw = mapping.focus_expression !== undefined ? (cells[mapping.focus_expression] ?? '').trim() : '';

    if (!finnishRaw) issues.push('Fince cümle boş');
    if (!turkishRaw) issues.push('Türkçe anlam boş');
    if (finnishRaw.length > SENTENCE_FINNISH_MAX) issues.push(`Fince cümle ${SENTENCE_FINNISH_MAX} karakteri aşıyor`);
    if (turkishRaw.length > SENTENCE_TURKISH_MAX) issues.push(`Türkçe anlam ${SENTENCE_TURKISH_MAX} karakteri aşıyor`);
    if (grammarRaw.length > SENTENCE_NOTE_MAX) issues.push(`Dilbilgisi notu ${SENTENCE_NOTE_MAX} karakteri aşıyor`);
    if (focusRaw.length > 0 && (focusRaw.length < 1 || focusRaw.length > SENTENCE_FOCUS_MAX)) {
      issues.push(`Odak ifade ${SENTENCE_FOCUS_MAX} karakteri aşıyor`);
    }

    const listResolution = resolveRowListId(cells, mapping, defaults, lists);
    if (listResolution.issue) issues.push(listResolution.issue);

    if (issues.length > 0) {
      rows.push({ recordNumber, status: 'invalid', values: null, issues });
      return;
    }

    const normalizedFinnish = normalizeFinnishSentence(finnishRaw);
    seenFinnish.add(normalizedFinnish);

    const values: SentenceFormValues = {
      finnish: finnishRaw,
      turkish: turkishRaw,
      list_id: listResolution.listId,
      grammar_note: grammarRaw === '' ? null : grammarRaw,
      focus_expression: focusRaw === '' ? null : focusRaw,
      image_url: null,
      image_source: null,
      image_credit: null,
    };

    // Dosya içi tekrar: bu kayıttan önce aynı normalleştirilmiş Fince ile
    // işlenen (geçerli) bir satır varsa mükerrer sayılır.
    const inFileFirst = rows.find(
      (row) => row.values && row.recordNumber !== recordNumber
        && normalizeFinnishSentence(row.values.finnish) === normalizedFinnish,
    );
    if (inFileFirst && inFileFirst.values) {
      rows.push({
        recordNumber,
        status: 'duplicate',
        values,
        issues: ['Bu cümle dosyada tekrar ediyor', `İlk hâli: ${inFileFirst.values.finnish} - ${inFileFirst.values.turkish}`],
      });
      return;
    }

    const existing = sentences.find((sentence) => normalizeFinnishSentence(sentence.finnish) === normalizedFinnish);
    if (existing) {
      rows.push({
        recordNumber,
        status: 'duplicate',
        values,
        issues: [`Zaten kayıtlı: ${existing.finnish} - ${existing.turkish}`],
      });
      return;
    }

    rows.push({ recordNumber, status: 'ready', values, issues: [] });
  });

  return rows;
}

export function countSentenceRowsByStatus(rows: SentenceImportPreviewRow[]): SentenceImportStatusCounts {
  return rows.reduce(
    (counts, row) => {
      counts[row.status] += 1;
      return counts;
    },
    { ready: 0, duplicate: 0, invalid: 0 } as SentenceImportStatusCounts,
  );
}
