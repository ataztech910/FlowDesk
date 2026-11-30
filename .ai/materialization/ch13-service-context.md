# Chapter 13: Saved Revisions and Run Context

Prerequisites: implement and verify ch13-state-core.md and
ch13-history-recovery.md. This is a prepared request, not execution evidence.
Install the stage-three inputs from the book's
`inputs/stages/service-context/README.md`. Preserve the accepted editor and
unrelated changes. No branch switch, commit, dependency or backend change.

## Inspection and Allowed Outputs

Read AGENTS.md, current DSLs, operation rules, editor-request-context Artifact,
accept-editor-service-result Flow, editor-service-context and final
editor-state-consistency Behaviors, and stage-three Interface/Workspace. Use
Angular MCP list_projects/get_best_practices and record unavailable guidance.
Inspect actual earlier-stage files, transport schemas/services, component effects,
backend capture semantics, fixtures, and tests before editing.

Create only the five stage-three planned outputs: context model, context schema,
pure completion decision functions, context unit tests, and
`scripts/ch13-service-context.playwright.js`. Modify the existing state service,
WorkflowEditor/template, and existing tests as needed for integration. Preserve
forms/focus, stage-two storage adapter, graph rules, services, server, routing,
dependencies, and earlier companion scripts. Merge map entries/statuses without
reverting accepted earlier stages. The state service's documented composite
exception now includes accept-editor-service-result; its primary source remains
apply-workflow-edit. Completion functions remain owned by their own Flow.

## Context and Immutable Expectations

Replace the component's numeric-only request guard with the explicit context
protocol while retaining one active service operation and teardown cancellation.
Allocate a UUID for each request and an editing-session UUID for initialization,
open, create, and restore. Keep subscriptions/effects in the component, active
context and accepted transitions in the state owner, and comparisons pure.
No callback should directly clear busy or mutate a signal before acceptance.

Generate a strict context schema with operation refinements. Load-library needs
request/session/operation only. Save-persona requires personaId; save-workflow
requires workflowId; submit-run requires workflowId/workflowRevision; load-run
requires runId. A submission-follow-up GET may carry both workflowId and revision;
they must appear together. Reject unrelated optional fields for other operation
kinds. Context IDs are UUIDs; existing workflow/persona IDs retain their current
nonblank-string contracts. Do not convert historical fixture IDs to UUIDs.

Store expected normalized inputs separately as immutable operation data, without
placing ideas/persona instructions in the context schema or local recovery.
Use the actual persistedDraftSchema, persistedPersonaSchema, and
workflowRunRequestSchema for transport normalization. Avoid ad hoc trimming or
object-serialization equality sensitive to key insertion order. Declared array
order and normalized field values remain significant.

## Completion Decisions and Effects

Implement accept-editor-service-result as accepted, ignored, or invalid decisions.
Evaluate lifetime, request ID, operation, session ID, and relevant identities
before applying an outcome. An obsolete success or failure returns ignored and
changes no pending state, feedback, editing frame, baseline, history, recovery,
form, receipt, or displayed run. A matching invalid context/payload produces
invalid-response feedback and ends only the matching pending operation.
A matching transport/API failure is an accepted failure outcome: preserve editing
data and classify it using existing failures; clear only its own pending status.
No effect after editor destruction; retain subscription cleanup.

For workflow Save, require the returned workflow identity and normalized declared
draft content to match the captured submitted definition. Preserve the frame,
baseline, captured history, local record, and form values on mismatch/failure.
Accept legitimate normalization and the new nonblank revision, then apply the
existing stage-two save/history/recovery boundary. Recovery removal failure
must still be shown alongside valid save confirmation.

For persona Save, require stable identity and normalized submitted values before
updating the library or closing the form. Preserve form identity/text on failure.
For Load library, accept only an active matching context and preserve pending
recovery offers; do not overwrite dirty/unapplied input or fabricate empty data.

For Submit, capture the confirmed SavedWorkflow plus normalized request. Accept
a valid receipt for the active POST; close that context and create a new context
for GET. Retain its receipt and expectations through matching GET failures so
explicit retry checks the same submission. POST has no returned graph to compare;
do not claim identity proof from its receipt alone.

For a submission-follow-up GET, require the requested run UUID, expected workflow
ID/revision, declared snapshot graph, normalized idea, and receipt executor/status.
Use existing run schema checks for graph/result consistency and persona references.
Do not compare captured personas to the current browser library: the backend
captures current saved values at submission, not a separately pinned persona
revision. Preserve that actual server contract.

Historical GET by deliberate Run ID checks that requested UUID and schema while
allowing another workflow/revision. Loading it leaves editor frame/selection,
unapplied fields, baseline, history, and local recovery untouched. Selected result
and all labels resolve within its recorded snapshot. Show a readable explanation
when snapshot graph/identity/revision differs from the current draft/baseline;
absence of an open graph is not a fabricated match. Keep Demo separate.

On a matching GET failure retain a matching receipt and expectations. Retry result
uses GET only. Manual retrieval of a different run clears unrelated receipt and
submission expectations, after the request is accepted for starting. Unknown
POST outcome reports that a run may exist; never automatically submit again or
invent a recorded failure. Stale-workflow rejection preserves edits and asks
for deliberate reload. Cancellation/teardown is not backend rollback.

## Verification and Screenshot

Use installed test tools and real HTTP testing conventions. Exercise ignored old
success/error with a newer operation pending; matching malformed confirmations;
same-ID/different-content save; legitimate normalization; wrong revision/idea/graph
in an otherwise valid run; receipt/status mismatch; POST-to-GET identity handoff;
historical results from another workflow; GET-only retry; and destroyed editor
cleanup. Correlate mismatch fixtures with their own valid schemas so rejection
proves context checking rather than merely transport invalidity. Keep delayed
tests within serialized UI scope; do not advertise concurrent workflow switching.

Run full Angular and backend suites, production build, formatting, whitespace,
and source-map checks. Run earlier stage browser journeys again because shared
service completion changed. Do not invent a lint pass. Generate the new browser
companion without overwriting historical scripts or reports.

Browser acceptance uses isolated actual backend data and a fresh editor. Save
personas and the six-node graph, run a known input, record UUID/revision, then
apply a different Reviewer label without changing the historical run. Load the
old UUID deliberately and select its Reviewer result. Assert old label/input/
revision in the snapshot, new applied label in the editor, unchanged draft and
recovery record, and zero extra POST for retrieval. Observe a failed result GET
with clearly labeled injection and GET-only retry; do not turn it into a second
submission. Use unit tests for obsolete-context cases inaccessible through the
globally blocked UI.

After those assertions pass, capture original
`flowdesk-historical-run-context.png` into the existing book
`drafts/ch13/figures/` directory supplied as `page.__ch13EvidenceDir`.
Use normal application styles, normally Chromium at 1600 × 1100 CSS pixels,
with current Reviewer visible and old Reviewer result selected. Capture a
legible workspace region including the differing labels and snapshot identity/
revision. No screenshot-specific CSS or retouching. Record date, viewport,
checkout, fixture IDs, script, injected failures, and evidence limits. The caption
for Figure 13.9 must explain that old results are attached to their own snapshot.

Record actual outputs, commands/results, meaningful corrections, and limits.
Execute the final editor-state-consistency scenarios with appropriate Angular,
backend, and browser checks, alongside stage-specific Behaviors. Prepared scenario
counts are not passed-test totals. Add real evidence to the chapter only after
verification; retain educational executor, local teaching deployment, and all
ADK/PWA limits.
