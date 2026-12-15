# Project memory

## Product intent & audience

- **SanaMessut** by Zehradgnozby Ux — vocabulary/word-learning app (earlier name "Sanasto9" is outdated), Vite + React via Bolt/StackBlitz.
- Features: game list, playable sessions, settings, listening settings, signup, word lists ("Tüm Kelimeler", "Favoriler", "Kelime Listeleri"), onboarding/repair flow, batch word adding, word image assignment (AI + batch + device upload + Google AI Mode), export ("Dışa Aktar"), trash with restore/permanent delete, sentence game events with idempotency.
- Backend: remote Supabase (URL + anon key in `.env`, synced with `src/lib/supabase.ts`); Cloudflare Workers/AI for word-meaning and image generation (FLUX model).
- User communicates in Turkish; assistant responds in Turkish.
- User transfers project Bolt → GitHub → new Bolt accounts; cross-account portability is core. GitHub repo: `mesutozbey8844-bot/SanaMessut`.
- Offline Android app goal: completed. Capacitor + Android, app id `com.sanamessut.app`.
- User demands scoped changes: nothing outside requested edits may be broken; never delete/reset user data. PWA code untouched when fixing APK-only issues.

## Brand personality & voice

- Values non-breaking fixes, root-cause explanations, simple-language Turkish reports.
- Honest test reporting: untested features must not be reported as working.
- If a response is cut off, resume from where it stopped without restarting.
- Tasks can span sessions (Bolt token limits).

## Visual design & UX direction

- App shell: top header + bottom navigation; both hidden during active games, restored after.
- Bottom nav: blue default; selected tab darker tone + light-blue highlight. Back buttons: translucent light-blue with thin blue border.
- Game top bar (title, close X, word counter) all blue; button/background colors untouched across all games.
- Word management long-press mode: "Tümünü seç" and "Seçenekler" both normal dark blue; all bulk/single actions in "Seçenekler" panel (opens for single selection too). Labels: "Görsel ata" → "Otomatik Görsel Oluştur"; "Durum" → "Öğrenme Durumu Değiştir".
- Image dialog: three buttons ("Otomatik Görsel Oluştur", "Google AI Mode", "Cihazdan Seç") in one equal-width row.
- Export screen: "Öğrenme durumu", "Favori", "Görsel bağlantısı" removed from "Eklenecek bilgiler" section only.
- Desktop-only game fitting: wide screens scale content (incl. images) to fit without scrollbars; phone/APK untouched.
- Native Android safe areas must be blue via edge-to-edge overlay (Android 15 defaults white).
- Android back-button hierarchy: game → "Oyunlar"; list screens → parent → "Oyunlar"; main screens → "Oyunlar" (no app exit); panels close first; on home → exit app. Applies to APK and browser/PWA.

## Decisions, constraints & rationale

- Stack: Vite + React, Tailwind, Lucide icons, JSX, `@/` alias. No extra UI packages (per `.bolt/prompt`).
- **Correct database:** Supabase ref `guuscloaawpxrynxjwlv`. Prior DBs (`pkvsbxlonyojzjofgodo`, `wbudzkzxdzzscwoaevja`, `ptmgthsocmcrzsvmaqyf`) stale after transfers.
- **Recurring transfer bug (4 occurrences):** after Bolt→GitHub→Bolt transfers, `.env` looks missing but embedded Supabase URL/key in `src/lib/supabase.ts` is stale. Fix: overwrite with current `.env` values, rebuild, verify no old ref in bundle. Also verify Supabase Edge Functions are deployed on new project (secrets alone insufficient); "up to date" record bypassed by touching a comment.
- **GitHub Actions APK pipeline:** workflow `android-apk.yml`, now runs typecheck → lint → tests → build → APK; any failure blocks APK. User's edits removing `capacitor-cordova-android-plugins` from `android/settings.gradle` and `android/app/build.gradle` must be preserved. `VITE_SUPABASE_URL`/`ANON_KEY` given as Actions secrets (values never stored in memory); user confirmation pending on updating them.
- Locally built APKs: signed `SanaMessut.apk` + debug APK in project root. Play release needs user's own key (Play App Signing recommended). Release keystore files (`*.keystore`, `*.jks`) now gitignored at root and android levels.
- **Idempotency (game results):** `sentence_game_events` table + atomic RPC `apply_sentence_game_event` — duplicate events return false and touch nothing (prevents double-count on network retries). Row ownership via `auth.uid()`; extra migration removed anon's broad grants (only authenticated SELECT/INSERT). Local games without session key still processed locally; concurrent frontend calls deduped via lock map.
- **TTS architecture:** APK uses Web Speech API path by default, native bridge fallback. Bridge now returns real results (true only on completion; false on start failure, missing language/voice, error, timeout, or cancel; canceled speech doesn't auto-start next item). Selected voice applied on device; no silent fallback to another voice — error reported instead. Zero-wait settings preserved; speed persists locally.
- **Background listening (listening-type games):** TTS must continue when screen off/backgrounded. Fix: interrupted step doesn't count as finished (game resumes at same word); keep-alive loop emits technically-audible-but-human-inaudible tone + audio focus re-acquired on backgrounding (Chrome AudioHardening was muting digital silence). Device/browser-dependent limitation; user can disable battery restriction in Chrome. Media Session notification supports this.
- **Session error handling:** failed session check shows explanatory error box + "Tekrar dene" instead of infinite loading; auth flows preserved.
- **Offline architecture:** `public/sw.js` caches shell/assets/images, never Supabase data; `offlineStore.ts` local snapshots + pending queue; `LibraryContext.tsx` offline-first, newer record wins. Queued writes: list add/rename/delete/reorder, word add/edit/delete/move/copy, favorite, learning status. Online-only: auth, first load, AI image gen, Google AI Mode, device upload, trash restore/permanent delete, bulk list operations.
- **Android build env (Debian 12):** SDK 36, Java 21; environment resets each session — recurring `local.properties` rewrite and `MainActivity` one-line access fix. Env-only, app code untouched.
- Tests: 47 unit tests (word/sentence progress, repetition intervals, CSV/JSON import, duplicate prevention, etc.) all pass. Lint errors fixed (one real bug: missing `+` in image-generation edge function system-message concatenation, redeployed live); 8 trivial lint warnings remain. Known verification gap: physical-device TTS/keystore tests require the user.

## Open questions & assumptions

- GitHub Actions secrets update by user still unconfirmed; until then Actions-built APKs may point at old DB.
- APK signing: debug keystore removal from git tracking will happen at first commit (no git repo in this environment).
- Real-device verification of TTS voice selection, cancel behavior, and signed APK install is pending user testing.
- Assumed `authenticated` access on RPC is intentional (frontend calls it; ownership protected by `auth.uid()`).