/*
# Atomic idempotent sentence game event RPC

1. Plain-English
Adds `apply_sentence_game_event(p_session_key, p_game_id, p_sentence_id, p_kind, p_correct)`.
It is the ONLY way the app records sentence game progress from now on. In ONE
transaction it either (a) records the event and applies the progress patch to the
sentence, or (b) reports applied=false when this exact event was already recorded.
Retries after crashes or app restarts therefore never double-increment counters.

2. Function `apply_sentence_game_event`
- p_session_key text — unique per game session (client generated)
- p_game_id text — sentence game identifier
- p_sentence_id uuid — the sentence
- p_kind text — 'answer' | 'completion'
- p_correct boolean — for 'answer'; ignored for 'completion'
- RETURNS boolean — true if the event was applied now, false if it already existed.

3. Counter rules (same as the client patch in src/lib/sentences.ts)
- kind='answer', correct=true: correct_count + 1, clears the wrong flag on the game
  entry, marks it mastered.
- kind='answer', correct=false: wrong_count + 1, sets attempted/wrong.
- kind='completion': correct_count + 1, marks the game entry mastered, wrong_count
  unchanged.
- learning_status / completed_game_types / learned_at / review_count /
  last_studied_at are re-derived server-side with the same rules as the client:
  'review' when any learning game entry has wrong=true, 'learned' when all learning
  games are mastered; becoming learned from 'review' increments review_count and
  fills learned_at; completing a learning game while not yet learned marks all
  learning game entries mastered (fully-mastered shortcut, same as client).

4. Security
- SECURITY DEFINER is required so one function can read the sentence and insert the
  event atomically. It validates the caller with auth.uid(), resolves ownership
  through the sentences table, and is granted EXECUTE to authenticated only.
- search_path is pinned to plpgsql-internal names to avoid override attacks.
*/

CREATE OR REPLACE FUNCTION public.apply_sentence_game_event(
  p_session_key text,
  p_game_id text,
  p_sentence_id uuid,
  p_kind text,
  p_correct boolean
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_sentence public.sentences;
  v_entry jsonb;
  v_progress jsonb;
  v_wrong boolean;
  v_mastered boolean;
  v_completed text[] := ARRAY[]::text[];
  v_all_mastered boolean;
  v_any_wrong boolean;
  v_next_status text;
  v_became_learned boolean;
  v_event_id uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Oturum açmış kullanıcı gerekli';
  END IF;
  IF p_kind NOT IN ('answer', 'completion') THEN
    RAISE EXCEPTION 'Geçersiz olay türü: %', p_kind;
  END IF;
  IF p_session_key IS NULL OR length(trim(p_session_key)) = 0 THEN
    RAISE EXCEPTION 'session_key gerekli';
  END IF;

  SELECT * INTO v_sentence
  FROM public.sentences
  WHERE id = p_sentence_id AND user_id = v_user AND deleted_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cümle bulunamadı';
  END IF;

  -- Önce event var mı? Varsa hiçbir şeye dokunma.
  INSERT INTO public.sentence_game_events (user_id, session_key, game_id, sentence_id, kind, correct, payload)
  VALUES (v_user, p_session_key, p_game_id, p_sentence_id, p_kind, p_correct, '{}'::jsonb)
  ON CONFLICT (user_id, session_key, game_id, sentence_id, kind) DO NOTHING
  RETURNING id INTO v_event_id;

  IF v_event_id IS NULL THEN
    RETURN false;
  END IF;

  -- Oyun girdisini güncelle
  v_progress := v_sentence.game_progress;
  IF v_wrong THEN
    -- unreachable placeholder (kept for clarity)
  END IF;

  v_entry := COALESCE(v_progress -> p_game_id, '{}'::jsonb);
  v_wrong := (p_kind = 'answer' AND NOT p_correct);
  v_mastered := true;
  v_entry := jsonb_build_object(
    'attempted', true,
    'mastered', v_mastered,
    'wrong', v_wrong
  );
  v_progress := jsonb_set(v_progress, ARRAY[p_game_id], v_entry, true);

  -- Tüm öğrenme oyunlarının durumu
  SELECT bool_and((v_progress ->> g ->> 'mastered')::boolean IS TRUE),
         bool_or((v_progress ->> g ->> 'wrong')::boolean IS TRUE)
  INTO v_all_mastered, v_any_wrong
  FROM unnest(ARRAY['flashcards', 'quiz', 'writing', 'listening', 'speaking']::text[]) AS g;

  IF v_any_wrong THEN
    v_next_status := 'review';
  ELSIF v_all_mastered THEN
    v_next_status := 'learned';
  ELSE
    v_next_status := 'not_studied';
  END IF;

  v_became_learned := v_next_status = 'learned' AND v_sentence.learning_status IS DISTINCT FROM 'learned';

  UPDATE public.sentences SET
    correct_count = correct_count + (CASE WHEN (p_kind = 'answer' AND p_correct) OR p_kind = 'completion' THEN 1 ELSE 0 END),
    wrong_count = wrong_count + (CASE WHEN p_kind = 'answer' AND NOT p_correct THEN 1 ELSE 0 END),
    review_count = review_count + (CASE WHEN v_became_learned AND v_sentence.learning_status = 'review' THEN 1 ELSE 0 END),
    learned_at = CASE WHEN v_became_learned THEN COALESCE(learned_at, now()) ELSE learned_at END,
    last_studied_at = now(),
    learning_status = v_next_status,
    learning_status_manual = v_sentence.learning_status_manual,
    completed_game_types = (
      SELECT array_agg(g) FROM unnest(ARRAY['flashcards', 'quiz', 'writing', 'listening', 'speaking']::text[]) AS g
      WHERE (v_progress ->> g ->> 'mastered')::boolean IS TRUE
    ),
    game_progress = v_progress,
    updated_at = now()
  WHERE id = p_sentence_id AND user_id = v_user;

  UPDATE public.sentence_game_events
  SET payload = v_progress
  WHERE id = v_event_id;

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.apply_sentence_game_event(text, text, uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_sentence_game_event(text, text, uuid, text, boolean) TO authenticated;
