import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { describeError, readSupabaseFunctionErrorCode } from '@/lib/errors';
import {
  enqueueOfflineMutation,
  enqueueWordPatch,
  loadOfflineMutations,
  loadOfflineQueue,
  loadSnapshot,
  replaceOfflineMutations,
  replaceOfflineQueue,
  saveSnapshot,
  type QueuedOfflineMutation,
  type QueuedWordPatch,
  type WordProgressPatch,
} from '@/lib/offlineStore';
import { getGameCompletionPatch, getProgressPatch, LEARNING_GAME_IDS, REVIEW_INTERVAL_DAYS } from '@/lib/games/wordProgress';
import { CATEGORY_SORT_KEY, orderCategories, type CategorySortMode } from '@/lib/categorySort';
import { useStoredState } from '@/hooks/useStoredState';
import type { GameId, QuizGameId } from '@/lib/games/types';
import {
  DEFAULT_CATEGORY_NAMES,
  normalizeFinnish,
  type Category,
  type Folder,
  type Word,
  type WordFormValues,
  type LearningStatus,
} from '@/lib/vocabulary';


const PAGE_SIZE = 1000;
const IMPORT_BATCH_SIZE = 50;

async function fetchAll<T>(table: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data as T[]));
    if (data.length < PAGE_SIZE) break;
  }
  return rows;
}

interface LibraryContextValue {
  categories: Category[];
  folders: Folder[];
  categorySortMode: CategorySortMode;
  setCategorySortMode: (mode: CategorySortMode) => void;
  words: Word[];
  isLoading: boolean;
  loadError: string | null;
  reload: () => Promise<void>;
  addCategory: (name: string, folderId?: string | null) => Promise<Category | null>;
  addFolder: (name: string, parentId?: string | null) => Promise<Folder | null>;
  renameFolder: (id: string, name: string) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;
  renameCategory: (id: string, name: string) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  reorderCategories: (orderedIds: string[]) => Promise<void>;
  saveWord: (values: WordFormValues, wordId: string | null) => Promise<Word>;
  deleteWord: (id: string) => Promise<void>;
  restoreWord: (id: string) => Promise<void>;
  restoreWords: (ids: string[]) => Promise<void>;
  permanentlyDeleteWord: (id: string) => Promise<void>;
  permanentlyDeleteWords: (ids: string[]) => Promise<void>;
  moveWords: (wordIds: string[], targetCategoryId: string | null) => Promise<void>;
  copyWords: (wordIds: string[], targetCategoryId: string) => Promise<number>;
  replaceWords: (
    pairs: { sourceId: string; targetId: string }[],
    targetCategoryId: string,
    action: 'copy' | 'move',
  ) => Promise<void>;
  getDeletedWords: () => Word[];
  updateWordStatus: (id: string, status: LearningStatus) => Promise<void>;
  toggleFavorite: (id: string, isFavorite: boolean) => Promise<void>;
  recordAnswers: (gameId: QuizGameId, answers: { wordId: string; correct: boolean }[]) => Promise<void>;
  recordGameCompletion: (gameId: GameId, wordIds: string[]) => Promise<void>;
  insertWords: (
    rows: WordFormValues[],
    onProgress: (done: number) => void,
  ) => Promise<{ inserted: number; createdWords: Word[]; errorMessage: string | null }>;
  generateAiImages: (
    words: Word[],
    onProgress: (done: number) => void,
  ) => Promise<{ saved: number; errorMessage: string | null }>;
}

function nextCategoryPosition(categories: Category[]): number {
  return categories.reduce((max, category) => Math.max(max, category.position), -1) + 1;
}

function collectFolderDescendantIds(folders: Folder[], rootId: string): string[] {
  const byParent = new Map<string, string[]>();
  for (const folder of folders) {
    if (!folder.parent_id) continue;
    const siblings = byParent.get(folder.parent_id) ?? [];
    siblings.push(folder.id);
    byParent.set(folder.parent_id, siblings);
  }
  const result: string[] = [];
  const stack = [rootId];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const child of byParent.get(current) ?? []) {
      result.push(child);
      stack.push(child);
    }
  }
  return result;
}

function wordTransferPayload(word: Word, categoryId: string | null, updatedAt: string) {
  return {
    finnish: word.finnish,
    turkish: word.turkish,
    category_id: categoryId,
    subcategory_id: word.subcategory_id,
    image_url: word.image_url,
    image_source: word.image_source,
    image_credit: word.image_credit,
    example_fi: word.example_fi,
    example_tr: word.example_tr,
    grammar_note: word.grammar_note,
    is_favorite: word.is_favorite,
    learning_status: word.learning_status,
    learning_status_manual: word.learning_status_manual,
    completed_game_types: word.completed_game_types,
    game_progress: word.game_progress,
    review_count: word.review_count,
    learned_at: word.learned_at,
    updated_at: updatedAt,
  };
}

function createMutation(
  entity: QueuedOfflineMutation['entity'],
  operation: QueuedOfflineMutation['operation'],
  recordId: string,
  payload: Record<string, unknown>,
  updatedAt: string,
): QueuedOfflineMutation {
  return { mutationId: crypto.randomUUID(), entity, operation, recordId, payload, updatedAt };
}

function applyQueuedMutations(
  categories: Category[],
  folders: Folder[],
  words: Word[],
  mutations: QueuedOfflineMutation[],
): { categories: Category[]; folders: Folder[]; words: Word[] } {
  const categoryMap = new Map<string, Category>(categories.map((category) => [category.id, category]));
  const folderMap = new Map<string, Folder>(folders.map((folder) => [folder.id, folder]));
  const wordMap = new Map<string, Word>(words.map((word) => [word.id, word]));
  for (const mutation of mutations) {
    if (mutation.entity === 'category') {
      if (mutation.operation === 'delete') categoryMap.delete(mutation.recordId);
      else categoryMap.set(mutation.recordId, { ...categoryMap.get(mutation.recordId), ...mutation.payload, id: mutation.recordId } as Category);
    } else if (mutation.entity === 'folder') {
      if (mutation.operation === 'delete') folderMap.delete(mutation.recordId);
      else folderMap.set(mutation.recordId, { ...folderMap.get(mutation.recordId), ...mutation.payload, id: mutation.recordId } as Folder);
    } else if (mutation.operation === 'delete') {
      wordMap.delete(mutation.recordId);
    } else {
      wordMap.set(mutation.recordId, { ...wordMap.get(mutation.recordId), ...mutation.payload, id: mutation.recordId } as Word);
    }
  }
  return { categories: [...categoryMap.values()], folders: [...folderMap.values()], words: [...wordMap.values()] };
}

function isConnectionError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  return error instanceof TypeError || (error instanceof Error && /fetch|network|offline|timeout/i.test(error.message));
}

const LibraryContext = createContext<LibraryContextValue | undefined>(undefined);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [categories, setCategories] = useState<Category[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [allWords, setAllWords] = useState<Word[]>([]);
  const words = useMemo(() => allWords.filter((word) => word.deleted_at === null), [allWords]);
  const deletedWords = useMemo(() => allWords.filter((word) => word.deleted_at !== null), [allWords]);
  const [categorySortSettings, setCategorySortSettings] = useStoredState<{ mode: CategorySortMode }>(
    CATEGORY_SORT_KEY,
    { mode: 'manual' },
  );
  const categorySortMode = categorySortSettings.mode;
  const orderedCategories = useMemo(() => orderCategories(categories, categorySortMode), [categories, categorySortMode]);
  const setCategorySortMode = useCallback(
    (mode: CategorySortMode) => setCategorySortSettings({ mode }),
    [setCategorySortSettings],
  );
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const wordsRef = useRef<Word[]>([]);
  const categoriesRef = useRef<Category[]>([]);
  const foldersRef = useRef<Folder[]>([]);

  useEffect(() => {
    foldersRef.current = folders;
  }, [folders]);

  useEffect(() => {
    wordsRef.current = allWords;
  }, [allWords]);

  useEffect(() => {
    categoriesRef.current = categories;
  }, [categories]);

  const reload = useCallback(async () => {
    setLoadError(null);
    try {
      const [loadedCategories, loadedFolders, loadedWords] = await Promise.all([
        fetchAll<Category>('categories'),
        fetchAll<Folder>('folders'),
        fetchAll<Word>('words'),
      ]);
      const normalizedWords = loadedWords.map((word) => {
        if (Object.keys(word.game_progress ?? {}).length > 0) return word;
        const legacyProgress = Object.fromEntries(
          word.completed_game_types.map((gameId) => [gameId, { attempted: true, mastered: true, wrong: false }]),
        );
        return { ...word, game_progress: legacyProgress };
      });
      let finalCategories = loadedCategories;
      let finalFolders = loadedFolders;
      let finalWords = normalizedWords;
      if (userId) {
        const queued = loadOfflineQueue(userId);
        if (queued.length > 0) {
          const byId = new Map(finalWords.map((word) => [word.id, word]));
          for (const entry of queued) {
            const word = byId.get(entry.wordId);
            if (!word) continue;
            if (word.updated_at && Date.parse(word.updated_at) > Date.parse(entry.updatedAt)) continue;
            byId.set(entry.wordId, { ...word, ...entry.patch });
          }
          finalWords = [...byId.values()];
        }
        const queuedMutations = loadOfflineMutations(userId);
        if (queuedMutations.length > 0) {
          const local = applyQueuedMutations(finalCategories, finalFolders, finalWords, queuedMutations);
          finalCategories = local.categories;
          finalFolders = local.folders;
          finalWords = local.words;
        }
        saveSnapshot(userId, finalCategories, finalWords, finalFolders);
      }
      setCategories(finalCategories);
      setFolders(finalFolders);
      const now = Date.now();
      const dueWords = normalizedWords.filter((word) => {
        if (word.learning_status !== 'learned' || !word.last_studied_at) return false;
        const intervalDays = REVIEW_INTERVAL_DAYS[Math.min(word.review_count, REVIEW_INTERVAL_DAYS.length - 1)];
        return now - Date.parse(word.last_studied_at) >= intervalDays * 24 * 60 * 60 * 1000;
      });
      if (dueWords.length > 0) {
        const dueResponses = await Promise.all(
          dueWords.map((word) => supabase.from('words').update({ learning_status: 'review', learning_status_manual: false, completed_game_types: [], game_progress: {}, updated_at: new Date().toISOString() }).eq('id', word.id).select().single()),
        );
        const dueById = new Map(dueResponses.flatMap((response) => response.data ? [[(response.data as Word).id, response.data as Word]] : []));
        const dueWordsWithUpdates = finalWords.map((word) => dueById.get(word.id) ?? word);
        setAllWords(dueWordsWithUpdates);
        if (userId) saveSnapshot(userId, finalCategories, dueWordsWithUpdates);
      } else {
        setAllWords(finalWords);
      }
    } catch (error) {
      // Çevrimdışıysa son kaydedilen anlık görüntü ile uygulama çalışmaya devam eder.
      const snapshot = userId ? loadSnapshot(userId) : null;
      if (snapshot) {
        setCategories(snapshot.categories);
        setFolders(snapshot.folders);
        setAllWords(snapshot.words);
      } else {
        setLoadError(describeError(error));
      }
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const syncOfflineQueue = useCallback(async () => {
    if (!userId) return;
    let changed = false;
    const mutations = loadOfflineMutations(userId);
    const remainingMutations: QueuedOfflineMutation[] = [];
    for (const mutation of mutations) {
      const table = mutation.entity === 'category' ? 'categories' : mutation.entity === 'folder' ? 'folders' : 'words';
      if (mutation.operation === 'insert') {
        const { error } = await supabase.from(table).insert({ ...mutation.payload, id: mutation.recordId });
        if (error) remainingMutations.push(mutation);
        else changed = true;
        continue;
      }
      if (mutation.entity === 'word') {
        const { data: current } = await supabase
          .from('words')
          .select('updated_at')
          .eq('id', mutation.recordId)
          .maybeSingle();
        const remoteUpdatedAt = (current as { updated_at?: string } | null)?.updated_at;
        if (remoteUpdatedAt && Date.parse(remoteUpdatedAt) > Date.parse(mutation.updatedAt)) {
          changed = true;
          continue;
        }
      }
      const query = mutation.operation === 'delete'
        ? supabase.from(table).delete().eq('id', mutation.recordId)
        : supabase.from(table).update({ ...mutation.payload, ...(mutation.entity === 'word' ? { updated_at: mutation.updatedAt } : {}) }).eq('id', mutation.recordId);
      const { error } = await query;
      if (error) remainingMutations.push(mutation);
      else changed = true;
    }
    if (remainingMutations.length !== mutations.length) {
      replaceOfflineMutations(userId, remainingMutations);
    }

    const entries = loadOfflineQueue(userId);
    const remaining: QueuedWordPatch[] = [];
    for (const entry of entries) {
      const { data: current } = await supabase
        .from('words')
        .select('updated_at')
        .eq('id', entry.wordId)
        .maybeSingle();
      const remoteUpdatedAt = (current as { updated_at?: string } | null)?.updated_at;
      if (remoteUpdatedAt && Date.parse(remoteUpdatedAt) > Date.parse(entry.updatedAt)) {
        changed = true;
        continue;
      }
      const { error } = await supabase
        .from('words')
        .update({ ...entry.patch, updated_at: entry.updatedAt })
        .eq('id', entry.wordId);
      if (error) remaining.push(entry);
      else changed = true;
    }
    if (remaining.length !== entries.length) replaceOfflineQueue(userId, remaining);
    if (changed) await reload();
  }, [userId, reload]);

  useEffect(() => {
    if (!userId) return;
    void syncOfflineQueue();
    const handleOnline = () => void syncOfflineQueue();
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [userId, syncOfflineQueue]);

  const persistLocal = useCallback((nextCategories: Category[], nextWords: Word[], nextFolders: Folder[] = foldersRef.current) => {
    if (userId) saveSnapshot(userId, nextCategories, nextWords, nextFolders);
  }, [userId]);

  const queueMutation = useCallback((mutation: QueuedOfflineMutation) => {
    if (!userId) throw new Error('Çevrim dışı kayıt için giriş yapmanız gerekir.');
    enqueueOfflineMutation(userId, mutation);
  }, [userId]);

  const [hasDefaultLists, setHasDefaultLists] = useStoredState<boolean>('sanasto.defaultListsDone', false);

  // Yeni hesaplara 5 varsayılan liste otomatik verilir; sonrasında bir daha eklenmez.
  useEffect(() => {
    if (isLoading || loadError || hasDefaultLists) return;
    if (categories.length > 0) {
      setHasDefaultLists(true);
      return;
    }
    let isCurrent = true;
    void (async () => {
      const { error } = await supabase
        .from('categories')
        .insert(DEFAULT_CATEGORY_NAMES.map((name, position) => ({ name, position })));
      if (error || !isCurrent) return;
      setHasDefaultLists(true);
      await reload();
    })();
    return () => {
      isCurrent = false;
    };
  }, [isLoading, loadError, categories, hasDefaultLists, setHasDefaultLists, reload]);

  const addCategory = useCallback(
    async (name: string, folderId: string | null = null) => {
      const trimmedName = name.trim();
      const topPosition = categories.length > 0
        ? Math.min(...categories.map((category) => category.position)) - 1
        : 0;
      const { data, error } = await supabase
        .from('categories')
        .insert({ name: trimmedName, position: topPosition, folder_id: folderId })
        .select('id, name, position, folder_id, created_at')
        .single();
      if (!error) {
        await reload();
        return data as Category;
      }
      if (!isConnectionError(error)) throw error;
      const local: Category = { id: crypto.randomUUID(), name: trimmedName, position: topPosition, folder_id: folderId, created_at: new Date().toISOString() };
      queueMutation(createMutation('category', 'insert', local.id, local as unknown as Record<string, unknown>, local.created_at));
      const nextCategories = [local, ...categories];
      setCategories(nextCategories);
      persistLocal(nextCategories, wordsRef.current);
      return local;
    },
    [categories, persistLocal, queueMutation, reload],
  );

  const addFolder = useCallback(
    async (name: string, parentId: string | null = null) => {
      const trimmedName = name.trim();
      const topPosition = folders.length > 0
        ? Math.min(...folders.map((folder) => folder.position)) - 1
        : 0;
      const { data, error } = await supabase
        .from('folders')
        .insert({ name: trimmedName, parent_id: parentId, position: topPosition })
        .select('id, name, parent_id, position, created_at')
        .single();
      if (!error) {
        await reload();
        return data as Folder;
      }
      if (!isConnectionError(error)) throw error;
      const local: Folder = { id: crypto.randomUUID(), name: trimmedName, parent_id: parentId, position: topPosition, created_at: new Date().toISOString() };
      queueMutation(createMutation('folder', 'insert', local.id, local as unknown as Record<string, unknown>, local.created_at));
      const nextFolders = [local, ...folders];
      setFolders(nextFolders);
      persistLocal(categoriesRef.current, wordsRef.current, nextFolders);
      return local;
    },
    [folders, persistLocal, queueMutation, reload],
  );

  const renameFolder = useCallback(
    async (id: string, name: string) => {
      const trimmedName = name.trim();
      const { error } = await supabase.from('folders').update({ name: trimmedName }).eq('id', id);
      if (!error) {
        await reload();
        return;
      }
      if (!isConnectionError(error)) throw error;
      const updatedAt = new Date().toISOString();
      queueMutation(createMutation('folder', 'update', id, { name: trimmedName }, updatedAt));
      const nextFolders = folders.map((folder) => folder.id === id ? { ...folder, name: trimmedName } : folder);
      setFolders(nextFolders);
      persistLocal(categoriesRef.current, wordsRef.current, nextFolders);
    },
    [folders, persistLocal, queueMutation, reload],
  );

  const deleteFolder = useCallback(
    async (id: string) => {
      // İçindeki klasörler kök düzeye döner, listeler ve kelimeler korunur.
      const descendants = collectFolderDescendantIds(folders, id);
      const { error } = await supabase.from('folders').delete().eq('id', id);
      if (!error) {
        await reload();
        return;
      }
      if (!isConnectionError(error)) throw error;
      const updatedAt = new Date().toISOString();
      for (const folderId of [id, ...descendants]) {
        queueMutation(createMutation('folder', 'delete', folderId, {}, updatedAt));
      }
      const nextFolders = folders.filter((folder) => !descendants.includes(folder.id) && folder.id !== id);
      const nextCategories = categories.map((category) => category.folder_id !== null && descendants.includes(category.folder_id) ? { ...category, folder_id: null } : category);
      setFolders(nextFolders);
      setCategories(nextCategories);
      persistLocal(nextCategories, wordsRef.current, nextFolders);
    },
    [categories, folders, persistLocal, queueMutation, reload],
  );

  const renameCategory = useCallback(
    async (id: string, name: string) => {
      const trimmedName = name.trim();
      const { error } = await supabase.from('categories').update({ name: trimmedName }).eq('id', id);
      if (!error) {
        await reload();
        return;
      }
      if (!isConnectionError(error)) throw error;
      const updatedAt = new Date().toISOString();
      queueMutation(createMutation('category', 'update', id, { name: trimmedName }, updatedAt));
      const nextCategories = categories.map((category) => category.id === id ? { ...category, name: trimmedName } : category);
      setCategories(nextCategories);
      persistLocal(nextCategories, wordsRef.current);
    },
    [categories, persistLocal, queueMutation, reload],
  );

  const deleteCategory = useCallback(
    async (id: string) => {
      const { error } = await supabase.from('categories').delete().eq('id', id);
      if (!error) {
        await reload();
        return;
      }
      if (!isConnectionError(error)) throw error;
      const updatedAt = new Date().toISOString();
      queueMutation(createMutation('category', 'delete', id, {}, updatedAt));
      const nextCategories = categories.filter((category) => category.id !== id);
      const nextWords = wordsRef.current.map((word) => word.category_id === id ? { ...word, category_id: null } : word);
      setCategories(nextCategories);
      setAllWords(nextWords);
      persistLocal(nextCategories, nextWords);
    },
    [categories, persistLocal, queueMutation, reload],
  );

  const reorderCategories = useCallback(
    async (orderedIds: string[]) => {
      const positions = new Map(orderedIds.map((id, position) => [id, position]));
      const responses = await Promise.all(
        orderedIds.map((id, position) => supabase.from('categories').update({ position }).eq('id', id)),
      );
      const failed = responses.find((response) => response.error);
      if (!failed?.error) {
        await reload();
        return;
      }
      if (!isConnectionError(failed.error)) throw failed.error;
      const updatedAt = new Date().toISOString();
      for (const [id, position] of positions) queueMutation(createMutation('category', 'update', id, { position }, updatedAt));
      const nextCategories = categories.map((category) => positions.has(category.id) ? { ...category, position: positions.get(category.id) ?? category.position } : category);
      setCategories(nextCategories);
      persistLocal(nextCategories, wordsRef.current);
    },
    [categories, persistLocal, queueMutation, reload],
  );



  const saveWord = useCallback(
    async (values: WordFormValues, wordId: string | null) => {
      const updatedAt = new Date().toISOString();
      const payload = {
        ...values,
        finnish: values.finnish.trim(),
        turkish: values.turkish.trim(),
        example_fi: values.example_fi?.trim() || null,
        example_tr: values.example_tr?.trim() || null,
        grammar_note: values.grammar_note?.trim() || null,
        image_credit: values.image_credit?.trim() || null,
        updated_at: updatedAt,
      };

      if (wordId) {
        const { data, error } = await supabase.from('words').update(payload).eq('id', wordId).select().single();
        if (!error) {
          setAllWords((previous) => previous.map((word) => (word.id === wordId ? (data as Word) : word)));
          return data as Word;
        }
        if (!isConnectionError(error)) throw error;
        queueMutation(createMutation('word', 'update', wordId, payload, updatedAt));
        const nextWords = wordsRef.current.map((word) => word.id === wordId ? { ...word, ...payload } as Word : word);
        setAllWords(nextWords);
        persistLocal(categoriesRef.current, nextWords);
        return nextWords.find((word) => word.id === wordId) as Word;
      }

      const { data, error } = await supabase.from('words').insert(payload).select().single();
      if (!error) {
        const created = data as Word;
        setAllWords((previous) => [...previous, created]);
        return created;
      }
      if (!isConnectionError(error)) throw error;
      const local: Word = {
        id: crypto.randomUUID(),
        ...payload,
        subcategory_id: null,
        is_favorite: false,
        learning_status: 'not_studied',
        learning_status_manual: false,
        completed_game_types: [],
        game_progress: {},
        correct_count: 0,
        wrong_count: 0,
        review_count: 0,
        learned_at: null,
        last_studied_at: null,
        deleted_at: null,
        created_at: updatedAt,
      };
      queueMutation(createMutation('word', 'insert', local.id, local as unknown as Record<string, unknown>, updatedAt));
      const nextWords = [...wordsRef.current, local];
      setAllWords(nextWords);
      persistLocal(categoriesRef.current, nextWords);
      return local;
    },
    [persistLocal, queueMutation],
  );

  const deleteWord = useCallback(async (id: string) => {
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('words')
      .update({ deleted_at: nowIso, updated_at: nowIso })
      .eq('id', id)
      .select()
      .single();
    if (!error) {
      setAllWords((previous) => previous.map((word) => (word.id === id ? (data as Word) : word)));
      return;
    }
    if (!isConnectionError(error)) throw error;
    queueMutation(createMutation('word', 'update', id, { deleted_at: nowIso }, nowIso));
    const nextWords = wordsRef.current.map((word) => word.id === id ? { ...word, deleted_at: nowIso, updated_at: nowIso } : word);
    setAllWords(nextWords);
    persistLocal(categoriesRef.current, nextWords);
  }, [persistLocal, queueMutation]);

  const restoreWord = useCallback(async (id: string) => {
    const { data, error } = await supabase
      .from('words')
      .update({ deleted_at: null, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    const restored = data as Word;
    const wordCategoryId = restored.category_id;
    if (wordCategoryId) {
      const categoryExists = categories.some((cat) => cat.id === wordCategoryId);
      if (!categoryExists) {
        const { data: catData, error: catError } = await supabase
          .from('categories')
          .insert({ name: 'Geri yüklenen kategori', position: nextCategoryPosition(categories) })
          .select('id')
          .single();
        if (!catError && catData) {
          await supabase.from('words').update({ category_id: (catData as { id: string }).id }).eq('id', id);
        }
      }
    }
    await reload();
  }, [categories, reload]);

  const permanentlyDeleteWord = useCallback(async (id: string) => {
    const { error } = await supabase.from('words').delete().eq('id', id);
    if (error) throw error;
  }, []);

  const getDeletedWords = useCallback(() => {
    return deletedWords;
  }, [deletedWords]);

  const restoreWords = useCallback(
    async (ids: string[]) => {
      const nowIso = new Date().toISOString();
      for (const id of ids) {
        const word = wordsRef.current.find((item) => item.id === id);
        if (!word || word.deleted_at === null) continue;
        const wordCategoryId = word.category_id;
        if (wordCategoryId && !categories.some((cat) => cat.id === wordCategoryId)) {
          const { data: catData, error: catError } = await supabase
            .from('categories')
            .insert({ name: 'Geri yüklenen kategori', position: nextCategoryPosition(categories) })
            .select('id')
            .single();
          if (!catError && catData) {
            await supabase.from('words').update({ category_id: (catData as { id: string }).id }).eq('id', id);
          }
        }
        const { error } = await supabase
          .from('words')
          .update({ deleted_at: null, updated_at: nowIso })
          .eq('id', id);
        if (error) throw error;
      }
      await reload();
    },
    [categories, reload],
  );

  const permanentlyDeleteWords = useCallback(
    async (ids: string[]) => {
      const responses = await Promise.all(ids.map((id) => supabase.from('words').delete().eq('id', id)));
      const failed = responses.find((response) => response.error);
      if (failed?.error) throw failed.error;
      setAllWords((previous) => previous.filter((word) => !ids.includes(word.id)));
    },
    [],
  );

  const moveWords = useCallback(
    async (wordIds: string[], targetCategoryId: string | null) => {
      const nowIso = new Date().toISOString();
      const responses = await Promise.all(
        wordIds.map((id) => supabase.from('words').update({ category_id: targetCategoryId, updated_at: nowIso }).eq('id', id).select()),
      );
      const failed = responses.find((response) => response.error);
      if (!failed?.error) {
        await reload();
        return;
      }
      if (!isConnectionError(failed.error)) throw failed.error;
      for (const id of wordIds) queueMutation(createMutation('word', 'update', id, { category_id: targetCategoryId }, nowIso));
      const nextWords = wordsRef.current.map((word) => wordIds.includes(word.id) ? { ...word, category_id: targetCategoryId, updated_at: nowIso } : word);
      setAllWords(nextWords);
      persistLocal(categoriesRef.current, nextWords);
    },
    [persistLocal, queueMutation, reload],
  );

  const copyWords = useCallback(
    async (wordIds: string[], targetCategoryId: string) => {
      const nowIso = new Date().toISOString();
      const sourceWords = wordsRef.current.filter((word) => wordIds.includes(word.id));
      if (sourceWords.length === 0) return 0;
      const payloads = sourceWords.map((word) => wordTransferPayload(word, targetCategoryId, nowIso));
      const { data, error } = await supabase.from('words').insert(payloads).select();
      if (!error) {
        const created = data as Word[];
        setAllWords((previous) => [...previous, ...created]);
        return created.length;
      }
      if (!isConnectionError(error)) throw error;
      const created = sourceWords.map((source) => ({
        ...source,
        id: crypto.randomUUID(),
        category_id: targetCategoryId,
        created_at: nowIso,
        updated_at: nowIso,
      }));
      for (const word of created) queueMutation(createMutation('word', 'insert', word.id, word as unknown as Record<string, unknown>, nowIso));
      const nextWords = [...wordsRef.current, ...created];
      setAllWords(nextWords);
      persistLocal(categoriesRef.current, nextWords);
      return created.length;
    },
    [persistLocal, queueMutation],
  );

  const replaceWords = useCallback(
    async (
      pairs: { sourceId: string; targetId: string }[],
      targetCategoryId: string,
      action: 'copy' | 'move',
    ) => {
      const nowIso = new Date().toISOString();
      const targetCategory = targetCategoryId === '__uncategorized__' ? null : targetCategoryId;
      let usedOffline = false;
      for (const pair of pairs) {
        const source = wordsRef.current.find((word) => word.id === pair.sourceId);
        const target = wordsRef.current.find((word) => word.id === pair.targetId);
        if (!source || !target || source.id === target.id) continue;
        const payload = wordTransferPayload(source, targetCategory, nowIso);
        const { error: updateError } = await supabase.from('words').update(payload).eq('id', target.id);
        if (updateError) {
          if (!isConnectionError(updateError)) throw updateError;
          queueMutation(createMutation('word', 'update', target.id, payload, nowIso));
          usedOffline = true;
        }
        if (action === 'move') {
          const { error: deleteError } = await supabase.from('words').update({ deleted_at: nowIso, updated_at: nowIso }).eq('id', source.id);
          if (deleteError) {
            if (!isConnectionError(deleteError)) throw deleteError;
            queueMutation(createMutation('word', 'update', source.id, { deleted_at: nowIso }, nowIso));
            usedOffline = true;
          }
        }
        const nextWords = wordsRef.current.map((word) => {
          if (word.id === pair.targetId) return { ...word, ...payload } as Word;
          if (action === 'move' && word.id === pair.sourceId) return { ...word, deleted_at: nowIso, updated_at: nowIso };
          return word;
        });
        wordsRef.current = nextWords;
        setAllWords(nextWords);
      }
      if (usedOffline) persistLocal(categoriesRef.current, wordsRef.current);
      else await reload();
    },
    [persistLocal, queueMutation, reload],
  );

  const patchWord = useCallback(
    async (id: string, patch: Partial<Pick<Word, 'is_favorite' | 'learning_status' | 'learning_status_manual' | 'completed_game_types' | 'game_progress' | 'review_count' | 'learned_at' | 'last_studied_at'>>) => {
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('words')
      .update({ ...patch, updated_at: nowIso })
      .eq('id', id)
      .select()
      .single();
    if (error) {
      if (!isConnectionError(error)) throw error;
      const local = wordsRef.current.find((word) => word.id === id);
      if (!local || !userId) throw error;
      enqueueWordPatch(userId, id, patch, nowIso);
      const next = wordsRef.current.map((word) => word.id === id ? { ...word, ...patch, updated_at: nowIso } as Word : word);
      wordsRef.current = next;
      setAllWords(next);
      persistLocal(categoriesRef.current, next);
      return;
    }
    setAllWords((previous) => previous.map((word) => (word.id === id ? (data as Word) : word)));
  }, [persistLocal, userId]);

  const updateWordStatus = useCallback(
    (id: string, status: LearningStatus) => {
      const word = wordsRef.current.find((item) => item.id === id);
      const nowIso = new Date().toISOString();
      const completeProgress = Object.fromEntries(
        LEARNING_GAME_IDS.map((gameId) => [gameId, { attempted: true, mastered: true, wrong: false }]),
      );
      const completedGames = [...LEARNING_GAME_IDS];
      const reviewCount = status === 'learned' && word?.learning_status === 'review'
        ? (word.review_count ?? 0) + 1
        : (word?.review_count ?? 0);
      return patchWord(
        id,
        status === 'learned'
          ? {
              learning_status: status,
              learning_status_manual: true,
              completed_game_types: completedGames,
              game_progress: completeProgress,
              review_count: reviewCount,
              learned_at: word?.learned_at ?? nowIso,
              last_studied_at: nowIso,
            }
          : {
              learning_status: status,
              learning_status_manual: true,
              completed_game_types: [],
              game_progress: {},
              ...(status === 'not_studied' ? { learned_at: null, last_studied_at: null } : {}),
            },
      );
    },
    [patchWord],
  );

  const toggleFavorite = useCallback(
    (id: string, isFavorite: boolean) => patchWord(id, { is_favorite: isFavorite }),
    [patchWord],
  );

  const applyWordPatches = useCallback(
    (updates: { id: string; patch: WordProgressPatch & { updated_at?: string } }[]) => {
      const byId = new Map(updates.map((update) => [update.id, update.patch]));
      const next = wordsRef.current.map((word) => {
        const patch = byId.get(word.id);
        return patch ? ({ ...word, ...patch } as Word) : word;
      });
      wordsRef.current = next;
      setAllWords(next);
      persistLocal(categoriesRef.current, next);
    },
    [persistLocal],
  );

  const recordAnswers = useCallback(
    async (gameId: QuizGameId, answers: { wordId: string; correct: boolean }[]) => {
      const nowIso = new Date().toISOString();
      const updates = answers.flatMap(({ wordId, correct }) => {
        const word = wordsRef.current.find((item) => item.id === wordId);
        return word ? [{ id: wordId, patch: getProgressPatch(word, gameId, correct, nowIso) }] : [];
      });
      if (updates.length === 0) return;

      const responses = await Promise.all(
        updates.map(({ id, patch }) =>
          supabase.from('words').update({ ...patch, updated_at: nowIso }).eq('id', id).select().single(),
        ),
      );
      const failed = responses.find((response) => response.error);
      if (failed?.error) {
        // Çevrimdışıysa ilerleme cihaza kaydedilir, internet gelince sunucuya gönderilir.
        if (userId) {
          for (const { id, patch } of updates) enqueueWordPatch(userId, id, patch, nowIso);
          applyWordPatches(updates.map(({ id, patch }) => ({ id, patch: { ...patch, updated_at: nowIso } })));
          return;
        }
        await reload();
        throw failed.error;
      }

      const saved = new Map<string, Word>();
      for (const response of responses) {
        if (response.data) saved.set((response.data as Word).id, response.data as Word);
      }
      const next = wordsRef.current.map((word) => saved.get(word.id) ?? word);
      wordsRef.current = next;
      setAllWords(next);
    },
    [reload, userId, applyWordPatches],
  );

  const recordGameCompletion = useCallback(
    async (gameId: GameId, wordIds: string[]) => {
      const nowIso = new Date().toISOString();
      const updates = wordIds.flatMap((wordId) => {
        const word = wordsRef.current.find((item) => item.id === wordId);
        return word ? [{ id: wordId, patch: getGameCompletionPatch(word, gameId, nowIso) }] : [];
      });
      if (updates.length === 0) return;

      const responses = await Promise.all(
        updates.map(({ id, patch }) =>
          supabase.from('words').update({ ...patch, updated_at: nowIso }).eq('id', id).select().single(),
        ),
      );
      const failed = responses.find((response) => response.error);
      if (failed?.error) {
        // Çevrimdışıysa tamamlanan oyun cihaza kaydedilir, internet gelince sunucuya gönderilir.
        if (userId) {
          for (const { id, patch } of updates) enqueueWordPatch(userId, id, patch, nowIso);
          applyWordPatches(updates.map(({ id, patch }) => ({ id, patch: { ...patch, updated_at: nowIso } })));
          return;
        }
        await reload();
        throw failed.error;
      }

      const saved = new Map<string, Word>();
      for (const response of responses) {
        if (response.data) saved.set((response.data as Word).id, response.data as Word);
      }
      const next = wordsRef.current.map((word) => saved.get(word.id) ?? word);
      wordsRef.current = next;
      setAllWords(next);
    },
    [reload, userId, applyWordPatches],
  );

  const insertWords = useCallback(
    async (rows: WordFormValues[], onProgress: (done: number) => void) => {
      let inserted = 0;
      const allCreated: Word[] = [];
      for (let start = 0; start < rows.length; start += IMPORT_BATCH_SIZE) {
        const batch = rows.slice(start, start + IMPORT_BATCH_SIZE);
        const nowIso = new Date().toISOString();
        const { data, error } = await supabase.from('words').insert(batch.map((values) => ({ ...values, updated_at: nowIso }))).select();
        if (!error && data) {
          const created = data as Word[];
          inserted += created.length;
          allCreated.push(...created);
          const nextWords = [...wordsRef.current, ...created];
          wordsRef.current = nextWords;
          setAllWords(nextWords);
          persistLocal(categoriesRef.current, nextWords);
          onProgress(start + batch.length);
          continue;
        }
        if (!isConnectionError(error)) return { inserted, createdWords: allCreated, errorMessage: describeError(error) };
        const localCreated: Word[] = batch.map((values) => ({
          id: crypto.randomUUID(),
          ...values,
          subcategory_id: null,
          is_favorite: false,
          learning_status: 'not_studied',
          learning_status_manual: false,
          completed_game_types: [],
          game_progress: {},
          correct_count: 0,
          wrong_count: 0,
          review_count: 0,
          learned_at: null,
          last_studied_at: null,
          deleted_at: null,
          created_at: nowIso,
          updated_at: nowIso,
        }));
        for (const word of localCreated) queueMutation(createMutation('word', 'insert', word.id, word as unknown as Record<string, unknown>, nowIso));
        inserted += localCreated.length;
        allCreated.push(...localCreated);
        const nextWords = [...wordsRef.current, ...localCreated];
        wordsRef.current = nextWords;
        setAllWords(nextWords);
        persistLocal(categoriesRef.current, nextWords);
        onProgress(start + batch.length);
      }
      return { inserted, createdWords: allCreated, errorMessage: null };
    },
    [persistLocal, queueMutation],
  );

  const generateAiImages = useCallback(
    async (targetWords: Word[], onProgress: (done: number) => void) => {
      const toGenerate = targetWords.filter((word) => !word.image_url);
      if (toGenerate.length === 0) return { saved: 0, errorMessage: null };

      const AI_BATCH_SIZE = 3;
      let saved = 0;
      let failed = 0;
      let failureReason: string | null = null;

      for (let start = 0; start < toGenerate.length; start += AI_BATCH_SIZE) {
        const batch = toGenerate.slice(start, start + AI_BATCH_SIZE);
        const results = await Promise.all(
          batch.map(async (word) => {
            try {
              const { data, error: functionError } = await supabase.functions.invoke<{ url?: string; error?: string }>('generate-word-image', {
                body: { finnish: word.finnish, turkish: word.turkish },
              });
              if (functionError) {
                failed += 1;
                const code = await readSupabaseFunctionErrorCode(functionError);
                failureReason ??= `Görsel servisi hatası (kod: ${code}).`;
                return null;
              }
              if (!data?.url) {
                failed += 1;
                failureReason ??= `Görsel servisi geçerli bir görsel döndürmedi (kod: ${data?.error ?? 'empty_image_url'}).`;
                return null;
              }
              return { wordId: word.id, url: data.url };
            } catch {
              failed += 1;
              failureReason ??= 'Görsel sunucusuna bağlanılamadı.';
              return null;
            }
          }),
        );

        const successful = results.filter((r): r is { wordId: string; url: string } => r !== null);
        if (successful.length > 0) {
          const nowIso = new Date().toISOString();
          const updateResponses = await Promise.all(
            successful.map((result) =>
              supabase
                .from('words')
                .update({
                  image_url: result.url,
                  image_source: 'ai_generated',
                  image_credit: 'Cloudflare Workers AI · Llama prompt + Stable Diffusion XL',
                  updated_at: nowIso,
                })
                .eq('id', result.wordId)
                .select()
                .maybeSingle(),
            ),
          );
          const updated = new Map<string, Word>();
          for (const response of updateResponses) {
            if (response.error) {
              failed += 1;
              failureReason ??= `Görsel üretildi ancak kelimeye kaydedilemedi: ${describeError(response.error)}`;
            } else if (response.data) {
              updated.set((response.data as Word).id, response.data as Word);
            } else {
              failed += 1;
              failureReason ??= 'Görsel üretildi ancak kelime kaydı güncellenemedi.';
            }
          }
          saved += updated.size;
          if (updated.size > 0) {
            setAllWords((previous) => previous.map((word) => updated.get(word.id) ?? word));
          }
        }
        onProgress(start + batch.length);
      }
      return {
        saved,
        errorMessage: failed > 0 ? `${failed} görsel oluşturulamadı. Neden: ${failureReason ?? 'Bilinmeyen hata.'}` : null,
      };
    },
    [],
  );

  const value = useMemo<LibraryContextValue>(
    () => ({
      categories: orderedCategories,
      folders,
      categorySortMode,
      setCategorySortMode,
      words,
      isLoading,
      loadError,
      reload,
      addCategory,
      addFolder,
      renameFolder,
      deleteFolder,
      renameCategory,
      deleteCategory,
      reorderCategories,
      saveWord,
      deleteWord,
      restoreWord,
      restoreWords,
      permanentlyDeleteWord,
      permanentlyDeleteWords,
      getDeletedWords,
      updateWordStatus,
      toggleFavorite,
      recordAnswers,
      recordGameCompletion,
      insertWords,
      generateAiImages,
      moveWords,
      copyWords,
      replaceWords,
    }),
    [
      orderedCategories,
      folders,
      categorySortMode,
      setCategorySortMode,
      words,
      isLoading,
      loadError,
      reload,
      addCategory,
      addFolder,
      renameFolder,
      deleteFolder,
      renameCategory,
      deleteCategory,
      reorderCategories,
      saveWord,
      deleteWord,
      restoreWord,
      restoreWords,
      permanentlyDeleteWord,
      permanentlyDeleteWords,
      getDeletedWords,
      updateWordStatus,
      toggleFavorite,
      recordAnswers,
      recordGameCompletion,
      insertWords,
      generateAiImages,
      moveWords,
      copyWords,
      replaceWords,
    ],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): LibraryContextValue {
  const context = useContext(LibraryContext);
  if (!context) throw new Error('useLibrary must be used inside LibraryProvider');
  return context;
}

export function findDuplicateWords(words: Word[], finnish: string, excludeId: string | null): Word[] {
  const key = normalizeFinnish(finnish);
  if (!key) return [];
  return words.filter((word) => word.id !== excludeId && normalizeFinnish(word.finnish) === key);
}
