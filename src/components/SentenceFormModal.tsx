import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import ConfirmModal from '@/components/ConfirmModal';
import SentenceImagePicker, { type PickedSentenceImage } from '@/components/SentenceImagePicker';
import Modal from '@/components/Modal';
import WordImage from '@/components/WordImage';
import type { ImageDraft } from '@/components/ImageField';
import { useAuth } from '@/contexts/AuthContext';
import { useSentences } from '@/contexts/SentenceContext';
import { describeError } from '@/lib/errors';
import { uploadSentenceImage } from '@/lib/imageUpload';
import {
  findDuplicateSentenceLists,
  findDuplicateSentences,
  SENTENCE_FINNISH_MAX,
  SENTENCE_FOCUS_MAX,
  SENTENCE_NOTE_MAX,
  SENTENCE_TURKISH_MAX,
  type Sentence,
  type SentenceFormValues,
} from '@/lib/sentences';

interface SentenceFormModalProps {
  sentence: Sentence | null;
  onClose: () => void;
  defaultListId?: string | null;
}

const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100 disabled:text-slate-500';
const labelClass = 'mb-1.5 block text-sm font-semibold text-slate-700';
const counterClass = 'mt-1 block text-right text-xs text-slate-400';

function CharacterCount({ value, max }: { value: string; max: number }) {
  return <span className={counterClass}>{value.length} / {max}</span>;
}

export default function SentenceFormModal({ sentence, onClose, defaultListId = null }: SentenceFormModalProps) {
  const { user } = useAuth();
  const { sentenceLists, sentences, saveSentence, deleteSentence, addSentenceList } = useSentences();

  const [finnish, setFinnish] = useState(sentence?.finnish ?? '');
  const [turkish, setTurkish] = useState(sentence?.turkish ?? '');
  const [listId, setListId] = useState<string | null>(sentence?.list_id ?? defaultListId);
  const [grammarNote, setGrammarNote] = useState(sentence?.grammar_note ?? '');
  const [focusExpression, setFocusExpression] = useState(sentence?.focus_expression ?? '');
  const [image, setImage] = useState<ImageDraft>({
    file: null,
    url: sentence?.image_url ?? null,
    source: sentence?.image_source ?? null,
  });
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isConfirmingDuplicate, setIsConfirmingDuplicate] = useState(false);
  const [isPickingImage, setIsPickingImage] = useState(false);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [isCreatingList, setIsCreatingList] = useState(false);

  const duplicates = useMemo(
    () => findDuplicateSentences(sentences, finnish, sentence?.id ?? null),
    [sentences, finnish, sentence],
  );

  useEffect(() => {
    if (!image.file) {
      setFilePreview(null);
      return;
    }
    const objectUrl = URL.createObjectURL(image.file);
    setFilePreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [image.file]);

  const handlePicked = (picked: PickedSentenceImage) => {
    setIsPickingImage(false);
    if (!picked.file && !picked.url) {
      setImage({ file: null, url: null, source: null });
      return;
    }
    setImage({ file: picked.file, url: picked.url, source: picked.source });
  };

  const handleCreateList = async (name: string) => {
    const created = await addSentenceList(name);
    setIsCreatingList(false);
    if (created) setListId(created.id);
  };

  const persistSentence = async () => {
    setIsSaving(true);
    setError(null);
    try {
      let imageUrl = image.url;
      let imageSource = image.source;
      if (image.file) {
        if (!user) throw new Error('Oturum bulunamadı.');
        imageUrl = await uploadSentenceImage(user.id, image.file);
        imageSource = 'upload';
      }
      const values: SentenceFormValues = {
        finnish: finnish.trim(),
        turkish: turkish.trim(),
        list_id: listId,
        grammar_note: grammarNote.trim() === '' ? null : grammarNote,
        focus_expression: focusExpression.trim() === '' ? null : focusExpression,
        image_url: imageUrl,
        image_source: imageUrl ? imageSource : null,
        image_credit: imageSource === 'ai_generated' ? 'Cloudflare Workers AI · Llama prompt + FLUX (sahne)' : null,
      };
      await saveSentence(values, sentence?.id ?? null);
      onClose();
    } catch (err) {
      setError(describeError(err));
      setIsSaving(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const missingFields = [
      !finnish.trim() && 'Fince cümle',
      !turkish.trim() && 'Türkçe anlamı',
    ].filter((field): field is string => Boolean(field));
    if (missingFields.length > 0) {
      setError(`Lütfen şu zorunlu alanları doldurun: ${missingFields.join(', ')}.`);
      return;
    }

    if (duplicates.length > 0) {
      setIsConfirmingDuplicate(true);
      return;
    }

    await persistSentence();
  };

  const hasImage = Boolean(image.file || image.url);
  const shownImage = image.file ? filePreview : image.url;

  return (
    <Modal title={sentence ? 'Cümleyi düzenle' : 'Yeni cümle ekle'} onClose={onClose} maxWidthClass="max-w-3xl">
      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="space-y-4">
          <div>
            <label className={labelClass} htmlFor="sentence-finnish">Fince cümle *</label>
            <textarea
              id="sentence-finnish"
              value={finnish}
              onChange={(event) => setFinnish(event.target.value)}
              maxLength={SENTENCE_FINNISH_MAX}
              rows={3}
              autoComplete="off"
              className={`${inputClass} min-h-24 resize-y`}
              placeholder="Minä menen tänään kauppaan."
              required
            />
            <CharacterCount value={finnish} max={SENTENCE_FINNISH_MAX} />
          </div>
          <div>
            <label className={labelClass} htmlFor="sentence-turkish">Türkçe anlamı *</label>
            <textarea
              id="sentence-turkish"
              value={turkish}
              onChange={(event) => setTurkish(event.target.value)}
              maxLength={SENTENCE_TURKISH_MAX}
              rows={3}
              className={`${inputClass} min-h-24 resize-y`}
              placeholder="Bugün markete gidiyorum."
              required
            />
            <CharacterCount value={turkish} max={SENTENCE_TURKISH_MAX} />
          </div>
          <div>
            <label className={labelClass} htmlFor="sentence-list">Cümle Listesi</label>
            <select
              id="sentence-list"
              value={listId ?? ''}
              onChange={(event) => setListId(event.target.value || null)}
              className={inputClass}
            >
              <option value="">Listesiz</option>
              {sentenceLists.map((list) => (
                <option key={list.id} value={list.id}>{list.name}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setIsCreatingList(true)}
              className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 transition hover:text-blue-900"
            >
              <Plus className="h-4 w-4" /> Yeni Liste Ekle
            </button>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">Görsel</h3>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div className="flex h-40 w-full shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-dashed border-slate-300 bg-slate-50 sm:w-40">
              {shownImage ? (
                <WordImage src={shownImage} alt={finnish || 'Cümle görseli'} fit="contain" className="h-full w-full p-2" />
              ) : (
                <ImagePlus className="h-8 w-8 text-slate-400" aria-hidden="true" />
              )}
            </div>
            <div className="flex flex-1 flex-col gap-3">
              <p className="text-sm leading-relaxed text-slate-600">
                {hasImage ? 'Görsel seçildi.' : 'Bu cümlenin görseli yok. Görselsiz de kaydedebilirsiniz.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setIsPickingImage(true)}
                  className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700"
                >
                  {hasImage ? 'Görseli değiştir' : 'Görsel seç'}
                </button>
                {hasImage && (
                  <button
                    type="button"
                    onClick={() => setImage({ file: null, url: null, source: null })}
                    className="rounded-xl px-4 py-2.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-50"
                  >
                    Görseli kaldır
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-4">
          <div>
            <label className={labelClass} htmlFor="sentence-focus">Boşluk doldurma oyunu için odak ifade (isteğe bağlı)</label>
            <input
              id="sentence-focus"
              value={focusExpression}
              onChange={(event) => setFocusExpression(event.target.value)}
              maxLength={SENTENCE_FOCUS_MAX}
              className={inputClass}
              placeholder="menen tänään"
            />
            <p className="mt-1 text-xs text-slate-500">Bu ifade cümlenin içinde bulunmalı; boşluk doldurma oyununda boşaltılan kısım budur.</p>
            <CharacterCount value={focusExpression} max={SENTENCE_FOCUS_MAX} />
          </div>
          <div>
            <label className={labelClass} htmlFor="sentence-grammar">Dilbilgisi / kullanım notu (isteğe bağlı)</label>
            <textarea
              id="sentence-grammar"
              value={grammarNote}
              onChange={(event) => setGrammarNote(event.target.value)}
              maxLength={SENTENCE_NOTE_MAX}
              rows={3}
              className={`${inputClass} resize-y`}
            />
            <CharacterCount value={grammarNote} max={SENTENCE_NOTE_MAX} />
          </div>
        </section>

        {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

        <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-end">
          {sentence && (
            <button
              type="button"
              onClick={() => setIsConfirmingDelete(true)}
              disabled={isSaving}
              className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50 sm:mr-auto"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Cümleyi sil
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-xl border border-slate-300 px-5 py-3 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            Vazgeç
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white shadow-sm transition hover:bg-blue-800 disabled:opacity-50"
          >
            {isSaving ? 'Kaydediliyor...' : 'Kaydet'}
          </button>
        </div>
      </form>

      {isPickingImage && (
        <SentenceImagePicker
          finnish={finnish}
          turkish={turkish}
          onPick={handlePicked}
          onClose={() => setIsPickingImage(false)}
        />
      )}

      {isCreatingList && (
        <Modal title="Yeni Liste Ekle" onClose={() => setIsCreatingList(false)}>
          <SentenceListCreateForm onSubmit={handleCreateList} onClose={() => setIsCreatingList(false)} />
        </Modal>
      )}

      {isConfirmingDuplicate && (
        <ConfirmModal
          title="Bu Fince cümle zaten kayıtlı"
          message={`"${finnish.trim()}" cümlesi zaten var: ${duplicates
            .map((item) => `${item.finnish} - ${item.turkish}`)
            .join(', ')}. Yine de eklemek istiyor musunuz?`}
          confirmLabel="Yine de ekle"
          tone="primary"
          onConfirm={persistSentence}
          onClose={() => setIsConfirmingDuplicate(false)}
        />
      )}

      {sentence && isConfirmingDelete && (
        <ConfirmModal
          title="Cümleyi sil"
          message={`"${sentence.finnish}" cümlesi geri dönüşüm kutusuna taşınacak.`}
          confirmLabel="Evet, sil"
          onConfirm={async () => {
            await deleteSentence(sentence.id);
            onClose();
          }}
          onClose={() => setIsConfirmingDelete(false)}
        />
      )}
    </Modal>
  );
}

function SentenceListCreateForm({ onSubmit, onClose }: { onSubmit: (name: string) => void; onClose: () => void }) {
  const { sentenceLists } = useSentences();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === '') {
      setError('Liste adı boş olamaz.');
      return;
    }
    const duplicate = findDuplicateSentenceLists(sentenceLists, trimmed, null);
    if (duplicate.length > 0) {
      setError('Bu isimde bir cümle listesi zaten var.');
      return;
    }
    onSubmit(trimmed);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className={labelClass} htmlFor="new-sentence-list-name">Liste adı</label>
        <input
          id="new-sentence-list-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={80}
          className={inputClass}
          placeholder="Günlük Hayat"
          autoFocus
        />
      </div>
      {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
      <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
        <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-5 py-2.5 font-semibold text-slate-700 transition hover:bg-slate-50">
          Vazgeç
        </button>
        <button type="submit" className="rounded-xl bg-blue-700 px-6 py-2.5 font-semibold text-white shadow-sm transition hover:bg-blue-800">
          Oluştur
        </button>
      </div>
    </form>
  );
}
