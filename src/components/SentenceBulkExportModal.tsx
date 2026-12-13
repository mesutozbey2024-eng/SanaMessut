import { useMemo, useState } from 'react';
import { ChevronDown, Download, Printer } from 'lucide-react';
import Modal from '@/components/Modal';
import { openPrintableSentenceList } from '@/lib/sentencePrint';
import {
  createSentenceFileBlob,
  downloadSentenceFile,
  SENTENCE_DEFAULT_EXPORT_FIELDS,
  SENTENCE_EXPORT_FIELDS,
  SENTENCE_EXPORT_FORMATS,
  getSentenceExportTable,
  sortExportSentences,
  type SentenceExportField,
  type SentenceExportFormat,
  type SentenceExportSort,
} from '@/lib/sentenceExport';
import { type Sentence, type SentenceList } from '@/lib/sentences';

interface SentenceBulkExportModalProps {
  sentences: Sentence[];
  lists: SentenceList[];
  onClose: () => void;
  initialListIds?: string[];
}

const SORT_OPTIONS: { value: SentenceExportSort; label: string }[] = [
  { value: 'default', label: 'Varsayılan' },
  { value: 'asc', label: "A'dan Z'ye (A-Z)" },
  { value: 'desc', label: "Z'den A'ya (Z-A)" },
];

function toggleItem<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((value) => value !== item) : [...list, item];
}

function Accordion({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center justify-between bg-sky-100/70 px-4 py-3 text-left font-bold text-slate-900 transition hover:bg-sky-100"
      >
        <span>{title}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="border-t border-slate-100 bg-white p-4">{children}</div>}
    </div>
  );
}

function FilterChip({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${
        active ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
      }`}
    >
      {label}
    </button>
  );
}

export default function SentenceBulkExportModal({ sentences, lists, onClose, initialListIds = [] }: SentenceBulkExportModalProps) {
  const [listOpen, setListOpen] = useState(false);
  const [formatOpen, setFormatOpen] = useState(false);
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const [sort, setSort] = useState<SentenceExportSort>('default');
  const [format, setFormat] = useState<SentenceExportFormat>('pdf');
  const [fields, setFields] = useState<SentenceExportField[]>(SENTENCE_DEFAULT_EXPORT_FIELDS);
  const [listIds, setListIds] = useState<string[]>(initialListIds);
  const [isExporting, setIsExporting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const selected = useMemo(
    () =>
      sortExportSentences(
        listIds.length === 0
          ? sentences
          : sentences.filter((sentence) => listIds.includes(sentence.list_id ?? '__none__')),
        sort,
      ),
    [sentences, listIds, sort],
  );

  const orderedFields = SENTENCE_EXPORT_FIELDS.map((field) => field.value).filter((field) => fields.includes(field));
  const canExport = selected.length > 0 && orderedFields.length > 0 && !isExporting;

  const handleExport = async () => {
    if (!canExport) return;
    setMessage(null);
    setExportError(null);

    if (format === 'pdf') {
      const opened = openPrintableSentenceList(getSentenceExportTable(selected, orderedFields, lists));
      if (!opened) {
        setExportError('Yazdırma penceresi açılamadı. Tarayıcının açılır pencere engelini kaldırıp tekrar deneyin.');
      }
      return;
    }

    setIsExporting(true);
    try {
      const blob = await createSentenceFileBlob(selected, orderedFields, format, lists);
      downloadSentenceFile(blob, format);
      setMessage(`${selected.length} cümle dosyaya aktarıldı.`);
    } catch {
      setExportError('Dosya oluşturulurken bir sorun oluştu. Lütfen tekrar deneyin.');
    } finally {
      setIsExporting(false);
    }
  };

  const isPdf = format === 'pdf';

  return (
    <Modal title="Cümleleri dışa aktar" onClose={onClose} maxWidthClass="max-w-3xl">
      <div className="space-y-6">
        <Accordion title="1. Cümle Listeleri" open={listOpen} onToggle={() => setListOpen((open) => !open)}>
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-sm font-semibold text-slate-700">Sıralama</p>
              <div className="flex flex-wrap gap-2">
                {SORT_OPTIONS.map((option) => (
                  <FilterChip
                    key={option.value}
                    label={option.label}
                    active={sort === option.value}
                    onClick={() => setSort(option.value)}
                  />
                ))}
              </div>
            </div>
            {lists.length === 0 && (
              <p className="text-sm text-slate-500">Henüz cümle listesi yok; tüm cümleler seçilir.</p>
            )}
            <div className="flex flex-wrap gap-2">
              {lists.map((list) => (
                <FilterChip
                  key={list.id}
                  label={list.name}
                  active={listIds.includes(list.id)}
                  onClick={() => setListIds((current) => toggleItem(current, list.id))}
                />
              ))}
            </div>
            <p className="text-xs text-slate-500">Hiçbir liste seçilmezse tüm cümleler aktarılır.</p>
          </div>
        </Accordion>

        <Accordion title="2. Dosya Biçimi" open={formatOpen} onToggle={() => setFormatOpen((open) => !open)}>
          <div className="grid gap-3 sm:grid-cols-3">
            {SENTENCE_EXPORT_FORMATS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setFormat(option.value)}
                aria-pressed={format === option.value}
                className={`rounded-xl border-2 px-4 py-3 text-left transition ${
                  format === option.value ? 'border-blue-600 bg-blue-50' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <span className="block font-bold text-slate-900">{option.label}</span>
                <span className="block text-xs leading-snug text-slate-600">{option.description}</span>
              </button>
            ))}
          </div>
        </Accordion>

        <Accordion title="3. Eklenecek Bilgiler" open={fieldsOpen} onToggle={() => setFieldsOpen((open) => !open)}>
          <div className="grid gap-2 sm:grid-cols-2">
            {SENTENCE_EXPORT_FIELDS.map((field) => (
              <label key={field.value} className="flex items-center gap-3 rounded-xl px-2 py-2 text-sm text-slate-700 hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={fields.includes(field.value)}
                  onChange={() => setFields((current) => toggleItem(current, field.value))}
                  className="h-4 w-4 accent-blue-700"
                />
                {field.label}
              </label>
            ))}
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            Ä, Ö ve Å gibi Fince harfler tüm biçimlerde korunur. CSV dosyasında sütunlar noktalı virgülle ayrılır.
          </p>
        </Accordion>

        <div className="flex flex-col gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-800">{selected.length} cümle dışa aktarılacak</p>
            {message && <p className="text-sm font-medium text-emerald-700">{message}</p>}
            {exportError && <p className="text-sm font-medium text-rose-700">{exportError}</p>}
            {selected.length === 0 && (
              <p className="text-sm text-amber-700">Seçtiğiniz listelerde cümle yok.</p>
            )}
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-5 py-3 font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Kapat
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={!canExport}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white shadow-sm transition hover:bg-blue-800 disabled:opacity-50"
            >
              {isPdf ? <Printer className="h-4 w-4" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
              {isExporting ? 'Hazırlanıyor...' : isPdf ? 'PDF olarak yazdır' : 'Dosyayı indir'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
