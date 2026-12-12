import { useMemo, useState } from 'react';
import ImportReviewPanel from '@/components/ImportReviewPanel';
import GoogleAiTranslatePanel from '@/components/GoogleAiTranslatePanel';
import Modal from '@/components/Modal';
import { useBackLayer } from '@/hooks/useBackLayer';
import { useLibrary } from '@/contexts/LibraryContext';
import {
  buildImportPreview,
  guessMapping,
  parseImportFile,
  type ColumnMapping,
  type ImportDefaults,
  type ImportPreviewRow,
  type ParsedTable,
} from '@/lib/wordImport';
import type { WordFormValues } from '@/lib/vocabulary';

interface WordImportModalProps {
  onClose: () => void;
  defaultCategoryId?: string | null;
}

type Phase = 'pick' | 'review' | 'running' | 'done';

export default function WordImportModal({ onClose, defaultCategoryId = null }: WordImportModalProps) {
  const { categories, words, insertWords } = useLibrary();
  const initialDefaults = useMemo<ImportDefaults>(() => ({ categoryId: defaultCategoryId }), [defaultCategoryId]);
  const [phase, setPhase] = useState<Phase>('pick');
  const [pickError, setPickError] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState('');
  const [table, setTable] = useState<ParsedTable | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [defaults, setDefaults] = useState<ImportDefaults>(initialDefaults);
  const [progress, setProgress] = useState(0);
  const [toInsertCount, setToInsertCount] = useState(0);
  const [result, setResult] = useState<{ inserted: number; errorMessage: string | null } | null>(null);

  const rows = useMemo(
    () => (table ? buildImportPreview(table, mapping, defaults, categories, words) : []),
    [table, mapping, defaults, categories, words],
  );

  const loadParsedTable = (parsed: ParsedTable) => {
    setTable(parsed);
    setMapping(guessMapping(parsed.headers));
    setDefaults(initialDefaults);
    setPhase('review');
  };

  const handlePreview = () => {
    setPickError(null);
    try {
      loadParsedTable(parseImportFile(extractedText, 'txt'));
    } catch (error) {
      setPickError(error instanceof Error ? error.message : 'Metin okunamadı.');
    }
  };

  const handleStart = async (previewRows: ImportPreviewRow[]) => {
    const toInsert: WordFormValues[] = previewRows.flatMap((row) => (row.status === 'ready' && row.values ? [row.values] : []));
    setToInsertCount(toInsert.length);
    setProgress(0);
    setPhase('running');
    const outcome = await insertWords(toInsert, setProgress);
    setResult(outcome);
    setPhase('done');
  };

  const handleBackToPick = () => {
    setTable(null);
    setPickError(null);
    setPhase('pick');
  };

  useBackLayer(phase === 'review', handleBackToPick);

  return (
    <Modal title="Toplu kelime ekle" onClose={onClose} maxWidthClass="max-w-4xl">
      {phase === 'pick' && (
        <div className="space-y-5">
          <div className="space-y-3">
            <label htmlFor="word-list" className="block text-sm font-semibold text-slate-700">
              Kelime, anlam ve örnek cümle listesi
            </label>
            <textarea
              id="word-list"
              value={extractedText}
              onChange={(event) => setExtractedText(event.target.value)}
              rows={18}
              placeholder={'kissa - kedi\nkoira - köpek\n\nÖRNEK CÜMLELER\nMinä näen kissan. - Ben bir kedi görüyorum.\nKoira nukkuu. - Köpek uyuyor.'}
              className="min-h-64 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-mono text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
            <p className="text-xs text-slate-500">Kelime ve örnek cümleleri tek seferde yaklaşık 500 kelimeye kadar yapıştırabilirsiniz.</p>
            <div className="flex w-full gap-3">
              <GoogleAiTranslatePanel />
              <button
                type="button"
                onClick={handlePreview}
                disabled={extractedText.trim() === ''}
                className="inline-flex min-w-0 flex-1 items-center justify-center rounded-xl bg-blue-700 px-3 py-3 text-center text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 disabled:opacity-50"
              >
                Önizle
              </button>
            </div>
          </div>

          {pickError && (
            <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
              {pickError}
            </p>
          )}

          <div className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50 p-4">
            <h3 className="text-sm font-bold text-blue-900">Nasıl Kullanılır?</h3>
            <p className="text-sm leading-relaxed text-blue-800">
              A. Bir ya da birkaç kelimeyi manuel olarak eklemek için kelimeleri "Fince - Türkçe" biçiminde kutuya yazıp Önizle'ye tıklayın. Örnek cümle eklemek için kelime listesinden sonra "ÖRNEK CÜMLELER" başlığını kullanın.
            </p>
            <p className="text-sm leading-relaxed text-blue-800">B. Bir belge, fotoğraf veya metindeki kelimeleri toplu eklemek için:</p>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-blue-800">
              <li>"Google AI Mode ile çevir" butonuna tıklayın.</li>
              <li>Yeni sekmede metni yazın, yapıştırın veya fotoğraf/belge yükleyin.</li>
              <li>Oluşan Fince-Türkçe listesini ve "ÖRNEK CÜMLELER" bölümünü birlikte kopyalayıp buradaki kutuya yapıştırın.</li>
              <li>Önizle'ye tıklayın, örnek cümleleri kontrol edin ve kelime listesini seçin.</li>
            </ol>
          </div>
        </div>
      )}

      {phase === 'review' && table && (
        <ImportReviewPanel
          table={table}
          mapping={mapping}
          onMappingChange={setMapping}
          defaults={defaults}
          onDefaultsChange={setDefaults}
          categories={categories}
          rows={rows}
          onStart={(previewRows) => void handleStart(previewRows)}
          onBack={handleBackToPick}
        />
      )}

      {phase === 'running' && (
        <div className="space-y-4 py-6" role="status">
          <p className="text-center font-semibold text-slate-800">
            {progress} / {toInsertCount} kelime ekleniyor...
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
                {result.inserted} kelime eklendi, işlem bir hata nedeniyle durdu.
              </p>
              <p className="text-sm text-slate-600">{result.errorMessage}</p>
              <p className="text-sm text-slate-600">
                Aynı kelimeleri tekrar eklediğinizde zaten kayıtlı olanlar atlanır; kalanlar eklenir.
              </p>
            </>
          ) : (
            <p className="font-semibold text-emerald-700">{result.inserted} kelime eklendi.</p>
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
    </Modal>
  );
}
