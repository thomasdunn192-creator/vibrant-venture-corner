<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep usage-metrics range options and validation in a browser-safe shared module; recent activity can use its own bounded count and time range without changing dashboard aggregates.
- Resolve signed-in account labels for admin views at read time from the auth store; never write names or emails into usage_events, so analytics rows stay free of personal data.
- Store optional filament manufacturer labels in per-printer filament profiles, tolerate older profiles without the field, and exclude labels from analytics to preserve local settings compatibility and privacy.
- Sync filament profiles and custom filaments through authenticated per-user server functions using per-item updatedAt newest-wins merging, 30-day deletion markers, and a pull before every debounced push; guests stay local-only — so stale devices never overwrite newer edits or revive deletions.
- Keep account deletion in authenticated server functions with shared storage-first cleanup; admin deletion verifies the caller's role under RLS and prevents deleting themselves through admin controls, while self-service deletion targets only context.userId and never bans the caller so partial cleanup remains retryable.
- Keep My Account under the authenticated layout and display the verified route-context identity; reuse the existing deletion dialog there so account access and deletion safeguards stay consistent.
