/*
# Correct sentence game event RPC (mirror client rules exactly)

1. Plain-English
Replaces apply_sentence_game_event with a version whose status/counter rules match
the client logic in src/lib/sentences.ts exactly:
- Game ids are the 11 real sentence game ids (sentence-flashcards,
  sentence-choose-fi, sentence-choose-tr, sentence-matching,
  sentence-listen-choose-tr, sentence-fill-blank, sentence-order-words,
  sentence-listen-order-words, sentence-type-fi, sentence-listen-fi-tr,
  sentence-listen-tr-fi).
- Status transitions follow nextSentenceStatus: 'learned' is sticky; all 11 games
  mastered -> 'learned'; a 'review' sentence with >= 2 mastered games -> 'learned';
  otherwise the current status is kept.
- On first becoming learned, all game entries are marked mastered
  (fully-mastered shortcut), learned_at is filled if empty, and review_count
  increments only when the previous status was 'review'.
- Counters: answer correct -> correct_count + 1 (entry wrong=false, mastered=true);
  answer wrong -> wrong_count + 1 (entry mastered=false, wrong=true);
  completion -> correct_count + 1 (entry mastered=true, wrong=false).

2. Security
- Still SECURITY DEFINER with pinned search_path, auth.uid() check, ownership
  scoped to the sentences row. EXECUTE stays with authenticated only.
- Idempotency: the second call with the same (user, session, game, sentence, kind)
  returns false and changes nothing.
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
  v_progress jsonb;
  v_game_ids text[] := ARRAY[
    'sentence-flashcards', 'sentence-choose-fi', 'sentence-choose-tr',
    'sentence-matching', 'sentence-listen-choose-tr', 'sentence-fill-blank',
    'sentence-order-words', 'sentence-listen-order-words', 'sentence-type-fi',
    'sentence-listen-fi-tr', 'sentence-listen-tr-fi'
  ];
  v_entry_wrong boolean;
  v_entry_mastered boolean;
  v_mastered_count integer;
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

  -- Aynı olay zaten kayıtlıysa hiçbir şeye dokunma (idempotent).
  INSERT INTO public.sentence_game_events (user_id, session_key, game_id, sentence_id, kind, correct, payload)
  VALUES (v_user, p_session_key, p_game_id, p_sentence_id, p_kind,
          CASE WHEN p_kind = 'answer' THEN p_correct ELSE false END, '{}'::jsonb)
  ON CONFLICT (user_id, session_key, game_id, sentence_id, kind) DO NOTHING
  RETURNING id INTO v_event_id;

  IF v_event_id IS NULL THEN
    RETURN false;
  END IF;

  v_progress := COALESCE(v_sentence.game_progress, '{}'::jsonb);
  IF p_kind = 'answer' AND NOT p_correct THEN
    v_entry_wrong := true;
    v_entry_mastered := false;
  ELSE
    v_entry_wrong := false;
    v_entry_mastered := true;
  END IF;
  v_progress := jsonb_set(v_progress, ARRAY[p_game_id],
    jsonb_build_object('attempted', true, 'mastered', v_entry_mastered, 'wrong', v_entry_wrong), true);

  SELECT count(*) INTO v_mastered_count
  FROM unnest(v_game_ids) AS g
  WHERE (v_progress ->> g ->> 'mastered')::boolean IS TRUE;

  -- nextSentenceStatus ile birebir: learned yapışkandır; eşiği geçen öğrenilir.
  IF v_sentence.learning_status = 'learned' THEN
    v_next_status := 'learned';
  ELSIF v_mastered_count >= array_length(v_game_ids, 1) THEN
    v_next_status := 'learned';
  ELSIF v_sentence.learning_status = 'review' AND v_mastered_count >= 2 THEN
    v_next_status := 'learned';
  ELSE
    v_next_status := v_sentence.learning_status;
  END IF;

  v_became_learned := v_next_status = 'learned' AND v_sentence.learning_status IS DISTINCT FROM 'learned';

  IF v_became_learned AND v_mastered_count < array_length(v_game_ids, 1) THEN
    -- Tam öğrenilme kısayolu: tüm oyun girdileri tamamlanmış işaretlenir.
    SELECT jsonb_object_agg(keys.g, jsonb_build_object('attempted', true, 'mastered', true, 'wrong', false))
      INTO v_progress
    FROM (
      SELECT g FROM unnest(v_game_ids) AS g
      UNION
      SELECT key FROM jsonb_each(v_progress)
    ) AS keys(g);
    v_mastered_count := array_length(v_game_ids, 1);
  END IF;

  UPDATE public.sentences SET
    correct_count = correct_count + (CASE WHEN v_entry_mastered AND (p_kind = 'completion' OR p_correct) THEN 1 ELSE 0 END),
    wrong_count = wrong_count + (CASE WHEN p_kind = 'answer' AND NOT p_correct THEN 1 ELSE 0 END),
    review_count = review_count + (CASE WHEN v_became_learned AND v_sentence.learning_status = 'review' THEN 1 ELSE 0 END),
    learned_at = CASE WHEN v_became_learned THEN COALESCE(learned_at, now()) ELSE learned_at END,
    last_studied_at = now(),
    learning_status = v_next_status,
    learning_status_manual = v_sentence.learning_status_manual,
    completed_game_types = (
      SELECT array_agg(DISTINCT g ORDER BY g) FROM unnest(v_game_ids) AS g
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
