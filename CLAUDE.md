# CLAUDE.md

flowtree-node is the server around the flowtree engine (`../flowtree`, core library) on the figtree backend framework
(`../figtree`). UI libraries: bambooo (`../bambooo`, jQuery/AdminLTE, v2 components) and jsNGraph (`../jsNGraph`,
graph editor, `jsngraph/workflow`). Never write the name of the discontinued PHP predecessor of flowtree anywhere —
say "the PHP original" / "format 1".

## Structure

npm workspaces: `schemas/` (API contract, vts — shared by backend and frontend, browser safe), `plugins/*` (entry
plugins shipped with the repo, e.g. `plugins/http` = `flowtree-plugin-http`, also the template; `plugins/email` =
`flowtree-plugin-email`, SendEmail with an own SMTP client on Node built-ins, credential type `smtp`; `plugins/sql` =
`flowtree-plugin-sql`, Sql with mysql2, credential type `mysql`; `plugins/code` = `flowtree-plugin-code`, Code in a
sandbox process per run; a plugin asks to be isolated by default with `"flowtree-node": {"isolated": true}` in its
package.json, read by `EntryPluginService.isolatedByDefault`), `backend/` (figtree
app), `frontend/` (webpack + gulp, bambooo pages, jsNGraph editor; `inc/Task/` = inbox parts: one shared
`TaskEvents` stream, `TaskBell` (bambooo NotificationBell), `TaskPanel`, `ProcessTaskCard`; `Workflow/Config/UserTaskConfigForm` and
`StartConfigForm` = config forms of `UserTask` / `Start` with the bambooo FormDesigner; all other entry configs use
bambooo `VtsSchemaForm`; `Pages/Home` = home of participants (my tasks, start a workflow via `Start/StartDialog`, my
processes) and `Pages/Dashboard` = operator dashboard (`node/info` + `node/stats`, jsNGraph TrendStat / DonutChart /
BarChart), both bambooo `DashboardGrid` with the layout per user in localStorage (`Dashboard/DashboardLayout`);
`Pages/Inbox` = bambooo `ActionList`; `Workflow/LatestRunView` (latest run on the editor canvas: status per entry, tokens per connection;
route `workflow/latestrun`, input / output of an entry via `workflow/sample`), `Workflow/Config/SwitchConfigForm` (case builder, reuses the rules of `ConditionConfigForm`), `Workflow/EnumLabels`
(readable enum choices, told apart by their value set); `Workflow/NodePickerDialog` + `FollowUpSuggester` (suggestions on a free port, `workflow/followups`), test run values
in pickers (`workflow/sample`, process_read), `Workflow/WorkflowTemplates` (new workflow), U7; `Pages/Processes` + `Process/ProcessListCells` = process list (multi-line cells, children expandable, summary
columns of the `process` table filled on save, U6); `Pages/ProcessDetail` = process view in tabs Overview (`Process/ProcessOverview`) / Flow / Data (bambooo
`ValueTable`) / Log / Technical, U5; `Workflow/EntryInspector` = entry editor as a panel beside the graph (bambooo `SidePanel`; Apply / Reset, asks
for unapplied changes), content in `Workflow/EntryForm` (tabs Parameters / Available values / General / Advanced /
Credentials / Docs; labels from `configHints[].label` via `I18n.server`, docs from `EntryTypeInfo.docs`, note in
`ui.note`), `Workflow/EntryDialog` = the same form in a modal (process view), U4; `Workflow/Config/ConditionConfigForm` = rule builder of Condition (all/any, groups, fixed value or another
value, U3); `Workflow/ParamWidgets` = value pickers from the config hints of an entry type (bambooo `PathPicker`,
`PathListInput`, `TemplateInput` via `VtsSchemaForm.fieldFactory`, also used by the UserTask form, U2; U3: durations, date/time, key/value tables via bambooo `DurationInput`,
`LiteralInput`, `KeyValueInput`); `Workflow/ParamList` = design-time params (`workflow/params` → flowtree `WorkflowParams`) as a tree, tab "Available values"
of the entry dialog (U1 of flowtree `docs/ui-roadmap.md`); `Process/RunTimelineCard` = run timeline of the process detail (trace → `Process/RunSteps` →
jsNGraph `RunTimeline`, idle gaps squeezed, replay in the graph via `WorkflowRun.fromSteps` + `WorkflowReplay`); `Workflow/WorkflowPermissionDialog` = start / read permissions; `inc/I18n/` = UI
languages, see Rules). Design of the engine side:
`../flowtree/docs/architecture.md`, `../flowtree/docs/runtime-api.md`.

Backend: `Db/` (entities, raw-SQL migrations, loader), `Engine/` (flowtree SPI on MariaDB/Redis: `MariaDbProcessStore`,
`RedisLease`, `RedisExecutionQueue`, `VaultCrypto`, `VaultCredentialProvider`), `Services/` (`EngineService` owns the
ProcessEngine, `TickJob`, `EventHub` + `EventBridgeService` = ClusterEvents → WebSocket, `UserService`,
`WorkflowService`, `CredentialService`, `GroupService`, `TaskService` = task API on the `task` index that
`Engine/TaskIndex` (a `MariaDbProcessStore` hook) keeps in step with `token.wait.task` on every save, `StartService` =
start permissions (table `workflow_permission`, not versioned), start with the start form of the `Start` entry
(validated by `FormValidator`, `meta.startedBy` → column `process.started_by`), "my processes"), `StatsService` =
`node/stats` (processes started / ended / failed and tasks done per 24 h bucket, the period before, task times), `Federation/` (step 7: `FederationSigner` HMAC v1 + replay protection, `PeerDirectory` = `NodeDirectory` for the `PlacementRouter`, `FederationRemoteExecutor`, `FederationReceiver`, `HttpFederationTransport`, `Federation` bundles them; `PeerService` stores peers with encrypted keys, `FederationHelloJob` announces, `FederationRoute` = `/json/v1/federation/*` without session, `PeerRoute` = admin), `Plugins/` + `Services/EntryPluginService` (step 8: entry plugins via figtree `PluginManager`, key `flowtree`,
disabled until enabled in table `plugin`, applied on restart, collisions fail the plugin; optional per plugin `isolated` = run() in an own flowtree `EntryPluginWorkers` pool, heap limit `plugins.worker_heap_mb`), `Routes/` (figtree
`DefaultRoute`, `/json/v1/<base>/<name>`), `Ws/`
(`/ws/v1/events`), `Application/` (app wiring, first-admin hook).
Triggers (E1 of flowtree `docs/entries-roadmap.md`): Schedule and ErrorTrigger live in the flowtree core and are fired
by `ProcessEngine.triggers` (`Services/ScheduleJob` = cluster-exclusive tick every second, config `schedule_cron`);
the node-only entries `Webhook` + `RespondWebhook` are in `Entries/` (`registerNodeHandlers`, schemas in
`schemas/src/Entries/Webhook.ts`), served by `Services/WebhookService` via `Routes/HookRoute` = `ANY /hook/<workflow>/<path>`
without session (auth by credential http-header `{name, value}` / basic-auth `{user, password}`, rate per hook
`webhook_rate`). `EngineService._startTriggers` registers the latest version of every workflow at start and on the
cluster `workflow` event. `SharedCounter` (E2) counts across the processes of a tenant in table `counter`
(`Engine/CounterStore`, row locked per count). `Notify` (E3) stores one row per user in table `notification`
(`Services/NotificationService`, users / groups / roles resolved to enabled users); the live event `notification` carries
only the user id and goes to that user only; the message bell is `frontend/src/inc/Notification/MessageBell`; old rows
are removed by `NotificationCleanupJob` (`notification_days`, default 30); finished root processes by `ProcessCleanupJob`
(`process_days` / `process_failed_days`, default 0 = forever, `settings.retention` of the latest workflow version wins). Entries that need the server go into `Entries/`, integrations with outside systems into
plugins, everything that works on params alone into the flowtree core.

## Commands

```bash
npm run build             # schemas → backend → frontend
npm run lint              # from the root (eslint.config.js, figtree style: no newline at EOF)
npm run typecheck
npm test                  # backend unit tests (vitest)
npm run test:integration  # Docker MariaDB 3392 + Redis 6392 (scripts/test-integration.sh); never use 3306/6379 for tests
```

## Rules

- Dependencies are pinned git commits (flowtree, figtree, figtree-schemas, bambooo, jsngraph, vts); one vts for all
  (root `overrides`). Update pins deliberately and together.
- The frontend imports flowtree only via `@stefanwerfling/flowtree/schemas` (the main index is Node only).
- API changes start in `schemas/`; backend and frontend use the same schemas (response validation in the UI).
- Tables come from migrations (`synchronize: false`); a schema change = a new migration class.
- Credential values never leave the node: write-only in the API, never logged, decrypted only in `resolve()`. Same
  for peer keys (write-only, encrypted, AAD `#peer/<id>/<in|out>`).
- Validation: figtree routes compile schemas (`VtsSchemaCompiler`); own checks use `VtsSchemaCompiler.validate()`
  (backend) or vts `SchemaCompiler.validate()` (frontend), never `schema.validate()` directly.
- Plugins depend only on `@stefanwerfling/flowtree` (peer dependency, contract `EntryPlugin` / `EntryPluginBase`), never on
  the backend; build them before the backend (`npm run build` does).
- Federation routes answer with their own HTTP status (`HandlerResultType.handled`): figtree would send 200 / 204.
- figtree CLI args use `--name=value`.
- UI texts are English source texts through `I18n.t('…', ...params)` (`inc/I18n/I18n.ts`, bambooo `Lang` v2 by source
  text, sprintf `%s`/`%d`); German in `inc/I18n/Texts/*.ts` (bambooo brings `BAMBOOO_TEXTS_DE` for its components).
  New text → add the German entry; `npm run i18n:check -w frontend` must pass. Translate at use time, never in static
  fields or top-level consts (evaluated before `I18n.init()`). Dates / numbers with `I18n.locale()`. The language
  switch stores the choice and reloads. Server messages stay English except form field errors (`I18n.fieldError`).
- Commit only when asked; branch first on main. Code, comments and docs in English.
