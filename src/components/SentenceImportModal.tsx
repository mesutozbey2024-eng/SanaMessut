import { useMemo, useState, type FormEvent } from 'react';
import { FileText, Plus, Table2, Braces, X } from 'lucide-react';
import Modal from '@/components/Modal';
import GoogleAiSentencePanel from '@/components/GoogleAiSentencePanel';
import GoogleAiSentenceTranslatePanel from '@/components/GoogleAiSentenceTranslatePanel';
import { useSentences } from '@/contexts/SentenceContext';
import { useBackLayer } from '@/hooks/useBackLayer';
import { describeError } from '@/lib/errors';
import {
  buildSentenceImportPreview,
  countSentenceRowsByStatus,
  guessSentenceMapping,
  parseSentenceImportFile,
  type SentenceColumnMapping,
  type SentenceImportDefaults,
  type SentenceImportFormat,
  type SentenceImportPreviewRow,
  type SentenceParsedTable,
} from '@/lib/sentenceImport';
import { type SentenceFormValues } from '@/lib/sentences';

interface SentenceImportModalProps {
  onClose: () => void;
  defaultListId?: string | null;
  onOpenSingleForm?: () => void;
}

type Phase = 'pick' | 'review' | 'running' | 'done';

const STATUS_STYLES = {
  ready: 'bg-emerald-50 text-emerald-700',
  duplicate: 'bg-amber-50 text-amber-800',
  invalid: 'bg-rose-50 text-rose-700',
} as const;

const STATUS_LABELS = {
  ready: 'Eklenecek',
  duplicate: 'Zaten var',
  invalid: 'Hatalı',
} as const;

const selectClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';

const FORMAT_OPTIONS: { value: SentenceImportFormat; label: string; icon: typeof Table2; hint: string }[] = [
  { value: 'txt', label: 'Düz metin', icon: FileText, hint: 'Her satıra bir cümle çifti ( | veya sekme ayraçlı)' },
  { value: 'csv', label: 'CSV', icon: Table2, hint: 'Noktalı virgül veya virgülle ayrılmış tablo' },
  { value: 'json', label: 'JSON', icon: Braces, hint: 'Dizi veya { "sentences": [...] } yapısı' },
];

export default function SentenceImportModal({ onClose, defaultListId = null, onOpenSingleForm }: SentenceImportModalProps) {
  const { sentenceLists, sentences, insertSentences, addSentenceList } = useSentences();
  const [phase, setPhase] = useState<Phase>('pick');
  const [pickError, setPickError] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState('');
  const [table, setTable] = useState<SentenceParsedTable | null>(null);
  const [mapping, setMapping] = useState<SentenceColumnMapping>({});
  const [defaults, setDefaults] = useState<SentenceImportDefaults>({ listId: defaultListId });
  const [progress, setProgress] = useState(0);
  const [toInsertCount, setToInsertCount] = useState(0);
  const [result, setResult] = useState<{ inserted: number; errorMessage: string | null } | null>(null);
  const [excludedRecordNumbers, setExcludedRecordNumbers] = useState<Set<number>>(new Set());
  const [previewFormat, setPreviewFormat] = useState<SentenceImportFormat>('txt');
  const [isCreatingList, setIsCreatingList] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [listError, setListError] = useState<string | null>(null);
  const [isSavingList, setIsSavingList] = useState(false);

  const rows = useMemo(
    () => (table ? buildSentenceImportPreview(table, mapping, defaults, sentences, sentenceLists) : []),
    [table, mapping, defaults, sentences, sentenceLists],
  );
  const visibleRows = rows.filter((row) => !excludedRecordNumbers.has(row.recordNumber));
  const counts = countSentenceRowsByStatus(visibleRows);
  const requiredMapped = mapping.finnish !== undefined && mapping.turkish !== undefined;
  const hasMissingList = visibleRows.some((row) => row.issues.includes('Liste seçilmedi'));
  const canStart = requiredMapped && !hasMissingList && counts.ready > 0;

  const loadParsedTable = (parsed: SentenceParsedTable) => {
    setTable(parsed);
    setMapping(guessSentenceMapping(parsed.headers));
    setDefaults({ listId: defaultListId });
    setExcludedRecordNumbers(new Set());
    setPhase('review');
  };

  const handlePreview = () => {
    setPickError(null);
    try {
      loadParsedTable(parseSentenceImportFile(extractedText, previewFormat));
    } catch (error) {
      setPickError(error instanceof Error ? error.message : 'Metin okunamadı.');
    }
  };

  const handleStart = async (previewRows: SentenceImportPreviewRow[]) => {
    const toInsert: SentenceFormValues[] = previewRows.flatMap((row) => (row.status === 'ready' && row.values ? [row.values] : []));
    setToInsertCount(toInsert.length);
    setProgress(0);
    setPhase('running');
    const outcome = await insertSentences(toInsert, setProgress);
    setResult(outcome);
    setPhase('done');
  };

  const handleBackToPick = () => {
    setTable(null);
    setPickError(null);
    setPhase('pick');
  };

  useBackLayer(phase === 'review', handleBackToPick);

  const handleCreateList = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed) {
      setListError('Lütfen bir cümle listesi adı girin.');
      return;
    }
    if (sentenceLists.some((list) => list.name.toLocaleLowerCase('tr-TR') === trimmed.toLocaleLowerCase('tr-TR'))) {
      setListError('Bu isimde bir cümle listesi zaten var.');
      return;
    }
    setIsSavingList(true);
    setListError(null);
    try {
      const created = await addSentenceList(trimmed);
      if (created) {
        setDefaults((current) => ({ ...current, listId: created.id }));
        setNewListName('');
        setIsCreatingList(false);
      }
    } catch (error) {
      setListError(describeError(error));
    } finally {
      setIsSavingList(false);
    }
  };

  const setColumn = (target: keyof SentenceColumnMapping, value: string) => {
    const next = { ...mapping };
    if (value === '') delete next[target];
    else next[target] = Number(value);
    setMapping(next);
  };

  return (
    <Modal title="Toplu cümle ekle" onClose={onClose} maxWidthClass="max-w-4xl">
      {phase === 'pick' && (
        <div className="space-y-5">
          <div className="space-y-3">
            <label className="block text-sm font-semibold text-slate-700">
              Veri biçimi <span className="text-rose-600">*</span>
            </label>
            <div className="grid grid-cols-3 gap-3">
              {FORMAT_OPTIONS.map(({ value, label, icon: Icon, hint }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setPreviewFormat(value)}
                  aria-pressed={previewFormat === value}
                  className={`flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-semibold transition ${
                    previewFormat === value
                      ? 'border-blue-600 bg-blue-50 text-blue-900 shadow-sm'
                      : 'border-slate-300 bg-white text-slate-600 hover:border-blue-300'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {label}
                  <span className="text-center text-xs font-normal leading-snug text-slate-500">{hint}</span>
                </button>
              ))}
            </div>
            <label htmlFor="sentence-list-input" className="block text-sm font-semibold text-slate-700">
              {previewFormat === 'json' ? 'JSON içeriği' : 'Fince cümle | Türkçe anlamı listesi'}
            </label>
            <textarea
              id="sentence-list-input"
              value={extractedText}
              onChange={(event) => setExtractedText(event.target.value)}
              rows={18}
              placeholder={'Minä menen tänään kauppaan. | Bugün markete gidiyorum.\nHelsingissä sataa paljon. | Helsinki\'de çok yağmur yağar.'}
              className="min-h-64 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-mono text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
            <p className="text-xs leading-relaxed text-slate-500">
              {previewFormat === 'csv'
                ? 'CSV içeriğinizi yapıştırın. Ayraç (noktalı virgül veya virgül) içerikten otomatik bulunur; tırnak içindeki virgül, noktalı virgül ve satır sonları korunur.'
                : previewFormat === 'json'
                  ? 'JSON içeriğinizi yapıştırın. finnish, turkish, grammar_note, focus_expression ve list alanları okunur.'
                  : 'Her satıra bir cümle çifti yazın. Ayırıcı olarak dikey çizgi ( | ) veya sekme boşluğu kullanın.'}
            </p>
            <div className="flex w-full gap-3">
              <GoogleAiSentencePanel />
              <button
                type="button"
                onClick={handlePreview}
                disabled={extractedText.trim() === ''}
                className="inline-flex min-w-0 flex-1 items-center justify-center rounded-xl bg-blue-700 px-3 py-3 text-center text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 disabled:opacity-50"
              >
                Önizle
              </button>
            </div>
            {extractedText.trim() !== '' && <GoogleAiSentenceTranslatePanel sourceText={extractedText} />}
            {onOpenSingleForm && (
              <button
                type="button"
                onClick={onOpenSingleForm}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-sm font-semibold text-blue-800 transition hover:bg-blue-100"
              >
                <Plus className="h-4 w-4" /> Tek cümle mi eklemek istiyorsunuz? Formu açın
              </button>
            )}
          </div>

          {pickError && (
            <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
              {pickError}
            </p>
          )}

          <div className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50 p-4">
            <h3 className="text-sm font-bold text-blue-900">Nasıl Kullanılır?</h3>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-blue-800">
              <li>"Google AI Mode ile çevir" butonuna tıklayın.</li>
              <li>Yeni sekmede metninizi yazın, yapıştırın veya fotoğraf/belge yükleyin.</li>
              <li>Oluşan "Fince cümle | Türkçe anlamı" listesini olduğu gibi kopyalayıp buradaki kutuya yapıştırın.</li>
              <li>Önizle'ye tıklayın, cümleleri kontrol edin ve cümle listesini seçin.</li>
            </ol>
          </div>
        </div>
      )}

      {phase === 'review' && table && (
        <div className="space-y-6">
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">1. Sütunları eşleştirin</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {(['finnish', 'turkish', 'grammar_note', 'focus_expression', 'list'] as const).map((target) => {
                const labels: Record<typeof target, string> = {
                  finnish: 'Fince cümle',
                  turkish: 'Türkçe anlamı',
                  grammar_note: 'Dilbilgisi notu',
                  focus_expression: 'Odak ifade',
                  list: 'Cümle listesi (dosyadan)',
                };
                const required = target === 'finnish' || target === 'turkish';
                return (
                  <label key={target} className="block space-y-1.5">
                    <span className="text-sm font-semibold text-slate-700">
                      {labels[target]}
                      {required && <span className="text-rose-600"> *</span>}
                    </span>
                    <select
                      className={selectClass}
                      value={mapping[target] === undefined ? '' : String(mapping[target])}
                      onChange={(event) => setColumn(target, event.target.value)}
                    >
                      <option value="">Bu bilgi yok</option>
                      {table.headers.map((header, index) => (
                        <option key={index} value={index}>
                          {header.trim() || `Sütun ${index + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })}
            </div>

            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-slate-700">
                {mapping.list !== undefined ? 'Liste bulunamayan satırlar için liste' : 'Cümle listesi'}
                {mapping.list === undefined && <span className="text-rose-600"> *</span>}
              </span>
              <select
                className={`${selectClass} ${hasMissingList ? 'border-rose-500 ring-2 ring-rose-100 focus:border-rose-500 focus:ring-rose-100' : ''}`}
                value={defaults.listId ?? ''}
                onChange={(event) => setDefaults({ ...defaults, listId: event.target.value || null })}
              >
                <option value="">Cümle listesi seçin</option>
                {sentenceLists.map((list) => (
                  <option key={list.id} value={list.id}>{list.name}</option>
                ))}
              </select>
              {hasMissingList && (
                <span className="block text-xs font-semibold text-rose-700">
                  {mapping.list !== undefined
                    ? 'Bazı satırlarda liste adı boş (bunlar için varsayılan liste kullanılır) veya listede olmayan bir ad var. Eşleşmeyen satırları çıkarın ya da "Yeni Liste Ekle" ile o adla liste oluşturun.'
                    : 'Liste seçilmedi. Lütfen bir cümle listesi seçin.'}
                </span>
              )}
              <button
                type="button"
                onClick={() => { setListError(null); setIsCreatingList(true); }}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 transition hover:text-blue-900"
              >
                <Plus className="h-4 w-4" /> Yeni Liste Ekle
              </button>
            </label>
          </section>

          <section className="space-y-3 border-t border-slate-200 pt-5">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">2. Önizleme</h3>
            <div className="flex flex-wrap gap-3 text-sm font-semibold">
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-emerald-700">{counts.ready} eklenecek</span>
              <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-800">{counts.duplicate} zaten kayıtlı</span>
              <span className="rounded-full bg-rose-50 px-3 py-1 text-rose-700">{counts.invalid} hatalı</span>
            </div>
            {counts.duplicate > 0 && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
                {counts.duplicate} cümle zaten kayıtlı; bunlar eklenmez. {counts.ready} yeni cümle eklenecek.
              </p>
            )}
            <p className="text-xs text-slate-500">
              İstemediğiniz satırları çarpı düğmesiyle çıkarabilirsiniz.
            </p>
            <div className="max-h-[32rem] overflow-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-center">Çıkar</th>
                    <th className="px-3 py-2">Kayıt</th>
                    <th className="px-3 py-2">Fince cümle</th>
                    <th className="px-3 py-2">Türkçe anlamı</th>
                    <th className="px-3 py-2">Durum</th>
                    <th className="px-3 py-2">Not</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRows.map((row) => (
                    <tr key={row.recordNumber}>
                      <td className="px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => setExcludedRecordNumbers((previous) => new Set(previous).add(row.recordNumber))}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-rose-50 hover:text-rose-700"
                          aria-label={`${row.recordNumber}. kaydı çıkar`}
                          title="Bu kaydı ekleme"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </td>
                      <td className="px-3 py-2 text-slate-500">{row.recordNumber}</td>
                      <td className="max-w-xs px-3 py-2 font-semibold text-slate-900">{row.values?.finnish ?? '-'}</td>
                      <td className="max-w-xs px-3 py-2 text-slate-700">{row.values?.turkish ?? '-'}</td>
                      <td className="px-3 py-2">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLES[row.status]}`}>
                          {STATUS_LABELS[row.status]}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-xs text-slate-600">{row.issues.join(', ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500">
              {visibleRows.length} kayıt gösteriliyor. Toplam {rows.length} kayıttan {rows.length - visibleRows.length} kayıt çıkarıldı.
            </p>
          </section>

          <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-between">
            <button
              type="button"
              onClick={handleBackToPick}
              className="rounded-xl border border-blue-200 bg-blue-50 px-5 py-3 font-semibold text-slate-700 transition hover:bg-blue-100"
            >
              Geri dön
            </button>
            <button
              type="button"
              onClick={() => handleStart(visibleRows)}
              disabled={!canStart}
              className="rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white shadow-sm transition hover:bg-blue-800 disabled:opacity-50"
            >
              {counts.ready} cümleyi ekle
            </button>
          </div>
        </div>
      )}

      {phase === 'running' && (
        <div className="space-y-4 py-6" role="status">
          <p className="text-center font-semibold text-slate-800">
            {progress} / {toInsertCount} cümle ekleniyor...
          </p>
          <div className="h-3 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-blue-700 transition-all duration-300"
              style={{ width: `${toInsertCount === 0 ? 0 : Math.round((progress / toInsertCount) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {phase === 'done' && result && (
        <div className="space-y-4" role="status">
          {result.errorMessage ? (
            <>
              <p className="font-semibold text-rose-700">
                {result.inserted} cümle eklendi, işlem bir hata nedeniyle durdu.
              </p>
              <p className="text-sm text-slate-600">{result.errorMessage}</p>
              <p className="text-sm text-slate-600">
                Aynı cümleleri tekrar eklediğinizde zaten kayıtlı olanlar atlanır; kalanlar eklenir.
              </p>
            </>
          ) : (
            <p className="font-semibold text-emerald-700">{result.inserted} cümle eklendi.</p>
          )}
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-5">
            <button
              type="button"
              onClick={handleBackToPick}
              className="rounded-xl border border-slate-300 px-5 py-3 font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Yeni ekleme yap
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white shadow-sm transition hover:bg-blue-800"
            >
              Kapat
            </button>
          </div>
        </div>
      )}

      {isCreatingList && (
        <Modal title="Yeni Liste Ekle" onClose={() => setIsCreatingList(false)}>
          <form onSubmit={handleCreateList} className="space-y-5">
            <div>
              <label htmlFor="sentence-import-new-list" className="mb-1.5 block text-sm font-semibold text-slate-700">
                Cümle listesi adı *
              </label>
              <input
                id="sentence-import-new-list"
                value={newListName}
                onChange={(event) => setNewListName(event.target.value)}
                maxLength={80}
                autoFocus
                className={selectClass}
                placeholder="Örn. Günlük Hayat"
              />
            </div>
            {listError && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{listError}</p>}
            <div className="flex justify-end gap-3 border-t border-slate-200 pt-5">
              <button type="button" onClick={() => setIsCreatingList(false)} className="rounded-xl border border-slate-300 px-5 py-3 font-semibold text-slate-700">
                Vazgeç
              </button>
              <button type="submit" disabled={isSavingList} className="rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white disabled:opacity-50">
                {isSavingList ? 'Oluşturuluyor...' : 'Oluştur'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </Modal>
  );
}
