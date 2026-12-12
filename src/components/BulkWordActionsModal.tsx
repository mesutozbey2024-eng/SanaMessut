import { useState } from 'react';
import { Check, Copy, FolderInput, ImagePlus, Loader2, Plus, Save, Trash2, X } from 'lucide-react';
import Modal from '@/components/Modal';
import { describeError } from '@/lib/errors';
import { LEARNING_STATUS_OPTIONS, normalizeFinnish, type Category, type Folder, type LearningStatus, type Word } from '@/lib/vocabulary';
import { expandFolderCategoryIds, FOLDER_PREFIX } from '@/lib/wordFilters';

type BulkAction = 'copy' | 'move' | 'status' | 'images' | 'delete';
const NEW_CATEGORY = '__new_category__';
const UNCATEGORIZED = '__uncategorized__';

interface DuplicatePair {
  source: Word;
  target: Word;
}

interface BulkWordActionsModalProps {
  selectedCount: number;
  sourceWords: Word[];
  allWords: Word[];
  categories: Category[];
  folders?: Folder[];
  onCopy: (wordIds: string[], targetCategoryId: string) => Promise<number>;
  onMove: (wordIds: string[], targetCategoryId: string | null) => Promise<void>;
  onReplace: (
    pairs: { sourceId: string; targetId: string }[],
    targetCategoryId: string,
    action: 'copy' | 'move',
  ) => Promise<void>;
  onCreateCategory: (name: string) => Promise<Category | null>;
  onUpdateStatus: (status: LearningStatus) => Promise<void>;
  onGenerateImages: () => void;
  onRequestDelete: () => void;
  onClose: () => void;
}

export default function BulkWordActionsModal({
  selectedCount,
  sourceWords,
  allWords,
  categories,
  folders = [],
  onCopy,
  onMove,
  onReplace,
  onCreateCategory,
  onUpdateStatus,
  onGenerateImages,
  onRequestDelete,
  onClose,
}: BulkWordActionsModalProps) {
  const sourceCategoryIds = new Set(sourceWords.map((word) => word.category_id ?? UNCATEGORIZED));
  const selectableCategories = categories.filter((category) => !sourceCategoryIds.has(category.id));
  const [action, setAction] = useState<BulkAction>('move');
  const [target, setTarget] = useState<string>(selectableCategories[0]?.id ?? NEW_CATEGORY);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [status, setStatus] = useState<LearningStatus>('learned');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicatePair[] | null>(null);
  const [selectedDuplicateIds, setSelectedDuplicateIds] = useState<string[]>([]);
  const [pendingTransfer, setPendingTransfer] = useState<{ targetCategoryId: string; action: 'copy' | 'move' } | null>(null);

  const transfer = async (wordIds: string[], targetCategoryId: string, transferAction: 'copy' | 'move') => {
    if (wordIds.length === 0) return;
    if (transferAction === 'copy') {
      await onCopy(wordIds, targetCategoryId);
    } else {
      await onMove(wordIds, targetCategoryId === UNCATEGORIZED ? null : targetCategoryId);
    }
  };

  const findDuplicates = (targetCategoryId: string): DuplicatePair[] => {
    const targetWords = allWords.filter((word) => word.category_id === (targetCategoryId === UNCATEGORIZED ? null : targetCategoryId));
    return sourceWords.flatMap((source) => {
      const targetWord = targetWords.find(
        (word) => word.id !== source.id && normalizeFinnish(word.finnish) === normalizeFinnish(source.finnish),
      );
      return targetWord ? [{ source, target: targetWord }] : [];
    });
  };

  const prepareTransfer = async (targetCategoryId: string, transferAction: 'copy' | 'move'): Promise<boolean> => {
    const duplicatePairs = findDuplicates(targetCategoryId);
    if (duplicatePairs.length > 0) {
      setDuplicates(duplicatePairs);
      setSelectedDuplicateIds([]);
      setPendingTransfer({ targetCategoryId, action: transferAction });
      return true;
    }
    await transfer(sourceWords.map((word) => word.id), targetCategoryId, transferAction);
    return false;
  };

  const handleSubmit = async () => {
    setIsSaving(true);
    setError(null);
    try {
      if (action === 'status') {
        await onUpdateStatus(status);
        onClose();
      } else if (action === 'images') {
        onGenerateImages();
      } else if (action === 'delete') {
        onRequestDelete();
      } else {
        let targetCategoryId = target;
        if (target === NEW_CATEGORY) {
          const name = newCategoryName.trim();
          if (!name) {
            setError('Yeni liste adı girin.');
            return;
          }
          const created = await onCreateCategory(name);
          if (!created) throw new Error('Yeni kelime listesi oluşturulamadı.');
          targetCategoryId = created.id;
        }
        const hasDuplicates = await prepareTransfer(targetCategoryId, action);
        if (!hasDuplicates) onClose();
      }
    } catch (err) {
      setError(describeError(err));
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDuplicateSelection = async () => {
    if (!pendingTransfer || !duplicates) return;
    setIsSaving(true);
    setError(null);
    try {
      const selectedPairs = duplicates.filter((pair) => selectedDuplicateIds.includes(pair.source.id));
      const duplicateSourceIds = new Set(duplicates.map((pair) => pair.source.id));
      const nonDuplicateIds = sourceWords.filter((word) => !duplicateSourceIds.has(word.id)).map((word) => word.id);
      await transfer(nonDuplicateIds, pendingTransfer.targetCategoryId, pendingTransfer.action);
      if (selectedPairs.length > 0) {
        await onReplace(
          selectedPairs.map((pair) => ({ sourceId: pair.source.id, targetId: pair.target.id })),
          pendingTransfer.targetCategoryId,
          pendingTransfer.action,
        );
      }
      onClose();
    } catch (err) {
      setError(describeError(err));
    } finally {
      setIsSaving(false);
    }
  };

  const toggleDuplicate = (id: string) => {
    setSelectedDuplicateIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const toggleAllDuplicates = () => {
    const allSelected = duplicates !== null && selectedDuplicateIds.length === duplicates.length;
    setSelectedDuplicateIds(allSelected ? [] : duplicates?.map((pair) => pair.source.id) ?? []);
  };

  return (
    <Modal title={`${selectedCount} kelime için seçenekler`} onClose={onClose} maxWidthClass="max-w-lg">
      <div className="space-y-5">
        {duplicates ? (
          <>
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Hedef listede aynı kelimeler bulundu. Aşağıdan seçtikleriniz hedef listedeki kelimenin yerine yazılır; seçmedikleriniz aktarılmaz.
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
              <button type="button" onClick={() => setAction('move')} className={`inline-flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-semibold transition ${action === 'move' ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}><FolderInput className="h-5 w-5" /> Taşı</button>
              <button type="button" onClick={() => { setAction('copy'); if (target === UNCATEGORIZED) setTarget(selectableCategories[0]?.id ?? NEW_CATEGORY); }} className={`inline-flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-semibold transition ${action === 'copy' ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}><Copy className="h-5 w-5" /> Kopyala</button>
              <button type="button" onClick={() => setAction('status')} className={`inline-flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-semibold transition ${action === 'status' ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}><Save className="h-5 w-5" /> Öğrenme Durumunu Değiştir</button>
              <button type="button" onClick={() => setAction('images')} className={`inline-flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-semibold transition ${action === 'images' ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}><ImagePlus className="h-5 w-5" /> Otomatik Görsel Oluştur</button>
              <button type="button" onClick={() => setAction('delete')} className="inline-flex flex-col items-center gap-1 rounded-xl border border-rose-200 px-3 py-3 text-sm font-semibold text-rose-700 transition hover:bg-rose-50"><Trash2 className="h-5 w-5" /> Sil</button>
            </div>

            {action === 'status' ? (
              <label className="block space-y-2">
                <span className="text-sm font-semibold text-slate-700">Yeni öğrenme durumu</span>
                <select value={status} onChange={(event) => setStatus(event.target.value as LearningStatus)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
                  {LEARNING_STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
            ) : action === 'images' ? (
              <p className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">Seçili görselsiz kelimelere otomatik görsel oluşturulur. Görseli olan kelimeler korunur.</p>
            ) : action === 'delete' ? (
              <p className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-800">Seçili kelimeler silme onayından sonra geri dönüşüm kutusuna taşınır.</p>
            ) : (
              <div className="space-y-3">
                <label className="block space-y-2">
                  <span className="text-sm font-semibold text-slate-700">Hedef kelime listesi</span>
                  <select value={target} onChange={(event) => setTarget(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
                    {action === 'move' && !sourceCategoryIds.has(UNCATEGORIZED) && <option value={UNCATEGORIZED}>Listesiz kelimeler</option>}
                    {folders.length > 0 ? (
                      <>
                        {folders.map((folder) => {
                          const folderListIds = new Set(
                            expandFolderCategoryIds([FOLDER_PREFIX + folder.id], folders, categories),
                          );
                          const folderLists = selectableCategories.filter((category) => folderListIds.has(category.id));
                          if (folderLists.length === 0) return null;
                          return (
                            <optgroup key={folder.id} label={folder.name}>
                              {folderLists.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                            </optgroup>
                          );
                        })}
                        {(() => {
                          const folderListIds = new Set(
                            folders.flatMap((folder) => expandFolderCategoryIds([FOLDER_PREFIX + folder.id], folders, categories)),
                          );
                          const outsideLists = selectableCategories.filter((category) => !folderListIds.has(category.id));
                          return outsideLists.length > 0 ? (
                            <optgroup label="Klasör dışındaki listeler">
                              {outsideLists.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                            </optgroup>
                          ) : null;
                        })()}
                      </>
                    ) : (
                      selectableCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)
                    )}
                    <option value={NEW_CATEGORY}>Yeni liste oluştur</option>
                  </select>
                </label>
                {target === NEW_CATEGORY && (
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                    <Plus className="h-4 w-4 shrink-0 text-slate-500" />
                    <input value={newCategoryName} onChange={(event) => setNewCategoryName(event.target.value)} maxLength={80} placeholder="Yeni liste adı" autoFocus className="min-w-0 flex-1 bg-transparent text-slate-900 outline-none placeholder:text-slate-400" />
                  </label>
                )}
              </div>
            )}

            {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 transition hover:bg-slate-50">Vazgeç</button>
              <button type="button" onClick={() => void handleSubmit()} disabled={isSaving} className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50">
                {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                Uygula
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
