# Chrome Web Store release feedback

This is a prioritized, phase-by-phase checklist based on a read-only review of the extension. It describes recommended work; it does not claim that these items have been implemented or verified.

## Phase 1 — Make the listing and privacy disclosures accurate

**Goal:** Ensure the store listing, privacy policy, and dashboard declarations describe the same data flows.

- [ ] Clarify the claim “Your bookmarks never leave Chrome” in `store/listing.md`. When the user enables Google Drive sync, custom bookmark icons are uploaded keyed by bookmark URL (`drive-sync.js`). Explain that this is optional and happens only after the user connects Drive.
- [ ] Reconcile “no accounts” in the listing with optional Google sign-in for Calendar and Drive. A clearer claim is that the extension has no account of its own, while Google sign-in is optional for those integrations.
- [ ] Review the privacy policy and store data disclosures against every network flow: Google Calendar, Google Drive, Open-Meteo, Wikimedia, and requests to bookmarked sites during broken-link checks.
- [ ] Publish `PRIVACY.md` at a stable public URL and put that exact URL in the Chrome Web Store dashboard. The listing currently only says to host it.
- [ ] Replace the generic GitHub issue reference in the policy with the actual support URL or email address.
- [ ] Check that all data-use answers in the Web Store dashboard reflect optional third-party processing, even though the developer says it does not receive user data.

**Needs owner input:** public privacy-policy URL and support contact. Avoid submitting with placeholders or a non-specific support destination.

## Phase 2 — Make release packaging reproducible

**Goal:** Ensure the uploaded ZIP always represents the intended production build.

- [ ] Confirm the production OAuth client ID is configured for the published extension ID and required Google scopes.
- [ ] Make the release build fail when an OAuth client ID is required but missing or still set to `YOUR_CLIENT_ID`; `pack.sh` currently warns and continues.
- [ ] Add package checks for the manifest version, required runtime files, icons, and unwanted development/test files.
- [ ] Build the ZIP from a clean checkout and inspect its contents before upload.
- [ ] Document the exact release commands and required environment configuration without including credentials in the repository.

## Phase 3 — Review permissions, OAuth, and disclosures

**Goal:** Keep access requests narrow, understandable, and consistent with the features they enable.

- [ ] Verify each required and optional permission is used by a described feature and is requested only when needed.
- [ ] Confirm optional history and top-sites flows still work when a user denies or later revokes access.
- [ ] Confirm temporary HTTP/HTTPS access for broken-link checks is requested only when that action runs and is removed afterward, including error and cancellation paths.
- [ ] Verify Calendar and Drive OAuth behavior using the production extension ID and real user-facing consent flows.
- [ ] Check that permission justifications in `store/listing.md` match the code and the Web Store dashboard.

## Phase 4 — Verify the packaged release in Chrome

**Goal:** Exercise the artifact users will install, including clean-install and upgrade behavior.

- [ ] Install the built ZIP in a clean Chrome profile and verify the new-tab override and first-run experience.
- [ ] Exercise folders, rearranging, search, Dock, tasks, settings, backup/restore, and custom icons.
- [ ] Exercise optional features both when permissions are granted and denied, then revoke permissions and confirm the UI recovers clearly.
- [ ] Test upgrade behavior from the current published/release version and confirm stored settings and bookmark data remain intact.
- [ ] Run the existing browser checks (`tests/run.mjs`) against the release candidate and record the Chrome version and result. The test runner requires a configured `manifest.json` and Chrome for Testing/Chromium.

## Phase 5 — Finalize store assets and submit

**Goal:** Make the listing complete and consistent with the shipped build.

- [ ] Verify screenshot dimensions and current Chrome Web Store asset requirements; the listing draft specifies 1280 × 800.
- [ ] Ensure screenshots show the release build and do not expose personal bookmarks, account details, or private data.
- [ ] Check that feature descriptions and keyboard shortcuts match actual behavior on supported platforms.
- [ ] Add a support destination and minimum supported Chrome version to the listing/help material.
- [ ] Complete the Web Store privacy, permission, single-purpose, and remote-code declarations against the final ZIP.
- [ ] Save the final ZIP, version, and submission notes together so the reviewed artifact can be reproduced.

## Suggested order

Complete Phase 1 first because the privacy and listing claims need accurate owner-provided URLs. Then proceed through Phases 2–4 before filling in the final dashboard declarations and submitting in Phase 5.
