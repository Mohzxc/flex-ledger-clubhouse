<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Membership rules (status, expiration, freeze, access decision) live in `src/lib/membership.ts` for display and in database functions (`check_in`, `record_payment`, `freeze_member`, `unfreeze_member`, `void_payment`) for enforcement; change both together. Why: the screen must never promise what the database refuses.
- Member status is always derived from dates, never stored. Why: a stored status goes stale when a day passes.
- Writes to subscriptions, payments and entry logs go only through those database functions; the tables have no direct write grants. Why: payment, expiry change and audit entry must succeed or fail together.
- `audit_logs` is append-only (trigger blocks update/delete); rows come from table triggers, plus `src/lib/staff.server.ts` for account actions. Why: SRS requires an immutable audit trail.
- Roles live in `user_roles`; use `is_staff()` / `is_admin()` in policies (they also require an active profile). Admin pages sit under `src/routes/_authenticated/_admin/`.
- Sign-in is username-based: `src/lib/usernames.ts` maps a username to an internal address. Public sign-up is off; accounts are created by an Administrator through `src/lib/staff.functions.ts`.
- All "today" maths use the gym's time zone (`Africa/Cairo`): `gymToday()` in code, `public.gym_today()` in SQL.
- Read queries are `queryOptions` in `src/lib/queries.ts`, called from the browser client under row-level security.
