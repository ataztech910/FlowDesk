# Chapter 13: Draft Recovery and Editing History

Prerequisite: implement and verify ch13-state-core.md. This request and its
inputs are prepared, not executed. Install the stage-two inputs according to
the book's `inputs/stages/history-recovery/README.md`; in FlowDesk they become
the listed `specs/` and `.ai/materialization/` files. Preserve unrelated work.
No branch switch, commit, dependency change, or backend change is requested.

## Inspection and Scope

Read AGENTS.md and current DSL references. Use Angular MCP list_projects and
get_best_practices, recording failures honestly. Inspect the actual state-core
outputs, forms, service guards, graph rules, tests, and cumulative map. Read
workflow-draft-recovery, move-workflow-history, restore-workflow-draft,
editor-history-recovery Behavior, stage-two Interface, and
`specs/ch13-state-transition-rules.md`.

Retain component-scoped state ownership. Implement history movement using the
captured frames from stage one. Add the strict recovery schema/model and a
storage adapter that reports read/write/remove outcomes. Keep state restoration
decisions in WorkflowEditorState; storage must not own another mutable graph.
The stage remains serialized by current busy/readiness guards. UUID completion
context materialization belongs to the next increment.

## History and Forms

Implement Undo and Redo through move-workflow-history with maximum 50 entries
per stack. Restore graph and selection as one frame, preserving identifiers
and attached connections. Keep the confirmed saved baseline outside history.
New content-changing edits clear redo; no-ops and selection do not. Re-evaluate
findings using current personas. Open/create/restore/confirmed-save clear history;
failed saves retain it. Never reverse persona writes or runs.

Resolve unapplied name/node fields explicitly before moving history. Cancelled
discard must leave frame, text, selection, and both stacks untouched. An open
persona form or pending service request blocks history. Reset forms only after
accepted movement; preserve visible focus on an available control after renders.
Provide keyboard-accessible Undo/Redo buttons with truthful disabled states.
No global shortcut is required; do not intercept typing inside fields.

## Recovery Storage and Startup

Use exactly `flowdesk.workflow-draft.v1` in localStorage. Store supported format
v1, capture time, editing frame, and optional rememberedSaved provenance. Reuse
frame/saved schemas; require strict fields, unique IDs, valid selection and
existing compatible acyclic connections. Incomplete graphs and absent personas
remain recoverable. Invalid/unsupported data needs visible rejection and explicit
removal; preserve the record until that decision succeeds. Credential fields,
form values, stacks, requests, library copies, ideas, and run results are excluded.

Read the slot synchronously before initial library loading can trigger writes.
Initial load may complete while an offer exists but must not initialize a graph
over it. Restore/Discard stay guarded while a service request is pending.
Read failure displays recovery unavailable and releases normal initialization
under existing service-readiness rules. Do not fabricate an empty library.
For retry after unavailable reads, read again before writing and resolve any
existing record deliberately; never overwrite an unread slot.

Attempt a recovery write after accepted edits/history moves and selection changes
while dirty. A failed write preserves the in-memory operation and old record,
exposes explicit retry, and states that the latest state is not protected.
Successful write clears only the matching recovery warning, not service errors.
When the graph returns to its confirmed baseline, remove its matching local
record. Confirmed Save and deliberate discard also attempt removal. Removal
failure stays visible even alongside server success. Unknown/different records
must never be silently replaced or removed.

A failed removal during deliberate discard keeps the recovery offer/current
editing frame; block opening/creating a different workflow until explicit removal
retry succeeds. In-memory editing of the current frame remains possible if no
startup offer is pending. Do not claim local persistence for a different draft.

## Restoration and Saved Provenance

Restore publishes a validated frame, new session identity, empty history, and
reset forms. Preserve workflow/node/connection IDs and selection. Retain
rememberedSaved solely as provenance and carry it through subsequent local
writes until confirmed save/discard. Do not install it as a ready baseline.
Show unsaved status and require an explicit confirmed save before submission,
even when recovered content matches a loaded definition.

If library loading failed, show the restored frame and preserve Retry loading;
do not change ready to true merely because local validation passed. Compare
provenance when the library is actually available. Missing personas become
findings, not destructive rejection. If the loaded revision changed, or an
existing server record has no remembered provenance, Save requires explicit
overwrite confirmation; cancellation retains the draft and sends no PUT.
Recheck the loaded record at the time of that decision, while retaining the
known limitation that Chapter 12 PUT is not a conditional write or conflict merge.

## Outputs and Contract Migration

Create the six planned stage-two outputs: recovery model/schema, pure history
transitions, storage adapter, history/recovery unit tests, and
`scripts/ch13-history-recovery.playwright.js`. Modify the existing state service,
pure editing transitions, WorkflowEditor and its template/styles/tests only as
needed. Keep graph rules, child components, transport, server, routing, and
dependency versions intact. Update map statuses only for existing outputs;
merge the cumulative map without reverting stage-one statuses.

The state service's composite integration exception now also includes
move-workflow-history and restore-workflow-draft while apply-workflow-edit remains
its primary owner. Keep separate owners for history functions, recovery
schema/model, storage adapter, and new tests. No duplicate path entries.

Migrate current Behavior requirements that say all unsaved applied drafts reset
after reload to the deliberate recovery outcome. Preserve statements about
unapplied forms and execution limits, saved-record survival, identity, focus,
and request errors. Keep historical Chapter 11/12 prose, scripts, screenshots,
and test totals unchanged. Do not install the final consistency Behavior as
proof of UUID context handling in this stage.

## Checks and Screenshots

Run Angular/server suites, production build, and formatting checks using installed
tools. Add meaningful tests for history boundaries, 51-edit limits, undo deletion,
redo branching, cancelled form discard, startup read-before-write, unsupported
records, identity/selection mismatch, missing personas, storage read/write/remove
failures, explicit retry, and retained provenance. Test library arrival while an
offer exists; ensure no draft overwrite. Cover save success with removal failure
and overwrite cancellation sending no request.

Use real services and isolated backend/browser storage for browser acceptance.
Create/save the six-node graph; apply and undo Reviewer deletion; redo it; undo
again and make a new edit to clear redo. Apply a Reviewer label, write recovery,
reload, and assert that initial load preserves the record. Observe zero automatic
PUT/POST. Capture the offer only after its assertions pass. Restore, assert exact
graph/selection identities, empty history, unsaved status and save-before-run;
capture that state. Confirm a save and assert local record removal separately.

Inject a labeled failure of setItem for only the recovery key before a later
applied change; retain the previous stored record. Assert that the edit remains
applied and undoable and a warning/retry appears. Capture the local-error state,
then remove the injection and exercise explicit retry. Keep unit storage fault
tests distinct from controlled browser fault injection. Restore normal storage
in cleanup, including when the browser script fails.

Capture original PNGs through Playwright's screenshot APIs at a readable desktop
viewport, normally Chromium 1600 by 1100 CSS pixels. The script requires
`page.__ch13EvidenceDir` before capture; it must point to the existing book
`drafts/ch13/figures/` directory. Save flowdesk-recovery-offer.png,
flowdesk-restored-draft.png, and flowdesk-local-recovery-error.png there. Select
appropriate regions using normal styles; no reconstructed UI, screenshot-specific
CSS, or image retouching. Label the injected fault in Figure 13.8's caption and
verification prose; the application should display its ordinary storage error,
not test-runner details or a screenshot-specific overlay.

Record identities, commands/results, corrections, date/viewport, starting checkout,
script and limits. Add observed evidence and captions to the book only after
verification. Screenshots do not prove graph identity or lack of network writes;
the script must assert those separately. PWA, provider execution, cross-tab sync,
and later completion contexts remain outside this increment.
