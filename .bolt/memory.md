# Project memory

## Product intent & audience

- **SanaMessut** by Zehradgnozby Ux — vocabulary/word-learning app (earlier name "Sanasto9" outdated), Vite + React via Bolt/StackBlitz.
- Features: game list, playable sessions, settings, listening settings, signup, word lists + **folders (nested)**, favorites, onboarding/repair flow, batch word adding, AI/batch/device/Google-AI image assignment, export/import flow, trash with restore/permanent delete, long-press bulk word management.
- Backend: remote Supabase (URL + anon key in `src/lib/supabase.ts`, synced with `.env`); Cloudflare Workers/AI for word-meaning and image generation.
- User communicates in Turkish; assistant responds in Turkish.
- Cross-account portability (Bolt → GitHub → Bolt) is a core requirement. GitHub repo: `mesutozbey8844-bot/SanaMessut`.
- Offline Android app completed: Capacitor + Android, app id `com.sanamessut.app`. PWA remains primary web target.
- User demands scoped changes only; never touch PWA code when fixing APK-only issues; never delete/reset user data.

## Brand personality & voice

- Non-breaking fixes, root-cause explanations, plain Turkish reports, no wasted tokens on repeat debugging.
- Honest test reporting: untested features must not be reported as working.
- If a response hits the token limit mid-task, **resume exactly where it stopped** — never restart; tasks span sessions.
- Confirm pending steps across sessions (retests, secret updates, device tests).

## Visual design & UX direction

- App shell: **top header + bottom nav**; both hidden during active game sessions, restored on completion/exit. Bottom nav blue; selected tab darker + light-blue highlight. Back buttons: translucent light-blue with thin blue border.
- List cards: icons left of title, reduced height; list names centered. Folder cards: yellow folder icon, mixed in with lists, click opens folder; header shows folder/list name; header + back return to parent folder.
- "Yeni" button (replaces "Yeni liste") opens "Yeni liste" / "Yeni klasör" options; folders selectable in all list filters (games, export, bulk move/copy) and filter all contained lists.
- Game top bar: title, X, word counter all blue; button/background colors untouched. Writing games show auto-fading blue/green feedback flashes.
- Listening settings button small/thin; selected word-lists box light-blue. Repair button only when a service worker controls the page. Login has "Bağlantıyı test et" self-diagnosis.
- Long-press word mode: "Tümünü seç"/"Seçenekler" both dark blue; all bulk/single actions in "Seçenekler" panel ("Otomatik Görsel Oluştur", "Öğrenme Durumunu Değiştir" labels). Image dialog: three buttons in one equal-width row.
- Export "Eklenecek bilgiler" section omits "Öğrenme durumu", "Favori", "Görsel bağlantısı".
- Desktop-only: game content (incl. images) scales proportionally to fit, no scrollbars/clipping; phone/APK screens untouched.
- Native Android safe areas blue via edge-to-edge overlay.
- **System back hierarchy:** open panels/dialogs/accordions close topmost first, selection mode exits before page navigation; export/import-preview/filters/listening-settings accordions included; then page → parent → "Oyunlar"; on "Oyunlar" home → exit app (APK + browser/PWA).

## Decisions, constraints & rationale

- Stack: Vite + React, Tailwind, Lucide React, JSX, `@/` → `src/` alias; no extra UI packages (per `.bolt/prompt`).
- **Correct Supabase ref: `guuscloaawpxrynxjwlv`** (prior refs stale after transfers). Transfer checklist: overwrite embedded Supabase constants in `src/lib/supabase.ts` from `.env`, rebuild, verify no old ref in bundle, type-check, **redeploy Edge Functions** (secrets alone insufficient; force redeploy by touching a comment).
- GitHub Actions Secrets (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANOON_KEY`-style) update pending; until then Actions APKs point at old DB. Workflow `android-apk.yml` works; preserve user's `capacitor-cordova-android-plugins` removals. Locally built signed `SanaMessut.apk` (~3.4 MB) + debug APK in root; Play release needs user's own key.
- **TTS architecture:** APK uses Web Speech path by default, native bridge fallback. Latest session: APK bridge now picks highest-quality voice (neural/natural priority) and fixed 30 s hang by catching `onStop`/interrupt signals; `systemSpeak` no longer silently blocks. Native `onDone` waits removed; zero-wait settings kept; speed persists locally, voice dropdowns unfiltered with language in parentheses.
- **PWA background listening fix:** Chrome stops speech synthesis when screen sleeps, errors counted as "done", queue raced to end and showed game-over. Fixed: web speech path retries errors and replays same word; listening player now waits on failing word instead of ending queue. Untested on device.
- **Offline:** `public/sw.js` (app shell + assets, never Supabase data, auto cache migration); `index.html` SW registration with foreign-worker cleanup; `offlineStore.ts` device storage + snapshots + pending queue; `LibraryContext.tsx` cached-first open, auto-sync on reconnect, newer-record-wins. Queued writes: list add/rename/delete/reorder, word add/edit/delete/move/copy, favorite, learning status. Online-only: auth, first load, AI images, Google AI Mode, device uploads, trash restore/delete, bulk list ops, cloud sync.
- Android build env (Debian 12): SDK 36, Java 21, Gradle wrapper; env resets between sessions — recurring `local.properties` rewrite + `MainActivity` one-line fix; app code untouched by env fixes.
- Builds verified after changes; hard refresh for cache; known pre-existing lint (3 errors in SW file). PWA changes go live only after user republishes from Bolt; APK changes need new build. Cloudflare image gen uses FLUX (SDXL deprecated).

## Open questions & assumptions

- **Unverified on device (latest session):** system back-button full hierarchy (panels/accordions/selection ordering), folders incl. nesting and filtering, PWA background listening fix, APK voice quality + stop-hang fix. Ask user to test and report.
- **Still pending earlier:** `generate-word-image` retest, GitHub Actions Secrets update confirmation, live offline scenarios (cached open, queued-write sync, airplane-mode test), desktop fitting + image-dialog row + list-name centering UI fixes.