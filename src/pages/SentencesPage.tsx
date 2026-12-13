import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowUpDown, ChevronRight, Download, Heart, MessageSquareText, Pencil, Plus, Search, Upload, X } from 'lucide-react';
import ConfirmModal from '@/components/ConfirmModal';
import LearningBattery from '@/components/LearningBattery';
import Modal from '@/components/Modal';
import SentenceBulkExportModal from '@/components/SentenceBulkExportModal';
import SentenceFormModal from '@/components/SentenceFormModal';
import SentenceImportModal from '@/components/SentenceImportModal';
import SentenceList from '@/components/SentenceList';
import StickyHeader from '@/components/StickyHeader';
import { useSentences } from '@/contexts/SentenceContext';
import { useBackLayer } from '@/hooks/useBackLayer';
import { useDismissOnOutside } from '@/hooks/useDismissOnOutside';
import { useStoredState } from '@/hooks/useStoredState';
import { describeError } from '@/lib/errors';
import { getSentenceProgress, type Sentence } from '@/lib/sentences';
import { orderSentenceLists, SENTENCE_LIST_SORT_KEY, SENTENCE_LIST_SORT_OPTIONS, type SentenceListSortMode } from '@/lib/sentenceSort';

const DRAG_MIME = 'text/sentence-list-id';
const FAVORITES_ID = '__favorites__';
const ALL_SENTENCES_ID = '__all_sentences__';
const UNLISTED_ID = '__unlisted__';

type Selection =
  | { kind: 'all' }
  | { kind: 'favorites' }
  | { kind: 'unlisted' }
  | { kind: 'list'; id: string }
  | null;

export default function SentencesPage() {
  const {
    sentenceLists,
    sentences,
    isLoading,
    loadError,
    addSentenceList,
    renameSentenceList,
    deleteSentenceList,
    reorderSentenceLists,
  } = useSentences();

  const [showSearch, setShowSearch] = useState(false);
  const [showAddPanel, setShowAddPanel] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [showSortPanel, setShowSortPanel] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [editingList, setEditingList] = useState<{ id: string; name: string } | null>(null);
  const [pendingDeleteListId, setPendingDeleteListId] = useState<string | null>(null);
  const [addingToListId, setAddingToListId] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [sortMode, setSortMode] = useStoredState<SentenceListSortMode>(SENTENCE_LIST_SORT_KEY, 'manual');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  const panelRef = useRef<HTMLDivElement>(null);
  const toolsOpen = showSearch || showAddPanel || showSortPanel;
  useBackLayer(showSearch, () => setShowSearch(false));
  useBackLayer(showAddPanel, () => {
    setShowAddPanel(false);
    setShowAddForm(false);
  });
  useBackLayer(showSortPanel, () => setShowSortPanel(false));
  useDismissOnOutside(panelRef, toolsOpen, () => {
    setShowSearch(false);
    setShowAddPanel(false);
    setShowSortPanel(false);
  });

  const orderedLists = useMemo(() => orderSentenceLists(sentenceLists, sortMode), [sentenceLists, sortMode]);

  const sentencesByList = useMemo(() => {
    const grouped = new Map<string, Sentence[]>();
    for (const sentence of sentences) {
      if (!sentence.list_id) continue;
      const bucket = grouped.get(sentence.list_id) ?? [];
      bucket.push(sentence);
      grouped.set(sentence.list_id, bucket);
    }
    return grouped;
  }, [sentences]);

  const unlistedSentences = useMemo(() => sentences.filter((sentence) => !sentence.list_id), [sentences]);
  const favoriteSentences = useMemo(() => sentences.filter((sentence) => sentence.is_favorite), [sentences]);

  const runAction = async (action: () => Promise<unknown>): Promise<boolean> => {
    setError(null);
    try {
      await action();
      return true;
    } catch (err) {
      setError(describeError(err));
      return false;
    }
  };

  const handleAddList = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newListName.trim();
    if (!name) return;
    if (await runAction(() => addSentenceList(name))) {
      setNewListName('');
      setShowAddForm(false);
      setShowAddPanel(false);
    }
  };

  const handleDragStart = (event: React.DragEvent, listId: string) => {
    setDraggedId(listId);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(DRAG_MIME, listId);
  };

  const handleDragOver = (event: React.DragEvent, listId: string) => {
    if (!draggedId || draggedId === listId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDropTargetId(listId);
  };

  const handleDrop = (event: React.DragEvent, targetId: string) => {
    event.preventDefault();
    const sourceId = draggedId;
    setDraggedId(null);
    setDropTargetId(null);
    if (!sourceId || sourceId === targetId) return;
    const ids = orderedLists.map((list) => list.id);
    const fromIndex = ids.indexOf(sourceId);
    const toIndex = ids.indexOf(targetId);
    if (fromIndex === -1 || toIndex === -1) return;
    const [moved] = ids.splice(fromIndex, 1);
    ids.splice(toIndex, 0, moved);
    void runAction(() => reorderSentenceLists(ids));
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDropTargetId(null);
  };

  const sortHint = sortMode === 'manual'
    ? 'Cümle listelerini sıralamak için bir listeye basılı tutup yukarı veya aşağı sürükleyin.'
    : sortMode === 'alphabetical'
      ? "Cümle listeleri A'dan Z'ye alfabetik olarak sıralandı."
      : "Cümle listeleri Z'den A'ya ters alfabetik olarak sıralandı.";

  const normalizedSearch = search.trim().toLocaleLowerCase('tr-TR');
  const visibleLists = normalizedSearch
    ? orderedLists.filter((list) => list.name.toLocaleLowerCase('tr-TR').includes(normalizedSearch))
    : orderedLists;

  const pendingDeleteList = pendingDeleteListId ? sentenceLists.find((list) => list.id === pendingDeleteListId) ?? null : null;
  const pendingDeleteMessage = (() => {
    if (!pendingDeleteList) return '';
    const count = sentencesByList.get(pendingDeleteList.id)?.length ?? 0;
    const note = count > 0
      ? `Bu listedeki ${count} cümle silinmez, yalnızca liste bilgisi temizlenir.`
      : 'Bu listede cümle yok.';
    return `"${pendingDeleteList.name}" cümle listesi silinecek. ${note}`;
  })();

  if (selection) {
    const detail = (() => {
      if (selection.kind === 'all') {
        return {
          title: `Tüm Cümleler (${sentences.length})`,
          items: sentences,
        };
      }
      if (selection.kind === 'favorites') {
        return {
          title: `Favori Cümleler (${favoriteSentences.length})`,
          items: favoriteSentences,
        };
      }
      if (selection.kind === 'unlisted') {
        return {
          title: `Listesiz Cümleler (${unlistedSentences.length})`,
          items: unlistedSentences,
        };
      }
      const list = sentenceLists.find((item) => item.id === selection.id);
      const items = sentencesByList.get(selection.id) ?? [];
      return {
        title: `${list?.name ?? 'Liste'} (${items.length})`,
        items,
      };
    })();

    return (
      <div className="space-y-4">
        <StickyHeader title={detail.title} onBack={() => setSelection(null)} />
        {addingToListId !== null && (
          <SentenceFormModal
            sentence={null}
            defaultListId={addingToListId || null}
            onClose={() => setAddingToListId(null)}
          />
        )}
        {showImport && (
          <SentenceImportModal
            defaultListId={selection.kind === 'list' ? selection.id : null}
            onClose={() => setShowImport(false)}
          />
        )}
        {showExport && (
          <SentenceBulkExportModal
            sentences={detail.items}
            lists={sentenceLists}
            initialListIds={selection.kind === 'list' ? [selection.id] : []}
            onClose={() => setShowExport(false)}
          />
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => setShowImport(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100"
          >
            <Upload className="h-4 w-4" /> Toplu cümle ekle
          </button>
          <button
            type="button"
            onClick={() => setShowExport(true)}
            disabled={sentences.length === 0}
            className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-4 w-4" /> Dışa Aktar
          </button>
          <button
            type="button"
            onClick={() => setAddingToListId(selection.kind === 'list' ? selection.id : '')}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800"
          >
            <Plus className="h-4 w-4" /> Cümle ekle
          </button>
        </div>
        <SentenceList
          sentences={detail.items}
          emptyTitle="Henüz cümle yok"
          emptyText="Bu listede gösterilecek cümle bulunamadı."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {isLoading && <p className="text-sm text-slate-500">Cümleler yükleniyor...</p>}
      {!isLoading && loadError && (
        <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">Cümleler yüklenemedi: {loadError}</p>
      )}
      {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

      <>
          <p className="text-sm text-slate-500">{sortHint}</p>
          <div className="grid gap-3">
            <button
              type="button"
              onClick={() => setSelection({ kind: 'all' })}
              className="flex min-h-0 w-full flex-col justify-center gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-5 py-4 text-center font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100"
            >
              <span className="flex items-center justify-center gap-2">
                <MessageSquareText className="h-6 w-6 shrink-0 text-blue-600" aria-hidden="true" />
                <span>Tüm Cümleler</span>
              </span>
              <span className="w-full pt-1"><LearningBattery progress={getSentenceProgress(sentences)} /></span>
            </button>
            <button
              type="button"
              onClick={() => setSelection({ kind: 'favorites' })}
              disabled={favoriteSentences.length === 0}
              className="flex min-h-0 w-full flex-col justify-center gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-5 py-4 text-center font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="flex items-center justify-center gap-2">
                <Heart className="h-6 w-6 shrink-0 text-rose-600" aria-hidden="true" />
                <span>Favori Cümleler</span>
              </span>
              <span className="w-full pt-1"><LearningBattery progress={getSentenceProgress(favoriteSentences)} /></span>
            </button>
          </div>

          <div ref={panelRef} className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                aria-expanded={showSearch}
                onClick={() => {
                  setShowSearch((open) => !open);
                  setShowAddPanel(false);
                  setShowSortPanel(false);
                }}
                aria-label="Cümle listesi ara"
                className="inline-flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                <span>Ara</span>
              </button>
              <button
                type="button"
                aria-expanded={showAddPanel}
                onClick={() => {
                  const willOpen = !showAddPanel;
                  setShowAddPanel(willOpen);
                  setShowAddForm(willOpen);
                  setShowSearch(false);
                  setShowSortPanel(false);
                }}
                className="inline-flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100"
              >
                <Plus className="h-4 w-4" />
                <span>Yeni liste</span>
              </button>
              <button
                type="button"
                aria-expanded={showSortPanel}
                onClick={() => {
                  setShowSortPanel((open) => !open);
                  setShowSearch(false);
                  setShowAddPanel(false);
                }}
                className="inline-flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100"
              >
                <ArrowUpDown className="h-4 w-4" />
                <span>Sırala</span>
              </button>
            </div>

            {showSearch && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={`${sentenceLists.length} cümle listesi içinde ara...`}
                  aria-label="Cümle listesi ara"
                  autoFocus
                  className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-12 pr-4 text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                />
              </div>
            )}

            {showAddPanel && showAddForm && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-lg">
                <form onSubmit={handleAddList} className="flex flex-col gap-3 sm:flex-row">
                  <input
                    value={newListName}
                    onChange={(event) => setNewListName(event.target.value)}
                    maxLength={80}
                    placeholder="Yeni cümle listesi adı"
                    aria-label="Yeni cümle listesi adı"
                    autoFocus
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => { setShowAddForm(false); setShowAddPanel(false); setNewListName(''); }}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 transition hover:bg-slate-100"
                    >
                      <X className="h-5 w-5" /> Vazgeç
                    </button>
                    <button
                      type="submit"
                      disabled={!newListName.trim()}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white transition hover:bg-blue-800 disabled:opacity-40"
                    >
                      <Plus className="h-5 w-5" /> Ekle
                    </button>
                  </div>
                </form>
              </div>
            )}

            {showSortPanel && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-lg">
                <h4 className="mb-2 text-sm font-bold text-slate-700">Sıralama</h4>
                <div className="space-y-1.5">
                  {SENTENCE_LIST_SORT_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={sortMode === option.value}
                      onClick={() => setSortMode(option.value)}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${
                        sortMode === option.value ? 'bg-blue-700 text-white' : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {normalizedSearch && visibleLists.length === 0 && (
            <p className="rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-600">Aradığınız cümle listesi bulunamadı.</p>
          )}

          <div className="grid gap-3">
            {visibleLists.map((list) => {
              const listSentences = sentencesByList.get(list.id) ?? [];
              const isDragged = draggedId === list.id;
              const isDropTarget = dropTargetId === list.id && !isDragged;
              return (
                <SentenceListCard
                  key={list.id}
                  name={list.name}
                  progress={getSentenceProgress(listSentences)}
                  isDragged={isDragged}
                  isDropTarget={isDropTarget}
                  onDragStart={(event) => handleDragStart(event, list.id)}
                  onDragOver={(event) => handleDragOver(event, list.id)}
                  onDrop={(event) => handleDrop(event, list.id)}
                  onDragEnd={handleDragEnd}
                  onSelect={() => setSelection({ kind: 'list', id: list.id })}
                  onEdit={() => setEditingList({ id: list.id, name: list.name })}
                  editLabel={`${list.name} cümle listesini düzenle`}
                />
              );
            })}
          </div>

          {unlistedSentences.length > 0 && (
            <SentenceListCard
              name="Listesiz cümleler"
              progress={getSentenceProgress(unlistedSentences)}
              onSelect={() => setSelection({ kind: 'unlisted' })}
            />
          )}
      </>

      {sentenceLists.length === 0 && sentences.length === 0 && !isLoading && (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center">
          <p className="font-semibold text-slate-900">Henüz cümle listesi yok</p>
          <p className="mt-1 text-sm text-slate-500">"Yeni liste" düğmesiyle ilk cümle listenizi oluşturun.</p>
        </div>
      )}

      {editingList && (
        <SentenceListEditModal
          list={editingList}
          onRename={(name) => renameSentenceList(editingList.id, name)}
          onRequestDelete={() => setPendingDeleteListId(editingList.id)}
          onClose={() => setEditingList(null)}
        />
      )}

      {pendingDeleteList && (
        <ConfirmModal
          title="Cümle listesini sil"
          message={pendingDeleteMessage}
          confirmLabel="Evet, sil"
          onConfirm={async () => {
            await deleteSentenceList(pendingDeleteList.id);
            setPendingDeleteListId(null);
            setEditingList(null);
          }}
          onClose={() => setPendingDeleteListId(null)}
        />
      )}
    </div>
  );
}

function SentenceListCard({
  name,
  progress,
  isDragged = false,
  isDropTarget = false,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onSelect,
  onEdit,
  editLabel,
}: {
  name: string;
  progress: ReturnType<typeof getSentenceProgress>;
  isDragged?: boolean;
  isDropTarget?: boolean;
  onDragStart?: (event: React.DragEvent) => void;
  onDragOver?: (event: React.DragEvent) => void;
  onDrop?: (event: React.DragEvent) => void;
  onDragEnd?: () => void;
  onSelect: () => void;
  onEdit?: () => void;
  editLabel?: string;
}) {
  return (
    <article
      draggable={Boolean(onDragStart)}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={'overflow-hidden rounded-2xl border bg-white shadow-sm transition hover:shadow-md ' + (isDragged ? 'opacity-40' : isDropTarget ? 'border-blue-400 ring-2 ring-blue-200' : 'border-slate-200')}
    >
      <div className="flex items-stretch">
        <button
          type="button"
          onClick={onSelect}
          className="flex min-w-0 flex-1 flex-col gap-2 px-5 py-4 text-center transition hover:bg-slate-50"
        >
          <div className="flex items-center justify-center gap-2">
            <h3 className="max-w-full truncate text-center text-base font-bold text-slate-900">{name}</h3>
            <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
          </div>
          <LearningBattery progress={progress} />
        </button>
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            aria-label={editLabel}
            className="flex shrink-0 items-center border-l border-slate-100 px-3 text-slate-400 transition hover:bg-blue-50 hover:text-blue-700"
          >
            <Pencil className="h-4 w-4" />
          </button>
        )}
      </div>
    </article>
  );
}

function SentenceListEditModal({
  list,
  onRename,
  onRequestDelete,
  onClose,
}: {
  list: { id: string; name: string };
  onRename: (name: string) => Promise<void>;
  onRequestDelete: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(list.name);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Ad boş bırakılamaz.');
      return;
    }
    if (trimmed === list.name) {
      onClose();
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await onRename(trimmed);
      onClose();
    } catch (err) {
      setError(describeError(err));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal title="Cümle listesini düzenle" onClose={onClose}>
      <div className="space-y-5">
        <div className="space-y-2">
          <label className="block text-sm font-semibold text-slate-700" htmlFor="sentence-list-edit-name">Cümle listesi adı</label>
          <input
            id="sentence-list-edit-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            autoFocus
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </div>
        {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
          <button
            type="button"
            onClick={onRequestDelete}
            className="inline-flex items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold text-rose-600 transition hover:bg-rose-50"
          >
            Cümle listesini sil
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              Vazgeç
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSaving}
              className="rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50"
            >
              {isSaving ? 'Kaydediliyor...' : 'Kaydet'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
