# Green Bat Music Vault

**Two delivery formats, one cloud music catalog:** the same underground
record-store player runs as an Android APK and as an installable Chromebook
web app. Both connect to the Cloudflare Worker
`https://green-bat-prompt-vault.mvolkert84.workers.dev`, which streams
songs from the existing Cloudflare R2 bucket.

**Chromebook and desktop:** Deploy a **separate Cloudflare Pages project**
from the existing `feature/green-bat-cloud-apk-2026-11` branch.
Use repository root, `npm run build:web`, and output folder `www`.
Then open the `pages.dev` URL in Chrome and select **Install page as app**.
Full steps: [Chromebook web player](docs/CHROMEBOOK_WEB_PLAYER.md).

**Android phones:** Build/download the debug APK from the
**Green Bat Music Android APK** GitHub Actions workflow on the same branch.
Full steps: [Android and cloud setup](docs/ANDROID_CLOUD_SETUP.md).

**Important scope:**
- The Cloudflare Worker shares albums, song metadata, lyrics, and streamed audio.
- Approved style prompts now refresh from the public GitHub `main` prompt catalog after the sync-capable app is installed. Personal edits and favorites remain device-local. See [Automatic style-prompt sync](docs/PROMPT_SYNC.md).
- It refreshes on opening, resuming, reconnecting, and periodically.
- No offline song downloads are included.
- Device-local prompt edits, favorites, and older local audio uploads do not
  sync *between devices*. Published default styles update automatically in the new app.
- Only the owner with the Cloudflare Worker `ADMIN_TOKEN` can upload/edit
  shared tracks. The streaming endpoint is publicly accessible.
- GitHub `main` and the original live GitHub Pages Vault remain unchanged
  until a separate merge is approved.

---

## Previous music-library feature branch documentation

A mobile-first installable web app for listening to Green Bat Music and collecting Suno style prompts.

## Included
- Group playlists with multi-file audio upload and optional albums for releases, live sets and holiday collections
- A persistent player and full-size turntable view with embedded lyrics when available
- 10 music groups: Vertigo, After Dark, Loose Change, Ever After Project, Pillars, State of Tension, Enter The End, 4th Movement, Oblivion, Alan Walker Band
- 126 editable starter prompts across core styles and alternate variations
- Pillars includes 12 approved regular prompts: 4 Core, 2 EDM, 2 Trap, 1 Anthem, 1 Hype, and 2 Smooth Jam. The December 2026 collection replaces the Southern/crunk styles while retaining the same preset IDs for device updates.
- Loose Change includes 16 regular studio-produced modern funk-rock variations (including 2 laid-back and 2 urban funk additions) and 6 separately labeled Holiday prompts with vintage-red descriptions. A one-time update revises untouched old presets while preserving local edits and favorites; the previous device library is backed up for recovery.
- One-tap **Copy**; searchable groups and style prompts; category filters; star favorites
- Add, edit and remove music groups or style prompts
- Suno-oriented 1,000-character limit and live count
- Offline access after initial loading when served over HTTPS
- Backup and restore the library as JSON

**Important:** Starter prompts are reconstructed from established group sound directions, **not verified word-for-word copies** of all original chat prompts. Edit them freely.

## Install on an Android phone using GitHub Pages (free)

1. Create a **new public repository** on GitHub, such as `green-bat-prompt-vault`. Do not upload anything private or sensitive to a public repository.
2. Unzip this folder and upload **all its files and the `icons/` folder** to the repository root. In particular, keep `index.html` at the top level.
3. Go to **Settings → Pages**, choose **Deploy from a branch**, then select **main / (root)** and save.
4. Open the resulting GitHub Pages HTTPS address in **Chrome on your Android phone**. The address typically looks like `https://YOUR-USERNAME.github.io/green-bat-prompt-vault/` (replace with your real account/repository names).
5. Open Chrome's **⋮** menu and choose **Add to Home screen** or **Install app**. Launch it using the new home screen icon.

**Note:** Use an HTTPS host to install the app and cache it for offline playback.

## Music library
- Open a group sleeve to reach its playlist. Create an album from that group or leave tracks in the group playlist. Edit a track to move it to an album or set its track number.
- Audio compatibility depends on the browser. The app reads common ID3, MP4/M4A and Vorbis-style metadata, including embedded lyrics when present. Open **Now playing** from the dock and expand **Lyrics**.
- Audio and albums are stored on the device in IndexedDB and are available offline after the app has cached its files. They do not sync across devices. JSON backups contain groups and prompts, so keep your original audio files.
- Group IDs link local audio to groups. If you replace the group library with a backup or starter presets that omit a custom group, restoring a backup with that group ID makes its music visible again.

## Storage and security
- Personal changes are stored in your browser's `localStorage` **on that device**, not in GitHub. They remain private unless you export and share them.
- Data **does not sync** between devices or browsers.
- Clearing Chrome's site data, uninstalling, or moving devices can erase local changes; periodically export a JSON backup in Library & Backups.
- Importing a backup **replaces** the current library and first asks for confirmation.
- The app makes no external requests and uses no analytics. It is not affiliated with Suno.


## Published prompt catalog

Newly approved default prompts are distributed from public GitHub `main/starter-data.json` using `prompt-sync.js`. The app checks automatically when opened or resumed, when connectivity returns, and every 90 seconds while visible. Existing local edits, deletions and favorites remain protected. This is separate from the Cloudflare audio catalog. See [setup, limitations and test steps](docs/PROMPT_SYNC.md).

## Updating the app
Modify the source files in your GitHub repository to update the app for everyone. Starter data updates won't overwrite saved personal edits by default. The November 2026 Oblivion and Alan Walker Band releases each add a new group with 12 approved styles once to existing saved libraries, retaining all other groups and user changes. An existing local group named Alan Walker Band receives the new presets without being duplicated. Exception: the November 2026 Pillars rebuild replaces the previous three Pillars prompts with 12 new styles once per existing device; the old local Pillars list is backed up to `greenbat-pillars-before-rebuild-2026-11`. The service worker uses a versioned cache; bump the cache version in `service-worker.js` if changing shipped assets.

For a simple desktop preview, run `python3 -m http.server 8000` in this directory, then visit `http://localhost:8000`. Installing as an Android PWA requires HTTPS (GitHub Pages provides it).