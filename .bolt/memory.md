# Project memory

## Product intent & audience

- **SanaMessut** by Zehradgnozby Ux — vocabulary/word-learning app (earlier name "Sanasto9" is outdated), Vite + React via Bolt/StackBlitz.
- App includes game list, playable sessions, settings, listening settings, signup, word lists ("Tüm Kelimeler", "Favoriler", "Kelime Listeleri"), onboarding/repair flow, batch word adding, word image assignment (AI-generated + batch + device upload + Google AI Mode), export ("Dışa Aktar") flow, trash (geri dönüşüm kutusu) with restore/permanent delete.
- Backend: remote Supabase (URL + anon key embedded in `src/lib/supabase.ts`, synced with `.env`); Cloudflare Workers/AI used for word-meaning generation and AI image generation.
- User communicates in Turkish; assistant responds in Turkish.
- User transfers project Bolt → GitHub → new Bolt accounts; cross-account portability is a core requirement. GitHub repo: `mesutozbey8844-bot/SanaMessut`.
- Offline Android app goal: completed. Capacitor + Android platform, app id `com.sanamessut.app`.
- User consistently demands scoped changes: nothing outside requested edits may be altered or broken; never delete/reset user data. PWA-side code must not be touched when fixing APK-only issues.

## Brand personality & voice

- User values non-breaking fixes, root-cause explanations, simple-language Turkish reports, and avoiding wasted tokens on repeat debugging.
- Honest test reporting required: untested features must not be reported as working; honest assessments of platform limitations expected.
- If a response is cut off, resume from where it stopped — continue without restarting.
- Tasks can span sessions (Bolt token limits).

## Visual design & UX direction

- App shell: **top header bar** + **bottom navigation**; both hidden during active game sessions, restored on completion/exit.
- **Bottom nav:** blue default; selected tab darker tone + light-blue background highlight.
- **Back buttons:** unified translucent light-blue background with thin blue border.
- "Listeler ve kelimeler" cards: icons left of title, reduced height. Word-list names centered in card.
- Listening settings button on game screen: small, thin, less prominent; selected word-lists box uses light-blue background.
- Login screen has a **"Bağlantıyı test et"** self-diagnosis button.
- **Repair button** appears only when a service worker controls the page.
- Writing games show blue/green feedback flashes that auto-fade.
- **Game top bar:** title, close (X), word counter all **blue**; button/background colors untouched (all games).
- **Word management (long-press selection mode):** "Tümünü seç" and "Seçenekler" buttons both normal (dark) blue; all bulk/single actions live in the "Seçenekler" panel (opens for single-word selection too).
- **Seçenekler panel labels:** "Görsel ata" → "Otomatik Görsel Oluştur"; "Durum" → "Öğrenme Durumu Değiştir".
- **Image selection dialog:** three buttons ("Otomatik Görsel Oluştur", "Google AI Mode", "Cihazdan Seç") side-by-side in one row, equal widths.
- **Export screen ("Eklenecek bilgiler")**: "Öğrenme durumu", "Favori", "Görsel bağlantısı" options removed from that section only.
- **Desktop-only game fitting:** on wide screens game content (including images) scales down proportionally to fit without scrollbars or clipping; phone/APK game screens untouched.
- **Native Android safe areas** must be **blue** via native edge-to-edge overlay (Android 15 defaults to white).
- **Android system back-button hierarchy:** game → "Oyunlar"; inside "Listeler ve Kelimeler" → parent list screen → "Oyunlar"; main screens → "Oyunlar" (no app exit); panels close first; on "Oyunlar" home → exit app. Applies to APK and browser/PWA.

## Decisions, constraints & rationale

- Stack: **Vite + React**, Tailwind CSS, Lucide React icons, JSX, `@/` alias → `src/`. No extra UI packages (per `.bolt/prompt`).
- **Correct database (current account):** Supabase ref `guuscloaawpxrynxjwlv`. Prior DBs (`pkvsbxlonyojzjofgodo`, `wbudzkzxdzzscwoaevja`, `ptmgthsocmcrzsvmaqyf`) all stale after transfers.
- **Recurring transfer bug (4 occurrences, solved each time):** on Bolt→GitHub→Bolt transfers the `.env` appears missing but is present (hidden file). Root cause is stale embedded Supabase URL/key in `src/lib/supabase.ts`. Fix: overwrite embedded constants with current `.env` values, rebuild, verify no old ref remains in bundle, type-check. Signup "Failed to fetch" after transfer = same root cause.
- **Transfer lesson:** after any account transfer, also check Supabase Edge Functions are deployed on the new project — secrets alone are not enough. `generate-word-image` was redeployed this way (touched a comment to bypass stale "up to date" record).
- **GitHub Actions Secrets:** user given `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as copyable values. Until updated, Actions-built APKs point at the old DB. User confirmation pending. Secrets themselves are never stored in memory.
- **GitHub Actions APK pipeline (working, preserved):** workflow `.github/workflows/android-apk.yml`; user's edits removing `capacitor-cordova-android-plugins` from `android/settings.gradle` and `android/app/build.gradle` must be preserved.
- Locally built APKs: signed `SanaMessut.apk` (~3.4 MB) + debug APK in project root; overwrite-install works. Play release needs user's own key (Play App Signing recommended).
- **TTS architecture:** APK uses same Web Speech API (`speechSynthesis`) path as PWA by default; native TTS bridge only as fallback. Native `onDone` waits removed; zero-wait settings preserved. Speed persists locally with local-priority rule; voice dropdowns unfiltered with language in parentheses.
- **Background listening (games 11/12, listening-type games):** user requires TTS to continue when screen is off / app backgrounded. Two-stage fix: (1) interrupted step no longer counts as finished — game resumes at same word on return, stop button always valid; (2) Chrome Android's AudioHardening battery protection was muting speech because the silent keep-alive loop was digital silence. Fix: keep-alive loop strengthened to a technically-audible-but-human-inaudible tone + audio focus re-acquired on backgrounding; existing Media Session (play/pause notification) supports this. Honest caveat: browser-imposed limitation, device-dependent; Chrome "no battery restriction" setting is a user-side reinforcement.
- **Offline architecture (implemented and extended):**
  - `public/sw.js`: caches app shell, JS/CSS, fonts, word images; never caches Supabase data requests; automatic migration from old cache versions.
  - `index.html`: registers own SW, cleans old/foreign workers, single reload only if a foreign worker was removed.
  - `src/lib/offlineStore.ts`: key-value device storage (Capacitor-compatible); snapshots + pending progress queue persisted locally.
  - `LibraryContext.tsx`: opens with last cached data when offline; results auto-synced when online; newer record wins on conflict.
  - Offline-capable writes (queued, synced on reconnect): list add/rename/delete/reorder; word add (single + batch), edit, delete, move/copy, favorite toggle, learning-status change. Games/tests/progress already offline.
  - Online-only: signup/login, first data load, word CRUD sync conflicts, AI image generation, Google AI Mode, device image upload, trash restore/permanent delete (data-loss risk), bulk list-wide operations, cloud sync.
- **Android build environment (Debian 12):** SDK 36, Java 21 (Adoptium), Gradle wrapper; environment resets between sessions — recurring `local.properties` rewrite and `MainActivity` one-line access fix. Env/build fixes only — app code untouched.
- Builds verified after changes; hard refresh (Ctrl+Shift+R) for cache issues. Known pre-existing lint: 3 errors in service worker file, unrelated.
- **PWA redeploy requirement:** browser-side changes go live only after user republishes from Bolt.
- Cloudflare AI image generation: uses FLUX model (deprecated SDXL replaced) with correct r…