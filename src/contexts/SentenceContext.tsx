import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import {
  normalizeFinnishSentence,
  type Sentence,
  type SentenceFormValues,
  type SentenceGameId,
  type SentenceLearningStatus,
  type SentenceList,
  type SentenceProgressPatch,
  type SentenceQuizGameId,
} from '@/lib/sentences';
import { getSentenceGameCompletionPatch, getSentenceQuizPatch } from '@/lib/sentences';
import { SENTENCE_LEARNING_GAME_IDS, SENTENCE_REVIEW_INTERVAL_DAYS } from '@/lib/sentences';
import {
  enqueueOfflineMutation,
  loadOfflineMutations,
  loadSentenceSnapshot,
  replaceOfflineMutations,
  saveSentenceSnapshot,
  type OfflineMutationOperation,
  type QueuedOfflineMutation,
} from '@/lib/offlineStore';
import { orderSentenceLists } from '@/lib/sentenceSort';

function isConnectionError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  return error instanceof TypeError || (error instanceof Error && /fetch|network|offline|timeout/i.test(error.message));
}

// RLS/izin, geçersiz veri veya şema hataları kalıcıdır: çevrimdışı kuyruğa alınmaz,
// kullanıcıya bildirilir ve yerel durum sunucudan yeniden okunarak düzeltilir.
function describePermanentError(error: unknown): string {
  if (error instanceof Error && /row-level security|permission|violates|invalid input|schema|duplicate key/i.test(error.message)) {
    return 'Bu işlem sunucuda reddedildi (izin veya veri hatası). Sayfa yenileyip tekrar deneyin; sorun sürerse destek alın.';
  }
  return error instanceof Error ? error.message : 'Bilinmeyen bir hata oluştu.';
}

interface SentenceContextValue {
  sentenceLists: SentenceList[];
  sentences: Sentence[];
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
  recordSentenceAnswers: (gameId: SentenceQuizGameId, answers: { sentenceId: string; correct: boolean }[], sessionKey?: string) => Promise<void>;
  recordSentenceGameCompletion: (gameId: SentenceGameId, sentenceIds: string[], sessionKey?: string) => Promise<void>;
  copySentences: (sentenceIds: string[], targetListId: string | null) => Promise<number>;
  replaceSentences: (pairs: { sourceId: string; targetId: string }[], targetListId: string | null, action: 'copy' | 'move') => Promise<void>;
  insertSentences: (
    rows: SentenceFormValues[],
    onProgress: (done: number) => void,
  ) => Promise<{ inserted: number; errorMessage: string | null }>;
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

function queueKey(userId: string): string {
  return `${userId}:sentences`;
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

  const persistLocal = useCallback(
    (nextLists: SentenceList[], nextSentences: Sentence[]) => {
      if (!userId) return;
      saveSentenceSnapshot(userId, nextLists, nextSentences);
    },
    [userId],
  );

  const queueMutation = useCallback(
    (entity: 'sentence_list' | 'sentence', operation: OfflineMutationOperation, recordId: string, payload: Record<string, unknown>) => {
      if (!userId) return;
      enqueueOfflineMutation(queueKey(userId), {
        mutationId: crypto.randomUUID(),
        entity,
        operation,
        recordId,
        payload,
        updatedAt: new Date().toISOString(),
      });
    },
    [userId],
  );

  const fetchAll = useCallback(async <T extends { id: string }>(table: 'sentence_lists' | 'sentences'): Promise<T[]> => {
    const pageSize = 1000;
    let from = 0;
    const rows: T[] = [];
    for (;;) {
      // Cümleler için added_seq (eklenme sırası) birincil sıra; liste tablosunda sütun yok.
      const base = supabase.from(table).select('*');
      const ordered = table === 'sentences' ? base.order('added_seq', { nullsFirst: false }).order('created_at').order('id') : base.order('created_at');
      const { data, error } = await ordered.range(from, from + pageSize - 1);
      if (error) throw error;
      if (!data) break;
      rows.push(...(data as T[]));
      if (data.length < pageSize) break;
      from += pageSize;
    }
    return rows;
  }, []);

  const applyQueuedLocally = useCallback(
    (lists: SentenceList[], rows: Sentence[]): { lists: SentenceList[]; sentences: Sentence[] } => {
      if (!userId) return { lists, sentences: rows };
      const queued = loadOfflineMutations(queueKey(userId));
      if (queued.length === 0) return { lists, sentences: rows };
      const nextLists = [...lists];
      const nextRows = [...rows];
      for (const mutation of queued) {
        if (mutation.entity === 'sentence_list') {
          const index = nextLists.findIndex((l) => l.id === mutation.recordId);
          if (mutation.operation === 'insert') {
            if (index < 0) {
              nextLists.push({
                id: mutation.recordId,
                name: (mutation.payload.name as string) ?? 'Liste',
                position: (mutation.payload.position as number) ?? nextLists.length + 1,
                created_at: (mutation.payload.created_at as string) ?? new Date().toISOString(),
              });
            }
          } else if (mutation.operation === 'update') {
            if (index >= 0) nextLists[index] = { ...nextLists[index], ...(mutation.payload as Partial<SentenceList>) };
          } else if (index >= 0) nextLists.splice(index, 1);
        } else {
          const index = nextRows.findIndex((s) => s.id === mutation.recordId);
          if (mutation.operation === 'insert') {
            if (index < 0) {
              nextRows.push(mutation.payload as unknown as Sentence);
            }
          } else if (mutation.operation === 'update') {
            if (index >= 0) nextRows[index] = { ...nextRows[index], ...(mutation.payload as Partial<Sentence>) };
          } else if (index >= 0) nextRows.splice(index, 1);
        }
      }
      return { lists: nextLists, sentences: nextRows };
    },
    [userId],
  );

  // Kelime tarafındaki otomatik tekrar karşılığı: öğrenildi durumundaki ve tekrar
  // aralığı geçmiş cümleler 'review'a çekilir; oyun ilerlemesi temizlenir.
  const applyReviewSchedule = useCallback(async (rows: Sentence[]): Promise<Sentence[]> => {
    const now = Date.now();
    const due = rows.filter((sentence) => {
      if (sentence.learning_status !== 'learned' || !sentence.last_studied_at) return false;
      const intervalDays = SENTENCE_REVIEW_INTERVAL_DAYS[Math.min(sentence.review_count, SENTENCE_REVIEW_INTERVAL_DAYS.length - 1)];
      return now - Date.parse(sentence.last_studied_at) >= intervalDays * 24 * 60 * 60 * 1000;
    });
    if (due.length === 0) return rows;
    const dueById = new Map<string, Sentence>();
    await Promise.all(due.map(async (sentence) => {
      const { data, error } = await supabase
        .from('sentences')
        .update({
          learning_status: 'review',
          learning_status_manual: false,
          completed_game_types: [],
          game_progress: {},
          updated_at: new Date().toISOString(),
        })
        .eq('id', sentence.id)
        .select()
        .single();
      if (!error && data) dueById.set(sentence.id, data as Sentence);
    }));
    if (dueById.size === 0) return rows;
    return rows.map((sentence) => dueById.get(sentence.id) ?? sentence);
  }, []);

  const reloadSentences = useCallback(async () => {
    if (!userId) return;
    try {
      const [lists, rows] = await Promise.all([fetchAll<SentenceList>('sentence_lists'), fetchAll<Sentence>('sentences')]);
      const merged = applyQueuedLocally(lists, rows);
      const withReviews = await applyReviewSchedule(merged.sentences);
      setListsState(orderSentenceLists(merged.lists, 'manual'));
      setSentencesState(withReviews);
      persistLocal(merged.lists, withReviews);
      setLoadError(null);
    } catch (error) {
      const snapshot = loadSentenceSnapshot(userId);
      if (snapshot) {
        setListsState(orderSentenceLists(snapshot.lists, 'manual'));
        setSentencesState(snapshot.sentences);
        setLoadError(null);
      } else {
        setLoadError(error instanceof Error ? error.message : 'Cümleler yüklenemedi.');
      }
    }
  }, [applyQueuedLocally, applyReviewSchedule, fetchAll, persistLocal, setListsState, setSentencesState, userId]);

  const syncOfflineMutations = useCallback(async () => {
    if (!userId) return;
    const key = queueKey(userId);
    const queued = loadOfflineMutations(key);
    if (queued.length === 0) return;
    const remaining: QueuedOfflineMutation[] = [];
    let permanentError: string | null = null;
    for (const mutation of queued) {
      const table = mutation.entity === 'sentence_list' ? 'sentence_lists' : 'sentences';
      try {
        if (mutation.operation === 'insert') {
          const { error } = await supabase.from(table).insert({ ...mutation.payload, id: mutation.recordId });
          if (error) throw error;
        } else if (mutation.operation === 'update') {
          const { data, error } = await supabase.from(table).select('updated_at').eq('id', mutation.recordId).maybeSingle();
          if (error) throw error;
          const remoteUpdatedAt = (data as { updated_at?: string } | null)?.updated_at;
          if (remoteUpdatedAt && remoteUpdatedAt > mutation.updatedAt) continue;
          const { error: updateError } = await supabase
            .from(table)
            .update({ ...mutation.payload, updated_at: mutation.updatedAt })
            .eq('id', mutation.recordId);
          if (updateError) throw updateError;
        } else {
          const { error } = await supabase.from(table).delete().eq('id', mutation.recordId);
          if (error) throw error;
        }
      } catch (error) {
        if (isConnectionError(error)) {
          // Bağlantı hatası: daha sonra tekrar denenmek üzere kuyrukta kalır.
          remaining.push(mutation);
        } else {
          // Kalıcı hata (RLS/izin/şema): kayıt sessizce silinmez; kuyrukta tutulur
          // ve kullanıcı hatayı görür. Sunucu durumu yeniden okunur.
          remaining.push(mutation);
          if (!permanentError) permanentError = describePermanentError(error);
        }
      }
    }
    replaceOfflineMutations(key, remaining);
    if (remaining.length < queued.length || permanentError) await reloadSentences();
    if (permanentError) setLoadError(permanentError);
  }, [reloadSentences, userId]);

  useEffect(() => {
    if (!userId) {
      setListsState([]);
      setSentencesState([]);
      setIsLoading(false);
      return;
    }
    const snapshot = loadSentenceSnapshot(userId);
    if (snapshot) {
      setListsState(orderSentenceLists(snapshot.lists, 'manual'));
      setSentencesState(snapshot.sentences);
      setIsLoading(false);
    }
    void (async () => {
      try {
        const [lists, rows] = await Promise.all([fetchAll<SentenceList>('sentence_lists'), fetchAll<Sentence>('sentences')]);
        const merged = applyQueuedLocally(lists, rows);
        const withReviews = await applyReviewSchedule(merged.sentences);
        setListsState(orderSentenceLists(merged.lists, 'manual'));
        setSentencesState(withReviews);
        persistLocal(merged.lists, withReviews);
        setLoadError(null);
        await syncOfflineMutations();
      } catch {
        if (!snapshot) setLoadError('Çevrimdışı: cümle verileri yüklenemedi.');
      } finally {
        if (!snapshot) setIsLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const handleOnline = () => void syncOfflineMutations();
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [syncOfflineMutations, userId]);

  const addSentenceList = useCallback(
    async (name: string): Promise<SentenceList | null> => {
      const trimmed = name.trim();
      if (trimmed === '') return null;
      const record: SentenceList = {
        id: crypto.randomUUID(),
        name: trimmed,
        position: listsRef.current.reduce((max, list) => Math.max(max, list.position), 0) + 1,
        created_at: new Date().toISOString(),
      };
      const commit = (next: SentenceList[]) => {
        setListsState(next);
        persistLocal(next, sentencesRef.current);
      };
      try {
        const { error } = await supabase.from('sentence_lists').insert({ id: record.id, name: record.name, position: record.position });
        if (error) throw error;
        commit([...listsRef.current, record]);
        return record;
      } catch (error) {
        if (isConnectionError(error)) {
          queueMutation('sentence_list', 'insert', record.id, {
            name: record.name,
            position: record.position,
            created_at: record.created_at,
          });
          commit([...listsRef.current, record]);
          return record;
        }
        throw new Error(describePermanentError(error));
      }
    },
    [persistLocal, queueMutation, setListsState],
  );

  const renameSentenceList = useCallback(
    async (id: string, name: string) => {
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
        } else {
          await reloadSentences();
          throw new Error(describePermanentError(error));
        }
      }
    },
    [persistLocal, queueMutation, reloadSentences, setListsState],
  );

  const deleteSentenceList = useCallback(
    async (id: string) => {
      const nowIso = new Date().toISOString();
      const next = listsRef.current.filter((l) => l.id !== id);
      setListsState(next);
      const sentencesNext = sentencesRef.current.map((s) => (s.list_id === id ? { ...s, list_id: null, updated_at: nowIso } : s));
      setSentencesState(sentencesNext);
      persistLocal(next, sentencesNext);
      try {
        const { error } = await supabase.from('sentences').update({ list_id: null, updated_at: nowIso }).eq('list_id', id);
        if (error) throw error;
        const { error: deleteError } = await supabase.from('sentence_lists').delete().eq('id', id);
        if (deleteError) throw deleteError;
      } catch (error) {
        if (isConnectionError(error)) {
          for (const sentence of sentencesNext) {
            if (sentence.list_id === null && sentence.updated_at === nowIso) {
              queueMutation('sentence', 'update', sentence.id, { list_id: null, updated_at: nowIso });
            }
          }
          queueMutation('sentence_list', 'delete', id, {});
        } else {
          // İki adımlı işlemde kısmi durum oluşabilir: sunucunun gerçek halini
          // yeniden okuyup yerel durumu ona eşitliyoruz.
          await reloadSentences();
          throw new Error(describePermanentError(error));
        }
      }
    },
    [persistLocal, queueMutation, reloadSentences, setListsState, setSentencesState],
  );

  const reorderSentenceLists = useCallback(
    async (orderedIds: string[]) => {
      const positionById = new Map(orderedIds.map((id, index) => [id, index + 1]));
      const next = listsRef.current
        .map((l) => ({ ...l, position: positionById.get(l.id) ?? l.position }))
        .sort((a, b) => a.position - b.position);
      setListsState(next);
      persistLocal(next, sentencesRef.current);
      try {
        const { error } = await supabase
          .from('sentence_lists')
          .upsert(orderedIds.map((id, index) => ({ id, position: index + 1 })));
        if (error) throw error;
      } catch (error) {
        if (isConnectionError(error)) {
          for (const list of next) queueMutation('sentence_list', 'update', list.id, { position: list.position });
        } else {
          await reloadSentences();
          throw new Error(describePermanentError(error));
        }
      }
    },
    [persistLocal, queueMutation, reloadSentences, setListsState],
  );

  const patchSentence = useCallback(
    (id: string, patch: Partial<Sentence>): Sentence | null => {
      const current = sentencesRef.current.find((s) => s.id === id);
      if (!current) return null;
      const updated: Sentence = { ...current, ...patch, updated_at: new Date().toISOString() };
      const next = sentencesRef.current.map((s) => (s.id === id ? updated : s));
      setSentencesState(next);
      persistLocal(listsRef.current, next);
      return updated;
    },
    [persistLocal, setSentencesState],
  );

  const updateSentenceRow = useCallback(
    async (id: string, patch: Partial<Sentence>) => {
      const previous = sentencesRef.current.find((s) => s.id === id) ?? null;
      const updated = patchSentence(id, patch);
      const payload = { ...patch, updated_at: new Date().toISOString() };
      try {
        const { error } = await supabase.from('sentences').update(payload).eq('id', id);
        if (error) throw error;
      } catch (error) {
        if (isConnectionError(error)) {
          queueMutation('sentence', 'update', id, payload);
        } else {
          // Bağlantı hatası değilse iyimser yerel değişikliği geri al ve hatayı yükselt.
          if (previous) patchSentence(id, previous);
          throw error;
        }
      }
      return updated;
    },
    [patchSentence, queueMutation],
  );

  const saveSentence = useCallback(
    async (values: SentenceFormValues, sentenceId: string | null): Promise<Sentence> => {
      const nowIso = new Date().toISOString();
      if (sentenceId) {
        const updated = await updateSentenceRow(sentenceId, sentenceTablePayload(values));
        if (!updated) throw new Error('Cümle bulunamadı.');
        return updated;
      }      const record: Sentence = {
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
          queueMutation('sentence', 'insert', record.id, {
            ...sentenceTablePayload(values),
            created_at: nowIso,
            updated_at: nowIso,
          });
          const next = [...sentencesRef.current, record];
          setSentencesState(next);
          persistLocal(listsRef.current, next);
          return record;
        }
        throw error;
      }
    },
    [persistLocal, queueMutation, setSentencesState, updateSentenceRow],
  );

  const deleteSentence = useCallback((id: string) => updateSentenceRow(id, { deleted_at: new Date().toISOString() }).then(() => undefined), [updateSentenceRow]);

  const restoreSentence = useCallback((id: string) => updateSentenceRow(id, { deleted_at: null }).then(() => undefined), [updateSentenceRow]);

  const permanentlyDeleteSentences = useCallback(
    async (ids: string[]) => {
      const idSet = new Set(ids);
      const next = sentencesRef.current.filter((s) => !idSet.has(s.id));
      setSentencesState(next);
      persistLocal(listsRef.current, next);
      for (const id of ids) {
        try {
          const { error } = await supabase.from('sentences').delete().eq('id', id);
          if (error) throw error;
        } catch (error) {
          if (isConnectionError(error)) {
            queueMutation('sentence', 'delete', id, {});
          } else {
            await reloadSentences();
            throw new Error(describePermanentError(error));
          }
        }
      }
    },
    [persistLocal, queueMutation, reloadSentences, setSentencesState],
  );

  const permanentlyDeleteSentence = useCallback((id: string) => permanentlyDeleteSentences([id]), [permanentlyDeleteSentences]);

  const applyProgressPatch = useCallback(
    (id: string, patch: SentenceProgressPatch) => updateSentenceRow(id, patch).then(() => undefined),
    [updateSentenceRow],
  );

  // Kelime tarafındaki copyWords karşılığı: cümlenin tüm içerik ve öğrenme
  // alanları korunarak yeni bir kayıt oluşturulur; orijinal değişmez.
  const sentenceCopyPayload = (sentence: Sentence, targetListId: string | null, nowIso: string): Sentence => ({
    id: crypto.randomUUID(),
    finnish: sentence.finnish,
    turkish: sentence.turkish,
    list_id: targetListId,
    grammar_note: sentence.grammar_note,
    focus_expression: sentence.focus_expression,
    image_url: sentence.image_url,
    image_source: sentence.image_source,
    image_credit: sentence.image_credit,
    is_favorite: sentence.is_favorite,
    learning_status: sentence.learning_status,
    learning_status_manual: sentence.learning_status_manual,
    completed_game_types: [...sentence.completed_game_types],
    game_progress: { ...sentence.game_progress },
    correct_count: sentence.correct_count,
    wrong_count: sentence.wrong_count,
    review_count: sentence.review_count,
    learned_at: sentence.learned_at,
    last_studied_at: sentence.last_studied_at,
    deleted_at: null,
    created_at: nowIso,
    updated_at: nowIso,
  });

  const copySentences = useCallback(
    async (sentenceIds: string[], targetListId: string | null): Promise<number> => {
      const nowIso = new Date().toISOString();
      const sources = sentencesRef.current.filter((s) => sentenceIds.includes(s.id) && s.deleted_at === null);
      if (sources.length === 0) return 0;
      const payloads = sources.map((sentence) => sentenceCopyPayload(sentence, targetListId, nowIso));
      const { error } = await supabase.from('sentences').insert(
        payloads.map(({ id, ...rest }) => ({ ...rest, id })),
      );
      const created = payloads;
      const commit = () => {
        const next = [...sentencesRef.current, ...created];
        setSentencesState(next);
        persistLocal(listsRef.current, next);
      };
      if (!error) return created.length;
      if (!isConnectionError(error)) throw new Error(describePermanentError(error));
      for (const record of created) queueMutation('sentence', 'insert', record.id, { ...sentenceTablePayload({
        finnish: record.finnish,
        turkish: record.turkish,
        list_id: record.list_id,
        grammar_note: record.grammar_note,
        focus_expression: record.focus_expression,
        image_url: record.image_url,
        image_source: record.image_source,
        image_credit: record.image_credit,
      }), created_at: nowIso, updated_at: nowIso });
      commit();
      return created.length;
    },
    [persistLocal, queueMutation, setSentencesState],
  );

  // Kelime tarafındaki replaceWords karşılığı: hedefteki mükerrer cümlenin içeriği
  // kaynak cümleyle değiştirilir. action 'move' ise kaynak geri dönüşüm kutusuna gider.
  const replaceSentences = useCallback(
    async (
      pairs: { sourceId: string; targetId: string }[],
      targetListId: string | null,
      action: 'copy' | 'move',
    ) => {
      const nowIso = new Date().toISOString();
      for (const pair of pairs) {
        const source = sentencesRef.current.find((s) => s.id === pair.sourceId);
        const target = sentencesRef.current.find((s) => s.id === pair.targetId);
        if (!source || !target || source.id === target.id) continue;
        const payload = {
          finnish: source.finnish,
          turkish: source.turkish,
          list_id: targetListId,
          grammar_note: source.grammar_note,
          focus_expression: source.focus_expression,
          image_url: source.image_url,
          image_source: source.image_source,
          image_credit: source.image_credit,
          is_favorite: source.is_favorite,
          learning_status: source.learning_status,
          learning_status_manual: source.learning_status_manual,
          completed_game_types: [...source.completed_game_types],
          game_progress: { ...source.game_progress },
          correct_count: source.correct_count,
          wrong_count: source.wrong_count,
          review_count: source.review_count,
          learned_at: source.learned_at,
          last_studied_at: source.last_studied_at,
          updated_at: nowIso,
        };
        await updateSentenceRow(target.id, payload);
        if (action === 'move') await updateSentenceRow(source.id, { deleted_at: nowIso });
      }
    },
    [updateSentenceRow],
  );

  // Oturum bazında kalıcı idempotent kayıt: aynı oyun oturumu tekrar denendiğinde
  // (uygulama yeniden açılsa bile) sayaçlar ikinci kez artırmaz. Kalıcılığı veritabanı
  // sağlar: sentence_game_events tablosunda (user_id, session_key, game_id,
  // sentence_id, kind) benzersiz kısıtı + atomik RPC. Bellek içi ref yalnızca aynı
  // anda gelen çift istekleri senkron ayıklamak için kullanılır.
  const appliedSessionRecords = useRef(new Map<string, Set<string>>());
  const sessionRecordLocks = useRef(new Map<string, Promise<void>>());

  const applySessionRecord = useCallback(
    async (
      sessionKey: string | undefined,
      dedupeKey: string,
      apply: () => Promise<boolean>,
    ): Promise<void> => {
      if (!sessionKey) {
        await apply();
        return;
      }
      // Aynı (sessionKey, dedupeKey) için senkron ref kilidi: ikinci istek ilk
      // işlemin sonucunu bekler, böylece eş zamanlı çift kayıt önlenir.
      const lockKey = `${sessionKey}:${dedupeKey}`;
      const previous = sessionRecordLocks.current.get(lockKey);
      const task = (async () => {
        if (previous) {
          await previous;
          return;
        }
        try {
          const applied = await apply();
          if (applied) {
            const set = appliedSessionRecords.current.get(sessionKey) ?? new Set<string>();
            set.add(dedupeKey);
            appliedSessionRecords.current.set(sessionKey, set);
          }
        } finally {
          sessionRecordLocks.current.delete(lockKey);
        }
      })();
      sessionRecordLocks.current.set(lockKey, task);
      await task;
    },
    [],
  );

  // Oturum olayı kalıcı olarak işaretlendiğinden, kayıt sonrası satırı sunucudan
  // tazelemek gerekir; RPC sunucu tarafında güncel durumla yamayı kendisi hesaplar.
  const applySentenceGameEvent = useCallback(
    async (
      sessionKey: string | undefined,
      gameId: SentenceGameId,
      kind: 'answer' | 'completion',
      sentenceId: string,
      correct: boolean,
    ): Promise<boolean> => {
      if (!sessionKey) {
        const sentence = sentencesRef.current.find((s) => s.id === sentenceId);
        if (!sentence) return false;
        const nowIso = new Date().toISOString();
        const patch = kind === 'completion'
          ? getSentenceGameCompletionPatch(sentence, gameId, nowIso)
          : getSentenceQuizPatch(sentence, gameId as SentenceQuizGameId, correct, nowIso);
        await applyProgressPatch(sentenceId, patch);
        return true;
      }
      const { data, error } = await supabase.rpc('apply_sentence_game_event', {
        p_session_key: sessionKey,
        p_game_id: gameId,
        p_sentence_id: sentenceId,
        p_kind: kind,
        p_correct: correct,
      });
      if (error) throw new Error(describePermanentError(error));
      const applied = data === true;
      if (applied) {
        const { data: fresh } = await supabase
          .from('sentences')
          .select('correct_count, wrong_count, review_count, learning_status, learned_at, last_studied_at, completed_game_types, game_progress')
          .eq('id', sentenceId)
          .maybeSingle();
        if (fresh) {
          patchSentence(sentenceId, {
            correct_count: fresh.correct_count,
            wrong_count: fresh.wrong_count,
            review_count: fresh.review_count,
            learning_status: fresh.learning_status,
            learned_at: fresh.learned_at,
            last_studied_at: fresh.last_studied_at,
            completed_game_types: fresh.completed_game_types,
            game_progress: fresh.game_progress,
          });
        }
      }
      return applied;
    },
    [applyProgressPatch, patchSentence],
  );

  const recordSentenceAnswers = useCallback(
    async (gameId: SentenceQuizGameId, answers: { sentenceId: string; correct: boolean }[], sessionKey?: string) => {
      for (const answer of answers) {
        const sentence = sentencesRef.current.find((s) => s.id === answer.sentenceId);
        if (!sentence) continue;
        await applySessionRecord(sessionKey, `${gameId}:${answer.sentenceId}:${answer.correct}`, () =>
          applySentenceGameEvent(sessionKey, gameId, 'answer', answer.sentenceId, answer.correct),
        );
      }
    },
    [applySentenceGameEvent, applySessionRecord],
  );

  const recordSentenceGameCompletion = useCallback(
    async (gameId: SentenceGameId, sentenceIds: string[], sessionKey?: string) => {
      for (const sentenceId of sentenceIds) {
        const sentence = sentencesRef.current.find((s) => s.id === sentenceId);
        if (!sentence) continue;
        await applySessionRecord(sessionKey, `${gameId}:${sentenceId}`, () =>
          applySentenceGameEvent(sessionKey, gameId, 'completion', sentenceId, false),
        );
      }
    },
    [applySentenceGameEvent, applySessionRecord],
  );

  const updateSentenceStatus = useCallback(
    // Kelime tarafındaki updateWordStatus ile aynı kurallar: manuel Öğrenildi tüm
    // oyun ilerlemelerini tamamlar; Tekrar Edilmeli/Öğrenilmedi ilerlemeyi sıfırlar.
    (id: string, status: SentenceLearningStatus) => {
      const sentence = sentencesRef.current.find((item) => item.id === id);
      const nowIso = new Date().toISOString();
      const completeProgress = Object.fromEntries(
        SENTENCE_LEARNING_GAME_IDS.map((gameId) => [gameId, { attempted: true, mastered: true, wrong: false }]),
      );
      const completedGames = [...SENTENCE_LEARNING_GAME_IDS];
      const reviewCount = status === 'learned' && sentence?.learning_status === 'review'
        ? (sentence.review_count ?? 0) + 1
        : (sentence?.review_count ?? 0);
      const patch: Partial<Sentence> = status === 'learned'
        ? {
            learning_status: status,
            learning_status_manual: true,
            completed_game_types: completedGames,
            game_progress: completeProgress,
            review_count: reviewCount,
            learned_at: sentence?.learned_at ?? nowIso,
            last_studied_at: nowIso,
          }
        : {
            learning_status: status,
            learning_status_manual: true,
            completed_game_types: [],
            game_progress: {},
            ...(status === 'not_studied' ? { learned_at: null, last_studied_at: null } : {}),
          };
      return updateSentenceRow(id, patch).then(() => undefined);
    },
    [updateSentenceRow],
  );

  const toggleSentenceFavorite = useCallback(
    (id: string, isFavorite: boolean) => updateSentenceRow(id, { is_favorite: isFavorite }).then(() => undefined),
    [updateSentenceRow],
  );

  const insertSentences = useCallback(
    async (rows: SentenceFormValues[], onProgress: (done: number) => void) => {
      const nowIso = new Date().toISOString();
      const existing = new Set(sentencesRef.current.filter((s) => s.deleted_at === null).map((s) => normalizeFinnishSentence(s.finnish)));
      // Aynı istek içindeki tekrarlar da ayıklanır; önizleme ile kayıt aynı mükerrer kuralını kullanır.
      const toInsert = rows.filter((row) => {
        const normalized = normalizeFinnishSentence(row.finnish);
        if (existing.has(normalized)) return false;
        existing.add(normalized);
        return true;
      });
      let inserted = 0;
      let errorMessage: string | null = null;
      const batchSize = 50;
      const localAdded: Sentence[] = [];
      for (let i = 0; i < toInsert.length; i += batchSize) {
        const batch: Sentence[] = toInsert.slice(i, i + batchSize).map((values) => ({
          id: crypto.randomUUID(),
          ...sentenceTablePayload(values),
          is_favorite: false,
          learning_status: 'not_studied' as const,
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
        try {
          const { error } = await supabase.from('sentences').insert(
            batch.map(({ id, ...rest }) => ({ ...rest, id })),
          );
          if (error) throw error;
          localAdded.push(...batch);
          inserted += batch.length;
          onProgress(inserted);
        } catch (error) {
          if (isConnectionError(error)) {
            for (const record of batch) {
              queueMutation('sentence', 'insert', record.id, { ...sentenceTablePayload(record), created_at: nowIso, updated_at: nowIso });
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
    },
    [persistLocal, queueMutation, setSentencesState],
  );

  const sentences = useMemo(() => allSentences.filter((s) => s.deleted_at === null), [allSentences]);
  const deletedSentences = useMemo(() => allSentences.filter((s) => s.deleted_at !== null), [allSentences]);

  const value = useMemo<SentenceContextValue>(
    () => ({
      sentenceLists,
      sentences,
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
      copySentences,
      replaceSentences,
      insertSentences,
    }),
    [
      addSentenceList, allSentences, copySentences, deleteSentence, deleteSentenceList, deletedSentences, insertSentences,
      isLoading, loadError, permanentlyDeleteSentence, permanentlyDeleteSentences, recordSentenceAnswers,
      recordSentenceGameCompletion, reloadSentences, renameSentenceList, reorderSentenceLists, replaceSentences, restoreSentence,
      saveSentence, sentenceLists, sentences, toggleSentenceFavorite, updateSentenceStatus,
    ],
  );

  return <SentenceContext.Provider value={value}>{children}</SentenceContext.Provider>;
}

export function useSentences(): SentenceContextValue {
  const value = useContext(SentenceContext);
  if (!value) throw new Error('useSentences must be used within SentenceProvider');
  return value;
}
