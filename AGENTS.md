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
- Sync filament profiles and custom filaments through authenticated per-user server functions with a 1.5-second debounce; keep guests local-only and preserve edits made while an account download is in flight.
- Keep account management in authenticated admin server functions; verify the caller's own role under RLS before loading the privileged client, prevent self-deletion, and remove storage through its API before deleting account rows and auth identity so failures remain retryable.
