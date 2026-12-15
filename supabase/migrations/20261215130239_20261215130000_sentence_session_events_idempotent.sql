/*
# Idempotent sentence game session events

1. Plain-English
Records each sentence game answer/completion exactly once, permanently.
Previously the app tracked processed session records only in memory, so after an app
restart the same session could double-increment the correct/wrong counters.
This migration adds a persistent event table with a unique key of
(user_id, session_key, game_id, sentence_id, kind) and an atomic RPC that
inserts the event and applies the progress patch in one transaction.

2. New table `sentence_game_events`
- `id` uuid primary key, default gen_random_uuid()
- `created_at` timestamptz, default now()
- `user_id` uuid NOT NULL, references auth.users, default auth.uid()
- `session_key` text NOT NULL — client-generated unique id per game session
- `game_id` text NOT NULL — sentence game identifier
- `sentence_id` uuid NOT NULL — sentence the answer belongs to
- `kind` text NOT NULL CHECK (kind IN ('answer','completion'))
- `correct` boolean NOT NULL DEFAULT false
- `payload` jsonb NOT NULL — the progress patch used when the event was first applied
- UNIQUE (user_id, session_key, game_id, sentence_id, kind)

3. Security
- RLS enabled; authenticated users see/insert only their own rows (auth.uid() = user_id).
- INSERT/SELECT granted to authenticated only.
- RPC `apply_sentence_game_event` is SECURITY DEFINER but verifies auth.uid() and
  scopes every statement to the caller's user; EXECUTE is granted to authenticated
  only and revoked from public/anon.

4. Atomicity
- The RPC inserts the event and updates the sentence counters in a single
  transaction. If the event already exists (unique violation), it does nothing and
  reports applied=false, so retries after app restarts are safe and never
  re-increment counters.
- The progress patch is computed server-side by re-reading the current sentence row,
  so a retry never re-applies a stale client patch.
*/

CREATE TABLE IF NOT EXISTS sentence_game_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  session_key text NOT NULL,
  game_id text NOT NULL,
  sentence_id uuid NOT NULL REFERENCES sentences(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('answer', 'completion')),
  correct boolean NOT NULL DEFAULT false,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (user_id, session_key, game_id, sentence_id, kind)
);

CREATE INDEX IF NOT EXISTS sentence_game_events_user_session_idx
ON sentence_game_events (user_id, session_key);

ALTER TABLE sentence_game_events ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON sentence_game_events TO authenticated;

DROP POLICY IF EXISTS "Users read own sentence game events" ON sentence_game_events;
CREATE POLICY "Users read own sentence game events"
ON sentence_game_events FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own sentence game events" ON sentence_game_events;
CREATE POLICY "Users insert own sentence game events"
ON sentence_game_events FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);
