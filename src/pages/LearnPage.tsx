import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowUpDown, BookOpen, ChevronRight, Folder as FolderIcon, Heart, Pencil, Plus, Search, X } from 'lucide-react';
import ConfirmModal from '@/components/ConfirmModal';
import LearningBattery from '@/components/LearningBattery';
import Modal from '@/components/Modal';
import { useLibrary } from '@/contexts/LibraryContext';
import { describeError } from '@/lib/errors';
import { getLearningProgress } from '@/lib/learningProgress';
import { CATEGORY_SORT_OPTIONS } from '@/lib/categorySort';
import { collectFolderChildren, folderBreadcrumb, type FolderChild } from '@/lib/folderTree';
import type { Category, Folder, Word } from '@/lib/vocabulary';
import CategoryDetailPage from '@/pages/CategoryDetailPage';
import WordsPage from '@/pages/WordsPage';
import { useDismissOnOutside } from '@/hooks/useDismissOnOutside';
import { useBackLayer } from '@/hooks/useBackLayer';
import { useAppHeader } from '@/contexts/AppHeaderContext';

interface LearnPageProps {
  initialCategoryId?: string | null;
}

const DRAG_MIME = 'text/category-id';
const FAVORITES_ID = '__favorites__';
const ALL_WORDS_ID = '__all_words__';

export default function LearnPage({ initialCategoryId = null }: LearnPageProps) {
  const {
    categories,
    folders,
    words,
    addCategory,
    addFolder,
    renameFolder,
    deleteFolder,
    renameCategory,
    deleteCategory,
    reorderCategories,
    categorySortMode,
    setCategorySortMode,
  } = useLibrary();

  const [showCategorySearch, setShowCategorySearch] = useState(false);
  const [showAddPanel, setShowAddPanel] = useState(false);
  const [showSortPanel, setShowSortPanel] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [addKind, setAddKind] = useState<'list' | 'folder'>('list');
  const [newCategory, setNewCategory] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Category | null>(null);
  const [categorySearch, setCategorySearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(initialCategoryId);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const toolsOpen = showCategorySearch || showAddPanel || showSortPanel;
  useBackLayer(showCategorySearch, () => setShowCategorySearch(false));
  useBackLayer(showAddPanel, () => {
    setShowAddPanel(false);
    setShowAddForm(false);
  });
  useBackLayer(showSortPanel, () => setShowSortPanel(false));
  useDismissOnOutside(panelRef, toolsOpen, () => {
    setShowCategorySearch(false);
    setShowAddPanel(false);
    setShowSortPanel(false);
  });

  const wordsByCategory = useMemo(() => {
    const grouped = new Map<string, typeof words>();
    for (const word of words) {
      if (!word.category_id) continue;
      const list = grouped.get(word.category_id) ?? [];
      list.push(word);
      grouped.set(word.category_id, list);
    }
    return grouped;
  }, [words]);

  const uncategorizedWords = useMemo(() => words.filter((word) => !word.category_id), [words]);
  const favoriteWords = useMemo(() => words.filter((word) => word.is_favorite), [words]);

  // Klasör içi görünüm: seçili klasörün doğrudan alt klasörleri ve listeleri.
  const selectedFolder = selectedFolderId ? folders.find((folder) => folder.id === selectedFolderId) ?? null : null;
  const folderChildren = useMemo(
    () => collectFolderChildren(folders, categories, selectedFolderId),
    [folders, categories, selectedFolderId],
  );

  const UNCAT_ID = '__uncategorized__';
  const selectedCategory: Category | null = selectedCategoryId
    ? selectedCategoryId === UNCAT_ID
      ? { id: UNCAT_ID, name: 'Listesiz kelimeler', position: -1, folder_id: null, created_at: '' }
      : selectedCategoryId === FAVORITES_ID
        ? { id: FAVORITES_ID, name: 'Favoriler', position: -2, folder_id: null, created_at: '' }
        : selectedCategoryId === ALL_WORDS_ID
          ? { id: ALL_WORDS_ID, name: 'Tüm Kelimeler', position: -3, folder_id: null, created_at: '' }
          : categories.find((category) => category.id === selectedCategoryId) ?? null
    : null;

  const normalizedCategorySearch = categorySearch.trim().toLocaleLowerCase('tr-TR');
  const visibleCategories = normalizedCategorySearch
    ? categories.filter((category) => category.name.toLocaleLowerCase('tr-TR').includes(normalizedCategorySearch))
    : categories;

  // Klasör gezinmesi başlık (header) geri tuşu ile entegre: klasördeyken
  // başlıkta klasör adı gösterilir, geri üst klasöre döner.
  const breadcrumb = folderBreadcrumb(folders, selectedFolderId);
  useAppHeader({ title: selectedFolder ? selectedFolder.name : 'Kelime Listeleri', onBack: selectedFolder ? () => setSelectedFolderId(selectedFolder.parent_id) : undefined });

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

  const handleAddCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newCategory.trim();
    if (!name) return;
    const parentId = selectedFolderId;
    if (addKind === 'folder') {
      if (await runAction(() => addFolder(name, parentId))) {
        setNewCategory('');
        setShowAddForm(false);
      }
      return;
    }
    if (await runAction(() => addCategory(name, parentId))) {
      setNewCategory('');
      setShowAddForm(false);
    }
  };

  const sortHint = categorySortMode === 'manual'
    ? 'Kelime listelerini sıralamak için bir kelime listesine basılı tutup yukarı veya aşağı sürükleyin.'
    : categorySortMode === 'alphabetical'
      ? 'Kelime listeleri A\'dan Z\'ye alfabetik olarak sıralandı.'
      : 'Kelime listeleri Z\'den A\'ya ters alfabetik olarak sıralandı.';

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    await deleteCategory(pendingDelete.id);
    setPendingDelete(null);
    setEditingCategory(null);
  };

  const handleDragStart = (event: React.DragEvent, categoryId: string) => {
    setDraggedId(categoryId);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(DRAG_MIME, categoryId);
  };

  const handleDragOver = (event: React.DragEvent, categoryId: string) => {
    if (!draggedId || draggedId === categoryId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDropTargetId(categoryId);
  };

  const handleDrop = (event: React.DragEvent, targetId: string) => {
    event.preventDefault();
    const sourceId = draggedId;
    setDraggedId(null);
    setDropTargetId(null);
    if (!sourceId || sourceId === targetId) return;
    const ids = categories.map((category) => category.id);
    const fromIndex = ids.indexOf(sourceId);
    const toIndex = ids.indexOf(targetId);
    if (fromIndex === -1 || toIndex === -1) return;
    const [moved] = ids.splice(fromIndex, 1);
    ids.splice(toIndex, 0, moved);
    void runAction(() => reorderCategories(ids));
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDropTargetId(null);
  };

  const pendingDeleteMessage = (() => {
    if (!pendingDelete) return '';
    const count = wordsByCategory.get(pendingDelete.id)?.length ?? 0;
    const wordNote =
      count > 0
        ? `Bu kelime listesindeki ${count} kelime silinmez, yalnızca kategori bilgisi temizlenir.`
        : 'Bu kelime listesinde kelime yok.';
    return `"${pendingDelete.name}" kelime listesi silinecek. ${wordNote}`;
  })();

  if (selectedCategory) {
    if (selectedCategory.id === ALL_WORDS_ID) {
      return (
        <div className="space-y-6">
          <WordsPage onBack={() => setSelectedCategoryId(null)} />
        </div>
      );
    }
    return (
      <CategoryDetailPage
        category={selectedCategory}
        overrideWords={
          selectedCategory.id === FAVORITES_ID
            ? favoriteWords
            : selectedCategory.id === UNCAT_ID
              ? uncategorizedWords
              : undefined
        }
        onBack={() => setSelectedCategoryId(null)}
      />
    );
  }

  // Klasör içi görünüm: sadece o klasörün alt klasörleri ve listeleri.
  if (selectedFolder) {
    return (
      <FolderContents
        folder={selectedFolder}
        folders={folders}
        categories={categories}
        breadcrumb={breadcrumb}
        childItems={folderChildren}
        wordsByCategory={wordsByCategory}
        onOpenFolder={(folderId) => setSelectedFolderId(folderId)}
        onOpenList={(categoryId) => setSelectedCategoryId(categoryId)}
        onBack={() => setSelectedFolderId(selectedFolder.parent_id)}
      />
    );
  }

  return (
    <div className="space-y-6">

      {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

      {(categories.length > 0 || favoriteWords.length > 0) && (
        <>
          <p className="text-sm text-slate-500">{sortHint}</p>
          <div className="grid gap-3">
            <button
              type="button"
              onClick={() => setSelectedCategoryId(ALL_WORDS_ID)}
              className="flex min-h-0 w-full flex-col justify-center gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-5 py-4 text-center font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100"
            >
              <span className="flex items-center justify-center gap-2">
                <BookOpen className="h-6 w-6 shrink-0 text-blue-600" aria-hidden="true" />
                <span>Tüm Kelimeler</span>
              </span>
              <span className="w-full pt-1"><LearningBattery progress={getLearningProgress(words)} /></span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategoryId(FAVORITES_ID)}
              disabled={favoriteWords.length === 0}
              className="flex min-h-0 w-full flex-col justify-center gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-5 py-4 text-center font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="flex items-center justify-center gap-2">
                <Heart className="h-6 w-6 shrink-0 text-rose-600" aria-hidden="true" />
                <span>Favoriler</span>
              </span>
              <span className="w-full pt-1"><LearningBattery progress={getLearningProgress(favoriteWords)} /></span>
            </button>
          </div>

          <div ref={panelRef} className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                aria-expanded={showCategorySearch}
                onClick={() => {
                  setShowCategorySearch((open) => !open);
                  setShowAddPanel(false);
                  setShowSortPanel(false);
                }}
                aria-label="Kelime listesi ara"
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
                  setShowCategorySearch(false);
                  setShowSortPanel(false);
                }}
                className="inline-flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100"
              >
                <Plus className="h-4 w-4" />
                <span>Yeni</span>
              </button>
              <button
                type="button"
                aria-expanded={showSortPanel}
                onClick={() => {
                  setShowSortPanel((open) => !open);
                  setShowCategorySearch(false);
                  setShowAddPanel(false);
                }}
                className="inline-flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100"
              >
                <ArrowUpDown className="h-4 w-4" />
                <span>Sırala</span>
              </button>
            </div>
            {showCategorySearch && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  value={categorySearch}
                  onChange={(event) => setCategorySearch(event.target.value)}
                  placeholder={`${categories.length} kelime listesi içinde ara...`}
                  aria-label="Kelime listesi ara"
                  autoFocus
                  className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-12 pr-4 text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                />
              </div>
            )}

            {showAddPanel && showAddForm && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-lg">
                <div className="mb-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={addKind === 'list'}
                    onClick={() => setAddKind('list')}
                    className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                      addKind === 'list' ? 'border-blue-600 bg-blue-50 text-blue-950' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <BookOpen className="h-4 w-4" /> Yeni liste
                  </button>
                  <button
                    type="button"
                    aria-pressed={addKind === 'folder'}
                    onClick={() => setAddKind('folder')}
                    className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                      addKind === 'folder' ? 'border-blue-600 bg-blue-50 text-blue-950' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <FolderIcon className="h-4 w-4" /> Yeni klasör
                  </button>
                </div>
                <form onSubmit={handleAddCategory} className="flex flex-col gap-3 sm:flex-row">
                    <input
                      value={newCategory}
                      onChange={(event) => setNewCategory(event.target.value)}
                      maxLength={80}
                      placeholder={addKind === 'folder' ? 'Yeni klasör adı' : 'Yeni liste adı'}
                      aria-label={addKind === 'folder' ? 'Yeni klasör adı' : 'Yeni liste adı'}
                      autoFocus
                      className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => { setShowAddForm(false); setShowAddPanel(false); setNewCategory(''); }}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 transition hover:bg-slate-100"
                      >
                        <X className="h-5 w-5" /> Vazgeç
                      </button>
                      <button
                        type="submit"
                        disabled={!newCategory.trim()}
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
                  {CATEGORY_SORT_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={categorySortMode === option.value}
                      onClick={() => setCategorySortMode(option.value)}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${
                        categorySortMode === option.value ? 'bg-blue-700 text-white' : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {folders.length > 0 && (
            <div className="grid gap-3">
              <button
                type="button"
                onClick={() => setSelectedFolderId(null)}
                className="flex min-h-0 w-full flex-col justify-center gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-5 py-4 text-center font-semibold text-blue-800 shadow-sm transition hover:bg-blue-100"
              >
                <span className="flex items-center justify-center gap-2">
                  <FolderIcon className="h-6 w-6 shrink-0 text-amber-500" aria-hidden="true" />
                  <span>Tüm listeler</span>
                </span>
                <span className="w-full pt-1"><LearningBattery progress={getLearningProgress(words)} /></span>
              </button>
            </div>
          )}

          {normalizedCategorySearch && visibleCategories.length === 0 && (
            <p className="rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-600">Aradığınız kelime listesi bulunamadı.</p>
          )}

          <div className="grid gap-3">
            {folderChildren.map((child) =>
              child.kind === 'folder' ? (
                <CategoryCard
                  key={child.id}
                  name={child.name}
                  progress={getLearningProgress(collectFolderWords(folders, categories, wordsByCategory, child.id))}
                  icon={<FolderIcon className="h-5 w-5 shrink-0 text-amber-500" aria-hidden="true" />}
                  onSelect={() => setSelectedFolderId(child.id)}
                />
              ) : (
                <CategoryCard
                  key={child.id}
                  name={child.name}
                  progress={getLearningProgress(wordsByCategory.get(child.id) ?? [])}
                  onSelect={() => setSelectedCategoryId(child.id)}
                />
              ),
            )}
          </div>

          {uncategorizedWords.length > 0 && (
            <CategoryCard
              name="Listesiz kelimeler"
              progress={getLearningProgress(uncategorizedWords)}
              onSelect={() => setSelectedCategoryId(UNCAT_ID)}
            />
          )}
        </>
      )}

      {editingCategory && (
        <CategoryEditModal
          category={editingCategory}
          onRename={(name) => renameCategory(editingCategory.id, name)}
          onRequestDelete={() => setPendingDelete(editingCategory)}
          onClose={() => setEditingCategory(null)}
        />
      )}

      {pendingDelete && (
        <ConfirmModal
          title="Kelime listesini sil"
          message={pendingDeleteMessage}
          confirmLabel="Evet, sil"
          onConfirm={confirmDelete}
          onClose={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}

function CategoryCard({
  name,
  progress,
  icon,
  isDraggable = false,
  isDragged = false,
  isDropTarget = false,
  disabled = false,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onSelect,
  onEdit,
  editLabel,
}: {
  name: string;
  progress: ReturnType<typeof getLearningProgress>;
  icon?: ReactNode;
  isDraggable?: boolean;
  isDragged?: boolean;
  isDropTarget?: boolean;
  disabled?: boolean;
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
      draggable={isDraggable && !disabled}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={'overflow-hidden rounded-2xl border bg-white shadow-sm transition hover:shadow-md ' + (isDragged ? 'opacity-40' : isDropTarget ? 'border-blue-400 ring-2 ring-blue-200' : 'border-slate-200') + (disabled ? ' opacity-60' : '')}
    >
      <div className="flex items-stretch">
        <button
          type="button"
          onClick={onSelect}
          disabled={disabled}
          className="flex min-w-0 flex-1 flex-col gap-2 px-5 py-4 text-center transition hover:bg-slate-50"
        >
          <div className="flex items-center justify-center gap-2">
            {icon}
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

function CategoryEditModal({
  category,
  onRename,
  onRequestDelete,
  onClose,
}: {
  category: Category;
  onRename: (name: string) => Promise<void>;
  onRequestDelete: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(category.name);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Ad boş bırakılamaz.');
      return;
    }
    if (trimmed === category.name) {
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
    <Modal title="Kelime listesini düzenle" onClose={onClose}>
      <div className="space-y-5">
        <div className="space-y-2">
          <label className="block text-sm font-semibold text-slate-700" htmlFor="category-edit-name">Kelime listesi adı</label>
          <input
            id="category-edit-name"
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
            Kelime listesini sil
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

function FolderContents({
  folder,
  folders,
  categories,
  breadcrumb,
  childItems,
  wordsByCategory,
  onOpenFolder,
  onOpenList,
  onBack,
}: {
  folder: Folder;
  folders: Folder[];
  categories: Category[];
  breadcrumb: Folder[];
  childItems: FolderChild[];
  wordsByCategory: Map<string, Word[]>;
  onOpenFolder: (folderId: string) => void;
  onOpenList: (categoryId: string) => void;
  onBack: () => void;
}) {
  useAppHeader({ title: folder.name, onBack });

  return (
    <div className="space-y-6">
      {breadcrumb.length > 1 && (
        <p className="text-sm text-slate-500">
          {breadcrumb.slice(0, -1).map((item) => item.name).join(' / ')} / {folder.name}
        </p>
      )}

      {childItems.length === 0 && (
        <p className="rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
          Bu klasör boş. "Yeni" butonuyla içine liste veya klasör ekleyin.
        </p>
      )}

      <div className="grid gap-3">
        {childItems.map((child) =>
          child.kind === 'folder' ? (
            <CategoryCard
              key={child.id}
              name={child.name}
              progress={getLearningProgress(collectFolderWords(folders, categories, wordsByCategory, child.id))}
              icon={<FolderIcon className="h-5 w-5 shrink-0 text-amber-500" aria-hidden="true" />}
              onSelect={() => onOpenFolder(child.id)}
            />
          ) : (
            <CategoryCard
              key={child.id}
              name={child.name}
              progress={getLearningProgress(wordsByCategory.get(child.id) ?? [])}
              onSelect={() => onOpenList(child.id)}
            />
          ),
        )}
      </div>
    </div>
  );
}

// Klasörün altındaki tüm listelerin (alt klasörler dahil) kelimelerini toplar.
function collectFolderWords(
  folders: Folder[],
  categories: Category[],
  wordsByCategory: Map<string, Word[]>,
  folderId: string,
): Word[] {
  const result: Word[] = [];
  const stack = [folderId];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const childFolder of folders) {
      if (childFolder.parent_id === current) stack.push(childFolder.id);
    }
    for (const category of categories) {
      if (category.folder_id === current) result.push(...(wordsByCategory.get(category.id) ?? []));
    }
  }
  return result;
}
