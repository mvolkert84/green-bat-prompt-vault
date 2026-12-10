# Owner-only Lyrics Studio draft sync

Keep unpublished lyrics and their prompt ideas available on Android and Chromebook.
This does not put anything in the public music catalog. Both devices continue to
save drafts locally. Sync is off by default and uses the existing Admin sign-in.

After the Worker and web update are live, install Studio 1.3 over Studio 1.2
(do not uninstall or clear storage). On the phone, open Lyrics Studio, tap
**Sync drafts**, sign in if needed, and turn sync on. Close Lyrics Studio to send
the first changes. Open the Chromebook Vault, refresh it, and turn on **Sync drafts**
there too. Devices refresh on opening Lyrics Studio, closing the editor, coming
back online, or periodically when not actively editing. Edits on both devices
are kept as a separate conflict copy, not silently overwritten. Pausing sync
does not delete the previously synced cloud copies.

## Deploy in order

1. Confirm the existing Cloudflare R2 bucket has no public URL or public custom
   domain. Publish the existing Worker update (same R2 binding and administrator
   secret). Do not create or enable public bucket access. Verify the public
   catalog still works, and signed-out requests to the private route return 401.
2. Publish the web code to the existing GitHub Pages origin and verify the new
   control there. Do not switch origin; the browser's local drafts belong to it.
3. Deliver the in-place Android update after verifying version and signer.
4. Enable sync on the user's two devices. Do not clear existing data. Test with
   an example draft first; the live service must not receive drafts until they
   opt in on the device.

Local integration tests simulate both devices, authorization and conflict response.
They do not substitute for live Cloudflare deployment verification.

Drafts are encrypted before being stored in R2. Keep the bucket private anyway.
The encryption key uses the existing random ADMIN_TOKEN unless a separate
DRAFT_ENCRYPTION_KEY is configured from the start. Do not rotate the key
used for encryption without first doing a backup and a tested migration.
