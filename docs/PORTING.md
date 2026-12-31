# Porting Mailflare to Nuxt

The plan, the rules every thread follows, and the status board. Read [CLAUDE.md](../CLAUDE.md) first.

## Where things stand

The port is complete and deployed at https://mail.flytower.dev (Worker `flytower-mail`, Cloudflare
account Flytower). Every workstream below is ticked. `legacy/` (upstream's Next.js app at v0.5.4) was
deleted at cutover; it remains at `cee65a5`, on the `upstream` branch (upstream's `main`, synced daily) and at https://github.com/hieunc229/mailflare, and
paths below that start `legacy/` mean upstream's tree. `nuxt` is the default branch.

## Decisions (made by Matt unless marked)

- Open-source fork for Matt's own use. Full feature parity with upstream for users and admins.
- Cloudflare only. Dropped: the Node/Docker runtime, PostgreSQL/MySQL/libSQL, Backblaze B2 and S3,
  Resend and Amazon SES, and the paid licence gate (licensed features are always on).
- Nuxt (latest), Nuxt UI, bun. NuxtHub for the D1/R2/KV wiring.
- Address is https://mail.flytower.dev for good. No rename of the project is needed for now.
- Upstream is followed daily (Matt, 2026-11-12): see "Following upstream" below. Staying diffable
  with upstream on the server side (same file layout, same schema, same migrations) is what keeps that
  cheap. Staying merge-compatible with upstream's git history is not needed.
- The migration should complete without asking Matt anything. Make decisions, record them here.
- (Foundation) The app is a client-rendered SPA (`ssr: false`). It is a signed-in app; this removes a
  class of hydration and browser-API problems from a 40k-line port.
- (Foundation) Translations keep upstream's catalogue format and translator rather than
  `@nuxtjs/i18n`: flat dotted keys, `{var}` interpolation and `.one/.other` plurals do not map cleanly
  onto vue-i18n, and the server uses the same translator for emails and push.
- (Foundation) Sessions keep upstream's database-backed `ep_session` cookie rather than
  `nuxt-auth-utils` sealed cookies, so sign-out-everywhere, device keys, JMAP and the mobile apps keep
  working. `nuxt-auth-utils` is installed but unused; remove it unless a workstream finds a use.
- (Foundation) Upstream's migrations are kept as they are instead of being squashed, so a future
  upstream migration drops straight in.
- (Foundation) Route handlers were moved unchanged behind `defineNextRoute` rather than rewritten as
  idiomatic h3 handlers. Rewriting 208 handlers buys nothing for parity. Rewrite one only when you are
  changing it anyway.
- (Composing) The composer keeps upstream's contentEditable editor (`ComposeRichTextEditor`) rather than
  Nuxt UI's `UEditor`: TipTap's schema would drop the `data-mailflare-signature` and quote markers the
  signature swap and quote folding rely on, and would rewrite arbitrary email HTML in loaded drafts.
- (Composing) The composer's own validation errors use Nuxt UI toasts (`useToast`); the send toast with
  the undo countdown and subject link stays custom (`ComposeNoticeToast`), as upstream's was.

## Rules for every thread

1. **Branch from `nuxt`, PR into `nuxt`.** Name the branch after the workstream (`port/mail-reading`).
   Rebase on `nuxt` before opening the PR and whenever it conflicts.
2. **Merge your own PR** once CI is green (typecheck, lint, test, build) and you have exercised the
   pages in a browser against `bun run preview`. Matt asked for the migration to run without his input,
   so do not wait for review. Squash merge. Small PRs, merged often, beat one large PR: other threads
   are working in the same tree.
3. **Stay in your lane.** Each workstream owns the directories listed for it. If you need a change in
   someone else's (most often a shared component or the layout), make the smallest possible change in
   its own commit and say so in the PR description.
4. **Tick the status board** below in the same PR that lands the work.
5. **Never change API shapes** while porting UI. If an endpoint is wrong, fix the handler in a separate
   PR and note it under Deviations.
6. Every push to `nuxt` deploys to production. There is no real mail on it until cutover, but do not
   push something that does not build.

## How to port a page

1. Find the page in `legacy/src/app/(group)/<path>/page.tsx` and follow its imports into
   `legacy/src/components`. Route groups in parentheses are not part of the URL.
2. Create `app/pages/<path>.vue` (or `<path>/index.vue`) at the **same URL**. Dynamic segments keep
   their names: `[messageId]`.
3. Page meta replaces upstream's `<AuthGuard>` and layout nesting:
   ```ts
   definePageMeta({
     layout: 'dashboard',                 // 'auth' for sign-in style pages, omit for bare public pages
     nav: 'admin',                        // which sidebar: mail (default), admin, settings, calendar, drive
     auth: { role: 'admin', primary: true, feature: 'calendar', requireMailbox: true, mode: 'public' | 'guest' },
   })
   ```
   Map from upstream: `requireRole="admin"` is `role: 'admin'`, `requirePrimary` is `primary: true`,
   `requireFeature` is `feature`, `mode="public"` without `allowAuthenticated` is `mode: 'guest'`, with
   it `mode: 'public'`.
4. Inside the `dashboard` layout a page renders a `UDashboardPanel` with a `UDashboardNavbar` header.
   See `app/pages/inbox/index.vue`.
5. Data: `api<T>(url, { method, body })` from `app/utils/auth-client.ts` (throws `ApiError`), wrapped in
   `useAsyncData` for loads. Use `authFetch` when you need the raw `Response`. Upstream's React Query
   keys and its `window` events (`mailflare:messages-changed` and friends) become composables with
   shared state; keep the event names where other areas listen for them.
6. Strings: `const { t } = useLanguage()`, then `t('some.key', { count })`. Keys are in
   `server/lib/i18n/en.json`. Do not invent keys for strings upstream already has. A genuinely new
   string gets a new key in `en.json` only.
7. Pure helpers that upstream keeps beside components (`*-utils.ts`, `*-types.d.ts`) go in
   `app/utils/<area>/` and `app/types/<area>/`. Helpers already in `server/lib` are imported from
   `#lib/...`; that alias works in app code for files that are free of server-only imports.
8. Components go in `app/components/<area>/`. Nuxt auto-imports them as `<AreaName>`.
9. Nuxt UI first: `UTable`, `UModal`, `USlideover`, `UForm` with zod, `UDropdownMenu`,
   `UCommandPalette`, `UEditor`, `UChat*`, `UCalendar`, `UFileUpload`, `useToast()` in place of
   react-hot-toast. Icons are Lucide (`i-lucide-*`); upstream's icon names in
   `legacy/src/components/icons.tsx` are mostly Lucide-compatible.
10. Check it in a browser: `bun run seed:local`, `bun run build && bun run preview`, sign in as
    `admin@example.test` / `mailflare-dev`. Add or extend a Playwright smoke test in
    `tests/e2e/<area>.spec.ts` (Chromium is preinstalled; the verification workstream sets up the
    runner, until then keep specs self-contained).

## Workstreams

Sizes are lines of upstream React to port. "Owns" lists the directories a thread may freely change.

| # | Workstream | Upstream source | Owns | Size | Depends on |
|---|---|---|---|---|---|
| 1 | **Shell and shared UI** | `components/*.tsx` at the top level (sidebar, nav, mailbox selector, header search, branding and theme, account switcher, loading, new-message popup, PWA service worker), `components/ui`, `components/shortcuts`, `hooks/` (message counts, polling, realtime, app badge), `app/layout.tsx` | `app/layouts`, `app/components/app`, `app/components/nav`, `app/composables` (shared ones), `app/plugins`, `app/app.vue`, `app/assets` | ~8k | none; **start first** |
| 2 | **Sign-in and onboarding** | `app/(auth)`, `components/auth`, `lib/auth/webauthn` browser side | `app/pages/login.vue`, `register`, `setup`, `onboarding`, `forgot-password`, `reset-password`, `app/components/auth` | ~2.5k | none |
| 3 | **Reading mail** | `app/(dashboard)` folder and message pages (inbox, starred, snoozed, sent, scheduled, drafts list, archived, spam, trash, folders), `components/messages`, `components/message-actions`, `components/mail-search`, `components/follow-ups`, the email HTML sanitiser | `app/pages/{inbox,starred,snoozed,sent,scheduled,archived,spam,trash,folders}`, `app/components/messages` | ~8k | 1 for sidebar counts (can start in parallel) |
| 4 | **Composing** | `app/(dashboard)/compose`, `drafts/[messageId]`, `components/compose` (rich text editor, attachments, templates, undo send, read receipts, follow-up bell, AI review) | `app/pages/compose`, `app/pages/drafts/[messageId].vue`, `app/components/compose` | ~3k | none |
| 5 | **Settings: account and security** | `app/(settings)/settings` account, security, api-keys, app-passwords, and the matching parts of `components/settings` (passkeys, MFA, devices, password, profile, language, theme) | `app/pages/settings/{index,account,security,api-keys,app-passwords}`, `app/components/settings/account` | ~3.5k | none |
| 6 | **Settings: mail** | `settings/inbox`, `mailboxes`, `rules`, `auto-reply`, `import`, `export`, `import-export`, `(dashboard)/rules`, `(dashboard)/import-export`, rest of `components/settings` | `app/pages/settings/{inbox,mailboxes,rules,auto-reply,import,export,import-export}`, `app/pages/rules`, `app/pages/import-export`, `app/components/settings/mail` | ~3.5k | none |
| 7 | **Admin: email** | `app/(admin)` mailboxes, domains (the largest single area), routing, webhooks, spam-filter | `app/pages/{mailboxes,domains,routing,webhooks,spam-filter}`, `app/components/admin/email` | ~4.5k | none |
| 8 | **Admin: administration** | `app/(admin)` admin overview, accounts, api-keys, general, agent, ai-usage, activity, audit-logs, backups, branding. The licences page is not ported. | `app/pages/{admin,accounts,api-keys,general,agent,ai-usage,activity,audit-logs,backups,branding}` (admin `agent` settings page only), `app/components/admin/system` | ~3.5k | none |
| 9 | **Calendar and booking** | `app/(calendar)`, `app/book`, `app/c` (public booking pages) | `app/pages/{calendar,booking,book,c}`, `app/components/calendar` | ~2k | none |
| 10 | **Drive, contacts and assistant** | `app/(drive)`, `app/d` (public share page), `components/contacts`, `components/agent`, `(dashboard)/agent` review pages, `use-assistant-availability` | `app/pages/{drive,d}`, `app/pages/agent/{review,calendar-review}`, `app/components/{drive,contacts,agent}` | ~3.5k | none |
| 11 | **Server clean-up and tests** | Remove what the fork dropped and port upstream's unit tests | `server/**`, `shared/**`, `tests/unit`, `scripts`, `.github` | see below | none |
| 12 | **Verification and cutover** | Upstream's Playwright suite and a feature-by-feature check | `tests/e2e`, `docs`, `README.md`, root config | see below | all others |

Admin page URLs have no `/admin` prefix upstream (`/domains`, `/accounts`); keep them. Workstream 8's
admin `agent` page is `/agent`; workstream 10's are `/agent/review/[id]` and `/agent/calendar-review`.

### Workstream 11 in detail

- Delete the Resend and SES providers end to end: `server/lib/aws`, `server/lib/domains/resend-*` and
  `ses-*`, `server/lib/email/provider-intake.ts` and the non-Cloudflare branches of
  `outbound-provider.ts`, `server/handlers/api/inbound/{resend,ses}`, the admin `resend-key` and AWS
  credential endpoints, `domains/[id]/receiving/[provider]`, and the provider columns' UI. Keep the
  database columns (schema stays upstream's); the only valid values become `none` and `cloudflare`.
- Delete Backblaze/S3: `server/lib/storage/b2-*`, simplify `withStorage` callers, keep
  `/api/v1/storage` reporting R2 only.
- Remove the licence gate: make `getLicenseEntitlements` return everything enabled, delete
  `server/lib/licenses` network calls and `server/handlers/api/licenses`. Update the status board note
  for workstreams 1 and 8 (no licence indicator, no licences page).
- Remove dead Node-runtime and dialect branches (`isNodeRuntime`, `schemaDialect() === "mysql"`,
  `server/lib/runtime.ts` once unused, `server/handlers/api/inbound` relay webhook, SMTP notes).
- Self-update: upstream's admin update card dispatches a GitHub workflow that merges upstream. That
  cannot work for a rewritten fork. Keep the pending-migrations half (apply migrations from the admin
  card) and remove the upstream-merge half.
- Remove `nuxt-auth-utils` if still unused. Remove `server/lib/_app` by moving its three files to
  where their users are.
- Port `legacy/tests/*.test.mjs` (about 95 `node:test` files of pure logic) to vitest under
  `tests/unit`, dropping tests for deleted features (`b2-bucket`, `database-dialects`,
  `provider-aws-resend`, `aws-credentials-panel`). Tests for React components wait for the matching UI
  workstream; list them in the status board.
- Turnstile: create a widget for mail.flytower.dev through the Cloudflare API if the connector allows
  it, set `TURNSTILE_SECRET_KEY` and the public site key (runtime config, was
  `NEXT_PUBLIC_TURNSTILE_SITE_KEY`). If not, leave it off; sign-in works without it.
- Web Push needs VAPID keys (`legacy/scripts/generate-vapid-keys.mjs`). Setting Worker secrets needs
  Matt or a token; note it under Open items rather than blocking.

### Workstream 12 in detail

- Port `legacy/tests/e2e` and `legacy/playwright.config.ts` to run against `bun run preview` with the
  local seed.
- Walk `legacy/README.md`, `legacy/docs` and `legacy/changelog` feature by feature and confirm each one
  in the Nuxt app. File gaps back to the owning workstream's thread.
- Check the live deployment at https://mail.flytower.dev. This sandbox's network policy blocks that
  host; the Cloudflare connector can read Worker logs, D1 and build results, and Matt's browser can be
  driven if he has connected it.
- Cutover: delete `legacy/`, write the README, make `nuxt` the default branch (needs Matt, or do it
  through the GitHub API if the token allows), remove the `main` build trigger if any.
- First-run registration on production creates the primary admin and provisions flytower.dev on
  Cloudflare (DNS, Email Routing, sending). It asks for a password, so it is Matt's to do; leave it for
  him and say so in the final hand-off.

## Status board

Tick in the PR that lands it. Add rows for anything discovered.

- [x] Foundation: Worker entry, bindings, server port, migrations, shell, CI, deploy
- [x] 1 Shell and shared UI
- [x] 2 Sign-in and onboarding: login (password, TOTP/recovery code, passkey, passkey second factor,
  `?add=1`), first-run setup, onboarding, passkey setup links, forgot and reset password.
  `tests/e2e/auth.spec.ts`. Passkey ceremonies use `APP_URL` as the RP ID; local preview sets it to
  http://localhost:8787 (workstream 12), so they complete there too.
- [x] 3 Reading mail: every folder list and reader, custom folders, the drafts list, the split view, bulk and row actions, swipe on phones, follow-ups, the HTML renderer. Shared for others: `MessagesFolderPage` + `~/utils/messages/folder-configs`, `MessagesEmailHtmlRenderer`, `useConversationView` / `useTwoColumnReading` / `useLatestMessagesFirst` / `useShowFullRecipientAddresses` in `app/composables/messages` (for settings). Unit tests for `app/utils/messages` are left to 11
- [x] 4 Composing (`useCompose()` and `<ComposeHost>` in the dashboard layout; shared: `ComposeFollowUpMenu`, `ComposeScheduleSendSheet`, `~/utils/compose/*`)
- [x] 5 Settings: account and security
- [x] 6 Settings: mail
- [x] 7 Admin: email
- [x] 8 Admin: administration
- [x] 9 Calendar and booking
- [x] 10 Drive, contacts and assistant
- [x] 11 Server clean-up and tests
  - [x] Licence gate, Resend, SES, B2/S3, Node runtime, other dialects, self-update merge removed
  - [x] Unit tests ported: `legacy/tests/*.test.mjs` run under vitest as `tests/unit/*.test.mjs`
    (upstream's style, lint-ignored like other ported code). Helpers in `tests/unit/helpers` stand in
    for `better-sqlite3` and D1 (over `node:sqlite`), `cloudflare:workers` and `useEvent`; bundling
    tests go through `helpers/esbuild.mjs` so `#lib`, `#db`, `#handlers` and `~` resolve. Tests for
    deleted features were dropped, and assertions about the licence gate now assert there is none.
  - [x] UI test ports: upstream's component tests rewritten in vitest against the Vue code (same file
    names under `tests/unit`). App modules are bundled with esbuild and Nuxt's auto-imports are
    provided on `globalThis`; components are compiled with `vue/compiler-sfc` and mounted in jsdom
    with Nuxt UI stubbed (`tests/unit/helpers/app-module.mjs`). Changed or dropped on purpose:
    - `landing-account-auth`: dropped, `/` redirects to `/inbox` and there is no landing page.
    - `layout-mail-search-provider`: the provider checks are moot (search state is module level with no
      provider); only "useMailSearch works anywhere" and the debounce are kept.
    - `i18n`: the React provider, selector and SSR layout cases became `i18n-language.test.mjs`
      (`useLanguage` sets `<html lang dir>` on the client; the app does not server-render).
    - `message-selection-navigation`: mounts the real `MessagesSplitLayout` with the list, routed page
      and bulk bar stubbed, so it covers the layout owning selection and page, not the list rendering.
    - `domain-add-retry`: MX replacement is confirmed through a callback (a dialog) instead of
      `window.confirm`, and declining resolves null instead of throwing; the prompt-text cases are gone.
    - `compose-ai-review-behavior`: also edits the form while the review is open, since the port has
      nothing else that would trigger an autosave there.
    - `avatar-preview-skip`: moot, the progressive avatar is not ported.
- [x] 12 Verification and cutover
  - [x] Workers Builds previews: `previews` block against preview-only D1/R2/KV/queues
  - [x] Setup fix: Email Routing rules now target `CF_EMAIL_WORKER_NAME` (upstream hard-coded `mailflare`)
  - [x] e2e: Playwright runner (`bun run test:e2e`, CI job `e2e`), upstream's passkeys suite ported
    (`tests/e2e/passkeys.spec.ts`, its own account reset through the local D1), a sweep of every
    signed-in page for errors, 5xx and CSP violations (`tests/e2e/pages.spec.ts`)
  - [x] Parity walk (pages, API routes, lib, public files, scripts, docs, changelog): fixed missing
    security headers, leftover licence/Docker/Resend copy, Cancel focus on passkey removal; ported
    the recovery-link, VAPID and Takeout scripts; user docs moved to `docs/`
  - [x] Deleted `legacy/` after the UI test ports landed; `nuxt` is the default branch

## Shell conventions (workstream 1)

- The account and mailbox menu (`AppMailboxSelector`) sits in the sidebar footer instead of a header bar
  at the top right; there is no layout-wide header. Pages put `<AppNavbar :title search>` in their
  `UDashboardPanel` header: it adds the sidebar toggle, and with `search` the mail search box
  (`AppHeaderSearch`, bound to `useMailSearch`) and the DNS-skipped banner.
- `nav: 'settings'` shows the settings sections in the sidebar (upstream showed the mail sidebar plus a
  settings column), so settings pages need no navigation of their own. `nav: 'calendar'` and `'drive'`
  show app links plus a `#app-sidebar-extra` teleport target; workstream 10 adds `DriveNav` for drive.
- Shared client state: `useSelectedMailbox`, `useMessages`, `useMessageCounts`, `useMailSearch`,
  `useBranding`, `useShortcuts` / `useHotkeys`, with caches in `app/utils/messages`,
  `app/utils/folders/client.ts` and types in `app/types`. Page shortcuts go through
  `useShortcuts().registerShortcut` so they appear in the cheat sheet.
- The new-message popup is a Nuxt UI toast. Realtime, the session reset and service worker
  registration are client plugins.
- Mail sidebar rows reorder by press and hold (`NavReorderableList`, upstream's storage keys
  `mailflare:nav:layout` and `mailflare:nav:layout:folders`), including moving rows in and out of
  "More...". Reordering is off in the collapsed icon rail.
- Attachment card and viewer and the previous-message block belong to workstream 3
  (`app/components/messages`). Upstream's progressive avatar is not ported: `UAvatar` already shows a
  fallback until the image loads.

## Deviations from upstream

- (fork) Page layout follows upstream's (Matt, 2026-12-29): `AppPage` opens with a large `h1`, the description and the
  page's actions at its right, a small title sticks to the top once it scrolls away, and admin pages have the settings
  search in the top bar (`useAdminSearch`, `useSettingsFilter`; mark searchable blocks with `data-setting-block` or
  `data-setting-section`). The column keeps the fork's widths (`max-w-3xl`, `wide` = `max-w-5xl`), not upstream's
  1180px admin column. The admin menu takes upstream's order; the fork-only pages (Groups, Shared inboxes, Shared drives,
  Apps, Plugins, System) sit where they fit.
- (fork) Admin > Deliverability (upstream app-email 1.1) has no Resend and Amazon SES feed switches on its
  Blocking settings tab: the fork sends only through Cloudflare, so bounces come from delivery reports alone.
  The page lives in core (`app/pages/deliverability`) next to the other Email admin pages, and its charts are
  UChart.
- (fork) Drizzle 1.0 (Matt, 2026-11-15), while upstream stays on 0.x. Migrations are in Drizzle Kit
  1.0's folder layout: `server/db/migrations/sqlite/<name>/migration.sql`, configured by
  `drizzle.config.ts`. Write migrations with Drizzle Kit, not by hand (Matt): change the schema, run
  `bun run db:generate -- --name <what>` (a folder named `<timestamp>_<what>`, which sorts after the
  numbered ones), then `bun run db:bundle`. `bun run db:check` checks the folder and shows any
  ungenerated change. Hand-written SQL only where Drizzle Kit cannot express it (data moves, FTS,
  triggers): `bun run db:generate -- --custom --name <what>` makes an empty migration with the right
  snapshot.
  - The in-app runner, the bundle and `bun run seed:local` record each folder as `<name>.sql` in
    `d1_migrations`, the name it had as a flat file, so databases migrated before the move (production
    was at 0095) see nothing new. The generated `bundle.json` was byte-for-byte unchanged by the move.
  - `drizzle-kit up` could not do the move itself: it needs a 0.x snapshot for every journal entry
    and upstream kept only three (0000, 0010, 0080), the fork's hand-written 0087_oidc_provider and
    0088-0095 were never in the journal, and it renames folders to timestamps, which would have made
    the runner apply everything again. The files were moved by `git mv` instead, and the one
    snapshot (in `0095_mailbox_managers/`) is Drizzle Kit's own snapshot of the schema at that point.
  - Known differences between the schema and the SQL the migrations ran, kept as they were: the
    `messages_fts` tables (raw SQL, not in the schema); `users.kind` and `users_kind_idx` (declared in
    `server/lib/accounts/kind.ts` on purpose); `groups_name_idx` and
    `idx_api_keys_prefix` exist only in SQL; defaults of `backup_settings.enabled` (SQL false, schema
    true) and `mailbox_agent_settings.enabled` (SQL true, schema false); some unique constraints are
    named indexes in SQL. Drizzle Kit diffs against the schema snapshot, so none of these produce a
    migration unless the schema changes there.

- (fork) Directory and org chart (Matt, 2026-11-15; contacts plan phase 2). `/directory` lists every
  enabled person (not inbox or drive principals, not hidden), every group and every shared inbox, and
  everyone signed in can read it. Profile fields live in `user_profiles` and the instance settings
  (people may set their own title, department and manager; who is pinned at the top of the chart) in
  `directory_settings`, both from migration `20261115180146_directory_profiles`. They are separate
  tables so sign-in never reads them; `server/lib/directory/service.ts` treats them as empty until the
  migration is applied, and writes answer 503 `needs_migration`. A manager change that would make a
  loop is refused (409 `reporting_loop`); hidden or disabled managers are skipped when drawing, so
  their reports move up. API: `GET /api/directory`, `GET|PATCH /api/directory/people/:id`,
  `GET /api/directory/people/:id/avatar`, `GET /api/directory/groups/:id`,
  `GET|PATCH /api/directory/profile`, `GET /api/directory/org-chart`, `GET|PATCH /api/directory/settings`.
  The org chart draws with Vue Flow and dagre on wide screens and a UTree on phones. In mail, the
  contact card (`ContactDetailsTrigger`) shows a colleague's directory name, title and department, and
  the MCP server has a read-only `lookup_people` tool (scope `mcp:read`). Compose and calendar guest
  suggestions add colleagues (below saved and written-to contacts, above senders only heard from) and,
  in compose, groups, which add every direct member.

- (fork) All-day events (Matt, 2026-11-15) were the fork's own until upstream added them in 08c95b08. The
  fork's side table `calendar_event_all_day` is gone: migration `20261207070656_calendar_all_day_column`
  copies its marks into upstream's `calendar_events.all_day` (0116) and drops it. The API now answers
  `allDay: boolean`, as upstream does.

- (11) No licences. `/api/licenses/*` is gone, there is no licence indicator (workstream 1) and no
  licences page (workstream 8). Every licensed feature is on: `canForwardEmail`, `canCreateShared` and
  `canManageHosts` are always true for those who would have had them with a Team licence, and
  `GET /api/accounts` returns `seats: { limit: null, used }` (unlimited).
- (11) Cloudflare is the only mail provider. `/api/domains/{id}/sending` and `/receiving` accept
  `none | cloudflare`; their GET responses are `{ cloudflare: boolean }` (upstream also returned
  resend/ses keys). `POST /api/domains/{id}/receiving/cloudflare` sets up Email Routing (409
  `MX_CONFLICT` as before); its GET and other providers are gone. Removed endpoints:
  `/api/domains/{id}/resend`, `/api/domains/{id}/ses`, `/api/admin/aws`, `/api/admin/resend-key`,
  `/api/inbound`, `/api/inbound/resend`, `/api/inbound/ses`. The schema keeps upstream's
  `sending_provider`/`receiving_provider` enums.
- (Fork) Upstream added the **Anthropic** assistant provider in `5e0dfa6` (#287), replacing the fork's own
  (which also added 8,000 tokens of thinking room per call). The port takes upstream's code, except that
  the model list sends the key as `x-api-key` instead of a bearer token (`provider-models.ts`).
- (11) `/api/v1/storage` always reports `{ provider: "r2", configured: true, bucket: null, endpoint: null }`.
- (11) `/api/admin/update` is gone: the admin update card shows only pending migrations
  (`/api/admin/migrations`), since upstream's "merge upstream" workflow cannot apply to this fork.
- (12) Upstream's security headers (`getSecurityHeaders`: CSP without `unsafe-eval`, HSTS, COOP,
  frame, referrer and permissions policy, `X-Robots-Tag`) are applied to every response through
  `routeRules` in `nuxt.config.ts`; they were missing from the port.
- (12) Five strings that mentioned licences, Docker or Resend/SES (`admin.section.accounts`,
  `update.description`, `domains.descriptionManaged`, `adminKeys.perm.accountsDesc`,
  `adminKeys.perm.storageDesc`) were reworded in English; the other catalogues carry the English
  text for those keys until someone translates them.
- (12) `bun run auth:recovery-link` prints the D1 statements and link only (there is no
  `DATABASE_URL` path). `bun run preview` sets `APP_URL` to http://localhost:8787 so passkeys work
  locally.
- (11) `server/lib/_app` moved: `hooks-types` is `#lib/messages/message-types`,
  `email-html-sanitizer-types` is `#lib/email/html-types`, `rich-text-utils` is
  `#lib/compose/rich-text-utils`, and the `email-html-sanitizer` re-export is gone (use
  `sanitizeEmailHtml` from `#lib/email/html`).

- (3) Every folder route is a parent page (`inbox.vue`) rendering `MessagesSplitLayout`, with
  `index.vue` (the full list) and `[messageId].vue` (the reader) as children. In the split view the
  list is a resizable `UDashboardPanel` (`id="message-list"`) whose width the dashboard group stores,
  instead of upstream's per-user saved column width. Below `lg` the reader is single column with a
  back arrow, as when two-column reading is off.
- (3) Hovering a row warms the message detail cache only; there is no route payload to prefetch.
- (3) The "assistant open" state the reader reads is a placeholder (`useAssistantOpenState()` in
  `app/composables/messages/useMessageListContext.ts`, always false) until workstream 10 provides
  the assistant panel; swap it there.
- (3) Confirmations (delete forever, empty Trash/Spam, trash without unsubscribing) still use
  `window.confirm`, as upstream does. The scheduled-send banner reschedules from one popover on every
  screen size.

- (6) Settings → Inbox → Automatic response: the Save button also shows when the reply has just been
  switched off, so turning it off can be saved (upstream hid the button with the fields).
- `/` redirects to `/inbox` instead of showing upstream's marketing landing page.
- The realtime upgrade, email, queue and cron handlers live in `server/worker.ts`; behaviour is
  upstream's.
- (8) The admin overview's update card keeps only the database half (pending migrations). The
  upstream-merge half dispatched a GitHub workflow that cannot work for a rewritten fork.
- (8) No licence overlay or seat counter on /accounts, no licence-required state on /branding and no
  licences card on /admin: the fork has no licence gate.
- (8) /accounts/[id] is a parent route with Details, Password, Permissions and Mailboxes tabs in the
  panel toolbar, instead of upstream's side menu. The admin assistant page is `pages/agent/index.vue`
  so the review pages under /agent/* stay siblings, not children.
- (8) Browser `confirm()` prompts (revoke API key, restore backup) are Nuxt UI modals.
- Calendar and booking (/calendar, /booking) use the dashboard layout with `nav: 'calendar'`. The
  upcoming list is its own resizable `UDashboardPanel` on wide screens and a slideover (list button in
  the navbar) below `lg`, instead of upstream's phone-menu drawer. The Bookings/Calendar switch sits
  in the navbar. The booking editor is a `USlideover` rather than an inline side column. Confirmations
  (delete event, delete booking type) still use `window.confirm`, as upstream does.
- The calendar sends invitations from the mailbox selected in the switcher, read from the
  `selected-mailbox-id` localStorage key upstream's MailboxProvider writes (falling back to the
  primary mailbox), via `app/utils/calendar/mailbox.ts`. Switch it to the shell's mailbox composable
  once that exists.
- The passkey setup routes (`/api/auth/passkey/setup/{context,options,verify}`) fall back to the
  HttpOnly `ep_setup` cookie when no `token` is sent. Upstream's server-rendered `/setup/passkey` read
  that cookie and passed it on; the client-rendered page cannot. Requests that send a token are
  unchanged.
- (Workstream 2) Auth pages use `layout: false` and their own two-panel `AuthShell`, as upstream did,
  rather than the shared `auth` layout. `/setup`'s server-side branching (register, onboarding or
  redirect) is a page middleware over `/api/setup/status` and `/api/auth/me`.
- (Workstream 2) The Turnstile site key is runtime config `public.turnstile.siteKey`
  (`NUXT_PUBLIC_TURNSTILE_SITE_KEY` on the Worker) in place of `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. The
  widget is rendered by `@nuxtjs/turnstile` (wrapped by `AuthTurnstile`) rather than a hand-loaded script.
- `/api/setup/status` answers `hasAdminAccount: false, hasPrimaryDomain: false` on an empty database
  instead of a 500, so the client-rendered `/login` can send a fresh install to `/setup` as upstream's
  server page did.

- Admin email (7): the Domains page offers only Cloudflare and "not selected" for sending and receiving.
  Confirmations use a Nuxt UI modal (`useAdminConfirm`) instead of `window.confirm`/`prompt`; removing a
  domain still requires typing its hostname. The mailbox pages dispatch `mailflare:mailboxes-changed`
  instead of calling the selector's cache directly. Routing rule validation errors show the server's
  field messages instead of "Request failed".
- Settings (workstream 5): signing out a mobile device and revoking an API key confirm in a modal
  instead of `window.confirm`. The MFA QR code is rendered with qrcode's core and SVG renderer
  (`server/lib/auth/qr-svg.ts`) because its PNG renderer cannot load on Workers.

- (10) Drive uploads: `PUT /api/drive/upload/{id}` pipes the request body through a
  `FixedLengthStream` before `uploadPart`, because R2 rejects the stream Nitro hands the handler
  ("Provided readable stream must have a known length"). Request and response shapes are unchanged.
- (10) The email assistant is `AgentAside` (mounted in the dashboard layout) with its toggle in
  `AppNavbar`, shown only in the mail and calendar sections (`nav: 'mail' | 'calendar'`), as upstream
  showed it only beside mail and calendar. State lives in `useAssistant()`, which replaces
  `use-assistant-availability`; upstream's localStorage keys are kept. Assistant replies render
  through `marked` + DOMPurify with raw HTML and images dropped.
- (10) `ContactsContactAvatar` is a plain `<img>` with an initials fallback rather than upstream's
  progressive avatar, matching the shell's decision for `UAvatar`.
- (fork) Mailflare is an OpenID Connect provider for staff apps: migration `0087_oidc_provider`
  (tables `oidc_*` and `sessions.amr`), `server/lib/oidc`, `server/handlers/oauth`,
  `/.well-known/openid-configuration`, the Apps admin pages and an Apps tab on accounts. Upstream has
  none of this, so it never conflicts with a port. `completeLogin` takes the sign-in method (`amr`)
  and `/login` accepts `?next=/oauth/authorize?…`. See [oidc.md](oidc.md).
- (fork) Flytower branding: `primary: 'tungsten'`, `neutral: 'steel'` and IBM Plex in `app.config.ts` and
  `main.css`; the Flytower mark as `favicon.ico`, `favicon.svg` and `icon-*.png`; the default name is
  "Flytower Mail" (`DEFAULT_APP_NAME`, `DEFAULT_BRANDING`, the manifest) and migration
  `0088_flytower_app_name` renames installs still called "Mailflare". "Powered by Mailflare" stays.
- (upstream f4a17bd) Upstream's splash screen is not carried across (the Nuxt app has no first-paint
  splash), nor its `changelog/` entries or version bump. The Contacts page is also linked from the
  `NavApps` sidebar, not only the new apps menu. `tests/unit/message-actions-overflow.test.mjs`
  expects the 17px group divider upstream's a2a75fd introduced; upstream left its own test on 1px.
- (fork) Groups of accounts, phase 1 of the plan Matt approved on 14 Nov 2026 (groups within one
  instance, not separate workspaces). Migration `0089_groups` adds `groups`, `group_members` and
  `mailbox_group_access`; upstream's `mailbox_access` is untouched. `#lib/mailboxes/access` gives a
  member the highest of their direct grant and every group grant, for shared inboxes only, and
  `listSharedMailboxUserIds` feeds realtime and push. APIs: `/api/groups`, `/api/groups/[id]`,
  `/api/groups/[id]/members`, `/api/mailboxes/[id]/group-access`. Pages `/groups` and `/groups/[id]`; the
  Shared access card offers groups and people in one picker. Two behaviour changes from upstream: any
  admin with `canManageMailboxes` or `canManageUsers` (and the primary admin) manages any shared inbox's
  access and settings, not only the admin who owns it (`#lib/groups/permissions`); and every enabled
  account except the owner can be given a shared inbox, not only accounts the acting admin created.
  Creating and editing groups needs `canManageUsers`; any admin can read them. `group_members.role`
  (`member` / `manager`) is in place for delegated management, which is phase 2.
- (fork) Groups, phase 2. A group's managers (`group_members.role = 'manager'`, any account) add and
  remove ordinary members; only `canManageUsers` admins promote or remove managers
  (`authorizeGroupAccess` in `#lib/groups/admin`). Settings → Groups (`/settings/groups`, backed by
  `/api/groups/mine`) lets any account see its groups and, as a manager, edit membership. The Shared
  access card has a "Who has access" panel (`/api/mailboxes/[id]/access-summary`) that shows each
  person's effective permission and the routes that give it. Migration `0090_drive_group_shares` adds
  `drive_group_shares`; `#lib/drive/access` folds group shares into roles, "Shared with me" and the
  shared flag. The share dialog's GET response gains `groupShares` and `availableGroups` (additive).
- (fork) Groups, phase 3. A shared inbox can be owned by a group (migration `0091_mailbox_owner_groups`,
  `#lib/groups/ownership`, `PUT/DELETE /api/mailboxes/[id]/owner-group`). The owning group always holds a
  `full_access` row in `mailbox_group_access`, so the access resolver is unchanged; that row cannot be
  downgraded or removed while the group owns the inbox. When accounts are deleted, and again before they
  are purged, group-owned inboxes they hold move to the primary admin (audit `mailbox.owner_moved`)
  instead of going with the account. An inbox on a domain owned by a deleted account still goes with
  that domain.
- (fork) Nested groups. Migration `0092_group_subgroups` links groups as parent and sub-group, many to
  many (`#lib/groups/hierarchy`, `POST/DELETE /api/groups/[id]/subgroups`, admins who manage groups only).
  A grant to a group, for shared inboxes and Drive, reaches the members of every group beneath it at the
  same level; nothing flows up. The resolver uses recursive CTEs over `group_subgroups`. Links that
  would loop are refused, and deleting a group or removing a link only ends what passed through it.
- (fork) Standalone shared inboxes, phase 1 of the plan Matt approved on 14 Nov 2026. Each shared inbox is
  held by a hidden account of its own (`users.kind = 'inbox'`, id `inbox_<mailbox id>`, email
  `<mailbox id>@inbox.invalid`, passwordless) instead of the admin who created it
  (`#lib/mailboxes/principals`). Upstream keys stored mail, folders, contacts and mail settings by user id,
  so those now belong to the inbox with no query changes. People reach a shared inbox only through grants;
  its creator gets `full_access`. Migration `0093_inbox_principals` adds `users.kind` and converts existing
  shared inboxes in SQL: a holder per inbox carrying the admin's spam, trash and remote-content settings,
  a `full_access` grant for the admin, the admin's blocked and remote-content-allowed contacts copied,
  and inbound mail and folders re-keyed (drafts and sent mail stay with their author, as for any grantee).
  Hidden accounts are refused by sessions, sign-in, API and MCP keys, and left out of account lists, seat
  counts, group and inbox pickers, Drive shares, the who-has-access list and account deletion
  (`#lib/accounts/kind`). Any kind other than `person` is treated as hidden. `users.kind` is deliberately
  not in the Drizzle `users` table: `#lib/accounts/kind` maps it on its own and treats a database without the
  column as all people, so sign-in and the update card keep working until 0093 is applied. Deleting a shared inbox
  (admins who manage shared inboxes) removes its routing, disables it and marks its holder deleted, so the
  account purge clears its mail and R2 objects after the restore window. Invites and webhooks for a shared
  inbox now go to the inbox's own account, not the admin's.
- (fork) Standalone shared inboxes, phase 2. Deleting an admin who owns domains is refused (409) unless the
  same request transfers their data to an admin who manages domains, who then takes over those domains, so
  the purge no longer cascades to every mailbox on them. `GET /api/accounts` gains `ownedDomains` per
  account (additive) and the delete dialog requires such a recipient when any are listed. Deleting a domain
  that hosts an enabled shared inbox is refused (409) with the inbox addresses.
- (fork) Standalone shared inboxes, phase 3. Groups manage a shared inbox instead of owning it: migration
  `0095_mailbox_managers` replaces `mailbox_owner_groups` (rows copied), any number of groups per inbox
  (`#lib/groups/managers`, `POST/DELETE /api/mailboxes/[id]/managers` replacing `owner-group`). A managing
  group keeps a `full_access` grant that cannot be lowered or removed while it manages. `group-access` returns
  `managerGroupIds`, the access summary `managesInbox`, the group page `managed`. Anyone with full access to a
  shared inbox, not only admins, may now manage who has it (`getSharedMailboxForManager`). Admin → Shared
  inboxes (`/shared-inboxes`, `GET /api/shared-inboxes`) lists every shared inbox for admins who manage them,
  and `POST /api/shared-inboxes/[id]/restore` brings back a deleted one before its holder is purged.
  `moveGroupOwnedMailboxes` is gone: inboxes no longer belong to a person.
- (fork) Standalone shared inboxes, phase 4. A shared inbox's mailbox page has an Inbox settings card
  (`GET/PATCH /api/mailboxes/[id]/inbox-settings`, `{ spamProtectionEnabled, trashRetentionDays }`) that
  writes to its hidden account, because inbound spam checks read the mailbox holder and trash retention runs
  per message owner. Anyone who can configure the mailbox may change them; read-only access sees them.
  Renaming a shared inbox also renames its hidden account. Remote-content and other reading preferences
  stay per reader, and saving an attachment to Drive always puts it in the saver's own Drive.
- (fork) Shared drives, phase 1 of the plan Matt approved on 14 Nov 2026. A shared drive is a Drive tree
  held by a hidden account of its own (`users.kind = 'drive'`, id `drive_<nanoid>`, email
  `<id>@drive.invalid`, passwordless), so it belongs to nobody and survives every person
  (`#lib/drive/shared-drives`). Migration `0094_shared_drives` adds `shared_drives` (the drive's own
  storage cap, null for unlimited, admins only) and `drive_members` (a person or a group at `view`, `edit`
  or `manage`; nested groups count, downwards only). Every item in a drive is owned by its account, so
  uploads, previews, links and R2 keys are unchanged; `getDriveRole` adds the drive's members, and Manage
  is reported as role `"owner"` so clients keep their meaning. Owner-only checks (restore, delete for
  good, share, link, move) now ask for role `"owner"` rather than `owner_id`, which is the same thing for
  a person. Only admins who manage users create drives, and they manage every drive. A drive keeps at
  least one Manage member. Deleting a drive soft-deletes its account; the account purge removes its files
  after the restore window. `/api/drives`, `/api/drives/[id]` and `/api/drives/[id]/members` are new;
  `/api/drive/items` and `/api/drive/upload` take an optional `driveId` and listings gain an optional
  `drive` (additive). Until 0094 is applied the shared drive tables read as empty, so Drive works as before.
- (fork) Shared drives, phase 2. Items move between My Drive and shared drives with the bulk `move`
  action (new optional `driveId` for the top of a drive): editors move within a drive and into it, only the
  owner (a drive's managers) moves items out of a tree, and moving hands the whole subtree to the
  destination's account after checking its storage cap. File rows pin their `r2_key` before the owner
  changes, so nothing is copied in R2. `/api/drive/folders?drive=` lists a drive's folders, save-to-drive
  takes `{ driveId }`, and Admin → Shared drives (`/api/shared-drives`, `/api/shared-drives/[id]/restore`)
  lists every drive, deleted ones too, with restore inside the purge window.
- (upstream 2b58ed7) Upstream's `0087_message_invite_response` shares its number with the fork's
  `0087_oidc_provider`. The runner records migrations by full file name, so both apply; keep
  upstream's file names as they are rather than renumbering.
- (fork) UI consistency pass. Every signed-in page header is `AppNavbar`, so the assistant toggle and
  apps menu are on admin, Drive, Calendar and Compose pages too (upstream has them on mail pages only).
  Admin pages centre their column like settings pages. The phone Compose button is hidden on `/compose`,
  and mail lists leave room under it. Sent's empty state uses the new English-only key
  `folder.empty.sent` ("No sent emails") instead of reusing the inbox's "No emails".
- (fork) Plugin admin pages (upstream's `admin.plugins` slot, `2f80be0`): a plugin layer lists its page in its
  app.config.ts under `pluginAdminPages` (`{ title, app }`) and brings it as `AppScreen<Plugin>AdminPlugins`;
  `/admin/plugins/[id]` frames it and the admin menu lists it under its app. SpamLite is now a layer and its page is
  the former Spam filter page; `/spam-filter` redirects there. Activity switches show in a dialog from Activity and
  on Email's General screen (`AdminActivitySwitches`); text size is applied by `app/plugins/text-size.client.ts`.
- (fork) Settings modal (upstream's `settings-modal*`, Matt's choice on 2026-12-29). `?settings=<page>` on any
  signed-in page opens `SettingsModal` (mounted in the dashboard layout); old `/settings/...` addresses redirect to
  `/inbox?settings=...` (`app/pages/settings/[...path].vue`). Pages live in `app/components/settings/sections/` and
  read their sub page or id from `useSettingsModal()`, since the route is the page behind; `AppPage` draws a
  breadcrumb header there instead of a panel. Groups is a fork-only General page. Every plugin settings page is
  listed under Email, because the fork's `pluginSettingsPages` do not name an app. The inbox switcher moved from
  Account to the menu's footer, and the signature from Account to Inbox, as upstream has them. All subscriptions is
  `?settings=inbox/subscriptions/all[/<mailbox id>]` rather than upstream's `&view=list&mailbox=`, so the modal
  never leaves extra parameters on the page behind (`view` is Drive's and the org chart's); `parseSettingsParam`
  hands the rest of the path to the page as `detail`. Its results are success toasts, not an inline notice.
- (fork) One page layout. List, admin and settings pages render through `AppPage`
  (`app/components/app/Page.vue`): title and main "New …" button in the header, an optional one-line
  description, then a centred column. `AdminSystemPage` and `SettingsMailSettingsPage` wrap it. The New
  API key button moved from the page body to the header (its dialog opens through a `createOpen`
  model; New mailbox now swaps the list for upstream's in-page form, the title and button changing with it), and Contacts and Bookings lost their second, larger page title.
- (fork) Detail pages on the standard layout too: a mailbox's page is titled with its address and has a
  back button to Mailboxes (the address line above the cards is gone; the Shared and Primary badges
  stay), Settings → Account and a group's settings page use `AppPage`, and Compose centres its form.
  Page-level load errors on these pages are a `UAlert`.
- (fork) Contacts phase 1 (plan: https://claude.ai/artifact/KhbuMAYNE4FuxL1xwWSnmd). The Contacts page has
  Saved (`source = manual`) and Other tabs, pages with "Show more", and opens `ContactsDetailPanel` per
  contact; row buttons became a menu. `GET /api/contacts` takes optional `filter=saved|other`,
  `sort=suggest` (ranked, blocked left out; used by compose and the calendar guest field) and `cursor`, and
  adds `nextCursor`. `DELETE /api/contacts/block` unblocks. `DELETE /api/contacts` keeps a blocked or
  image-allowed row as an Other entry unless `forget=1`. The Gravatar lookup is removed (Matt's decision),
  so `server/lib/contacts/gravatar.ts` and `ContactInput.lookupAvatar` are gone.
- (upstream 5330fa4..be81a41, ported 19 Nov 2026) Undoable message actions (c738d9c): the server side is
  upstream's (`/api/messages/actions`, `#lib/messages/actions/*`, migration
  `0088_message_action_undo_claims`, the claim pruning on every cron). The client is simplified:
  `app/utils/messages/message-action-client.ts` keeps the request, the read-state cache patch and
  upstream's undo toast queue (`MessagesUndoToasts`), but not upstream's SWR field store, membership
  store, pending overlays or tombstones (`field-store`, `membership-store`, `list-membership`,
  `undo-store`, `executor`). A move refreshes the list from the change event instead of removing the
  row optimistically, and an open reader is not patched by a pending overlay. Their React tests are
  dropped with them. Compose notices keep the Nuxt UI toaster's position rather than moving to the
  bottom left.
- (upstream 06799fd) The split layout owns the one folder list: `MessagesSplitLayout` renders
  `MessagesFolderPage` for the folder and its open messages (hidden, not unmounted, while a
  single-column reader covers it), and the folders' `index.vue` pages render nothing. `FolderPage`
  keys its `UDashboardPanel` on compact/full, so the resizable width is set up afresh while the
  component and its loaded rows survive.
- (upstream 61a3152) Folder-aware row actions are `MessagesRowActions` with `compact` (a pill with the
  primary action and a `UDropdownMenu`) on desktop rows with a fine pointer. Upstream's JSDOM test is
  dropped.
- (upstream e4fff61) Turnstile loader and icon fixes do not apply (`@nuxtjs/turnstile`, Iconify). The
  takeout import already aborted on unmount and the auto-reply save button already showed when switched
  off (7a1828c).
- (upstream 48ed51c, b7eee1f and Resend/SES parts of others) Not ported: Resend and SES are not carried.
  Upstream's `publishMx` tests are dropped from `domain-mx-restore` for the same reason.
- `scripts/upstream/port-test.mjs` now also maps `after`/`before`, `@/` ids inside regex filters,
  `new URL("../", import.meta.url)` roots and `better-sqlite3` (to `node:sqlite` with D1's value codecs
  via `d1Drizzle` in `tests/unit/helpers/fixtures.mjs`).
- (upstream be81a41..dd5df0d, ported 22 Nov 2026) Auto update (cec33ee and follow-ups: `/api/admin/update`,
  `#lib/update`, the admin update card's install button, migration `0089_auto_update`'s use) is not ported:
  Workers Builds deploys every push to `nuxt`. The migration is kept so the schema and ledger stay in step
  with upstream.
- (upstream be81a41..dd5df0d) `expectedRequestOrigin` (`#lib/auth/origin`) is Workers only: the origin is
  `new URL(request.url).origin`. Upstream's `APP_URL` and Host/`x-forwarded-proto` handling serves its
  Node server; those tests are dropped from `mutation-origin`.
- (upstream be81a41..dd5df0d) `listMailboxSenders` (`#lib/mailboxes/access`) is the fork's own: owner plus
  delegates from `listSharedMailboxUserIds`, enabled users only, ignoring standalone inbox principals,
  filtered by `getMailboxAccessLevel(...).canSendOnBehalf`.
- (upstream bbaf92b) Calendar overrides, tombstones and per-occurrence replies are read through
  `readOptionalTable` (`#lib/database-errors`), so the calendar keeps loading before migration
  `0092_calendar_invite_complete` is applied. Invitations keep the fork's all-day events: the outbound ICS
  writes `VALUE=DATE` for DTSTART/DTEND, RECURRENCE-ID and EXDATE when the event is all-day.
- (upstream bbaf92b) The invite card's delayed send and Undo use a Nuxt UI toast. A waiting answer is sent
  when the card unmounts or the message changes, and with `keepalive` on `pagehide`; upstream's
  sessionStorage resume after a reload is not carried.
- (upstream e666bc1) PWA: the maskable and apple-touch icons are drawn from the Flytower mark (full-bleed
  `#1B2231`), `public/offline.html` carries the Flytower name and mark, and the manifest stays the static
  `public/manifest.webmanifest` with the fork's colours. Safe areas: `viewport-fit=cover` in `app.vue`,
  the `safe-area` utility on `body` (pages that scroll) and on the fixed `UDashboardGroup` and its mobile
  sidebar drawer, rather than on each layout.
- (upstream e809c01) The shared hotkey sequence lives in `app/utils/shortcuts/hotkeys.ts`
  (`createSequenceState`; `useHotkeys` passes one module-level state). The template dialog submit and
  dialog Tab-trap fixes do not apply (Vue teleports do not bubble events to the composer form; `UModal`
  manages focus). Their React DOM tests (`compose-ui-behavior`, `dialog-focus`,
  `hotkey-shared-sequence`, the composer Escape test) are dropped; the shared sequence is tested in
  `tests/unit/app/shell.test.ts`.
- (upstream be81a41..dd5df0d) Inbound mail that fails because the schema is behind (a migration not yet
  applied) is retried slowly (`settleFailedInboundMessage`, 300 s delay, `max_retries: 12` on the inbound
  queue), so a deploy that lands before its migration does not lose mail.
- (upstream be81a41..dd5df0d) Dropped with the Node runtime, Resend/SES, B2/S3, relay and the licence gate:
  44c8750, 174e66b, b960a5b, d195d13, 8e500d9, 2307005, fa2175a, 257d955, 69a9c7c, and their tests. The
  reauth UI tests read the Vue pages and `api()` utils instead of upstream's React files.
- (upstream dd5df0d..74de052) Dropped as non-Cloudflare: Vercel deployment (82843c0: `api/internal/*`,
  `api/queues`, `api/uploads`, `api/inbound/upload`, direct-to-storage uploads, `isVercelRuntime` branches,
  the realtime poll fallback), Coolify (74de052), the Resend and SES deliverability feeds and
  `api/provider-events/*` (44d7a14), and the auto update job. `#lib/uploads/direct` is a stub that
  always posts to the Worker. App passwords count as sent over a secure transport when the request is
  HTTPS or loopback (no `x-forwarded-proto` trust needed on Workers). The Deliverability settings
  answer reports `feeds: { resend: false, ses: null }`.
- (upstream dd5df0d..74de052) `server/worker.ts` runs the MTA-STS host guard first, then CalDAV/CardDAV
  (`/.well-known/caldav`, `/dav/*`, rate limited by the new `DAV_RATE_LIMIT` binding), before Nitro.
  The email handler passes all headers to routing and does not forward DMARC/TLS reports. The queue
  gives each batch one report-parsing budget. Cron runs the frequent jobs every 5 minutes and the
  daily jobs plus the OIDC grant purge at 02:00 UTC.
- (upstream a45ce50) `EmailClientsSettings.vue` is gone; Settings > App passwords is
  `AppPasswordsSettings.vue` (protocols, mailboxes, step-up, QR for JMAP). API keys with the `jmap`
  scope ask for the same step-up.
- (upstream 5a1466a) Imported contact details show in the contact popover and the Contacts page
  slideover (`ContactsImportedDetails`). The slideover treats an imported contact as saved.
- Tests from this range that rendered React components were rewritten against the Vue code:
  `contacts-imported-details` (Vue server renderer), `mailbox-options-owner` (the composable module),
  `promotions-rtl-classes` (the Vue files that exist). `drive-import-routes` allows five queries per
  request (the fork's session lookup adds one).

- (upstream 74de052..b3ab466, the security release 0.5.7) Server fixes are carried across with these
  fork readings:
  - Message authentication (6cca4b3) reads only Cloudflare's results: mail reaches this installation
    only through Email Routing, so the SES trace branch is gone.
  - The realtime upgrade in `server/worker.ts` and `RealtimeHub` (19b8b19) check the session as well
    as the user, and the hub closes sockets whose session has ended.
  - The forwarding loop marker (59a81fa) is checked against the message's headers in the email handler.
  - Seat licences, Vercel upload sizes, Node DNS lookups, the updater pinning (8222232), the Node
    mailer Message-ID change (9933584) and Resend/SES intake checks are not ported, as those parts are
    not in the fork.
  - The IMAP import tests stub the DoH lookup that `assertSafeImapHost` now makes, so they run offline.
- (upstream 9ab817b, 587f362) Changing the password when a second factor is required, creating any
  API key that is not calendar-only, an admin API key, and transferring the primary admin each ask for
  the step-up dialog first.
- (upstream 8ce2c0d, d0cf010) Drive lists unfinished uploads in My Drive (`DrivePendingUploads`) and
  flagged email attachments download only after a confirmation; Nuxt UI items use `onSelect` rather
  than an `onClick` on a link.
- (upstream b69a2ec, 2f1ac7d, a34535b) Upstream's new design system, its `ui/` primitives, the
  toolbar pattern for message actions and the loading transition change are visual only and not
  ported: the fork uses Nuxt UI. The same goes for the restyled activity, settings inbox and message
  source screens.

- (upstream b3ab466..4bfd814) Domains (de4e10e, a94e914, 793fd3b): the primary domain, scheduled domain
  removal with a choice per mailbox (`DomainRemoveDialog`), "Keep domain", "Set as primary domain" with
  the login email offer (`DomainSetPrimaryDialog`, then the step-up dialog) and "Recheck DNS" are ported.
  Upstream's setup redesign is mostly the Resend, Amazon SES and AWS credential sections, which the fork
  does not have; `#lib/domains/platform` always answers Cloudflare with the Email binding, the receiving
  `GET` for Resend/SES is gone, and the setup snapshot never reports a Resend key or AWS details. The fork's
  shared-inbox check still runs before a domain removal is scheduled.
- (upstream 5d883f8, a20b473) The Assistant's new tools run on the server. The app shows the email batch
  card for `propose_emails`, approvals for the change tools (star, snooze, move to folder, follow-up,
  inbox rule, unsubscribe, save template, note) and the new welcome prompts; the "current email" chip is
  gone, as upstream removed it. `search_docs` reads `server/lib/agent/docs-bundle.json`, generated by
  `scripts/generate-docs-bundle.mjs` from `docs/` and `docs/usage/` (upstream's usage guides, licence
  notes removed) during `db:bundle`; PORTING.md and architecture.md are left out.
- (upstream 12f7e9d) `refreshPlannerStatistics` drops the dialect check: D1 is the only database.
- Not ported from b3ab466..4bfd814: the Node HTTP header limit (47eb90a), the Resend/SES relay header
  change (b33fc54), upstream's deployment docs, and the design-system tweaks.

- (upstream 4bfd814..df2bcf4) MCP `approve_send` (ef40d4a..1f2a349, f180973): ported, with the per-key
  "Allow this key to approve its own sends" switch on Settings > API keys (step-up to turn on). Migration
  0109 adds `api_keys.can_approve_own_sends` and `agent_draft_metadata.creator_mcp_key_id`. Until it is
  applied, MCP drafts are saved without their creator (so they still need human review) instead of failing;
  turning the switch on fails until then. Upstream's MySQL refusal is gone (D1 has the single-send index).
- (upstream 96111736) Signing in reads the session and then the account, on the primary, as two queries
  rather than upstream's join: D1 rejects a qualified column that a pending migration has not added, and a
  join qualifies every `users` column, which would stop everyone signing in before a migration.
- (upstream aae3ef0, f19c3c5, ee3189f) Backups stream to R2 and a restore takes a safety backup first;
  `/backup-recovery` (an SPA page, which asks the fork-only `GET /api/backups/recover` whether
  `BACKUP_RECOVERY_SECRET` is set) restores that copy after a failed restore. Migration 0110 adds
  `backup_restore_state`; a restore refuses to start until it is applied. The D1 query limit always
  applies (upstream lifts it for Node and external databases). The fork backs up 13 more tables than
  upstream, so the streaming test allows up to 110 queries rather than 80.
- (upstream 96a8c8d, 15cd35a) Inbound retries back off from 10 s to 1 h and the last attempt copies the raw
  mail to `dead/` (`settleInboundFailure` in `server/worker/utils.ts`); raw mail is swept after 29 days.
  If that copy fails, the job goes to the `mailflare-inbound-dlq` dead-letter queue (created 2026-12-06,
  14-day retention); use its `rawR2Key` to find the original and requeue it.
- (upstream baf18e6) `/.well-known/jmap` answers POST and OPTIONS; App passwords shows the JMAP session URL.
- Not ported from 4bfd814..df2bcf4: Resend replay markers in the sweeper (and their test), the Node SMTP
  auth shape test, `scripts/approve-send-smoke.ts`, upstream's Docker/database docs, and the React test of
  the API key switch.

- (upstream df2bcf4..0955fb28) Conversation labels (15a1f2b7, aca86d0f): folders became labels that stay on the
  conversation. `/labels/:id` lists the inbox filtered by label and `/folders/:id` redirects there; the
  reader, list rows, message actions (a labels dialog), the sidebar (drop to label) and bulk "Move to" use
  labels. Migration 0111 adds `conversation_labels`, moves mail out of folders and labels it. Until it is
  applied, label lists are empty, applying a label answers 409 and backups skip the table.
- (upstream 11eb86d6) Auto-responder window: the server and API take `autoReplyStartAt`/`autoReplyEndAt`
  (upstream has no screen for them either). Migration 0112 adds the columns. Every read selects them
  unqualified (`#lib/mailboxes/auto-reply-window`), so the mailbox list, routing and the responder keep
  working before it is applied, and a mailbox save drops them instead of failing.
- (upstream 0955fb28) Uploads above 1 MB use the R2 multipart endpoints with per-file progress; files the
  message cannot carry show as download cards at the end of the body. The admin General page is upstream's
  redesign (saves on change, direct-attach limit, link expiry, CardDAV switch). Migrations 0113 to 0115 add
  the `app_settings` columns; until they are applied the defaults apply (CardDAV follows CalDAV), saving
  General answers "Apply pending database migrations first", and a restore drops the newer columns.
- (upstream d62a8953) Mailbox, alias and account names may not contain `+`; the fork's alias tests now
  expect 400 for tagged names. The JMAP oversized-upload test uses 101 MB since the cap is now 100 MB.
- Not ported from df2bcf4..0955fb28: the licence body fix (0d6e0f3e) and its test, upstream's
  design-system Heading/Field changes, and unused-export clean-ups (271ae1ed, 059865f2) for React files the
  fork does not have. Translations whose placeholders no longer match English were dropped so English shows.

- (upstream 0955fb28..8ff3d2b) CalDAV/CardDAV writes, custom repeats (RRULE), repeat end options and all-day
  events (63930da7..08c95b08). Migrations 0116 to 0118 add columns to `calendar_events`, `dav_changes`,
  `contacts` and `dav_collections`. Until they are applied, `#db/pending-columns` (fork-only) keeps every
  calendar and contact write working: the worker entry checks once per isolate (again each minute while
  any is missing) which of those columns exist, inserts and updates leave the missing ones out, and reads
  map D1's column-name literal to the default. All-day events show as midnight-to-midnight events and
  CalDAV/CardDAV writes find nothing to update until then. Applying migrations clears the check.
- (upstream 8c932a72) Contacts API edits mirror into the address book; the Gravatar import upstream added
  to contact creation stays out (Matt's earlier decision). The fork's keep-row-on-delete logic runs after
  the card is removed.
- (upstream 53d9137b, 4a28a2eb) App passwords shows the calendar and contacts sync panel
  (`DavSyncPanel.vue`) and offers the Apple profile download after a DAV password is created.
- (upstream 6e77ea71) Bookings moved from the calendar header switch to the apps menu, as upstream did; the
  booking page shows its title in the top bar. `DAV_WRITE_RATE_LIMIT` (namespace 1005) is bound.
- Tests: the fork's `dav-reports` budget is 13 statements (one more read of the CardDAV switch); the React
  test of the sync panel is not ported; upstream's tests that compared node:sqlite rows copy them first.
- Not ported from 0955fb28..8ff3d2b: the Hugeicons-to-Phosphor switch (bff05074; the fork uses Lucide via
  Nuxt UI), PostgreSQL/MySQL migrations, `docs/caldav-carddav.md` and `scripts/dav-smoke.mjs` (Node self-host
  material), and the React-only dead-code removals (3087c215).

- (upstream 8ff3d2b..12ab561) Faster inbox, counts and message open (9fb81534, e43f8721): counts run their
  queries in parallel, label lookups start from the labels, and `getMessageWithAccess` reads a message and its
  mailbox in one query. In the fork that join selects the mailbox through `mailboxRowColumns()`, so the 0112
  columns cannot fail it, and the shared-inbox check stays the fork's (groups, no team-sharing switch).
  Migration 0119 only adds indexes (`messages_starred_idx`, a covering `messages_thread_idx`), so nothing
  waits on it; `planner-statistics` no longer expects the thread lookup to miss its index without statistics.
- (upstream 332612e5) On phones, fields use 16px text so iOS does not zoom on focus, and the compose sheet
  measures `documentElement.clientHeight` so it stays above the keyboard.
- Upstream's settings redesign dropped strings the fork's settings screens used (explicit Save buttons,
  section headings on Settings > Inbox, routing stats); they stay in `en.json` and show in English elsewhere.

### UI backlog from upstream 7da7304..f6cab0d (0.7.0 to 0.7.2) and the 29 December app releases

- Nothing left from this range. (Email's hidden select box on empty Inbox sections, `c75ec9f`, has nothing to change
  here: the fork's inbox has no Unread and Everything else sections.) The General admin pages of Booking, Calendar,
  Contacts and Drive are done at upstream's addresses (`/admin/apps/app-<id>/general`).

### UI backlog from upstream 6bd59fe..7da7304 (0.6.6)

- Apps owning their settings screens (`8e53281`), the rest of it: the user settings menu built from each app's
  `mailflare.app.settings`. The General screens for Booking, Calendar, Contacts and Drive and the admin menu's app rows
  are done (`NavAdminApp`, listed by hand in `NavAdmin`), as is Email's General screen at upstream's address
  `/admin/apps/app-email/general`. The fork's apps keep their own screens (`AppScreen<App><Screen>`); `/api/apps`
  now also returns `on`, the apps the installation has on.
- Settings navigation (`4277d1b`) is done in the settings modal's menu
  (`app/utils/settings/modal-nav.ts`: Password on its own, Access with its sub pages, apps under Extensions), and the
  tidier domain setup page (`f30b545`) on `/domains/<domain>`: status sections with a service menu, the DNS records
  table with Automatic and Custom modes, and the tracking pixel row with its Set up button for the Worker hostname.
  Upstream's "Ignore check" on a domain is not in the fork's server yet.

### UI backlog from upstream 9be9f9e..6bd59fe (0.6.5) and the 21 December app releases

- Admin pages rework (`0e89308`): done. The update banner counts waiting database migrations (the fork's only
  updates; the Updates views themselves are not ported, see below) and opens the update card, now on System. Sticky
  page titles, primary actions beside the title and the admin menu order are done in `AppPage` and `NavAdmin`. Toolbar menus keeping items at the end (`a353866`) is done in the reader toolbar.
- Email 1.0.3 and 1.0.4 (`7927f97`): done. The label menu (a checkbox menu with coloured tag icons, from the toolbar
  button and as a submenu in the overflow menu; Create label opens the dialog), the reading layout menu and the bulk bar in the reader toolbar's row (`MessagesReadingLayoutMenu`,
  `MessagesEmptyPane`), Move to and Folders below Show original (`34d60d5`, also `a353866`), the open folder as an
  `in:` in the search box and no Trash count (`e745634`), and the tidier sender line (`275601e`). The normal left
  menu in the `mail.navigation` slot (`64a1b3c`) does not apply: the fork's unified inbox sidebar stays.
- Nothing else here: Drive's active menu item is semibold (`c83d8db`). The Unified inbox menu's changes (`916a712`,
  `6391595`: filled active icon, row dividers, settings menu outside the box, the normal menu for one inbox) belong
  to upstream's plugin sidebar; the fork keeps its own unified inbox sidebar, which already has the divider, and
  Lucide has no filled icons.

### UI backlog from upstream 45e894a..9be9f9e (0.6.4)

- Nothing left. Toolbar overflow menus (`c6aca83`) are in the reader toolbar; white dialogs and neutral menu hovers
  (`9be9f9e`, `4849878`) are Nuxt UI's defaults here, and "New user" is in. Plugin settings pages (`ba1edaa`) already
  draw their own boxes: the settings modal renders a plugin's screen without a frame.

### UI backlog from upstream 8ff3d2b..12ab561

- Settings modal redesign (6435fb97, c89ce3d8, 867a88a3): done. `SettingsMailSettingRow` is upstream's
  two-column `SettingRow` (dividers between rows from `main.css`; `data-section-body` marks the container whose
  first row has none), `SettingsEditableRow` is `EditableRow` (value and pencil, Save and Cancel in place), the
  first section of a page hides its heading, and Account (name, recovery email, language, time zone), the
  signature, auto-reply, remote content and spam strictness save as you change them. Upstream's picture choice
  pickers are only on its Appearance page, where the fork keeps menus. The phone part (c89ce3d8) is done too: toasts
  at the top on phones (bottom left otherwise), no Compose button while the assistant is open, switches beside
  their labels and full-width fields; the settings modal was already full screen there.
- Opening messages and replies without waiting (324ca78c) and prefetching menu pages and rows (6eb6f08e): done.
  `prepareReplyDraft`/`prepareForwardDraft` and `useCompose().openPreparedDraft` open the composer filled at once;
  autosave, send and delete wait for the draft's save. The split layout already drew the reader from the URL, and
  6eb6f08e is Next's router cache: Nuxt already prefetches the code of visible links and the mail lists keep their cache.

### UI backlog from upstream 0955fb28..8ff3d2b

- Custom repeat dialog (75d1a342, 08c95b08): done. "Custom…" in the editor's repeat menu opens upstream's
  "Custom recurrence" dialog (every N units, monthly by date or weekday, ends never/on/after); a repeat with such a
  shape shows as "Custom…". Rules made in another app still show as "Custom repeat" and are kept, not edited here.
- Starred and label view fixes (790bcb80): done. Every list row has a star button showing its real state (a
  small star by the time on phones), Starred has no count, the reader's previous and next stay inside the open
  label, and a minimised composer opens again from its bar. The assistant toggle already worked here. The start-up
  part of 6465bbe5 (settings pages loaded one by one) is how the settings modal already loads its sections.

### UI backlog from upstream 4bfd814..df2bcf4

- Message reader request reduction (c8eba9b): the reader asking `/api/messages/:id?view=reader` for the
  thread with deferred bodies, `?view=body` for a collapsed card, and the app loading mailboxes with
  `?view=selection` and sender addresses with `?view=senders`. The endpoints are ported and the current
  app keeps using the full responses, so this is a speed-up only.

### UI backlog from upstream dd5df0d..74de052

The server side of every commit in this range is ported; these screens are not yet, and their
endpoints work without them. Util modules already ported are listed so the screen can use them.

- The domains page changes from dd11cbe: done (MTA-STS and TLS tabs on Deliverability, `MtaStsModal`).
- Settings > Import, Google Takeout for Calendar, Contacts and Drive (a8f6cab, 5a1466a, 546c8ae): done.
  `SettingsMailTakeoutDataImport` scans the files and shows `SettingsMailTakeout{Calendar,Contacts}Card`; the Drive
  card is Drive's screen `AppScreenAppDriveTakeoutDrive`, so a build without Drive has none.
- Message list and details revamp with folder editing (06ffa4a): done except the windowed list pages. Folder
  editing in the nav (a pencil on hover opens the label dialog, in the mail menu and the unified inbox menu), the
  invitation marker on rows, the message total in the list header, the details popup beside the recipients
  (`MessagesMessageDetailsPanel`) and the redesigned invitation card. The empty pane, skeleton and reading header
  button were already ported. The fork keeps its paged list rather than upstream's windowed one.

## Apps and plugins (upstream 0.6.0)

Upstream 0.6.0 (25f2bf3..50a08ef) split Mailflare into a system plus **apps** and **plugins** in `packages/plugin-*`.
Matt chose to adopt the layout (2026-12-13) with the eight-phase plan in
https://claude.ai/artifact/YDtszGSR41eCvmynVCFE9W. Status:

| Phase | What | State |
| --- | --- | --- |
| 1 Foundations | workspaces, SDK, app layers, resolver, migrations 0120/0121, host, registers, availability, system mail, `port.mjs` | Done (this section) |
| 2 Admin → Plugins and System | switch off/on, remove, remove data, check page, plugin migrations ledger | Done (below) |
| 3 Contacts | handlers, import, CardDAV area and screens in `packages/plugin-app-contacts`; `dav.areas` register | Done (below) |
| 4 Calendar + Booking | handlers, reminders, tools (tools register), `calendar.v1`, Booking's own `bookings`, screens in `packages/plugin-app-{calendar,booking}` | Done (below) |
| 5 Drive | handlers, registers and screens in `packages/plugin-app-drive`, with shared drives | Done (below) |
| 6 Calls | Calls app, `meetings` service, Cloudflare Realtime provider, "Add a video call" on events, `/system/[appId]` | Done (below) |
| 7 Email + Launcher + landing | Launcher, landing rule, read-receipt plugin, Email's server code and screens; Email can be switched off | Done (below) |
| 8 per-app backup and catching up | per-app backup and restore (below); then the port from 50a08ef and the daily routine | In progress |

How it is built here:

- **Bun workspaces.** `packages/*` are workspaces, linked from the root `package.json` (`workspace:*`), so
  `@mailflare/plugin-sdk` and `@mailflare/plugin-app-*` resolve like upstream's npm workspaces.
- **SDK.** `packages/plugin-sdk` is upstream's, with `.`, `./platform`, `./video` and `./host/*`. Left out:
  `./ui` (React; app screens are Vue in each layer), `./aws` (no S3/SES here) and `./mail` (its contract names
  Resend, SES, SMTP and IMAP modules the fork dropped; it comes back with the Cloudflare mail connector in phase 7).
  `isMissingTableError` comes from `server/lib/database-errors`.
- **Host surface.** `host-surface.json` is upstream's list, unchanged. `scripts/generate-sdk-host.mjs` writes a
  facade `packages/plugin-sdk/src/host/<path>.ts` (`export * from "#lib/<path>"`) for each entry that is a server
  module here, so app code ported from upstream keeps its `@mailflare/plugin-sdk/host/...` imports. React modules
  get none, and modules not ported yet get one once they exist (`--verbose` lists them). The facades are generated
  (gitignored) by `bun run prepare:gen`.
- **Apps are Nuxt layers.** Each `packages/plugin-app-*` has upstream's manifest (`mailflare` in `package.json`),
  `src/index.ts` (`definePlugin`) and a `nuxt.config.ts`, which makes it a layer. `nuxt.config.ts` extends the
  layers of the apps in the build (`resolvePlugins().layers`). An app's pages, components and composables go in
  its layer's `app/`, its server code in `src/` as upstream has it. In phase 1 they are empty: everything still
  lives in the system layer.
- **App routes.** An app package moves its handlers to `src/routes/...` with upstream's `src/routes.ts` (a default
  export mapping each path under `/api` to a route module). `bun run routes:generate` reads that map and writes
  gitignored stubs into the package's own `server/api/`, mounted with `defineNextRoute` like the system's. Nuxt scans
  a layer's `server/` only when the layer is extended, so an app left out of the build brings no routes. Package
  code keeps upstream's `next/server` and `next/headers` imports: nuxt.config.ts and vitest alias them to
  `server/lib/http/next-compat.ts`, and `port.mjs` leaves them alone under `packages/`.
- **App code reaches the system only through the SDK.** Package code (server and screens) imports system modules
  as `@mailflare/plugin-sdk/host/...`, never `#lib`/`#db`/`~` paths of the system, except `~/utils/...` helpers of
  the shared app shell in screens. Fork-only system modules an app needs (shared drives, groups, account kinds and so
  on) are listed in `packages/plugin-sdk/host-surface.fork.json`, which `generate-sdk-host.mjs` adds to upstream's
  list. Unit tests read the facades as the modules they re-export (`tests/unit/helpers/paths.mjs` for esbuild-bundled
  tests, `vitest.config.ts` for direct imports), so mocks keyed `#lib/...` still replace them. nuxt.config.ts adds
  `packages/*/app` to the typechecked files, because Nuxt includes only `layers/*/app`.
- **Resolver.** `scripts/resolve-plugins.mjs` (the fork's own) reads `packages/` and `mailflare.config.json`,
  validates the manifests with upstream's `scripts/resolve-plugins-utils.mjs` (requires, uses, version ranges, SDK
  range, table claims, at least one app), checks each package's imports (an isolated app may import only the SDK;
  `#lib`, `#db` and `#handlers` count as core like upstream's `@/`) and writes `server/generated/plugins/`
  (`generated.ts`, `catalog.json`; alias `#plugins`, upstream's `src/plugins/generated*`). It never downloads a
  plugin: a version in the list must be the one in `packages/`. No list, or an unreadable one, builds every package.
- **`mailflare.config.json`** lists Email, Calendar, Booking, Drive, Contacts, Calls, the Launcher and the Cloudflare
  Realtime provider. `entry` is `app-email` (upstream ships `app-launcher`): accounts land on the inbox.
- **Manifests differ on purpose:** dependencies are `workspace:*`, and `tables`, `files` and `dataRemoval` are left
  out until each app's phase brings its baseline migration (the resolver insists on one for an app that owns tables).
  Email was `required: true` until phase 7 moved it into its package; it can now be switched off.
- **Migrations.** Upstream's 0120 (`plugin_states`, `plugin_records`) and 0121 (`meeting_links`) were generated by
  Drizzle Kit here as `20261213212035_add_plugins` and `20261213212041_add_meeting_links` (same tables and
  indexes). `port.mjs` lists upstream's two files as "ported as" those. The `plugin_migrations` ledger came in phase 2.
  Without 0120 every app counts as on (`getPluginStates` treats a missing table as no choices), and plugin storage
  (used only for the account clean-up failure list) fails quietly.
- **App baselines.** An app that owns tables lists them in its manifest (`tables`) and gets
  `migrations/sqlite/0000_baseline.sql` from `bun run db:baselines` (upstream's `generate-app-baselines.mjs`, SQLite
  only, run over the fork's core migration history with `node:sqlite`). It is generated, never hand-written; the
  core migrations still create the tables, so production only records the baseline once phase 2's ledger exists.
  After a core migration that touches an owned table, re-run it; `tests/unit/app-baselines.test.mjs` fails while a
  baseline is stale.
- **Host.** `server/lib/plugins/` has upstream's `host` (hooks, cron, queue jobs, lifecycle), `context`, `state`,
  `storage`, `settings`, `secrets`, `routes` and their pure halves. `catalog.ts` replaces upstream's `sync.ts`,
  which commits the plugin list to the installation's repository (not ported: Workers Builds builds what is
  committed). `ctx.license` always answers licensed (no licence gate) and `ctx.db.dialect` is `sqlite`. Plugin
  routes are served at `/api/plugins/<id>/<path>`; queue jobs (`plugin.job`) go through `OUTBOUND_QUEUE`.
- **Registers and availability.** `server/lib/apps/` has upstream's `availability`, `gate` (`appGate`), `registers`
  (`app.jobs`, `account.events`, `services`) and `mail-app` (`isEmailAppOn`); `server/lib/registers/account-setup.ts`
  is the ordered set-up runner. Wired now: the scheduled jobs run `app.jobs`, and account purge and transfer fire
  `user.deleted` and `user.transferred` before or after doing their own work, so each app phase can move its part
  into a register entry. With no entries these read nothing.
- **System mail.** `SYSTEM_EMAIL_FROM` (or `CF_SYSTEM_EMAIL_FROM`), e.g. `Flytower <no-reply@flytower.dev>`, is
  the sender of password resets when its domain sends through Cloudflare; otherwise the old guess (first admin
  mailbox, then `no-reply@`) is used. With Email off only the configured sender works. Upstream's other per-provider
  variables are not read (Cloudflare is the only provider).
- **Calendar and Booking (phase 4).** Their server code is in `packages/plugin-app-calendar/src` and
  `packages/plugin-app-booking/src` as upstream 0.6.0 has it (routes under `src/routes`, `src/routes.ts` mapping
  each to its `/api` path, modules only the app uses under `src/system/lib`, Calendar's tools under `src/tools`);
  their screens are in each package's layer (`app/pages`, `app/components/calendar`, `app/utils/calendar`).
  Calendar offers `calendar.v1` (busy times, booked events) and its reminders run as the `calendar-reminders`
  app job; its Assistant and MCP tools go through the tools register (`server/lib/tools`, upstream's). Booking
  keeps its own `bookings` table, lists who booked on the Booking page and works without Calendar. Differences:
  `bookings` is a core Drizzle migration (`20261213221024_add_bookings`), not a package migration, until the
  plugin migrations ledger exists (phase 2); booking still works while it is unapplied (`reservationsAvailable`).
  Calendar's `UpcomingPanel` and `UpcomingButton` are global components (`*.global.vue`) so the Booking page
  shows them only when Calendar is built (upstream's `AppSlot`). The calendar DAV area (moved in phase 3) now imports the package's `feed`, `vtimezone` and
  `repeat-fields`, so Calendar is isolated again. Video calls on events came with Calls (phase 6). Not ported yet: hiding the guest field with Email off (needs the visible-apps list, phase 7). A layer's `~/`
  is the root `app/`, so a moved file imports another moved file by relative path; `nuxt typecheck` covers
  `packages/*/app` through `typescript.tsConfig.include`.
- **Following upstream.** `port.mjs` maps `packages/**` to the same paths, `src/plugins/` to
  `server/generated/plugins/`, and rewrites `@/plugins/` to `#plugins/` and a package's `../../../src/lib/` to
  `../../../server/lib/`. Package screens (`*.tsx`), manifests, the resolver, the host generator and
  `mailflare.config.json` are ported by hand; plugins for other databases and providers, `pg`/`mysql` plugin
  migrations, generated files and the GitHub plugin download are ignored.


### Admin → Plugins and System (phase 2)

Upstream 0.6.0's `src/lib/plugins/{admin,data,data-utils,migrations,owned-tables,shared-sync,list-utils}`,
`src/lib/system/{overview,checks,checks-utils,versions,types}` and the routes `/api/admin/plugins`,
`/api/admin/plugins/data`, `/api/admin/system` and `/api/apps`, SQLite only. Screens: `app/pages/plugins.vue`,
`app/pages/system/index.vue` (primary admin), linked from the admin menu and overview.

- **Plugin migrations ledger.** `server/lib/plugins/migrations.ts` runs each app's `migrations/sqlite/*.sql`, which
  the resolver now bundles into `server/generated/plugins/generated-migrations.json`, and records them in
  `plugin_migrations` (created by the runner, like `d1_migrations`, and listed in the backups' `INTERNAL_TABLES`).
  `getMigrationStatus` lists them after core as `plugin:<id>/<name>`, so the admin update card shows and applies them.
  On an existing installation every baseline is only recorded, because core created the tables. **Fork rule:** plugin
  steps wait while any core migration is pending (core still creates every app table here, so a baseline run early
  would make a pending core migration fail). Switching an app on runs its steps (`only`), which recreates its tables
  after "Remove data".
- **Switch off/on** (`setPluginEnabled`) and **Remove data** (`cleanupPluginData`: the app's `data.cleanup` entries,
  then its tables dropped, ledger rows, plugin records and its DAV sync rows cleared) are upstream's. Backups write a
  missing owned table of a switched-off app as empty, and a restore leaves its rows out.
- **Install/Remove** record the admin's choice in `plugin_states` as upstream, but nothing commits
  `mailflare.config.json` (upstream's `sync.ts`, later a GitHub workflow): Workers Builds builds what is in the
  repository. While the build differs from the choices, the Plugins page shows the file to commit (`listFile`).
  Not yet: "download its data first" (per-app backup, phase 8).
- **System page** runs the system's checks and each app's `setup.checks`, and shows version compatibility. Not
  ported: looking up newer versions and releases on GitHub, and choosing a release. The per-app settings page
  (`/system/[appId]`) came with Calls (phase 6).
- **Visible apps.** `/api/apps` answers the apps an account can open; `useVisibleApps()` hides switched-off apps in
  the sidebar and the apps menu.

### Calls (phase 6)

Upstream 0.6.0's Calls app (`packages/plugin-app-calls`), the `meetings` service (`src/lib/meetings`, now
`server/lib/meetings`), the routes `/api/calls/{meetings,settings,status}` and
`/api/calendar/events/[eventId]/video`, and the Cloudflare Realtime provider (`packages/plugin-calls-cloudflare`,
upstream's `coworkinc/plugin-calls-cloudflare` 1.0.0, the same code). Jitsi and the other non-Cloudflare providers
are not ported. Setup for an installation: [calls-cloudflare.md](calls-cloudflare.md).

- **Video providers.** A package that exports `./video` is a video provider: the resolver writes
  `server/generated/plugins/generated-video.ts` (upstream's `src/plugins/generated-video.ts`) and guards that entry's
  imports too. `bun run routes:generate` now reads a package's `src/routes.ts` only when it exports `./routes`
  (upstream's `appRoutes`), because a plugin's `src/routes.ts` is its `PluginRoute[]` under `/api/plugins/<id>/`.
- **Tables.** Calls claims `meeting_links` (created by core migration `20261213212041_add_meeting_links`) with a
  baseline that the plugin migrations ledger only records on an existing installation.
- **Calendar.** Creating an event with `videoCall` and a `requestId` makes the room first and puts `Video call: <link>`
  in the description; a failing provider saves the event and holds the invitations until "Try again"
  (`POST /api/calendar/events/<id>/video`). Deleting the event closes its room. The editor offers
  "Add a video call" when `/api/calls/status` says ready.
- **Screens are Vue.** The Calls page (`/calls`, in the apps sidebar and menu once `/api/apps` lists it), the guest
  page `/calls/<meeting id>` with its prejoin, call, side panel and control bar (`packages/plugin-calls-cloudflare/app`,
  on `@cloudflare/realtimekit`, loaded only when a guest joins), and the settings screens. The call screens' words,
  inline English upstream, are in the provider's `src/strings.json` under `call.*`.
- **App screens.** Upstream's `pages` export and `AppSlot` are global components here: a layer registers
  `app/components/app-screen/<App><Screen>.global.vue` (component `AppScreen<App><Screen>`), `<AppScreen app name>`
  shows it and `useAppScreens().has()` asks for it (`app/utils/app-screens.ts`). Admin → System links an app with a
  `settings` screen to `/system/<app id>` (switch and settings), which is where Calls' provider choice and the
  Cloudflare app choice live.
  Upstream's `app.root` slot (SDK 1.5.0, on every page) is the `app-root` screen here (`AppScreen<Plugin>AppRoot`),
  shown for each switched-on plugin by `AppPluginRoot` in `app/app.vue`; stylesheets a plugin saves under
  `mailflare-boot-css:<id>` are applied before the app renders (`app/plugins/boot-css.client.ts`).
- **Headers.** `/calls/*` gets upstream's guest-call security headers (camera, microphone and screen sharing allowed,
  Cloudflare's hosts reachable); `/calls` keeps the usual ones.

### Launcher and landing (phase 7)

Upstream 0.6.0's Launcher (`packages/plugin-app-launcher`), `/api/apps/badges`, the landing rule
(`src/lib/apps/landing{,-utils}.ts`, now `server/lib/apps/`) and the `/welcome` page.

- **Landing rule.** A signed-in account goes to the `entry` app of `mailflare.config.json` when it can open it, else
  the inbox, else its first app in menu order, else `/welcome` ("ask your admin"). Upstream's server pages call
  `getLandingPath`; this SPA gets the answer from `/api/auth/me`, which now also says `apps` (the app ids the account
  can open) and `landing` (both left out if the check fails, and the app then falls back to the inbox as before).
  `/`, sign-in, setup, the route guard's redirects and switching or signing out of an account use it (`landingOf()`).
- **Page gate.** `definePageMeta({ auth: { app } })` is upstream's `AppPageGate`: a page of an app the account cannot
  open sends it to its landing page. The Launcher uses it; the other apps keep their `feature` checks until their
  pages carry it (Email's in phase 7).
- **Launcher.** `/launch` (the app's layer) is the grid of every menu app the account can open, with each app's
  number from `/api/apps/badges` (asked again when the window comes back, at most every 30 seconds; 99+ cap). It
  sits in the fork's usual shell, so the assistant opens from the header, not from upstream's box under the grid. It
  is in the apps menu. Badges: Calendar (invitations waiting), Booking (upcoming bookings) and Email (unread in the
  inbox, `packages/plugin-app-email/src/system/lib/email/badge.ts`, registered before the rest of Email moves).
- **App icons.** Each app package has upstream's `icon.png`; the resolver copies them to `public/app-icons/`
  (gitignored) and puts the address in the catalog, as upstream's `publishAppIcons` does. The menus keep their
  Lucide icons; the Launcher shows the images.

### Read receipts plugin (phase 7)

Upstream 0.6.0's `packages/plugin-tracking` (id `tracking`, a feature that requires Email; renamed
`email-tracking` in `packages/plugin-email-tracking` with 0.7.0, see "Plugin renames" below). Its server code is
upstream's unchanged; the fork's `server/lib/tracking`, `/api/messages/[messageId]/opens` and
`/api/domains/[id]/tracking` are gone.

- **Core side.** `send.ts` hands the delivered HTML to `transformOutgoingHtml` with `sendPluginOptions(input)`
  (`trackOpens` stays accepted as the old form of `pluginOptions.tracking.trackOpens`) and calls `emitAfterDeliver`;
  the send form and API take `pluginOptions`. `/api/messages` adds `plugins` from `decorateMessageList` and, fork-only,
  still fills `openCount` from it for API clients. `/api/i/[file]` dispatches to the plugin's `pixel/:file` route and
  answers a plain GIF when the plugin is off. `/api/plugins` (upstream's) lists the plugins that are built and on.
- **Routes moved** with upstream: a message's opens are `GET /api/plugins/tracking/messages/<id>/opens`, a domain's
  pixel host `GET/PUT /api/plugins/tracking/domains/<id>`.
- **Screens.** Upstream's `ui.tsx` slots are the plugin layer's global components (`TrackingComposeToolbar`,
  `TrackingReaderPanel`, `TrackingSettingsCompose`, `TrackingDomainsDetail`), shown through
  `<AppPluginSlot plugin name>` only while `usePlugins()` says the plugin is on. The composer keeps per-plugin options
  and sends them as `pluginOptions`. The list's eye indicator stays in core and shows whenever a count is there.
- **Tables.** `message_tracking`, `message_opens` and `domain_tracking_hosts` stay in core's migrations and backups;
  the plugin claims them in `src/index.ts` as upstream does. Not ported: upstream's `usage.ts` ("in use because...").

### Email's server code (phase 7)

Email's handlers, JMAP server, tools and timers live in `packages/plugin-app-email/src` as upstream 0.6.0 has them
(`routes.ts`, `routes/`, `jmap/`, `tools/`, `system/lib/`). Each file was moved with a three-way merge (upstream
25f2bf3 as the base, the fork's file and upstream's package file), so the fork's changes (shared inboxes, groups,
private drafts, the D1 parameter limits) were kept and the imports became `@mailflare/plugin-sdk/host/...`.

- **Fork-only routes** moved too: `mailboxes/[id]/{access-summary,group-access,inbox-settings,managers}` and
  `messages/[messageId]/send-status`, each behind `appGate("app-email", ...)` like upstream's. `requireSharingUser`
  is now core (`server/lib/mailboxes/sharing.ts`), because the Shared inboxes admin routes use it too.
- **JMAP** is `src/routes/jmap/route.ts` and `src/routes/well-known/jmap/route.ts`. They are not under `/api`, so
  `generate-route-stubs.mjs` writes their stubs into the package's `server/routes/` (`/jmap/**` and
  `/.well-known/jmap`). Core keeps upstream's `server/lib/email/jmap-shared.ts` (upload prefix and session URL).
- **Tools.** The Assistant and MCP get Email's tools only through the tools register (`src/tools`); `chat.ts` and
  `mcp/server.ts` are upstream's 50a08ef shape. Fork-only: MCP's `lookup_people` (the directory is core) stays in
  `server/lib/mcp/server.ts`. Upstream's `plugin-tools.ts` (list and propose plugins from the Assistant) is not
  ported yet: phase 8 catches up from 50a08ef.
- **Timers and clean-up.** Trash retention, follow-up reminders, undo claims, the promotions backfill, JMAP change
  retention, the raw-mail sweep and the JMAP query cache prune run from Email's `app.jobs`; `scheduled/jobs.ts` no
  longer lists them. An account's mail routing and stored mail go on `user.deleted` (`cleanupEmailData` in
  `server/lib/accounts/app-cleanup.ts`); "Remove data" removes every mail file (`system/lib/email/data-cleanup.ts`).
- **Shared with core** and so still in `server/lib`: what the inbound queue, sending, the auto-reply agent and the
  approval screens use (`agent/tools.ts`, `email/*` delivery, `mailboxes/*`, `messages/*`, `notes`, `labels`,
  `follow-ups`, `promotions/settings`). The root app imports `recipient-display` from the package until the Email
  screens move.
- **Screens.** The mail pages (`/inbox`, `/sent`, `/drafts`, `/archived`, `/spam`, `/trash`, `/starred`, `/snoozed`,
  `/scheduled`, `/promotions`, `/folders`, `/labels`) and the `messages` and `labels` components are in the package's
  layer (`app/`), with `auth: { app: 'app-email' }`. The composer, the dashboard shell, `EmailHtmlRenderer` and
  `UndoToasts` (used by the composer and the layout) and the `~/utils/messages` and `~/composables/messages` helpers
  stay in the root app, as upstream keeps its composer in core.
- **Email off.** The manifest has upstream's `tables` (plus the fork's `mailbox_group_access` and
  `mailbox_managers`), `files` and `dataRemoval: "empty"`, and its baseline (`bun run db:baselines`); `required` is
  gone. While Email is off the Worker's email handler refuses mail with upstream's reason, queued mail is dropped
  once, Email's routes answer 404, and its pages go to the landing page. The compose, mail settings (inbox, rules,
  mailboxes, import, export) and admin mailboxes and shared-inbox pages carry the same meta and leave the menus,
  the app menus drop Inbox, the back links and the header go to `/`, and Calendar hides the guest field
  (upstream's `canInvite`). Read receipts must be switched off first (it requires Email).

### Per-app backup and restore (phase 8)

Upstream 0.6.0's backup changes, ported with `server/lib/backups/{header,tables,preview,restore-service}.ts`:

- **Backup files** carry a `header` (Mailflare's version, each app's version, on/off state and last migration),
  `scope` for a one-app file, and `files` (the stored files each app refers to). Files without a header still
  restore ("versions unknown").
- **Table lists.** `tables.ts` builds `BACKUP_TABLES` from the core list plus each app's manifest `tables`;
  `RESTORE_ORDER` is the fork's whole former list (so the fork's extra tables, such as shared drives, the
  directory and mailbox access, keep their place). `CORE_LATER_TABLES` is upstream's list joined with the fork's
  former later-migration list. `table-groups.ts` keeps the fork's groups as `CORE_TABLE_GROUPS`.
- **Restore preview.** `POST /api/backups/restore/preview` reads the file and returns the apps, conflicts and state
  changes, with a token; `POST /api/backups/restore` refuses (409) until every conflict has an answer and the token
  still matches. The screen is `BackupsRestoreDialog` with the shared `ConflictsScreen` (upstream's
  `restore-dialog.tsx` and `conflict-screen.tsx`). One app can be restored on its own.
- **Plugins.** Removing an app that has data offers "download its data, then remove it" first
  (`GET /api/admin/plugins/data/export?id=`). Upstream's "installing over data it left" question is not ported:
  apps here are in the build and are switched on, not installed.
- **D1 compound SELECT limit.** D1 allows five terms in one compound SELECT. Upstream's
  `estimateBackupQueries` counts every table in one `UNION ALL`, which D1 refuses ("too many terms in compound
  SELECT"), so restores (which take a safety copy first) failed. The count now runs five tables per statement in one
  batch.
- **Not yet:** `GET/POST /api/v1/backups` and the `manage_backups` MCP tool need the admin API's "backups" scope,
  which comes with the port from 50a08ef.

### Conversation notes plugin (0.6.1)

Upstream `ff46d99` made conversation notes their own plugin, `email-notes` (coworkinc/plugin-email-notes), so they can
be switched off. Here it is `packages/plugin-email-notes`: the three notes routes moved out of the Email app and answer
404 while the plugin is off (`notesGate`); the `conversation_notes` table stays in core's migrations. Upstream's Email
app still ships its own notes screens and the SDK's `mail.conversation` and `mail.list.note` slots are not used yet,
so the screens stay in the Email layer here too: `ConversationNotesProvider` provides nothing and list rows show no
note badge while the plugin is off, which hides every notes screen and action. The fork's version is now 0.6.1
(`package.json`), since the plugin needs Mailflare 0.6.1: the version follows the last upstream release ported.

### Unified inbox menu plugin (0.6.1)

Upstream `c663d05` (core), app-email `1c49f9a` and coworkinc/plugin-email-unified-inbox `870ba2d` add a plugin that
replaces the Email left menu: views over all inboxes on top, then each chosen inbox with its folders. Here it is
`packages/plugin-email-unified-inbox`. The server side is upstream's: the plugin stores each user's choice (`choice`
route, plugin storage) and answers the new `mail:unifiedScope` hook, which `scopeUnifiedMailboxes`
(`#lib/plugins/host`) runs for the messages list, counts and navigation when no single inbox is asked for. It only
narrows, and with nothing chosen it narrows to the primary inbox, as upstream does; switch the plugin off to get the
old all-inboxes views back. The menu and its page are Vue screens in the layer (`AppScreenEmailUnifiedInboxMailNavigation`,
`AppScreenEmailUnifiedInboxSettingsPlugins`); `app/layouts/dashboard.vue` shows the first instead of `NavMail` while the
plugin is on. Upstream's plugin settings pages are `/settings/plugins/<id>`, listed under Plugins in the settings
menu: a layer names its page in its `app.config.ts` (`pluginSettingsPages`, merged across layers) in place of
upstream's `definePluginUi({ settings })`. The composer writes from the primary inbox and the account page starts at
it while all inboxes are shown (`c663d05`). Upstream's Subscriptions view is left out of the menu; the page is in Settings
(`?settings=inbox/subscriptions/all`).

Fork changes to the menu (Matt, 2026-12-21): with nothing chosen it covers every inbox, not only the primary one (both
the hook and the menu); the app opens on the combined views unless the last choice in the menu was a single inbox;
each inbox is one row (its name opens its inbox) followed by its labels, and a chevron shows its Sent, Drafts,
Archived, Spam and Trash, which upstream's menu cannot reach; Archived, Spam and Trash rows take dropped messages.
Picking another From address in the composer, or opening a draft from another inbox, no longer switches the app to
that inbox.

### Upstream 0.6.1 to 0.7.0: what was not ported

Ported from `baf94cf` to `45e894a` (0.7.0): the avatar fix, the `email-tracking` rename with plugin aliases, the
`email-notes` and `email-unified-inbox` plugins, plugin settings pages, incomplete plugin settings, the admin API and
MCP plugin and backup tools, agent plugin tools and tool routing, Promotions on for new mailboxes, and their
translations. The fork's version follows upstream's release: 0.7.0. Left out on purpose:

- Send as (`ca3aad1`, app-email `dbdec12`, migration 0122): verified outside addresses are sent through SMTP or a
  provider that accepts other domains. Cloudflare Email Sending sends only from the account's own domains.
- Mail, database and storage providers as plugins, and opening apps through a catch-all route (`c3a2292`): the fork
  is Cloudflare only, and its apps are Nuxt layers with generated route stubs.
- The Updates pages, plugin store and plugin change workflow through GitHub (`7b96a21`, `4739894`, `0bca0a0`): the
  fork builds only in-repo packages (`mailflare.config.json`), and Workers Builds deploys every push.
- The settings rework (`7c39598`, apart from Promotions for new mailboxes) and the Email batch card's table
  (`100369d`): React UI redesigns, added to the UI backlog.
- The DNS check ignore (`100369d`, migration 0123): upstream stores the flag but nothing reads it yet. Port it with
  whatever starts to read it, generating the migration with Drizzle Kit.
- Licence plan pages and the Business plan (`100369d`): there are no licences here.
- README, CLAUDE.md, docs, Docker, Vercel and upstream's move notes (`f9f2a70`, `b60bb38` apart from the footer
  link, `8664c2a`, `db412e1`, `44ad051`, `45e894a`), and test-only fixes for code the fork does not have (`f95c2e6`,
  `af54acf`).

### Upstream a4c853c..234d85e (0.7.4), Email 1.2.0 and Theme colors

Ported:

- A DNS record public resolvers do not show yet is also looked up in the Cloudflare zone and marked `inZone`
  (`7552904`), so the domain page can say it is pending rather than missing. The domain page shows it as pending (no Setup
  button), and Setup and Recheck DNS end with upstream's toasts (ready, waiting for public DNS, or not in the zone).
- Plugins can style every page (`24e2568`, plugin SDK 1.5.0): upstream's `app.root` slot is the `app-root` screen,
  shown for each switched-on plugin by `AppPluginRoot`, and stylesheets a plugin saves under `mailflare-boot-css:<id>`
  apply before the app renders and are removed when the plugin is off. Hotkeys ignore autofill key presses. The
  same commit's settings modal fix (a plugin picked in the menu opened the first plugin's page) needs nothing here:
  the fork's modal reads the plugin id from `?settings=plugins/<id>` and keys the page by it.
- **Theme colors** (`packages/plugin-theme`, upstream's new `plugin-theme` 0.1.1): each user picks a ready-made theme
  or their own colors and a background picture under Settings -> Plugins -> Theme colors, kept in the browser. Ported
  to Vue; fork change: the stylesheet sets Nuxt UI's `--ui-*` tokens (the fork's screens do not draw with upstream's
  Tailwind palettes), and the pickers show the Flytower colors as the defaults. Strings in its `src/strings.json`.
- Email 1.2.0 (version only; its shift-click range selection is with the UI catch-up work). Root version 0.7.4.

Left out:

- Licence activation changes (`21e714b`, `a6b00ef`): the fork has no licence gate.
- Upstream's docs and skills refresh (`f066ef4`): the fork's docs describe its own menus.

### SpamML (`email-spamml` 0.2.1)

Added on 29 December 2026 at Matt's request: upstream's SpamML plugin, a 2.5 MB spam and phishing model bundled
into the Worker (no AI service, nothing sent elsewhere), from `coworkinc/plugin-email-spamml` at `89cb8ec`. It adds
points through the `email:spamSignals` hook; SpamLite stays the engine. **Fork change: observe is the default mode**
(upstream defaults to score), so it counts what it would flag without changing any score until an admin sends
`PUT /api/plugins/email-spamml/settings {"mode":"score"}`. The counts are at `GET` on the same path. Licence kept as
AGPL (upstream moved to MIT); the model itself is Apache-2.0 (`src/model/`).

### Upstream f6cab0d..a4c853c (0.7.3)

Ported:

- **Backups cover every table** (`2d69b8a`). A table that no list names no longer stops a backup: it is backed up as
  "Other data" and restored parents first. Backup settings now show System (always on) and one switch per app, with
  Email always on; saved table-group choices are translated. A backup that leaves an app out restores with a warning.
  `describeTables` and `orderByReferences` in `#db/introspect` are SQLite-only, and the size estimate keeps the
  fork's chunks of five `SELECT`s (D1's compound limit). The Vue settings dialog is ported.
- Root version 0.7.3 (`a4c853c`).

Left out:

- The MIT licence (`4ff0217`): Matt chose to keep AGPL.
- README screenshots and storage logos (`5ee2dfe`, `55d1ede`), and the Node runtime's environment and WebSocket
  fixes (`58659cc`, `d770211`).
- The manifest link in `<head>` (`c68fece`): `app/app.vue` already puts it there.
- Range selection in message rows (`457aa61`): with the rest of range selection in the UI backlog.

### Upstream 7da7304..f6cab0d (0.7.0 to 0.7.2) and the 29 December app releases

Ported:

- **Mail receiving moved into the Email app** (`9d3fb5e`, Email `78bbc58`, Email 1.1). Core hands arriving mail to
  the app's `mail.incoming.v1` service (`#lib/email/incoming-service`); the routing, forwarding, intake and queue
  processing now live in `packages/plugin-app-email/src/system/lib/incoming/`. Upstream's `email-cloudflare`
  connector is not used: `server/worker.ts` adapts Cloudflare's `ForwardableEmailMessage` itself
  (`server/worker/incoming-mail.ts`), and the SDK's `./mail` entry carries only `IncomingMailAdapter`. Fork changes
  carried into the moved code: no licence gate or `INBOUND_WEBHOOK_SECRET` in account forwarding, no Gravatar
  lookup, and no provider intake (`intakeProvider`, mail providers are not plugins here).
- **Spam filtering left core** (`9d3fb5e`). Core keeps basic checks and asks a spam engine plugin for the rest. The
  fork ships `packages/plugin-email-spamlite` (upstream's SpamLite 0.1.0, the engine that was in core), so scoring,
  learning and reputation work as before. Its React settings page is not ported. Upstream's Email manifest names
  SpamML (a 2.5 MB local model) as the default spam filter; the fork leaves that out and has not added SpamML.
- Plugin SDK 1.4.0: spam engine hook, admin settings pages, activity types. Activity types (`7e4001f`): apps
  declare them, each is off until an administrator switches it on (core plugin storage), and the apps record
  mailbox, mail, contact, Drive, Calendar and Booking activity.
- App releases: Booking 1.1.0, Calendar 1.1.1, Contacts 1.1.0, Drive 1.1.0, Email 1.1.1, Read receipts 1.1.0,
  Cloudflare Realtime 1.0.2, Unified inbox menu 1.0.2. Root version 0.7.2.

Left out:

- The licence change to MIT (`4ff0217` and each plugin's): Matt chose to keep AGPL (29 December 2026).
- The default config in code (`c92775a`): the fork keeps its own `mailflare.config.json`, and the download-list
  helpers (`DEFAULT_PLUGINS`, `DEFAULT_CONFIG`) are not used.
- The System page's update check (POST), Send as, mail connectors and licence seats wherever the activity work
  touched them.
- Plugin changelogs, screenshots and React page helpers under `packages/*/src/pages`.

### Upstream 6bd59fe..7da7304 (0.6.6)

Ported: the plugin hook that attaches a Worker hostname (`domainHosts`, `#lib/domains/worker-host`; the fork is
always on Workers, so only API credentials decide), spam signals from plugins (`email:spamSignals`, plugin SDK 1.1.0),
`/api/apps` returning the apps the installation has on, daily sending stats with manual blocking (migration
`0125_delivery_daily_stats`, in the backup lists; counting does nothing until it is applied) and the webhook events
API, and translations. Left out:

- Moving plugins from `packages/` to `extensions/` (`f03b0d9`): the fork keeps `packages/plugin-*`. `port.mjs` and
  `port-test.mjs` map `extensions/plugin-*` and upstream's `src/plugins/sdk/` back to `packages/`.
- The S3 storage plugin and the reworked Updates views (`f03b0d9`): R2 only, and no plugin store or Updates pages.
- The self-hosted server bundle fix (`efb6473`): no Node runtime.
- The root version: upstream went 0.6.5 to 0.6.6, still below the fork's 0.7.0.
- This port stops before `9d3fb5e`: it moves mail receiving into the Email app and spam filtering
  into the spamlite and spamml plugins, so it is ported together with the Email 1.1 release.

### Upstream 9be9f9e..6bd59fe and the 21 December app releases

Ported: app versions (Calls 1.0.2, Contacts 1.0.2, Drive 1.0.3, Email 1.0.4, Launcher 1.0.2, Cloudflare Realtime
1.0.1, Unified inbox menu 1.0.1, in each package.json and mailflare.config.json; the fork keeps Email as its entry
app), the shared-file notice fix, the messages list rule for read conversations, and translations. Left out:

- Upstream's root version went from 0.6.4 to 0.6.5 (`0b2c0d7`). The fork is already at 0.7.0 and does not go back;
  it follows upstream again once upstream passes 0.7.0.
- The pnpm lock removal and `useTwoColumnReading` kept for released React Email builds (`0b2c0d7`): bun only, and
  the fork's Email app is built with the host.
- The Updates views, installed and library pages, and the update banner (`0e89308`): no plugin store or Updates pages.
- Upstream pins for plugins the fork does not ship (database, mail and storage providers, email-client).

### Upstream after 0.7.0 (45e894a..9be9f9e)

Upstream's root version went back to 0.6.4 with no release commit, so the fork stays at 0.7.0. Ported: optional
OpenID Connect sign-in (`COWORKINC_OIDC_*` variables, older unprefixed names as fallback; migration
`0124_oidc_sign_in` adds `oidc_attempts` and `user_identities`, both in the backup lists), SSO setup links and
emails, the SSO column and actions menu (disable, delete, SSO setup) on Accounts, MCP and assistant tools to list,
create and disable accounts in bulk, outbound failure records with a resend (`retry-delivery`, the Email app's
`FailedDelivery` alert and a badge on collapsed conversations), the D1 parameter limit for follow-up reminders,
validated realtime revision pings, input validation and English plural fallback, and the app fixes from Booking,
Calendar (stored attendees), Drive (stale read guards) and Email (folder labels from the bulk bar). How it maps:

- The login page is an SPA page, so `/api/setup/status` also answers `oidcLabel` and `passwordLogin` (fork-only
  fields) where upstream's server page read the config. `/sso-setup` 404s while single sign-on is off.
- The fork's own OIDC provider (`server/lib/oidc`, apps signing in with Mailflare) is separate from upstream's OIDC
  sign-in client (`server/lib/auth/oidc`). Both are kept.
- Plugin migration checks moved to `scripts/plugin-migration-files.mjs` (D1 only) and catalog.json gains
  `pluginTableOrder`, as upstream.

Left out on purpose:

- Licence seat checks in account creation, the bulk account tools and their MCP descriptions: there are no licences.
- Send as, mail accounts and saving a sent copy through another provider in `send.ts`: Cloudflare Email Sending only.
- The Worker's dev-only realtime origin helper for a local TLS proxy (`isWorkerRealtimeOriginAllowed`): the fork's
  custom entry runs only in builds. Vercel and Node runtime cases in tests are removed.
- The plugin version prompt, the Updates pages and `update/[slug]` changes: no plugin store here.
- The Sheets canvas menus and the Sheets selection in the assistant (`e62f37e`, `8b3d90e`): the fork has no Sheets app.
- The DNS check ignore in the DNS banner: the flag is still not ported (see above).
- React component tests (`booking-links`, `dialog-replace-view`, `oidc-login-ui`, `oidc-settings-ui`,
  `drive-refresh`): the screens are Vue. `drive-refresh` is rewritten against the shared read tracker.

### Plugin renames (0.7.0)

Upstream renamed `tracking` to `email-tracking` (`40a7787`) and later let a plugin list its former ids in
`mailflare.oldNames` (`100369d`). Ported together: `RENAMED_PLUGINS` (`server/lib/plugins/list-utils.ts` and
`scripts/resolve-plugins-utils.mjs`) and `renameMap`, `#lib/plugins/alias` (`resolveAlias`, `idsOf`), and
`#lib/plugins/rename`, which `applyPluginMigrations` runs first to move the old id's `plugin_states` row,
`plugin_migrations` ledger and `plugin_records` to the new id. Until then a state saved under the old id still counts,
sends that name `tracking` in their plugin options keep the read receipt, and a backup that names the old id matches
the plugin. Routes moved from `/api/plugins/tracking/` to `/api/plugins/email-tracking/`.

### Contacts (phase 3)

- **Server.** Upstream's `packages/plugin-app-contacts/src` as of 0.6.0: `routes.ts` with `/api/contacts`,
  `/api/contacts/block`, `/api/contacts/avatar` and `/api/import/contacts` (each `appGate("app-contacts", …)`), the
  CardDAV address book (`src/dav/`: card store, parse, edit, write, contact hooks, mirror and seeding, and `area.ts`),
  and the contact import store (`src/system/lib/contacts/`). The fork's changes came across: the contacts list's
  cursor paging and Saved/Other filter, unblock (`DELETE /api/contacts/block`), and no Gravatar.
- **`dav.areas`.** `server/lib/dav/area.ts` and upstream's split of `handler`, `collections`, `reports` and `common`:
  the system serves the WebDAV protocol and each app answers for its own area. Contacts registers `addressbooks`;
  Calendar registers `calendars`, whose files moved to `packages/plugin-app-calendar/src/dav/` here too (they still
  import `#lib/calendar/{feed,vtimezone,repeat-fields}`, so that package says `isolated: false` until phase 4 moves
  those modules). An area whose app is out or off answers 404.
- **Jobs.** Contact seeding runs from the app's `app.jobs` entry (`spaced`), no longer from `server/lib/scheduled/jobs.ts`.
- **Screens.** The layer's `app/` has the Contacts page and the Directory pages (`/directory`, people, groups, org
  chart) with the components and utils only they use. Pieces other apps use stay in the system: the contact avatar
  and card (`ContactsContactAvatar`, `ContactsContactDetailsTrigger`, `ContactsImportedDetails`, the avatar form),
  `DirectoryPersonAvatar`, `DirectoryMyProfileCard`/`ProfileForm` (Settings → Account), `useDirectoryPeople` and
  `app/utils/directory/directory.ts`. Layer code reaches those with `~/…` (the root app) and its own files by relative path.
- **Directory API stays in the system** for now (`server/handlers/api/directory`, `server/lib/directory`): compose
  suggestions, calendar guests, Settings → Account and MCP `lookup_people` use it whether or not Contacts is built.
  Its tables are claimed by Contacts (`tables`: `contact_details`, `dav_cards`, `directory_settings`,
  `user_profiles`), and the directory code already treats a missing table as "not set up".
- **Tools.** `search_contacts` is the app's `tools` register entry (Assistant only, as upstream), no longer in
  `server/lib/agent/read-tools.ts`; with Contacts off the Assistant doesn't get it.

### Drive (phase 5)

Drive lives in `packages/plugin-app-drive`, laid out as upstream's package:

- **Server.** Handlers are in `src/routes/` (upstream's paths, plus the fork's `drives/**` and `shared-drives/**`),
  listed in `src/routes.ts`, every handler wrapped in `appGate("app-drive", ...)` as upstream does. The modules
  upstream moved with the app (`attachments`, `auth`, `categories`, `category-names`, `content`, `import-store`,
  `retention`) are in `src/system/lib/drive/`; the ones upstream keeps in the system (`access`, `storage`, `utils`,
  `types`, `shared-objects`, `import-utils`) stay in `server/lib/drive/`, and so does the fork's `shared-drives.ts`,
  because `access.ts` and the account code use it. `DriveUploadSource` moved to `server/lib/drive-client/` (upstream's
  `src/lib/drive-client`) because the Takeout importer uses it.
- **Registers.** `src/index.ts` registers upstream's entries: the daily trash retention (`app.jobs`, no longer in
  `dailyJobs`), `data.cleanup`, and `user.deleted`/`user.transferred` through `server/lib/accounts/app-cleanup.ts`
  (Drive's part only; the other apps add theirs). `purgeAccount` and `transferAccountData` no longer touch Drive.
  With Drive switched off (phase 2), a purged account's Drive objects stay in R2, as upstream.
- **Screens.** `app/` holds the Drive page, the public `/d/[token]` page, Admin → Shared drives (`/shared-drives`),
  `components/drive/*` (still auto-registered as `Drive*`, so the dashboard layout's `DriveNav` resolves while Drive
  is built), `utils/drive/*` and `types/drive/*`. Layer files import each other relatively; `~/` still means the
  system's `app/`.
- **Tables.** Drive claims upstream's `drive_items`, `drive_shares`, `drive_upload_parts` and the fork's
  `drive_group_shares`, `shared_drives` and `drive_members`, with `files` on `drive_items.r2_key`; the baseline is
  generated by `bun run db:baselines`. Shared drives' hidden accounts (`users.kind = 'drive'`) stay in `users`.
- **Not yet:** the Admin nav link to Shared drives stays in the system's admin menu.

## Following upstream

Last ported upstream commit: `234d85e` Release 0.7.4 (2026-12-31)
<!-- upstream-ported: 234d85e349be68e584e1e3eee949793f90c3c695 -->

The marker above is the last commit of upstream's core repository (`main` of coworkinc/mailflare, which was
hieunc229/mailflare until 0.7.0) whose changes are in `nuxt`.

Since 0.7.0 each upstream plugin lives in its own repository, `coworkinc/plugin-<id>`, whose root is this fork's
`packages/plugin-<id>`. Each followed plugin has its own marker,
the last commit of that repository whose changes are here. A repository's first commit ("moved from Mailflare")
is the package as it was in core at `a6148c7`, with its tests moved in from core's `tests/`.

<!-- plugin-ported: app-booking 73d8b3d3a1e529e707a2d881d5f369a391560e2a -->
<!-- plugin-ported: app-calendar baa47381b919ad739eee65e5f67ba7a44ad6a222 -->
<!-- plugin-ported: app-calls f5087db3e9ff6975592c470a5e85e2e64ed1880c -->
<!-- plugin-ported: app-contacts cde8586c86ec4cc2d25ede0f73e39d60cc9313b3 -->
<!-- plugin-ported: app-drive 6c1b9eacb050ff0dc8b37ebd9bc11d284f1ed017 -->
<!-- plugin-ported: app-email 0ca9fd12464c06bcd034225cb9840c3d3a711094 -->
<!-- plugin-ported: app-launcher cf37e8b0963ab702f5103d8ef2b9882ad164951b -->
<!-- plugin-ported: calls-cloudflare ef3d2badd7028c2388c5232c9f91d1b08a3260cf -->
<!-- plugin-ported: email-spamlite 7ca58292d5c6d6566ba9adcd259c12128abde89d -->
<!-- plugin-ported: email-spamml 89cb8ec843eb13922b5ef49f9f42e86c3cef0983 -->
<!-- plugin-ported: theme 1ac3372ed9dd7d9fd4b8aa8f77ef5beabb2b668b -->
<!-- plugin-ported: email-notes 8c23062d778c4c6f16359bc3590790b4aa2704cd -->
<!-- plugin-ported: email-tracking 9b6be3ea2dfdb7595ce71b5a67e2c32e411f4649 -->
<!-- plugin-ported: email-unified-inbox 1b0b3286567a3b7b02508634d0487a8995b2d037 -->

Upstream's `db-d1`, `email-cloudflare` and `storage-r2` plugins are part of core here, not packages, since the fork
runs only on Cloudflare; follow their repositories by hand if they change. Upstream plugins not followed: the database plugins other than D1, the Resend, SES, SMTP and IMAP mail plugins,
Jitsi calls, `email-client` (other mail accounts over IMAP/SMTP) and `storage-s3`, all outside Cloudflare. Plugins upstream
adds later are listed by `port.mjs status all`'s last line; follow a Cloudflare one by adding its package and a
marker at the repository's first commit. The
port started from `cee65a5` (v0.5.4, the tree that was `legacy/`). Read upstream's current source from the `upstream` branch or with
`git show origin/upstream:<path>`.

- **`upstream` branch.** `.github/workflows/sync-upstream.yml` fast-forwards it to upstream's `main`
  every day at 05:17 UTC (and on demand from the Actions tab), and its summary says how many commits
  are unported. If upstream ever changes its own `.github/workflows`, the default token cannot push
  that; add a fine-grained token with Contents and Workflows write as the `UPSTREAM_SYNC_TOKEN` secret.
- **Porting.** A daily Claude routine ports what is new, in one PR into `nuxt`, and merges it on green
  CI. By hand it goes:
  1. `node scripts/upstream/port.mjs status all` (or `status core`, `status app-email`) lists the unported commits and sorts the changed files
     into those carried across mechanically, those to port by hand (the React UI and the Worker entry),
     those the fork deleted on purpose, and those ignored (other dialects, Docker, the Node runtime,
     upstream's lockfile and CI).
  2. `node scripts/upstream/port.mjs apply` carries the server side across with a three-way merge:
     paths mapped onto this tree, `@/` imports rewritten to `#lib`/`#db`/`#handlers`, new tests turned
     into vitest (`scripts/upstream/port-test.mjs`), migration bundle and route stubs regenerated.
     Conflicts are left as markers; most are import lines, where upstream's side with our aliases wins.
     Code for dropped features (other databases, `getNodeEnv`, `withDatabase`, `withStorage`, Resend,
     SES, S3, the licence gate) is removed, not ported.
  3. Port the UI by hand, commit by commit, reading each commit's diff (`git show <sha> -- src`). Each
     React file has a Vue counterpart named in its "Ported from" header comment (`grep -rn "Ported from
     legacy/src/components/messages/foo" app`). New strings come with upstream's `en.json` and locale
     changes, which `apply` carries. React-only changes (render memoisation, effect rules, lint) need
     nothing. Behaviour changes do.
  4. `bun run typecheck`, `bun run lint`, `bun run test`, `bun run build`, then exercise what changed
     against `bun run preview`.
  5. `node scripts/upstream/port.mjs mark <source> <sha>` records the new last-ported commit of core or of a
     plugin, in the same PR. `apply <source>` and `mark <source>` take `core` (the default) or a plugin id.
- **Things to know.**
  - Upstream's catalogues lag English by a few dozen keys at times. `t()` falls back to English, and
    `tests/unit/i18n.test.mjs` accepts missing keys but not unknown ones (upstream's own test fails on
    this).
  - Upstream's calendar tests used America/Vancouver, which current tzdata keeps on permanent daylight
    time from November 2026. The ported tests use America/Los_Angeles, which has the offsets the tests
    expect.
  - `tests/email-relay.test.mjs` tests upstream's `deploy/cloudflare-email-relay`, which is not ported.
  - D1 read replicas (upstream #268): `server/worker.ts` wraps Nitro's fetch in `runWithD1Session` and
    `getEnv()` swaps `DB` for the request's session; `DB_PRIMARY` keeps the raw binding for
    authentication reads. Email, queue and cron keep reading the primary.
  - This fork is on Drizzle 1.0 (`drizzle-orm` and `drizzle-kit` 1.0 RC); upstream is on 0.x. Its
    server code ports across unchanged with three exceptions that typecheck or the tests will show:
    `not()` returns `SQL | undefined` (add `!` where the result goes into an `SQL[]`, as `or()` already
    needs); `SQLiteSyncDialect` is now `SQLiteDialect` (`port-test.mjs` rewrites it); and the
    `drizzle-orm/sqlite-proxy` driver takes `{ all, get, run }` executors instead of one callback, so an
    upstream test that builds `drizzle(async (sql, params, method) => ...)` over `node:sqlite` should use
    `drizzle(sqliteExecutors(sqlite))` from `tests/unit/helpers/fixtures.mjs`. `drizzle(d1, { schema })`
    becomes `drizzle(d1)` (there are no relational queries). `getTableColumns` is deprecated in favour
    of `getColumns` but still works; leave upstream's spelling.
  - Upstream's migrations are flat 0.x files. `port.mjs` maps `drizzle/migrations/<name>.sql` to
    `server/db/migrations/sqlite/<name>/migration.sql` and ignores `drizzle/migrations/meta/`. Once
    the schema change is ported too, run `bun run db:snapshot` (records the schema as that folder's
    snapshot, so `db:generate` does not emit the change again), then `bun run db:check`. An upstream
    test that reads `drizzle/migrations/*.sql` or the journal needs the folder layout
    (`listMigrations` in `tests/unit/helpers/migrate.mjs`).

## Open items

- Fixed while porting sign-in: every passkey route returned 500 on Workers because tsyringe (via
  `@simplewebauthn/server` and `@peculiar/x509`) needs `reflect-metadata` at import time. It is now
  imported first in `server/worker.ts` and listed in `nitro.moduleSideEffects` so it is not
  tree-shaken. If another library fails at import time on Workers, look for the same kind of cause.
- Message authentication details (`/api/messages/{id}/authentication`) only trust an SES trace, as
  upstream's do, so mail received through Cloudflare always reports `untrusted`. Reading Cloudflare's
  own `Authentication-Results` there (as the spam analyser already does) would make the panel useful.

- Production has no admin yet. First-run registration is left for Matt (see workstream 12).
- `TURNSTILE_SECRET_KEY`, VAPID keys and APNs keys are not set on the Worker. Features that need them
  degrade as upstream's do: sign-in works without Turnstile, and push is off without VAPID keys. The
  Cloudflare connector these threads use cannot see the Flytower account, so neither the Turnstile
  widget nor the secrets could be created from here. To turn them on: create a Turnstile widget for
  mail.flytower.dev, set its secret as `TURNSTILE_SECRET_KEY` and its site key where the sign-in pages read it (workstream 2; upstream used `NEXT_PUBLIC_TURNSTILE_SITE_KEY`);
  generate VAPID keys with `bun run vapid:generate` and set them as Worker secrets.
- `public/locales/*.json` gained `notification.open` (added to English by workstream 1), copied from
  each catalogue's existing `drive.open` translation of the same word.
- The mailbox page's shared access card shows a disabled picker and a "Create an account" link (to
  `/accounts?new=1`, which opens the create dialog) when no account can be added. Upstream shows an
  empty dropdown. Its four `mailbox.*` strings are English only; other catalogues fall back.
- Email Routing on flytower.dev is not enabled yet; first-run setup enables it through `CF_TOKEN`.

## Cloudflare resources (account Flytower, `e1c19a0c407713eac8c279a4d1d9989b`)

| Binding | Resource |
|---|---|
| `DB` | D1 `mailflare` (`2c5e6a86-7940-44cc-9f11-2dc855d60cd9`) |
| `BUCKET` | R2 `mailflare-raw` |
| `KV`, `CACHE` | KV `mailflare-kv`, `mailflare-cache` |
| `INBOUND_QUEUE`, `OUTBOUND_QUEUE`, `AGENT_QUEUE` | Queues `mailflare-inbound`, `-outbound`, `-agent`; inbound dead-letters to `mailflare-inbound-dlq` |
| `REALTIME` | Durable Object class `RealtimeHub` |
| `AI`, `IMAGES`, `EMAIL` | Workers AI, Images, Email Sending |
| secret `CF_TOKEN` | set by Matt |

Zone: flytower.dev (`f28eb4016b559978567883b01ef25a8a`). Workers Builds trigger
`ed1cc218-0377-4aa4-adae-1fd617f90142`: branch `nuxt`, `bun run build`, `npx wrangler deploy`.

Working with production from a thread, through the Cloudflare connector (`mcp__cloudflare__execute`,
passing the account id):

- **Builds.** Pushes to `nuxt` did not start builds on their own during the foundation work; builds
  were started by hand. After merging, if no build appears within a couple of minutes, start one:
  `POST /accounts/{account}/builds/triggers/{trigger}/builds` with `{ "branch": "nuxt" }`. List them
  with `GET /accounts/{account}/builds/workers/93d684e837b247c89c8c5ca8c32617dc/builds` and read a
  failed build's log at `/accounts/{account}/builds/builds/{build_uuid}/logs`.
- **Logs.** `POST /accounts/{account}/workers/observability/telemetry/query` filtered on
  `$metadata.service = flytower-mail` shows requests, cron runs and errors. This is the way to check the
  live Worker, since the sandbox cannot open mail.flytower.dev.
- **Data.** D1 can be queried through the connector. Read only, unless the work calls for a change.

Until first-run setup has been completed on production, the five-minute cron logs "Failed query"
errors because the tables do not exist yet. That is expected.
