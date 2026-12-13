import { useEffect, useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import ConfirmModal from '@/components/ConfirmModal';
import EmptyState from '@/components/EmptyState';
import SentenceCard from '@/components/SentenceCard';
import SentenceFormModal from '@/components/SentenceFormModal';
import SentenceBulkActionsModal from '@/components/SentenceBulkActionsModal';
import { useBackLayer } from '@/hooks/useBackLayer';
import { useSentences } from '@/contexts/SentenceContext';
import { describeError } from '@/lib/errors';
import type { Sentence } from '@/lib/sentences';

interface SentenceListProps {
  sentences: Sentence[];
  emptyTitle: string;
  emptyText: string;
}

export default function SentenceList({ sentences, emptyTitle, emptyText }: SentenceListProps) {
  const { deleteSentence, permanentlyDeleteSentences } = useSentences();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showBulkActions, setShowBulkActions] = useState(false);
  const [editing, setEditing] = useState<Sentence | null>(null);
  const [deleting, setDeleting] = useState<Sentence | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  // Seçme modu açıkken sistem geri tuşu önce seçme modunu kapatır;
  // "Seçenekler" paneli Modal olduğu için onu yine modal yığını kapatır.
  useBackLayer(isSelecting && !showBulkActions, () => {
    setSelectedIds([]);
    setIsSelecting(false);
  });

  const idSet = useMemo(() => new Set(sentences.map((s) => s.id)), [sentences]);

  useEffect(() => {
    setSelectedIds((current) => current.filter((id) => idSet.has(id)));
  }, [idSet]);

  const selectedCount = selectedIds.length;
  const allSelected = selectedCount === sentences.length && sentences.length > 0;

  const toggleOne = (id: string) => {
    setSelectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  // Kelime akışındaki gibi: uzun basma yalnız seçme modunu başlatır, paneli açmaz.
  const startSelection = (id: string) => {
    setIsSelecting(true);
    setSelectedIds([id]);
  };

  const clearSelection = () => {
    setSelectedIds([]);
    setIsSelecting(false);
  };

  const selectedSentences = sentences.filter((s) => selectedIds.includes(s.id));

  if (sentences.length === 0 && !isSelecting) {
    return (
      <>
        <EmptyState title={emptyTitle} text={emptyText} />
        {editing && (
          <SentenceFormModal
            key={editing.id}
            sentence={editing}
            defaultListId={editing.list_id}
            onClose={() => setEditing(null)}
          />
        )}
      </>
    );
  }

  return (
    <>
      <div className="space-y-3">
        {isSelecting && (
          <div className="select-none rounded-xl border border-blue-100 bg-blue-50/70 p-2.5">
            <div className="grid grid-cols-3 items-center">
              <span aria-hidden="true" />
              <span className="justify-self-center text-sm font-semibold text-slate-600">{selectedCount} cümle seçildi</span>
              <button
                type="button"
                onClick={clearSelection}
                aria-label="Seçme modunu kapat"
                className="justify-self-end inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 grid grid-cols-2 items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedIds(allSelected ? [] : sentences.map((s) => s.id))}
                className="justify-self-start inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800"
              >
                <Check className="h-4 w-4" /> {allSelected ? 'Seçimi kaldır' : 'Tümünü seç'}
              </button>
              <button
                type="button"
                onClick={() => setShowBulkActions(true)}
                className="justify-self-end rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800"
              >
                Seçenekler
              </button>
            </div>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {sentences.map((sentence) => (
            <SentenceCard
              key={sentence.id}
              sentence={sentence}
              isExpanded={!isSelecting && expandedId === sentence.id}
              onToggle={() => setExpandedId((current) => (current === sentence.id ? null : sentence.id))}
              onEdit={setEditing}
              onDelete={setDeleting}
              isSelectable={isSelecting}
              isSelected={selectedIds.includes(sentence.id)}
              onSelect={() => toggleOne(sentence.id)}
              onLongPress={() => startSelection(sentence.id)}
            />
          ))}
        </div>
      </div>

      {editing && (
        <SentenceFormModal
          key={editing.id}
          sentence={editing}
          defaultListId={editing.list_id}
          onClose={() => setEditing(null)}
        />
      )}

      {deleting && (
        <ConfirmModal
          title="Cümleyi sil"
          message="Bu cümle geri dönüşüm kutusuna taşınacak. Silmek istediğinize emin misiniz?"
          confirmLabel="Evet, sil"
          tone="danger"
          onConfirm={async () => {
            try {
              await deleteSentence(deleting.id);
            } catch (err) {
              setConfirmError(describeError(err));
              throw err;
            }
          }}
          onClose={() => setDeleting(null)}
        />
      )}

      {showBulkActions && (
        <SentenceBulkActionsModal
          selected={selectedSentences}
          onClose={() => setShowBulkActions(false)}
          onDone={() => {
            setShowBulkActions(false);
            clearSelection();
          }}
          onPermanentlyDelete={async (ids) => {
            await permanentlyDeleteSentences(ids);
          }}
        />
      )}

      {confirmError && (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{confirmError}</p>
      )}
    </>
  );
}
