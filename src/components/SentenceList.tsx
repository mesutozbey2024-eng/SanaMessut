import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckSquare, MoreHorizontal, Square } from 'lucide-react';
import ConfirmModal from '@/components/ConfirmModal';
import SentenceCard from '@/components/SentenceCard';
import SentenceFormModal from '@/components/SentenceFormModal';
import SentenceBulkActionsModal from '@/components/SentenceBulkActionsModal';
import { useSentences } from '@/contexts/SentenceContext';
import { useBackLayer } from '@/hooks/useBackLayer';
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

  useBackLayer(isSelecting && !showBulkActions, () => {
    setSelectedIds([]);
    setIsSelecting(false);
  });

  const idSet = useMemo(() => new Set(sentences.map((s) => s.id)), [sentences]);

  useEffect(() => {
    setSelectedIds((current) => current.filter((id) => idSet.has(id)));
  }, [idSet]);

  const toggleOne = (id: string) => {
    setSelectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const startSelection = (id: string) => {
    setIsSelecting(true);
    setSelectedIds([id]);
    setShowBulkActions(true);
  };

  const clearSelection = () => {
    setSelectedIds([]);
    setIsSelecting(false);
  };

  const selectedSentences = sentences.filter((s) => selectedIds.includes(s.id));

  return (
    <div className="space-y-3">
      {isSelecting && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3">
          <span className="text-sm font-bold text-blue-900">{selectedIds.length} cümle seçildi</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds(sentences.map((s) => s.id))}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white transition hover:bg-blue-800"
            >
              {selectedIds.length === sentences.length ? <Square className="h-4 w-4" /> : <CheckSquare className="h-4 w-4" />}
              Tümünü seç
            </button>
            <button
              type="button"
              onClick={() => setShowBulkActions(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white transition hover:bg-blue-800"
            >
              <MoreHorizontal className="h-4 w-4" /> Seçenekler
            </button>
          </div>
        </div>
      )}

      {sentences.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center">
          <p className="font-semibold text-slate-900">{emptyTitle}</p>
          <p className="mt-1 text-sm text-slate-500">{emptyText}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {sentences.map((sentence) => (
            <SentenceCard
              key={sentence.id}
              sentence={sentence}
              isExpanded={!isSelecting && expandedId === sentence.id}
              onToggle={() => setExpandedId((current) => (current === sentence.id ? null : sentence.id))}
              onEdit={(target) => setEditing(target)}
              onDelete={(target) => setDeleting(target)}
              isSelectable={isSelecting}
              isSelected={selectedIds.includes(sentence.id)}
              onSelect={() => toggleOne(sentence.id)}
              onLongPress={() => startSelection(sentence.id)}
            />
          ))}
        </div>
      )}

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
    </div>
  );
}
