/*
# Tighten grants on sentence_game_events

1. Plain-English
The events table created for idempotent sentence-game recording inherited the
database-wide default grants, which gave the `anon` role full CRUD. The app only
ever touches this table through the `apply_sentence_game_event` RPC (SECURITY
DEFINER, owner-scoped) and through RLS-protected SELECT/INSERT as the signed-in
user. This migration revokes every privilege from `anon` and from `authenticated`
it re-grants only the two operations the app performs (SELECT, INSERT), keeping
the RLS policies as the row-level gate. `service_role` keeps full access for
administrative tooling.

2. Security
- REVOKE ALL ON public.sentence_game_events FROM anon.
- REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER FROM authenticated.
- GRANT SELECT, INSERT ON public.sentence_game_events TO authenticated.
- No policy changes: RLS stays enabled with the existing owner-scoped
  SELECT/INSERT policies (auth.uid() = user_id).
*/

REVOKE ALL ON public.sentence_game_events FROM anon;

REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.sentence_game_events FROM authenticated;

GRANT SELECT, INSERT ON public.sentence_game_events TO authenticated;
