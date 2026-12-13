import { useState } from 'react';
import { FolderInput, ImagePlus, Loader2, Save, Trash2 } from 'lucide-react';
import ConfirmModal from '@/components/ConfirmModal';
import Modal from '@/components/Modal';
import { supabase } from '@/lib/supabase';
import { describeError } from '@/lib/errors';
import { type Sentence, type SentenceLearningStatus } from '@/lib/sentences';
import { useSentences } from '@/contexts/SentenceContext';

type BulkAction = 'move' | 'status' | 'images' | 'delete' | 'permanent';

const STATUS_OPTIONS: { value: SentenceLearningStatus; label: string }[] = [
  { value: 'not_studied', label: 'Çalışılmadı' },
  { value: 'learned', label: 'Öğrenildi' },
  { value: 'review', label: 'Tekrar' },
];

const IMAGE_CREDIT = 'Cloudflare Workers AI · Llama prompt + FLUX';

interface SentenceBulkActionsModalProps {
  selected: Sentence[];
  onClose: () => void;
  onDone: () => void;
  onPermanentlyDelete: (ids: string[]) => Promise<void>;
}

export default function SentenceBulkActionsModal({ selected, onClose, onDone, onPermanentlyDelete }: SentenceBulkActionsModalProps) {
  const { sentenceLists, saveSentence, deleteSentence, updateSentenceStatus } = useSentences();
  const sourceListIds = new Set(selected.map((sentence) => sentence.list_id ?? '__none__'));
  const selectableLists = sentenceLists.filter((list) => !sourceListIds.has(list.id));

  const [action, setAction] = useState<BulkAction>('move');
  const [targetListId, setTargetListId] = useState<string>(selectableLists[0]?.id ?? '');
  const [status, setStatus] = useState<SentenceLearningStatus>('learned');
  const [isSaving, setIsSaving] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<BulkAction | null>(null);

  const runMove = async () => {
    const targets = selected;
    for (let index = 0; index < targets.length; index += 1) {
      const sentence = targets[index];
      await saveSentence(
        {
          finnish: sentence.finnish,
          turkish: sentence.turkish,
          list_id: targetListId || null,
          grammar_note: sentence.grammar_note,
          focus_expression: sentence.focus_expression,
          image_url: sentence.image_url,
          image_source: sentence.image_source,
          image_credit: sentence.image_credit,
        },
        sentence.id,
      );
      setProgress({ done: index + 1, total: targets.length });
    }
    onDone();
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
              image_credit: IMAGE_CREDIT,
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

  const handleApply = async () => {
    setIsSaving(true);
    setError(null);
    setProgress({ done: 0, total: selected.length });
    try {
      if (action === 'move') {
        if (!targetListId) {
          setError('Hedef cümle listesi seçin.');
          return;
        }
        await runMove();
      } else if (action === 'status') {
        await Promise.all(selected.map((sentence) => updateSentenceStatus(sentence.id, status)));
        onDone();
      } else if (action === 'images') {
        await runImages();
      } else if (action === 'delete') {
        await runDelete();
      } else if (action === 'permanent') {
        await runPermanentDelete();
      }
    } catch (err) {
      setError(describeError(err));
    } finally {
      setIsSaving(false);
      setProgress(null);
      setConfirming(null);
    }
  };

  const applyButtonLabel =
    action === 'move' ? 'Taşı' : action === 'status' ? 'Uygula' : action === 'images' ? 'Görselleri oluştur' : 'İlerle';

  const handleApplyClick = () => {
    if (action === 'delete' || action === 'permanent') {
      setConfirming(action);
      return;
    }
    void handleApply();
  };

  return (
    <>
      <Modal title={`${selected.length} cümle için seçenekler`} onClose={onClose} maxWidthClass="max-w-lg">
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => setAction('move')}
              className={`inline-flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-semibold transition ${action === 'move' ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
            >
              <FolderInput className="h-5 w-5" /> Listeye taşı
            </button>
            <button
              type="button"
              onClick={() => setAction('status')}
              className={`inline-flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-semibold transition ${action === 'status' ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
            >
              <Save className="h-5 w-5" /> Öğrenme Durumu Değiştir
            </button>
            <button
              type="button"
              onClick={() => setAction('images')}
              className={`inline-flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-semibold transition ${action === 'images' ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
            >
              <ImagePlus className="h-5 w-5" /> Otomatik Görsel Oluştur
            </button>
            <button
              type="button"
              onClick={() => setAction('delete')}
              className={`inline-flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-semibold transition ${action === 'delete' || action === 'permanent' ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
            >
              <Trash2 className="h-5 w-5" /> Sil
            </button>
          </div>

          {action === 'move' && (
            <label className="block space-y-2">
              <span className="text-sm font-semibold text-slate-700">Hedef cümle listesi</span>
              <select
                value={targetListId}
                onChange={(event) => setTargetListId(event.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                <option value="">Listesiz</option>
                {selectableLists.map((list) => (
                  <option key={list.id} value={list.id}>{list.name}</option>
                ))}
              </select>
            </label>
          )}

          {action === 'status' && (
            <label className="block space-y-2">
              <span className="text-sm font-semibold text-slate-700">Yeni öğrenme durumu</span>
              <select
                value={status}
                onChange={(event) => setStatus(event.target.value as SentenceLearningStatus)}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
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
        </div>
      </Modal>

      {confirming === 'delete' && (
        <ConfirmModal
          title={`${selected.length} cümleyi sil`}
          message="Seçili cümleler geri dönüşüm kutusuna taşınacak. Devam edilsin mi?"
          confirmLabel="Evet, sil"
          tone="danger"
          onConfirm={handleApply}
          onClose={() => setConfirming(null)}
        />
      )}

      {confirming === 'permanent' && (
        <ConfirmModal
          title={`${selected.length} cümleyi kalıcı sil`}
          message="Seçili cümleler tüm oyun geçmişi ve ilerlemeleriyle birlikte KALICI olarak silinecek. Bu işlem geri alınamaz."
          confirmLabel="Evet, kalıcı sil"
          tone="danger"
          onConfirm={handleApply}
          onClose={() => setConfirming(null)}
        />
      )}
    </>
  );
}
