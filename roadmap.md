# Requested fixes

- [x] Add confirmed one-click filament syncing with spool-only and all-settings modes, plus rule tests.
- [x] Respect edited and custom printer limits in filament compatibility warnings.
- [x] Add debounced account sync for filament profiles and custom filaments, including account deletion cleanup.
- [x] Refresh signed URLs for saved chat photo previews after a page refresh.
- [x] Run tests and browser verification, then commit the changes.

- [x] Add protected admin account listing and confirmed account/data deletion, with safety tests.
- [x] Verify deletion using disposable accounts and commit the changes.

- [x] Reject reserved custom filament names and safely discard corrupt saved filament data, with tests.
- [x] Add the dismissible starting-values note for unedited custom filament profiles.
- [x] Correct the sign-in sync wording.
- [x] Add a plain-language privacy page, sign-in link, and site-wide footer link (contact email remains a placeholder by request).
- [x] Schedule daily cleanup of IP hashes after 30 days and usage events after 365 days.
- [x] Apply non-breaking dependency security fixes without major upgrades; only Zod 4 and esbuild major-line advisories remain by request.
- [x] Keep the save-status live region mounted and add the test script.
- [x] Run the full tests and type check, verify the main flows, and commit.

# Harden filament account sync
- [x] Per-item updatedAt, newest-wins merge, deletion markers (30 days), re-pull on focus/visibility and before push
- [x] First sign-in merge message
- [x] Signed-in sync status with retry/backoff
- [x] Tighter size limits (notes 2000, manufacturer 100, 30 printers), lenient loading
- [x] Tests

# Self-service account deletion
- [x] Add confirmed self-service deletion, limited to the verified caller, with shared account-data cleanup.
- [x] Add account-menu access and explain device/AI-copy limits on the confirmation and privacy page.
- [x] Test safeguards and verify deletion with a disposable signed-in account, then commit.

# My Account page
- [x] Add a signed-in My Account page with basic information and existing deletion confirmation.
- [x] Update the Account menu and privacy directions, verify the page and deletion flow, then commit.
