import { useEffect, useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import EmptyState from '@/components/EmptyState';
import WordCard from '@/components/WordCard';
import WordFormModal from '@/components/WordFormModal';
import ConfirmModal from '@/components/ConfirmModal';
import AutoImageModal from '@/components/AutoImageModal';
import BulkWordActionsModal from '@/components/BulkWordActionsModal';
import { useBackLayer } from '@/hooks/useBackLayer';
import { useLibrary } from '@/contexts/LibraryContext';
import type { LearningStatus, Word } from '@/lib/vocabulary';

interface WordListProps {
  words: Word[];
  emptyTitle: string;
  emptyText: string;
}

export default function WordList({ words, emptyTitle, emptyText }: WordListProps) {
  const {
    categories,
    words: libraryWords,
    addCategory,
    copyWords,
    replaceWords,
    deleteWord,
    moveWords,
    updateWordStatus,
  } = useLibrary();
  const [editing, setEditing] = useState<Word | null>(null);
  const [deleting, setDeleting] = useState<Word | null>(null);
  const [expandedWordId, setExpandedWordId] = useState<string | null>(null);
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showBulkActions, setShowBulkActions] = useState(false);
  const [showBulkDelete, setShowBulkDelete] = useState(false);
  const [showBulkImages, setShowBulkImages] = useState(false);
  // Seçme modu açıkken sistem geri tuşu önce seçme modunu kapatır;
  // "Seçenekler" paneli Modal olduğu için onu yine modal yığını kapatır.
  useBackLayer(isSelecting && !showBulkActions, () => {
    setSelectedIds([]);
    setIsSelecting(false);
  });
  const wordIds = useMemo(() => new Set(words.map((word) => word.id)), [words]);

  useEffect(() => {
    setSelectedIds((current) => current.filter((id) => wordIds.has(id)));
  }, [wordIds]);

  if (words.length === 0) {
    return <EmptyState title={emptyTitle} text={emptyText} />;
  }

  const selectedCount = selectedIds.length;
  const allSelected = selectedCount === words.length;
  const toggleSelected = (id: string) => {
    setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };
  const toggleAll = () => setSelectedIds(allSelected ? [] : words.map((word) => word.id));
  const clearSelection = () => {
    setSelectedIds([]);
    setIsSelecting(false);
  };
  const startSelection = (id: string) => {
    setIsSelecting(true);
    setSelectedIds([id]);
  };
  const selectedWords = () => selectedIds;

  return (
    <>
      <div className="space-y-3">
        {isSelecting && (
          <div className="select-none rounded-xl border border-blue-100 bg-blue-50/70 p-2.5">
            <div className="grid grid-cols-3 items-center">
              <span aria-hidden="true" />
              <span className="justify-self-center text-sm font-semibold text-slate-600">{selectedCount} seçildi</span>
              <button type="button" onClick={clearSelection} aria-label="Seçme modunu kapat" className="justify-self-end inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white hover:text-slate-900">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 grid grid-cols-2 items-center gap-2">
              <button type="button" onClick={toggleAll} className="justify-self-start inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800">
                <Check className="h-4 w-4" /> {allSelected ? 'Seçimi kaldır' : 'Tümünü seç'}
              </button>
              <button type="button" onClick={() => setShowBulkActions(true)} className="justify-self-end rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800">
                Seçenekler
              </button>
            </div>
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          {words.map((word) => (
            <WordCard
              key={word.id}
              word={word}
              onEdit={setEditing}
              onDelete={setDeleting}
              isExpanded={expandedWordId === word.id}
              onToggle={() => setExpandedWordId((current) => (current === word.id ? null : word.id))}
              isSelectable={isSelecting}
              isSelected={selectedIds.includes(word.id)}
              onSelect={() => toggleSelected(word.id)}
              onLongPress={() => startSelection(word.id)}
            />
          ))}
        </div>
      </div>

      {editing && <WordFormModal key={editing.id} word={editing} onClose={() => setEditing(null)} />}

      {deleting && (
        <ConfirmModal
          title="Kelimeyi sil"
          message={`"${deleting.finnish}" kelimesi geri dönüşüm kutusuna taşınacak. İsterseniz Ayarlar bölümünden geri yükleyebilirsiniz.`}
          confirmLabel="Evet, sil"
          onConfirm={() => deleteWord(deleting.id)}
          onClose={() => setDeleting(null)}
        />
      )}

      {showBulkDelete && (
        <ConfirmModal
          title="Seçili kelimeleri sil"
          message={`${selectedCount} kelime geri dönüşüm kutusuna taşınacak. Emin misiniz?`}
          confirmLabel="Evet, tümünü sil"
          onConfirm={async () => {
            await Promise.all(selectedWords().map((id) => deleteWord(id)));
            setShowBulkDelete(false);
            setSelectedIds([]);
            setIsSelecting(false);
          }}
          onClose={() => setShowBulkDelete(false)}
        />
      )}

      {showBulkImages && (
        <AutoImageModal
          onClose={() => setShowBulkImages(false)}
          words={libraryWords.filter((word) => selectedIds.includes(word.id))}
        />
      )}

      {showBulkActions && (
        <BulkWordActionsModal
          selectedCount={selectedCount}
          sourceWords={libraryWords.filter((word) => selectedIds.includes(word.id))}
          allWords={libraryWords}
          categories={categories}
          onCopy={(wordIds, targetCategoryId) => copyWords(wordIds, targetCategoryId)}
          onMove={(wordIds, targetCategoryId) => moveWords(wordIds, targetCategoryId)}
          onReplace={replaceWords}
          onCreateCategory={addCategory}
          onUpdateStatus={(status: LearningStatus) => Promise.all(selectedWords().map((id) => updateWordStatus(id, status))).then(() => undefined)}
          onGenerateImages={() => { setShowBulkActions(false); setShowBulkImages(true); }}
          onRequestDelete={() => { setShowBulkActions(false); setShowBulkDelete(true); }}
          onClose={() => { setShowBulkActions(false); setSelectedIds([]); setIsSelecting(false); }}
        />
      )}
    </>
  );
}
