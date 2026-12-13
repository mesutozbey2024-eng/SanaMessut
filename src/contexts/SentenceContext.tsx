import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import {
  findDuplicateSentenceLists,
  normalizeFinnishSentence,
  type Sentence,
  type SentenceFormValues,
  type SentenceGameId,
  type SentenceLearningStatus,
  type SentenceList,
  type SentenceProgressPatch,
  type SentenceQuizGameId,
} from '@/lib/sentences';
import {
  enqueueOfflineMutation,
  loadOfflineMutations,
  loadSnapshot,
  replaceOfflineMutations,
  saveSnapshot,
  type OfflineMutationOperation,
  type QueuedOfflineMutation,
} from '@/lib/offlineStore';
import { isConnectionError } from '@/lib/errors';
import { sortListsByMode, type SentenceListSort } from '@/lib/sentenceSort';

interface SentenceContextValue {
  sentenceLists: SentenceList[];
  sentences: Sentence[];
  allSentences: Sentence[];
  deletedSentences: Sentence[];
  isLoading: boolean;
  loadError: string | null;
  reloadSentences: () => Promise<void>;
  addSentenceList: (name: string) => Promise<SentenceList | null>;
  renameSentenceList: (id: string, name: string) => Promise<void>;
  deleteSentenceList: (id: string) => Promise<void>;
  reorderSentenceLists: (orderedIds: string[]) => Promise<void>;
  saveSentence: (values: SentenceFormValues, sentenceId: string | null) => Promise<Sentence>;
  deleteSentence: (id: string) => Promise<void>;
  restoreSentence: (id: string) => Promise<void>;
  permanentlyDeleteSentence: (id: string) => Promise<void>;
  permanentlyDeleteSentences: (ids: string[]) => Promise<void>;
  updateSentenceStatus: (id: string, status: SentenceLearningStatus) => Promise<void>;
  toggleSentenceFavorite: (id: string, isFavorite: boolean) => Promise<void>;
  recordSentenceAnswers: (gameId: SentenceQuizGameId, answers: { sentenceId: string; correct: boolean }[]) => Promise<void>;
  recordSentenceGameCompletion: (gameId: SentenceGameId, sentenceIds: string[]) => Promise<void>;
  insertSentences: (rows: SentenceFormValues[], onProgress: (done: number) => void) => Promise<{ inserted: number; errorMessage: string | null }>;
}

const SentenceContext = createContext<SentenceContextValue | null>(null);

function sentenceTablePayload(values: SentenceFormValues) {
  return {
    finnish: values.finnish,
    turkish: values.turkish,
    list_id: values.list_id,
    grammar_note: values.grammar_note,
    focus_expression: values.focus_expression,
    image_url: values.image_url,
    image_source: values.image_source,
    image_credit: values.image_credit,
  };
}

export function SentenceProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [allSentences, setAllSentences] = useState<Sentence[]>([]);
  const [sentenceLists, setSentenceLists] = useState<SentenceList[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const sentencesRef = useRef<Sentence[]>([]);
  const listsRef = useRef<SentenceList[]>([]);

  const setSentencesState = useCallback((next: Sentence[]) => {
    sentencesRef.current = next;
    setAllSentences(next);
  }, []);

  const setListsState = useCallback((next: SentenceList[]) => {
    listsRef.current = next;
    setSentenceLists(next);
  }, []);

  const persistLocal = useCallback((nextLists: SentenceList[], nextSentences: Sentence[]) => {
    if (!userId) return;
    saveSnapshot(`${userId}.sentences`, nextLists, nextSentences);
  }, [userId]);

  const queueMutation = useCallback((entity: 'sentence_list' | 'sentence', operation: OfflineMutationOperation, recordId: string, payload: Record<string, unknown>) => {
    if (!userId) return;
    enqueueOfflineMutation(userId, {
      mutationId: `${crypto.randomUUID()}`,
      entity,
      operation,
      recordId,
      payload,
      updatedAt: new Date().toISOString(),
    });
  }, [userId]);

  const fetchAll = useCallback(async <T extends { id: string; created_at: string }>(table: 'sentence_lists' | 'sentences'): Promise<T[]> => {
    const pageSize = 1000;
    let from = 0;
    const rows: T[] = [];
    for (;;) {
      const { data, error } = await supabase.from(table).select('*').order('created_at').order('id').range(from, from + pageSize - 1);
      if (error) throw error;
      if (!data) break;
      rows.push(...(data as T[]));
      if (data.length < pageSize) break;
      from += pageSize;
    }
    return rows;
  }, []);

  const reloadSentences = useCallback(async () => {
    if (!userId) return;
    try {
      const [lists, rows] = await Promise.all([
        fetchAll<SentenceList>('sentence_lists'),
        fetchAll<Sentence>('sentences'),
      ]);
      const queued = loadOfflineMutations(`${userId}.sentences`);
      const listRows = [...lists];
      const sentenceRows = [...rows];
      for (const mutation of queued) {
        if (mutation.entity === 'sentence_list') {
          if (mutation.operation === 'insert') {
            if (!listRows.some((l) => l.id === mutation.recordId)) listRows.push(mutation.payload as unknown as SentenceList);
          } else if (mutation.operation === 'update') {
            const index = listRows.findIndex((l) => l.id === mutation.recordId);
            if (index >= 0) listRows[index] = { ...listRows[index], ...(mutation.payload as Partial<SentenceList>) };
          } else {
            const index = listRows.findIndex((l) => l.id === mutation.recordId);
            if (index >= 0) listRows.splice(index, 1);
          }
        } else {
          if (mutation.operation === 'insert') {
            if (!sentenceRows.some((s) => s.id === mutation.recordId)) sentenceRows.push(mutation.payload as unknown as Sentence);
          } else if (mutation.operation === 'update') {
            const index = sentenceRows.findIndex((s) => s.id === mutation.recordId);
            if (index >= 0) sentenceRows[index] = { ...sentenceRows[index], ...(mutation.payload as Partial<Sentence>) };
          } else {
            const index = sentenceRows.findIndex((s) => s.id === mutation.recordId);
            if (index >= 0) sentenceRows.splice(index, 1);
          }
        }
      }
      setListsState(sortListsByMode(listRows, 'default'));
      setSentencesState(sentenceRows);
      persistLocal(listRows, sentenceRows);
      setLoadError(null);
    } catch (error) {
      const snapshot = loadSnapshot(`${userId}.sentences`);
      if (snapshot) {
        setListsState(sortListsByMode(snapshot.lists, 'default'));
        setSentencesState(snapshot.sentences);
        setLoadError(null);
      } else {
        setLoadError(error instanceof Error ? error.message : 'Veriler yüklenemedi.');
      }
    }
  }, [fetchAll, persistLocal, setListsState, setSentencesState, userId]);

  // İlk yükleme + çevrimiçi senkron
  useEffect(() => {
    if (!userId) {
      setListsState([]);
      setSentencesState([]);
      setIsLoading(false);
      return;
    }
    const snapshot = loadSnapshot(`${userId}.sentences`);
    if (snapshot) {
      setListsState(sortListsByMode(snapshot.lists, 'default'));
      setSentencesState(snapshot.sentences);
      setIsLoading(false);
    }
    void (async () => {
      try {
        const [lists, rows] = await Promise.all([
          fetchAll<SentenceList>('sentence_lists'),
          fetchAll<Sentence>('sentences'),
        ]);
        setListsState(sortListsByMode(lists, 'default'));
        setSentencesState(rows);
        persistLocal(lists, rows);
        setLoadError(null);
        await syncOfflineMutations();
      } catch {
        if (!snapshot) setLoadError('Çevrimdışı: cümle verileri cihazdan yüklenemiyor.');
      } finally {
        if (!snapshot) setIsLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const syncOfflineMutations = useCallback(async () => {
    if (!userId) return;
    const key = `${userId}.sentences`;
    const queued = loadOfflineMutations(key);
    if (queued.length === 0) return;
    const remaining: QueuedOfflineMutation[] = [];
    for (const mutation of queued) {
      const table = mutation.entity === 'sentence_list' ? 'sentence_lists' : 'sentences';
      try {
        if (mutation.operation === 'insert') {
          const { error } = await supabase.from(table).insert({ ...mutation.payload, id: mutation.recordId });
          if (error) throw error;
        } else if (mutation.operation === 'update') {
          const { data, error } = await supabase.from(table).select('updated_at').eq('id', mutation.recordId).maybeSingle();
          if (error) throw error;
          const remoteUpdatedAt = data?.updated_at as string | undefined;
          if (remoteUpdatedAt && remoteUpdatedAt > mutation.updatedAt) continue;
          const { error: updateError } = await supabase.from(table).update({ ...mutation.payload, updated_at: mutation.updatedAt }).eq('id', mutation.recordId);
          if (updateError) throw updateError;
        } else {
          const { error } = await supabase.from(table).delete().eq('id', mutation.recordId);
          if (error) throw error;
        }
      } catch {
        remaining.push(mutation);
      }
    }
    replaceOfflineMutations(key, remaining);
    if (remaining.length < queued.length) await reloadSentences();
  }, [reloadSentences, userId]);

  useEffect(() => {
    if (!userId) return;
    const handleOnline = () => void syncOfflineMutations();
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [syncOfflineMutations, userId]);

  const nextListPosition = useCallback((lists: SentenceList[]): number => {
    return lists.reduce((max, list) => Math.max(max, list.position), 0) + 1;
  }, []);

  const addSentenceList = useCallback(async (name: string): Promise<SentenceList | null> => {
    const trimmed = name.trim();
    if (trimmed === '') return null;
    const record: SentenceList = {
      id: crypto.randomUUID(),
      name: trimmed,
      position: nextListPosition(listsRef.current),
      created_at: new Date().toISOString(),
    };
    try {
      const { error } = await supabase.from('sentence_lists').insert({ id: record.id, name: record.name, position: record.position });
      if (error) throw error;
      const next = [...listsRef.current, record];
      setListsState(next);
      persistLocal(next, sentencesRef.current);
      return record;
    } catch (error) {
      if (isConnectionError(error)) {
        queueMutation('sentence_list', 'insert', record.id, { name: record.name, position: record.position, created_at: record.created_at });
        const next = [...listsRef.current, record];
        setListsState(next);
        persistLocal(next, sentencesRef.current);
        return record;
      }
      return null;
    }
  }, [nextListPosition, persistLocal, queueMutation, setListsState]);

  const renameSentenceList = useCallback(async (id: string, name: string) => {
    const trimmed = name.trim();
    if (trimmed === '') return;
    const current = listsRef.current.find((l) => l.id === id);
    if (!current || current.name === trimmed) return;
    const next = listsRef.current.map((l) => (l.id === id ? { ...l, name: trimmed } : l));
    setListsState(next);
    persistLocal(next, sentencesRef.current);
    try {
      const { error } = await supabase.from('sentence_lists').update({ name: trimmed }).eq('id', id);
      if (error) throw error;
    } catch (error) {
      if (isConnectionError(error)) {
        queueMutation('sentence_list', 'update', id, { name: trimmed });
      }
    }
  }, [persistLocal, queueMutation, setListsState]);

  const deleteSentenceList = useCallback(async (id: string) => {
    const next = listsRef.current.filter((l) => l.id !== id);
    setListsState(next);
    // Cümleler listesiz kalır; silinmez.
    const sentencesNext = sentencesRef.current.map((s) => (s.list_id === id ? { ...s, list_id: null } : s));
    setSentencesState(sentencesNext);
    persistLocal(next, sentencesNext);
    try {
      const { error } = await supabase.from('sentence_lists').delete().eq('id', id);
      if (error) throw error;
      await supabase.from('sentences').update({ list_id: null }).eq('list_id', id);
    } catch (error) {
      if (isConnectionError(error)) {
        queueMutation('sentence_list', 'delete', id, {});
      }
    }
  }, [persistLocal, queueMutation, setSentencesState, setListsState]);

  const reorderSentenceLists = useCallback(async (orderedIds: string[]) => {
    const positionById = new Map(orderedIds.map((id, index) => [id, index + 1]));
    const next = listsRef.current
      .map((l) => ({ ...l, position: positionById.get(l.id) ?? l.position }))
      .sort((a, b) => a.position - b.position);
    setListsState(next);
    persistLocal(next, sentencesRef.current);
    try {
      const { error } = await supabase.from('sentence_lists').upsert(
        orderedIds.map((id, index) => ({ id, position: index + 1 })),
      );
      if (error) throw error;
    } catch (error) {
      if (isConnectionError(error)) {
        for (const list of next) queueMutation('sentence_list', 'update', list.id, { position: list.position });
      }
    }
  }, [persistLocal, queueMutation, setListsState]);

  const patchSentence = useCallback((id: string, patch: Partial<Sentence>) => {
    const current = sentencesRef.current.find((s) => s.id === id);
    if (!current) return null;
    const updated: Sentence = { ...current, ...patch, updated_at: new Date().toISOString() };
    const next = sentencesRef.current.map((s) => (s.id === id ? updated : s));
    setSentencesState(next);
    persistLocal(listsRef.current, next);
    return updated;
  }, [persistLocal, setSentencesState]);

  const saveSentence = useCallback(async (values: SentenceFormValues, sentenceId: string | null): Promise<Sentence> => {
    const nowIso = new Date().toISOString();
    if (sentenceId) {
      const existing = sentencesRef.current.find((s) => s.id === sentenceId);
      if (!existing) throw new Error('Cümle bulunamadı.');
      const updated = patchSentence(sentenceId, sentenceTablePayload(values));
      try {
        const { error } = await supabase.from('sentences').update({ ...sentenceTablePayload(values), updated_at: nowIso }).eq('id', sentenceId);
        if (error) throw error;
        return updated!;
      } catch (error) {
        if (isConnectionError(error)) {
          queueMutation('sentence', 'update', sentenceId, { ...sentenceTablePayload(values), updated_at: nowIso });
          return updated!;
        }
        throw error;
      }
    }
    const record: Sentence = {
      id: crypto.randomUUID(),
      ...sentenceTablePayload(values),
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
    };
    try {
      const { error } = await supabase.from('sentences').insert({ ...sentenceTablePayload(values), id: record.id });
      if (error) throw error;
      const next = [...sentencesRef.current, record];
      setSentencesState(next);
      persistLocal(listsRef.current, next);
      return record;
    } catch (error) {
      if (isConnectionError(error)) {
        queueMutation('sentence', 'insert', record.id, { ...sentenceTablePayload(values), created_at: nowIso });
        const next = [...sentencesRef.current, record];
        setSentencesState(next);
        persistLocal(listsRef.current, next);
        return record;
      }
      throw error;
    }
  }, [patchSentence, persistLocal, queueMutation, setSentencesState]);

  const deleteSentence = useCallback(async (id: string) => {
    const nowIso = new Date().toISOString();
    patchSentence(id, { deleted_at: nowIso });
    try {
      const { error } = await supabase.from('sentences').update({ deleted_at: nowIso, updated_at: nowIso }).eq('id', id);
      if (error) throw error;
    } catch (error) {
      if (isConnectionError(error)) {
        queueMutation('sentence', 'update', id, { deleted_at: nowIso, updated_at: nowIso });
      }
    }
  }, [patchSentence, queueMutation]);

  const restoreSentence = useCallback(async (id: string) => {
    patchSentence(id, { deleted_at: null });
    const nowIso = new Date().toISOString();
    try {
      const { error } = await supabase.from('sentences').update({ deleted_at: null, updated_at: nowIso }).eq('id', id);
      if (error) throw error;
    } catch (error) {
      if (isConnectionError(error)) {
        queueMutation('sentence', 'update', id, { deleted_at: null, updated_at: nowIso });
      }
    }
  }, [patchSentence, queueMutation]);

  const permanentlyDeleteSentence = useCallback(async (id: string) => {
    const next = sentencesRef.current.filter((s) => s.id !== id);
    setSentencesState(next);
    persistLocal(listsRef.current, next);
    try {
      const { error } = await supabase.from('sentences').delete().eq('id', id);
      if (error) throw error;
    } catch (error) {
      if (isConnectionError(error)) {
        queueMutation('sentence', 'delete', id, {});
      }
    }
  }, [persistLocal, queueMutation, setSentencesState]);

  const permanentlyDeleteSentences = useCallback(async (ids: string[]) => {
    const idSet = new Set(ids);
    const next = sentencesRef.current.filter((s) => !idSet.has(s.id));
    setSentencesState(next);
    persistLocal(listsRef.current, next);
    for (const id of ids) {
      try {
        const { error } = await supabase.from('sentences').delete().eq('id', id);
        if (error) throw error;
      } catch (error) {
        if (isConnectionError(error)) queueMutation('sentence', 'delete', id, {});
      }
    }
  }, [persistLocal, queueMutation, setSentencesState]);

  const applyProgressPatch = useCallback(async (id: string, patch: SentenceProgressPatch) => {
    const updated = patchSentence(id, patch);
    try {
      const { error } = await supabase.from('sentences').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id);
      if (error) throw error;
    } catch (error) {
      if (!isConnectionError(error) || !updated) return;
      // Çevrimdışıysa ilerleme kuyruğa alınır (mutation olarak).
      queueMutation('sentence', 'update', id, { ...patch, updated_at: new Date().toISOString() });
    }
  }, [patchSentence, queueMutation]);

  const recordSentenceAnswers = useCallback(async (gameId: SentenceQuizGameId, answers: { sentenceId: string; correct: boolean }[]) => {
    const nowIso = new Date().toISOString();
    for (const answer of answers) {
      const sentence = sentencesRef.current.find((s) => s.id === answer.sentenceId);
      if (!sentence) continue;
      const { getSentenceQuizPatch } = await import('@/lib/sentences');
      const patch = getSentenceQuizPatch(sentence, gameId, answer.correct, nowIso);
      await applyProgressPatch(answer.sentenceId, patch);
    }
  }, [applyProgressPatch]);

  const recordSentenceGameCompletion = useCallback(async (gameId: SentenceGameId, sentenceIds: string[]) => {
    const nowIso = new Date().toISOString();
    const { getSentenceGameCompletionPatch } = await import('@/lib/sentences');
    for (const sentenceId of sentenceIds) {
      const sentence = sentencesRef.current.find((s) => s.id === sentenceId);
      if (!sentence) continue;
      const patch = getSentenceGameCompletionPatch(sentence, gameId, nowIso);
      await applyProgressPatch(sentenceId, patch);
    }
  }, [applyProgressPatch]);

  const updateSentenceStatus = useCallback(async (id: string, status: SentenceLearningStatus) => {
    patchSentence(id, { learning_status: status, learning_status_manual: true });
    try {
      const { error } = await supabase.from('sentences').update({ learning_status: status, learning_status_manual: true, updated_at: new Date().toISOString() }).eq('id', id);
      if (error) throw error;
    } catch (error) {
      if (isConnectionError(error)) {
        queueMutation('sentence', 'update', id, { learning_status: status, learning_status_manual: true, updated_at: new Date().toISOString() });
      }
    }
  }, [patchSentence, queueMutation]);

  const toggleSentenceFavorite = useCallback(async (id: string, isFavorite: boolean) => {
    patchSentence(id, { is_favorite: isFavorite });
    try {
      const { error } = await supabase.from('sentences').update({ is_favorite: isFavorite, updated_at: new Date().toISOString() }).eq('id', id);
      if (error) throw error;
    } catch (error) {
      if (isConnectionError(error)) {
        queueMutation('sentence', 'update', id, { is_favorite: isFavorite, updated_at: new Date().toISOString() });
      }
    }
  }, [patchSentence, queueMutation]);

  const insertSentences = useCallback(async (rows: SentenceFormValues[], onProgress: (done: number) => void) => {
    const nowIso = new Date().toISOString();
    const existing = new Set(sentencesRef.current.filter((s) => s.deleted_at === null).map((s) => normalizeFinnishSentence(s.finnish)));
    const toInsert = rows.filter((row) => !existing.has(normalizeFinnishSentence(row.finnish)));
    let inserted = 0;
    let errorMessage: string | null = null;
    const batchSize = 50;
    const localAdded: Sentence[] = [];
    for (let i = 0; i < toInsert.length; i += batchSize) {
      const batch = toInsert.slice(i, i + batchSize).map((values) => ({
        id: crypto.randomUUID(),
        ...sentenceTablePayload(values),
        is_favorite: false,
        learning_status: 'not_studied' as const,
        learning_status_manual: false,
        completed_game_types: [] as string[],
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
      try {
        const payload = batch.map(({ id, created_at, updated_at, ...rest }) => ({ ...rest, id }));
        const { error } = await supabase.from('sentences').insert(payload);
        if (error) throw error;
        localAdded.push(...batch);
        inserted += batch.length;
        onProgress(inserted);
      } catch (error) {
        if (isConnectionError(error)) {
          for (const record of batch) {
            queueMutation('sentence', 'insert', record.id, {
              finnish: record.finnish, turkish: record.turkish, list_id: record.list_id,
              grammar_note: record.grammar_note, focus_expression: record.focus_expression,
              image_url: record.image_url, image_source: record.image_source, image_credit: record.image_credit,
              created_at: record.created_at,
            });
          }
          localAdded.push(...batch);
          inserted += batch.length;
          onProgress(inserted);
        } else {
          errorMessage = error instanceof Error ? error.message : 'Bilinmeyen hata';
          break;
        }
      }
    }
    if (localAdded.length > 0) {
      const next = [...sentencesRef.current, ...localAdded];
      setSentencesState(next);
      persistLocal(listsRef.current, next);
    }
    return { inserted, errorMessage };
  }, [persistLocal, queueMutation, setSentencesState]);

  const sentences = useMemo(() => allSentences.filter((s) => s.deleted_at === null), [allSentences]);
  const deletedSentences = useMemo(() => allSentences.filter((s) => s.deleted_at !== null), [allSentences]);

  const value = useMemo<SentenceContextValue>(() => ({
    sentenceLists,
    sentences,
    allSentences,
    deletedSentences,
    isLoading,
    loadError,
    reloadSentences,
    addSentenceList,
    renameSentenceList,
    deleteSentenceList,
    reorderSentenceLists,
    saveSentence,
    deleteSentence,
    restoreSentence,
    permanentlyDeleteSentence,
    permanentlyDeleteSentences,
    updateSentenceStatus,
    toggleSentenceFavorite,
    recordSentenceAnswers,
    recordSentenceGameCompletion,
    insertSentences,
  }), [
    addSentenceList, allSentences, deleteSentence, deleteSentenceList, deletedSentences, insertSentences,
    isLoading, loadError, permanentlyDeleteSentence, permanentlyDeleteSentences, recordSentenceAnswers,
    recordSentenceGameCompletion, reloadSentences, renameSentenceList, reorderSentenceLists, restoreSentence,
    saveSentence, sentenceLists, sentences, toggleSentenceFavorite, updateSentenceStatus,
  ]);

  return <SentenceContext.Provider value={value}>{children}</SentenceContext.Provider>;
}

export function useSentences(): SentenceContextValue {
  const value = useContext(SentenceContext);
  if (!value) throw new Error('useSentences must be used within SentenceProvider');
  return value;
}
