# Chapter 12: Editor Integration

Prerequisites: materialize and verify ch12-persistence.md and ch12-runs.md.
This request is not an implementation report. Preserve existing work; no commits
or branch changes without authorization.

## Sources

Read AGENTS.md, all six current DSL references, the updated workflow-editor
Interface, service-backed-editor Behavior, all five Chapter 12 Flows, their
Artifacts/Behaviors, and the workspace map. Inspect actual generated services,
schemas, and server contracts before binding actions. All paths are relative
to the FlowDesk checkout. Do not generate fake service substitutes.

## Library and Draft

On entry, invoke load-library once. Display loading separately from empty and
error. Block editing until the initial load succeeds; expose Retry loading on
failure, never a fabricated empty library. Load responses replace data only
after validation. After initial success, Reload Library must not silently discard
edits: disable it while draft/node edits exist or the persona form is open.

Display saved workflow names and revisions in the library. Opening one copies
its draft into editable state and retains its saved envelope separately. Never
mutate the saved envelope through editor bindings. Clear stale node selection.
Create Workflow allocates a fresh UUID, supports an editable nonblank name, and
does not write until Save Workflow. Remove the fixed session-workflow identity.

Track minimal unsaved status for graph/name changes and unapplied node settings.
This is local correctness, not a new state library. Add/remove/configure/connect
operations must mark draft changes; a saved revision alone does not mean the
current draft matches it. Save Workflow requires no open persona form or unapplied
node fields; it may save an incomplete graph. Run requires a confirmed saved
envelope, no unsaved/unapplied edits, nonblank idea, and passing local graph checks.
The backend remains authoritative. New/open workflow actions require explicit
discard confirmation if draft or node edits would be lost. Reloading the browser
may still lose unsaved edits; state that limitation rather than claim recovery.

## Persona and Workflow Saves

Keep the apply-persona action identity but label its button Save Persona and
explain the new persistence semantics. The child validates and emits; the parent
invokes SaveAgentPersona. Allocate a new persona ID once per creation attempt,
not on every submission, so a retry after an uncertain response cannot silently
create a different record. Cancel ends that creation attempt. Existing IDs remain.

While saving, disable duplicate submission and edits/close actions that would
invalidate the pending payload. On validated success, update the saved collection,
close the persona form, and return focus to the library heading. On failure,
leave form values and identity intact, show an associated error, and re-enable
controls. Do not treat emitted child data as an already confirmed saved persona.

Save Workflow snapshots the applied draft and invokes SaveWorkflowDefinition.
Block editing/selection switches during the request in this bounded increment.
Only a validated identity-matching response updates the saved envelope/revision
and clears unsaved status. On failure retain the draft and previous saved revision;
do not mark unsaved edits saved. A transport failure says Save not confirmed,
not that the backend definitely rejected the write. Retrying a save is explicit
and retains the same record identity; do not retry automatically.

## Submission and Inspector

Expose a labeled Idea field and Run Saved Workflow. Explain educational-v1,
semicolon-separated plan steps, and the absence of model calls. Show the saved
workflow identity/revision being submitted; personas are resolved from the saved
library at submission, not pinned by workflow revision alone. Disable conflicting
edits and duplicate submissions while pending. Do not fabricate node progress.

Subscribe once per deliberate operation. A validated receipt retains runId and
terminal status, then invokes load-run with that ID. A failed receipt is a failed
execution, not a green success notification. GET failure retains the receipt and
offers Retry result, which invokes only load-run, never submit-run.
Provide a Run ID field and Load Run action so a recorded ID can be retrieved after
page/backend restart without a run-list endpoint. Do not claim recoverability of
an unknown ID when the submission response was lost.

Use explicit inspector modes none, demo, and run. Keep View Demo Run and its fixed
fixture untouched as a separate option. The run mode displays executor, run ID,
snapshot workflow name/id/revision, status, and selected node result. Resolve node
labels from the run snapshot, not the current draft. Show recorded input/output,
skipped reason, or error; absent output is never a fabricated success value.
Opening a historical run does not replace the current editable graph.

On a new submission/retrieval, clear or explicitly mark the old result as previous;
never relabel it with a new pending run ID. Disable competing inspector selections
while retrieval is pending and guard callbacks with request identity. Ignore results
for an obsolete request or destroyed component; clean up subscriptions on teardown.
Cancellation does not imply rollback of a backend save or run.

On stale-revision rejection keep edits and explain that the library must be
reloaded deliberately. On lost/malformed submission response explain that a run
may exist, do not auto-resubmit, and require explicit user intent for another run.
API rejection, execution failure, and result-fetch failure remain distinct states.

Replace the obsolete session-only/no-executor notice with truthful wording:
saved records survive reload, unsaved edits do not; the executor is educational
and no AI model is connected. Keep persistence/run state separate from graph
validation messages. Announce pending/completion status and errors accessibly;
preserve visible focus and field labels. No cosmetic redesign or mobile work.

## Allowed Changes and Contract Migration

Modify workflow-editor.ts/html/scss and persona-form.ts/html/scss only as needed
for the above interactions. Keep workflow-canvas and graph rules unchanged unless
a specific integration defect requires a scoped correction. Do not rewrite the
backend/services to bypass their validation or replace them with browser storage.

Update the existing Interface-owned workspace entries in place. Add
src/app/workflow-editor/service-backed-editor.spec.ts owned by
specs/behaviors/service-backed-editor.yaml with angular-unit-test.
Existing source files remain owned by their recorded specifications.

Revise specs/behaviors/persona-editor.yaml and workflow-shell.yaml where their
session-only requirements conflict with confirmed saves/library loading. Preserve
their create/edit/cancel, focus, and route expectations. Update affected tests in
persona-editor.spec.ts, workflow-editor.spec.ts, and workflow-graph.spec.ts to
provide deliberate service responses and assert the new contract; do not merely
delete failing assertions. The graph's unsaved reload reset remains valid while
saved personas/workflows are now reloaded. Bump changed Behavior contracts as a
breaking change according to the project convention and explain the migration.

The Chapter 11 book, replay inputs, and evidence scripts are historical artifacts;
do not edit them to make their old totals appear current. Generate new browser
checks as scripts/ch12-editor.playwright.js in FlowDesk (a companion function for
Playwright MCP, not a claim of an installed E2E runner). Register its ownership
from service-backed-editor Behavior using angular-e2e-test and document execution.
No test framework installation, state library, undo/recovery system, PWA, or ADK.

## Checks and Screenshots

Run full Angular/server suites and production build. Unit tests control delayed
responses, rejection, duplicate clicks, invalid responses, and obsolete callbacks.
Browser acceptance uses actual services with isolated temporary backend storage.
Create/save personas and the six-node graph, reload/open it, run both branch inputs
and the failure input, and inspect the recorded outcomes. Restart the backend and
retrieve a known run ID again. Test failed saves retaining text and result-fetch
retry without another POST; clearly identify any injected failures in the report.

Capture screenshots only from this running implementation: restored library,
run result with identity/executor, and visible save error with retained input.
Do not fake screenshots or claim backend restart based on page reload alone.
Report observed commands/results, source changes, and remaining limitations.
