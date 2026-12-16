# Automatic style-prompt updates (Chromebook + Android)

The Green Bat Music player uses one **published, read-only prompt catalog**:

`https://raw.githubusercontent.com/mvolkert84/green-bat-prompt-vault/main/starter-data.json`

This file is public and contains approved band/group prompt presets only. The Cloudflare Worker and R2 bucket still handle **songs, albums, lyrics and audio streaming**; prompt distribution does **not** require changes to the Worker or a Cloudflare administrator key.

## What happens after approved prompt changes

1. Edit the built-in source `starter-data.json` and matching browser seed `starter-data.js` in a development branch.
2. Review, run tests, and **merge the approved changes into `main`**. Draft/unfinished branches do not publish updates.
3. Once clients have this prompt-sync feature installed, they check the `main` catalog at startup, after returning to the app, when reconnected, and about every 90 seconds while open.
4. The public catalog is fetched with cache bypass. When an approved prompt changes, unedited local copies update; newly published styles/groups appear. The bundled seed always remains available offline.

**Publication requirement:** Set `promptsRevision` in the root JSON to a newer increasing integer for a new official release. Keep the exact same JSON in `starter-data.js` using `window.GREEN_BAT_STARTER = ...;`. A client rejects a remote revision older than its installed seed or last accepted publication.

## Protecting personal device content

- Local title, category or prompt-text edits are **not overwritten** by published changes.
- Favorites, locally added presets, uploaded artwork and deleted presets/groups remain local.
- A deleted published prompt is not silently re-created in the same device library.
- No prompt edits, favorites, audio or administrator secrets are uploaded to GitHub by the client.
- Custom edits and favorites **do not sync from Samsung to Chromebook**. This feature distributes approved published defaults, not a private cloud account.
- Use **Library & backups → Export JSON backup** to preserve locally edited prompts. There is also a **Check for prompt updates** control in the same settings dialog.
- On network errors, the last cached local library continues working. The app will retry automatically.

## First installation matters

**Chromebook:** The web app must first be deployed with this new `prompt-sync.js`. If your Cloudflare Pages production branch still points to `feature/green-bat-cloud-apk-2026-11`, change the Pages project's production branch to `main` (or separately publish a build containing these files). The repo alone does not change a separate Cloudflare project setting. After this first deployment, future published prompt changes arrive over the network without redeploying the web app.

**Samsung APK:** The existing APK packages the older local-only code. Install **one new APK** containing `prompt-sync.js` to enable automatic prompt updates. Future prompt-text changes do not require APK installation. Interface/Android code changes still require new APKs.

**Android signing caution:** GitHub Actions test builds can use new debug signing keys and may not update an already installed application. Maintain a stable signing key for true in-place APK upgrades, or carefully back up personal data before changing installed variants. No automatic APK installer or Google Play update service is provided.

## Smoke test

1. Install the sync-capable build on a test phone and Chromebook.
2. Keep local favorites, edit a test prompt on only one device, and remove a test preset.
3. Merge an approved new prompt or change to the public `main` dataset with an updated `promptsRevision`.
4. Open or refocus each app while online. Confirm untouched prompt copies update, new prompts appear, personal edits/favorites remain intact, deleted prompts stay removed and the red holiday prompt styling remains unchanged.
5. Disconnect the network and verify all local prompts still display.
6. In Settings, select **Check for prompt updates** if a refresh needs to be triggered manually.

Published prompts are fetched from GitHub's public raw content service, not the Cloudflare music Worker. Therefore GitHub/network outages can delay updates without interrupting local prompt access.

## Recover the December 8 Loose Change styles

A legacy installation can have a current snapshot but still be missing Low Key Motion, Midnight Glide, Concrete Pocket, and Asphalt Swagger. Open **Loose Change → Style Prompts → Restore missing Loose Change presets** to add only absent styles from that release. It does not replace saved presets or restore a deleted group. Intentional deletions remain untouched by automatic checks. Once the installed baseline is recorded, newer approved additions continue to arrive automatically.

## Pillars street hip-hop and R&B replacement (December 2026)

The published Pillars pack keeps its 12 stable preset IDs while replacing every regular prompt with the approved street hip-hop, psychedelic rap, and R&B styles. The `promptsRevision` release increases to `2026121501`. Previously installed sync-capable clients update untouched standard presets from the public catalog. Newly updated app code also runs the one-time `greenbat-pillars-street-rnb-rebuild-2026-12` migration, backing up the prior device list in `greenbat-pillars-before-street-rnb-rebuild-2026-12` before replacing official styles; holiday and personal additions remain intact. This keeps cloud music and lyrics outside the prompt update. Older APKs with a previous sync client may retain personally edited legacy text until an updated app is installed; use an updated app build to enforce the complete replacement while saving the backup.
