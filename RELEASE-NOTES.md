# AGNT v2.32.5 | Main · Leaderboard on open

Based on Main v2.32.4 (c634f90). Signed-in agents can register on their leaderboard on open, including at zero, without logging a metric. The authenticated startup now starts both private contact metric listeners independently of incidental screen renders. The existing publish queue is triggered by the first confirmed daily data read and by the private metric readiness callbacks, including empty results. A day write awaiting acknowledgement is not advertised as a synced summary. Foreground resume requests an update through the same queue. Existing team membership, score, metric, workday and history rules are unchanged. Opening the app does not write a new personal day record or create a metric/event.

Includes the earlier Pages asset hotfix: the manifest, worker, app icons and Android setup use the existing root files, which avoids a folder-upload mismatch on GitHub. Android and icon file bytes are unchanged. Firebase settings, security rules, auth, collection paths, deployment workflow and private contact data are unchanged. No deployment performed.

Extract this app-only ZIP and upload the contents at the root of Main. Do not delete other environments or replace backend files. Do not clear website data. After Pages completes, close and reopen AGNT on a tracking day and confirm the agent appears without tapping +. Check the row from another eligible team account, then log a legitimate metric and confirm it appears once.

# AGNT v2.32.4 | Main · Contact actions

Based on v2.32.3 Main (65f2e3e). Open People → Contacts → a contact → More. Existing actions fill two equal columns beneath Add to campaigns and More. Share Contact uses the device's native select to choose a verified teammate, then asks for confirmation. Sharing keeps your contact, private notes and history, and existing recipients. Use Manage access in the picker to remove a teammate. Availability depends on verified team access; verification and recipient membership are checked before saving. The existing code still controls which actions appear per profile.

No Firebase, Apps Script, account, data or permission changes. Upload the ZIP contents at the same GitHub Pages root, keeping the icons and android folders intact. Nothing was deployed. The separate backend audit findings are unchanged.

# AGNT v2.32.3 | Main · Release packaging repair

Based on AGNT v2.32.2 Main, commit 849d0d3. Restores the icon and Android setup folders at the paths the app and service worker expect. Icon artwork and the Android Tasker profile are unchanged. Root-level paths are retained for compatibility. The release and service worker version are updated together.

This ZIP contains only GitHub Pages app files and release notes. It does not update Firebase configuration, rules, Functions, Apps Script or stored data. Do not remove other environments or backend files from the repository when uploading. Confirm that Settings shows v2.32.3 and check that the installed app opens offline after its new service worker has installed. Do not clear website data to force an update.

# AGNT v2.32.2 | Main · Reliability test release

Based on AGNT-v2.32.1-Main-Full-Replacement.zip. Deploy the contents at the same GitHub Pages root. No build step or changes to Firebase settings, rules, indexes, credentials or data schemas. No deployment was performed during packaging.

## Changes

- app.js keeps the outgoing user for notification cleanup, hides the workspace immediately and limits the wait for cleanup to 4.5 seconds. An offline device may still need server-side verification. Explicitly disabling alerts clears topic preferences. Sign-out keeps account-specific preferences but requests subscription removal.
- service-worker.js forwards sourceDate and recognises an existing index.html or root window in the same app scope. For older undated follow-up alerts the app accepts a unique appointment ID match only.
- Daily activity still checkpoints each tap. Superseded queued metric saves are skipped, awaited saves are retained and pending local snapshots no longer mark changes as confirmed by the server. Empty decrements no longer create activity. Invalid day JSON falls back to the same user's backup without promoting the broken primary to backup. Backups can be one checkpoint behind and are not automatically sent as pending edits.
- campaign-contacts.js caches derived search text by weak object identity, checks mutable fields and keeps the best eight results. operating-system.js skips short queries and redundant hidden schedule updates. Campaign retry delays increase from 15 to 120 seconds and reset on successful sync, reconnect or account change.
- runtime.js adds elapsed milliseconds and navigation, recovery and cleanup events to local diagnostics. The shell-ready marker records a frame after opening the app. It does not guarantee all remote data has arrived. Global error logs use error names. Ten unused functions were removed from app.js.
- index.html and worker release identifiers updated. Stylesheets, GCI calculation definitions, existing record limits, Firebase configuration and permission rules unchanged.

## Checks before rollout

Run `node qa/check.mjs` using Node 24 from this directory. This optional test file is outside the runtime and worker cache. Tests use synthetic data, mock Firestore calls and mock browser APIs. No production credentials are required. They do not certify server permissions or mobile rendering.

1. On the installed iPhone PWA, close old windows and reopen. Confirm v2.32.2 in Settings. Use test accounts. Time three cold and warm launches, then switch through Today, People, Market, Campaigns and Performance. Export diagnostics and compare elapsedMs within each boot. Check dark and light modes, keyboard, back navigation and draft restoration.
2. With a test user, log ten calls quickly. Check the counter and log, then reopen after sync and compare on a second device. Repeat through a network interruption. Verify leaderboard and appointments after reconnect. Check zero cannot decrement.
3. Open a dated follow-up from an alert with AGNT closed, open and backgrounded. Confirm the day and appointment. Check sign-out online and offline, then switch users and verify previous alerts, drafts and private activity do not appear. Check for push-cleanup-error. Re-enable alerts as needed when returning to the first account.
4. Using test team data, remove a member and confirm shared contacts, campaigns and edits are denied. Independently verify deployed rules in the Firebase emulator. Check simultaneous campaign edits on two devices, recovery of unsynced drafts and no duplicate submissions. Recheck Homepass buyer links, vendor calls, GCI period totals and settlement tasks.
5. Check Android property search, bulk SMS setup and pause/resume. Trial low-storage recovery on a disposable test profile. Archive tests cover 50,000 synthetic interactions at the storage layer only. The existing working data normaliser takes the latest 20,000 interactions and up to 10,000 unique prospects.

If critical checks fail, pause rollout. Keep unsynced device data intact. Restore the complete v2.32.1 release at the same root, close old windows and verify the installed version after reopening. Do not clear site storage to force an update.

# AGNT v2.32.1 | Main

Restores the v2.31.8 appearance across the app, including text weights, metric layout, navigation, colours and control dimensions. Retains metric accessibility labels, keyboard focus, press feedback, progress animation and reduced motion support.

The service worker checks unchanged modules against their original v2.31.8 identifiers. The new cache and asset version is 2.32.1-main-ui1. Replace the static site files as usual. No configuration changes are required.

Updated design-cohesion.css, index.html, app.js, runtime.js, service-worker.js and RELEASE-NOTES.md.

# AGNT v2.32.0 | Main

Based on v2.31.8 Main App Only. Replace the existing static site files at the same path. No build or configuration changes are required.

- Today groups counts with their labels on taller phones. Short screens retain the compact layout.
- Active tabs use an orange line and stronger text. The People filters have wider touch targets.
- Updated contrast, spacing and controls across the workspace, including Campaigns, GCI, Schedule and profiles.
- Metric buttons have descriptive accessibility labels. Press feedback respects reduced motion.
- The service worker and versioned asset URLs use 2.32.0-main-ui1.

Changed design-cohesion.css and index.html. Version updates only in app.js, runtime.js and service-worker.js. Added RELEASE-NOTES.md.
