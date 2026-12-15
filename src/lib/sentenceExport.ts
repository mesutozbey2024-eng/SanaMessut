import { describeError } from '@/lib/errors';
import { buildXlsxBytes } from '@/lib/xlsxFile';
import { type Sentence, type SentenceList } from '@/lib/sentences';

export type SentenceExportFormat = 'xlsx' | 'csv' | 'pdf' | 'docx' | 'json' | 'txt';

export type SentenceExportField = 'finnish' | 'turkish' | 'list' | 'grammar_note' | 'focus_expression';

// Sentence export mirrors only the fields that exist on the sentence form.
// learning_status / favorite / image_url were deliberately removed from word
// export and must not be reintroduced here either.
export const SENTENCE_EXPORT_FIELDS: { value: SentenceExportField; label: string }[] = [
  { value: 'finnish', label: 'Fince cümle' },
  { value: 'turkish', label: 'Türkçe anlamı' },
  { value: 'list', label: 'Cümle Listesi' },
  { value: 'grammar_note', label: 'Dilbilgisi notu' },
  { value: 'focus_expression', label: 'Odak ifade' },
];

export const SENTENCE_DEFAULT_EXPORT_FIELDS: SentenceExportField[] = ['finnish', 'turkish', 'list'];

export const SENTENCE_EXPORT_FORMATS: { value: SentenceExportFormat; label: string; description: string }[] = [
  { value: 'pdf', label: 'PDF', description: 'Yazdırma penceresinden PDF olarak kaydedin' },
  { value: 'xlsx', label: 'Excel (XLSX)', description: 'Excel ve Google E-Tablolar ile açılır' },
  { value: 'csv', label: 'CSV', description: 'Noktalı virgülle ayrılmış tablo' },
  { value: 'docx', label: 'Word (DOCX)', description: 'Word ve Google Dokümanlar ile açılır' },
  { value: 'json', label: 'JSON', description: 'Başka uygulamalar için veri dosyası' },
  { value: 'txt', label: 'TXT', description: 'Düz metin, her satırdan bir cümle (yalnızca Fince ve Türkçe)' },
];

export type SentenceExportSort = 'default' | 'asc' | 'desc';

export function sortExportSentences(sentences: Sentence[], sort: SentenceExportSort): Sentence[] {
  if (sort === 'default') return sentences;
  const collator = new Intl.Collator('fi', { sensitivity: 'base' });
  return [...sentences].sort((a, b) =>
    sort === 'asc' ? collator.compare(a.finnish, b.finnish) : collator.compare(b.finnish, a.finnish),
  );
}

function sentenceFieldValue(
  sentence: Sentence,
  field: SentenceExportField,
  listNames: Map<string, string>,
): string {
  switch (field) {
    case 'finnish':
      return sentence.finnish;
    case 'turkish':
      return sentence.turkish;
    case 'list':
      return (sentence.list_id && listNames.get(sentence.list_id)) || '';
    case 'grammar_note':
      return sentence.grammar_note ?? '';
    case 'focus_expression':
      return sentence.focus_expression ?? '';
  }
}

export function getSentenceExportTable(
  sentences: Sentence[],
  fields: SentenceExportField[],
  lists: SentenceList[],
): { labels: string[]; rows: string[][] } {
  const listNames = new Map(lists.map((list) => [list.id, list.name]));
  return {
    labels: fields.map((field) => SENTENCE_EXPORT_FIELDS.find((item) => item.value === field)?.label ?? field),
    rows: sentences.map((sentence) => fields.map((field) => sentenceFieldValue(sentence, field, listNames))),
  };
}

// Formül güvenliği: elektronik tablolarda = + - @ \t \r ile başlayan hücreler
// komut gibi çalışmasın diye önlerine apostrof konur. İçe aktarımda
// stripFormulaApostrophe (sentenceImport.ts) bu işareti geri kaldırdığı için
// uygulama dışı→içe aktarma döngüsünde metinler birebir korunur.
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function serializeSentenceTextFormat(
  table: { labels: string[]; rows: string[][] },
  format: 'csv' | 'json' | 'txt',
  fields: SentenceExportField[],
): string {
  if (format === 'csv') {
    const lines = [table.labels, ...table.rows].map((cells) => cells.map(csvCell).join(';'));
    return `\uFEFF${lines.join('\r\n')}`;
  }
  if (format === 'json') {
    const objects = table.rows.map((cells) => Object.fromEntries(fields.map((field, index) => [field, cells[index]])));
    return JSON.stringify(objects, null, 2);
  }
  return table.rows.map((cells) => cells.join(' | ')).join('\n');
}

const MIME_TYPES: Record<Exclude<SentenceExportFormat, 'pdf'>, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv;charset=utf-8',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  json: 'application/json;charset=utf-8',
  txt: 'text/plain;charset=utf-8',
};

export async function createSentenceFileBlob(
  sentences: Sentence[],
  fields: SentenceExportField[],
  format: Exclude<SentenceExportFormat, 'pdf'>,
  lists: SentenceList[],
): Promise<Blob> {
  // TXT satır tabanlıdır ve sütun konumlarını güvenle temsil edemez; yalnızca
  // Fince ve Türkçe alanları dışa aktarılır (boş hücre filtresi yok, kaydırma olmaz).
  const exportFields: SentenceExportField[] = format === 'txt'
    ? fields.filter((field) => field === 'finnish' || field === 'turkish')
    : fields;
  const table = getSentenceExportTable(sentences, exportFields, lists);
  if (format === 'xlsx') {
    return new Blob([buildXlsxBytes(table.labels, table.rows)], { type: MIME_TYPES.xlsx });
  }
  if (format === 'docx') {
    const { buildWordDocx } = await import('@/lib/docxExport');
    return buildWordDocx(table);
  }
  return new Blob([serializeSentenceTextFormat(table, format, exportFields)], { type: MIME_TYPES[format] });
}

export function downloadSentenceFile(blob: Blob, format: Exclude<SentenceExportFormat, 'pdf'>): void {
  const date = new Date().toISOString().slice(0, 10);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `sanamessut-cumleler-${date}.${format}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function describeSentenceExportError(err: unknown): string {
  return describeError(err);
}
