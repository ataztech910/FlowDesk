# Chapter 10 Materialization Contract

This bounded exercise materializes `load-tasks` for the existing `/tasks`
dashboard. Read `AGENTS.md`, the Flow, Interface, Behavior, and Workspace DSL
references, and the selected specs before editing Angular files.

## Selected Contracts

- `specs/flows/load-tasks.yaml`
- `specs/interfaces/task-dashboard.yaml`
- `specs/behaviors/task-dashboard-empty-state.yaml`
- `specs/behaviors/task-dashboard-loading.yaml`
- `specs/workspace/flowdesk-angular-workspace.yaml`

## Source and Data Decisions

Use a static local JSON fixture at `public/tasks.json`, requested through
Angular HttpClient using the relative URL `tasks.json`. This is an educational
source, not a backend or persistent task store. Each load makes a new HTTP
request; this exercise adds no application cache.

The response is an array of tasks with string `id`, `title`, and `category`
fields and an optional string `description`. These are the fields of the
existing Task type in `src/app/task-ingest/task-ingest.ts`. An empty array is
valid. Reject a non-array response, null entries, missing required fields,
and fields with incorrect types. Do not coerce invalid data or replace it
with an empty array. Do not invent UUID, nonempty-string, or enum constraints.
An Artifact specification remains a separate follow-up; this document
explicitly records the interim data decision.

Opening the dashboard, Refresh, and Retry use the same load boundary. While
pending, show loading feedback, hide the task list, and disable Refresh.
Successful nonempty results select ready; an empty result selects empty.
HTTP and validation failures select error with Retry. No simultaneous UI
refresh is required: the UI prevents another refresh while pending.

## Deferred Work

The thirty-second cache policy is not accepted as implemented in this pass.
Its future output is reserved as `task-dashboard-cache.ts` with planned
status. The current data service is owned by the load-tasks Flow spec.
Auth, rate limiting, task creation, task details, and persistence remain
outside this exercise. Do not implement planned outputs or use the legacy
`specs/dashboard.interface.yaml` as the dashboard contract.

## Permitted Outputs and Verification

Use the current workspace entries for the data service, HttpClient
registration in app.config.ts, the local fixture, and the new loading tests.
Preserve existing component behavior and tests when they already satisfy the
selected specs. Keep browser response controls inside the verification tool;
do not add demo query parameters or scenario switches to the application.

Run `npm test -- --watch=false` and `npm run build -- --progress=false`.
Use Playwright to check `/tasks` with controlled delayed, nonempty, empty,
failed, malformed, and changed responses, including recovery through Retry.
Report commands, actual results, changes, and any checks not run. Distinguish
ad hoc browser verification from a committed E2E regression suite.
