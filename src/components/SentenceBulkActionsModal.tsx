import { useState } from 'react';
import { Check, Copy, FolderInput, ImagePlus, Loader2, Plus, Save, Trash2, X } from 'lucide-react';
import ConfirmModal from '@/components/ConfirmModal';
import Modal from '@/components/Modal';
import { supabase } from '@/lib/supabase';
import { describeError } from '@/lib/errors';
import { normalizeFinnishSentence, type Sentence, type SentenceLearningStatus } from '@/lib/sentences';
import { useSentences } from '@/contexts/SentenceContext';

type BulkAction = 'copy' | 'move' | 'status' | 'images' | 'delete' | 'permanent';

const NEW_LIST = '__new_list__';
const NO_LIST = '__no_list__';

interface DuplicatePair {
  source: Sentence;
  target: Sentence;
}

interface SentenceBulkActionsModalProps {
  selected: Sentence[];
  onClose: () => void;
  onDone: () => void;
  onPermanentlyDelete: (ids: string[]) => Promise<void>;
}

export default function SentenceBulkActionsModal({ selected, onClose, onDone, onPermanentlyDelete }: SentenceBulkActionsModalProps) {
  const { sentenceLists, sentences, saveSentence, addSentenceList, copySentences, replaceSentences, deleteSentence, updateSentenceStatus } = useSentences();
  const sourceListIds = new Set(selected.map((sentence) => sentence.list_id ?? NO_LIST));
  const selectableLists = sentenceLists.filter((list) => !sourceListIds.has(list.id));

  const [action, setAction] = useState<BulkAction>('move');
  const [target, setTarget] = useState<string>(selectableLists[0]?.id ?? NEW_LIST);
  const [newListName, setNewListName] = useState('');
  const [status, setStatus] = useState<SentenceLearningStatus>('learned');
  const [isSaving, setIsSaving] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<'delete' | 'permanent' | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicatePair[] | null>(null);
  const [selectedDuplicateIds, setSelectedDuplicateIds] = useState<string[]>([]);
  const [pendingTransfer, setPendingTransfer] = useState<{ targetListId: string | null; action: 'copy' | 'move' } | null>(null);

  const sourceIds = selected.map((sentence) => sentence.id);

  const transfer = async (ids: string[], targetListId: string | null, transferAction: 'copy' | 'move') => {
    if (ids.length === 0) return;
    if (transferAction === 'copy') {
      await copySentences(ids, targetListId);
    } else {
      const targets = selected.filter((item) => ids.includes(item.id));
      for (let index = 0; index < targets.length; index += 1) {
        await saveSentenceMove(targets[index], targetListId);
        setProgress({ done: index + 1, total: targets.length });
      }
    }
  };

  // Taşıma: mevcut cümlenin listesi değiştirilir (kopyalama değil, update).
  const saveSentenceMove = async (sentence: Sentence, targetListId: string | null) => {
    await saveSentence(
      {
        finnish: sentence.finnish,
        turkish: sentence.turkish,
        list_id: targetListId,
        grammar_note: sentence.grammar_note,
        focus_expression: sentence.focus_expression,
        image_url: sentence.image_url,
        image_source: sentence.image_source,
        image_credit: sentence.image_credit,
      },
      sentence.id,
    );
  };

  const findDuplicates = (targetListId: string | null): DuplicatePair[] => {
    const targetSentences = sentences.filter((sentence) => (sentence.list_id ?? null) === targetListId);
    return selected.flatMap((source) => {
      const match = targetSentences.find(
        (sentence) => sentence.id !== source.id && normalizeFinnishSentence(sentence.finnish) === normalizeFinnishSentence(source.finnish),
      );
      return match ? [{ source, target: match }] : [];
    });
  };

  const prepareTransfer = async (targetListId: string | null, transferAction: 'copy' | 'move'): Promise<boolean> => {
    const duplicatePairs = findDuplicates(targetListId);
    if (duplicatePairs.length > 0) {
      setDuplicates(duplicatePairs);
      setSelectedDuplicateIds([]);
      setPendingTransfer({ targetListId, action: transferAction });
      return true;
    }
    await transfer(sourceIds, targetListId, transferAction);
    return false;
  };

  const runImages = async () => {
    const missing = selected.filter((sentence) => !sentence.image_url);
    if (missing.length === 0) {
      onDone();
      return;
    }
    let saved = 0;
    let failed = 0;
    let reason: string | null = null;
    for (let index = 0; index < missing.length; index += 1) {
      const sentence = missing[index];
      try {
        const { data, error: functionError } = await supabase.functions.invoke<{ url?: string; error?: string }>(
          'generate-sentence-image',
          { body: { finnish: sentence.finnish, turkish: sentence.turkish } },
        );
        if (functionError || !data?.url) {
          failed += 1;
          reason ??= functionError ? 'Görsel servisi hata döndürdü.' : 'Görsel servisi geçerli bir görsel döndürmedi.';
        } else {
          await saveSentence(
            {
              finnish: sentence.finnish,
              turkish: sentence.turkish,
              list_id: sentence.list_id,
              grammar_note: sentence.grammar_note,
              focus_expression: sentence.focus_expression,
              image_url: data.url,
              image_source: 'ai_generated',
              image_credit: 'Cloudflare Workers AI · Llama prompt + FLUX',
            },
            sentence.id,
          );
          saved += 1;
        }
      } catch {
        failed += 1;
        reason ??= 'Görsel sunucusuna bağlanılamadı.';
      }
      setProgress({ done: index + 1, total: missing.length });
    }
    if (failed > 0) {
      setError(`${failed} görsel oluşturulamadı (${saved} başarılı). Neden: ${reason ?? 'Bilinmeyen hata.'}`);
      return;
    }
    onDone();
  };

  const runDelete = async () => {
    for (const sentence of selected) {
      await deleteSentence(sentence.id);
    }
    onDone();
  };

  const runPermanentDelete = async () => {
    await onPermanentlyDelete(selected.map((sentence) => sentence.id));
    onDone();
  };

  const handleSubmit = async () => {
    setIsSaving(true);
    setError(null);
    setProgress({ done: 0, total: selected.length });
    try {
      if (action === 'status') {
        for (const sentence of selected) {
          await updateSentenceStatus(sentence.id, status);
        }
        onDone();
      } else if (action === 'images') {
        await runImages();
      } else if (action === 'delete') {
        await runDelete();
      } else if (action === 'permanent') {
        await runPermanentDelete();
      } else {
        let targetListId: string | null;
        if (target === NEW_LIST) {
          const name = newListName.trim();
          if (!name) {
            setError('Yeni liste adı girin.');
            return;
          }
          const created = await addSentenceList(name);
          if (!created) throw new Error('Yeni cümle listesi oluşturulamadı.');
          targetListId = created.id;
        } else if (target === NO_LIST) {
          targetListId = null;
        } else {
          targetListId = target;
        }
        const hasDuplicates = await prepareTransfer(targetListId, action);
        if (!hasDuplicates) {
          await transfer(sourceIds, targetListId, action);
          onDone();
        }
      }
    } catch (err) {
      setError(describeError(err));
    } finally {
      setIsSaving(false);
      setProgress(null);
      setConfirming(null);
    }
  };

  const confirmDuplicateSelection = async () => {
    if (!pendingTransfer || !duplicates) return;
    setIsSaving(true);
    setError(null);
    try {
      const selectedPairs = duplicates.filter((pair) => selectedDuplicateIds.includes(pair.source.id));
      const duplicateSourceIds = new Set(duplicates.map((pair) => pair.source.id));
      const nonDuplicateIds = selected.filter((sentence) => !duplicateSourceIds.has(sentence.id)).map((sentence) => sentence.id);
      await transfer(nonDuplicateIds, pendingTransfer.targetListId, pendingTransfer.action);
      if (selectedPairs.length > 0) {
        await replaceSentences(
          selectedPairs.map((pair) => ({ sourceId: pair.source.id, targetId: pair.target.id })),
          pendingTransfer.targetListId,
          pendingTransfer.action,
        );
      }
      onDone();
    } catch (err) {
      setError(describeError(err));
    } finally {
      setIsSaving(false);
      setProgress(null);
    }
  };

  const toggleDuplicate = (id: string) => {
    setSelectedDuplicateIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const toggleAllDuplicates = () => {
    const allSelected = duplicates !== null && selectedDuplicateIds.length === duplicates.length;
    setSelectedDuplicateIds(allSelected ? [] : duplicates?.map((pair) => pair.source.id) ?? []);
  };

  const applyButtonLabel =
    action === 'move' ? 'Taşı' : action === 'copy' ? 'Kopyala' : action === 'status' ? 'Uygula' : action === 'images' ? 'Görselleri oluştur' : 'İlerle';

  const handleApplyClick = () => {
    if (action === 'delete' || action === 'permanent') {
      setConfirming(action);
      return;
    }
    void handleSubmit();
  };

  return (
    <>
      <Modal title={`${selected.length} cümle için seçenekler`} onClose={onClose} maxWidthClass="max-w-lg">
        <div className="space-y-5">
          {duplicates ? (
            <>
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                Hedef listede aynı cümleler bulundu. Aşağıdan seçtikleriniz hedef listedeki cümlenin yerine yazılır; seçmedikleriniz aktarılmaz.
              </div>
              <button
                type="button"
                onClick={toggleAllDuplicates}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-blue-800 shadow-sm transition hover:bg-blue-50"
              >
                <Check className="h-4 w-4" />
                {selectedDuplicateIds.length === duplicates.length ? 'Seçimi kaldır' : 'Tümünü seç'}
              </button>
              <div className="max-h-80 space-y-2 overflow-y-auto">
                {duplicates.map((pair) => {
                  const checked = selectedDuplicateIds.includes(pair.source.id);
                  return (
                    <button
                      key={pair.source.id}
                      type="button"
                      onClick={() => toggleDuplicate(pair.source.id)}
                      aria-pressed={checked}
                      className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${checked ? 'border-blue-300 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}
                    >
                      <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${checked ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-300 bg-white'}`}>
                        {checked && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <span className="min-w-0 flex-1 text-sm">
                        <span className="block font-semibold text-slate-900">{pair.source.finnish} — {pair.source.turkish}</span>
                        <span className="mt-1 block text-xs text-slate-500">Hedefte: {pair.target.finnish} — {pair.target.turkish}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={onClose} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 transition hover:bg-slate-50"><X className="h-4 w-4" /> Vazgeç</button>
                <button type="button" onClick={() => void confirmDuplicateSelection()} disabled={isSaving} className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50">
                  {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Seçilenleri uygula
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <button type="button" onClick={() => setAction('move')} className={`inline-flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-semibold transition ${action === 'move' ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}><FolderInput className="h-5 w-5" /> Listeye taşı</button>
                <button type="button" onClick={() => setAction('copy')} className={`inline-flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-semibold transition ${action === 'copy' ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}><Copy className="h-5 w-5" /> Listeye kopyala</button>
                <button type="button" onClick={() => setAction('status')} className={`inline-flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-semibold transition ${action === 'status' ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}><Save className="h-5 w-5" /> Öğrenme Durumu Değiştir</button>
                <button type="button" onClick={() => setAction('images')} className={`inline-flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-semibold transition ${action === 'images' ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}><ImagePlus className="h-5 w-5" /> Otomatik Görsel Oluştur</button>
                <button type="button" onClick={() => setAction('delete')} className="inline-flex flex-col items-center gap-1 rounded-xl border border-rose-200 px-3 py-3 text-sm font-semibold text-rose-700 transition hover:bg-rose-50"><Trash2 className="h-5 w-5" /> Sil</button>
              </div>

              {action === 'status' && (
                <label className="block space-y-2">
                  <span className="text-sm font-semibold text-slate-700">Yeni öğrenme durumu</span>
                  <select value={status} onChange={(event) => setStatus(event.target.value as SentenceLearningStatus)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
                    <option value="not_studied">Çalışılmadı</option>
                    <option value="learned">Öğrenildi</option>
                    <option value="review">Tekrar</option>
                  </select>
                </label>
              )}

              {action === 'images' && (
                <p className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
                  Seçili görselsiz cümleler için cümlenin anlattığı sahneyi temsil eden görseller oluşturulur. Görseli olan cümleler korunur.
                </p>
              )}

              {action === 'delete' && (
                <div className="space-y-2">
                  <p className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                    Seçili cümleler silme onayından sonra geri dönüşüm kutusuna taşınır.
                  </p>
                  <button
                    type="button"
                    onClick={() => setAction('permanent')}
                    className="text-sm font-semibold text-rose-700 underline transition hover:text-rose-900"
                  >
                    Kalıcı olarak silmek istiyorum
                  </button>
                </div>
              )}

              {action === 'permanent' && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
                  Dikkat: kalıcı silme geri alınamaz. Uygulamak için "İlerle"ye, ardından onaya dokunun.
                </p>
              )}

              {(action === 'move' || action === 'copy') && (
                <div className="space-y-3">
                  <label className="block space-y-2">
                    <span className="text-sm font-semibold text-slate-700">Hedef cümle listesi</span>
                    <select value={target} onChange={(event) => setTarget(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
                      {action === 'move' && !sourceListIds.has(NO_LIST) && <option value={NO_LIST}>Listesiz</option>}
                      {selectableLists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
                      <option value={NEW_LIST}>Yeni liste oluştur</option>
                    </select>
                  </label>
                  {target === NEW_LIST && (
                    <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                      <Plus className="h-4 w-4 shrink-0 text-slate-500" />
                      <input value={newListName} onChange={(event) => setNewListName(event.target.value)} maxLength={80} placeholder="Yeni liste adı" autoFocus className="min-w-0 flex-1 bg-transparent text-slate-900 outline-none placeholder:text-slate-400" />
                    </label>
                  )}
                </div>
              )}

              {isSaving && progress && (
                <div className="space-y-1">
                  <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all"
                      style={{ width: `${progress.total === 0 ? 100 : Math.round((progress.done / progress.total) * 100)}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-500">{progress.done} / {progress.total}</p>
                </div>
              )}

              {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

              <div className="flex justify-end gap-2">
                <button type="button" onClick={onClose} disabled={isSaving} className="rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50">
                  Vazgeç
                </button>
                <button
                  type="button"
                  onClick={handleApplyClick}
                  disabled={isSaving}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {applyButtonLabel}
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>

      {confirming === 'delete' && (
        <ConfirmModal
          title={`${selected.length} cümleyi sil`}
          message="Seçili cümleler geri dönüşüm kutusuna taşınacak. Devam edilsin mi?"
          confirmLabel="Evet, sil"
          tone="danger"
          onConfirm={handleSubmit}
          onClose={() => setConfirming(null)}
        />
      )}

      {confirming === 'permanent' && (
        <ConfirmModal
          title={`${selected.length} cümleyi kalıcı sil`}
          message="Seçili cümleler tüm oyun geçmişi ve ilerlemeleriyle birlikte KALICI olarak silinecek. Bu işlem geri alınamaz."
          confirmLabel="Evet, kalıcı sil"
          tone="danger"
          onConfirm={handleSubmit}
          onClose={() => setConfirming(null)}
        />
      )}
    </>
  );
}
