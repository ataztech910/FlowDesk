# Chapter 13: Coordinated Editor State

This is the first bounded implementation request, not a result report. Run it
against the existing Chapter 12 implementation after installing the inputs
listed in `specs/ch13-state-transition-rules.md`. Preserve existing work.
Do not switch branches or commit. Reinspect the checkout before editing.

## Sources and Inspection

Read AGENTS.md and the six `.ai/dsl/` references. Use Angular MCP list_projects,
then get_best_practices with the returned workspace path; report failed calls.
Inspect package/configuration, lazy workflow routing, WorkflowEditor,
WorkflowCanvas, PersonaForm, graph rules, all Chapter 12 HTTP services, and
existing editor tests. Read the installed workflow-editor Interface,
workflow-editing-frame Artifact, apply-workflow-edit Flow, editor-state-core
Behavior, and cumulative Workspace map. Read the final rules as context but
implement only the stage below. No new dependencies or backend changes.

## Stage Boundary

Create a component-provided WorkflowEditorState in
`src/app/workflow-editor/state/workflow-editor-state.ts`. Keep one state instance
per WorkflowEditor, not a root singleton. Own the applied frame, saved baseline,
loaded library, shared pending/error/notice state, persona editing context, and
run inspection data there. Components keep Reactive Forms, temporary name text,
DOM references, discard prompts, and focus management. Preserve existing child
inputs/outputs and the lazy route. Keep the Chapter 12 request effect and counter
in WorkflowEditor for now, with teardown cancellation and its existing guard.
Route accepted responses to explicit state methods; do not expose writable
signals for component/template mutation. Move all existing shared inspector
writes behind methods as part of this ownership migration.

Materialize workflow-editing-frame as a strict schema and inferred model under
`state/`; reuse graph schemas and connection rules, adding structural frame
invariants without requiring an executable graph. Use pure transition functions
in `state/workflow-editing-transitions.ts`. Return accepted/rejected/no-op
outcomes so the component can reset forms or move focus only after acceptance.
Publish frame changes in one state update. Clone boundary values; ensure edited
objects cannot mutate saved library records or input fixtures. Expose read-only
signals and computed projections for selected node, dirty status, findings,
ports, blocked controls, and run eligibility.

Implement apply-workflow-edit fully, including capture of the previous frame
into bounded undo history and clearing redo on a content-changing edit. This
stage provides history capture only: no undo/redo movement, controls, local
storage, recovery prompts, request-context schema, or new completion protocol.
History remains private until the next increment. A no-op preserves history.
Open/create/confirmed-save clear captured history. Keep saved baseline outside
history. These bounds prevent the state refactor from implementing all later
sections just because their specifications are available.

## Graph and Form Integration

Preserve add/configure/connect/remove rules and labels. Remove node and attached
connections together; clear a removed selection. Validate target existence.
Reject an incompatible configuration without altering graph or form input.
Derive dirty from declared content versus the confirmed baseline: exact strings
and array order matter, object key order does not. New drafts remain unsaved;
an absent draft is clean. Returning to the saved content clears dirty without
another save. Graph findings and pending form input remain separate.

Introduce component-owned temporary name input. Commit one rename on blur or
Enter; Escape restores applied text. Block Save/Run while name input differs.
Resolve or discard temporary name and node input before replacing frames or
switching selection. Browser blur can commit before a button click; honor that
event order without applying twice. A cancelled discard preserves input and
selection. An open persona form remains a guard. Existing Add controls may stay
disabled with unapplied node input; no silent discard is permitted.

Do not reset forms through an effect that depends on all shared state. Reset
node/name fields at explicit open/create/selection/apply/save boundaries. A
successful historical GET must retain unapplied form values. On save success,
use the validated normalized envelope, retain resolving selection, clear dirty,
and reset fields to confirmed values. Failed saves preserve frame, selection,
baseline, form input, and captured history. Maintain current run ID, receipt,
snapshot, GET retry, uncertain POST, and demo distinctions. No new server
execution behavior is introduced.

## Allowed Outputs and Ownership

Create only the six planned outputs added by the stage Workspace: frame model,
frame schema, pure transitions, state service, state-core unit tests, and
`scripts/ch13-state-core.playwright.js`. Modify workflow-editor.ts/html/scss and
its existing unit tests as needed for this contract. Keep PersonaForm and
WorkflowCanvas implementation unchanged unless a specific failing acceptance
requires a documented correction. Preserve transport services, shared graph
rules/schemas, server code, dependency versions, routing, fixtures, and historical
book/evidence files. Ask no permission for routine reversible edits within this
authorized scope; report actual filesystem restrictions if encountered.

The state service is an explicit composite integration output: apply-workflow-edit
is its primary Workspace source, with the Interface and existing service outcomes
supplying coordinated state. Pure transitions remain owned by that Flow; model
and schema by the Artifact; new tests/browser checks by editor-state-core.
Update existing map entries in place and mark each new entry current only when
its file actually exists. Do not interpret the whole cumulative map as edit scope.

Migrate existing name-input tests to blur/Enter acceptance rather than weakening
their retained-value/save assertions. Keep current tests for failed saves,
identity, cancellation, focus, pending gates, duplicate clicks, historical runs,
GET-only retries, and destroyed-instance cancellation. Revise a live Behavior
only when a specific statement conflicts with this stage; bump a changed
contract appropriately and record the migration. Do not install the final
editor-state-consistency Behavior as a claim of stage-one acceptance.

## Verification and Evidence

Use installed Vitest and Angular HTTP testing conventions. New tests must cover
observable editing sequences, component-scope isolation, fixture immutability,
temporary versus applied input, atomic deletion, derived clean status, rejected
Apply, save retention, and unrelated-result updates retaining forms. Do not
replace existing service tests with fake success-only state setters.

Run `npm test -- --watch=false`, `npm run server:test`, and `npm run build`.
Use installed Prettier on changed supported files, then check formatting. No
lint script/target is currently configured; report that instead of claiming a
lint pass. Check whitespace and Workspace source/path consistency, including
new untracked files. Run browser observations against the actual local services
with isolated temporary backend data. Adapt the Chapter 12 companion function
only as a reference; write the new stage function without overwriting it.

Browser acceptance must apply and reverse a rename by entering the original
value again, retain library name until saving, configure/remove a selected node,
cancel an input-discard attempt, retain text through a labeled injected save
failure, preserve unapplied settings while loading a known historical run, and
exercise keyboard name acceptance/Escape and focus after removal. Record any
injected failures distinctly. Check duplicate saves and GET-only retry through
request observation. No screenshot is required solely to prove a refactor.

Report the actual starting branch/HEAD and dirty state, installed inputs, changed
outputs, commands/results, browser observations, meaningful corrections, and
limits. A successful stage-one result does not establish undo/redo operation,
local recovery, or the later UUID completion-context protocol. Do not report
proposed tests as passed.
