# Chapter 13 State Transition Rules

These rules accompany the chapter's Artifact, Flow, and Behavior inputs in
`specs/` and stage-specific Interface/Workspace snapshots. They define the planned
increment, not implemented behavior. Inputs
have not been installed in FlowDesk. Resolve them with the existing
`workflow-draft`, `saved-workflow`, `agent-persona`, and `workflow-run` Artifacts,
the `workflow-editor` Interface, and Chapter 12 service Flows. Retain those
contracts rather than modifying their historical book copies.

## Editing Frames and Derived Values

An editing session has a fresh UUID when a workflow is opened, created, or
restored. Its current frame contains a draft and optional `selectedNodeId`.
No selection is encoded by absence in contracts; Angular may project it as null.
Every frame has a nonblank workflow ID, unique nonblank node and connection IDs,
valid connection endpoints and named-port compatibility, and a resolving
selection. An incomplete graph, blank working name, unconfigured Agent, or
unresolved persona remains representable. Graph executability is a separate
derived check using the current persona library. Validate identity/port/acyclic
connection constraints without requiring a complete executable graph.

Owned session data also includes an optional confirmed baseline, bounded undo
and redo stacks, and restoration provenance. Forms remain component-owned.
Expose pending input to guards; do not create a second mutable node model in
the state owner. The initial absent-workflow state has no frame.

Compare draft content by declared fields: ID, name, node fields, and connection
fields. Object property order is immaterial; node/connection array order and
exact stored string values matter. Omitted optional values and undefined are
equivalent in memory. Ignore selection, history, feedback, and requests.
Dirty is false when there is no frame; with a frame it is true if no baseline
exists or content differs. A confirmed save replaces the draft with validated
server-normalized content and becomes the comparison baseline. Form dirty flags
remain separate. Do not trim working values solely to hide an unsaved difference.

## Operations and Guards

Keep one pending service operation globally. Block graph operations, history,
workflow replacement, and selection during that operation or an open persona
form. A pending recovery choice also blocks graph initialization and automatic
recovery writes. Reject nonexistent selection and deletion targets without
changing the frame or history.

Name input is temporary component input until blur or Enter commits one rename.
Empty names may enter the applied draft but cannot be saved or run. Escape
restores the applied name. Before replacing a frame, moving history, selecting
another node, saving, or submitting, require name input to be applied or
explicitly discarded. Cancellation preserves the field and session. Explain
that reload recovery excludes unapplied name and node/persona form input.

For unapplied node settings, Apply requests validated configuration; discard is
an explicit decision before selection changes, deletion, history moves, or
workflow replacement. Cancel preserves all input and history. Invalid Apply
preserves input and reports findings. Applying settings must not invalidate
existing connected ports; retain Chapter 11's requirement to remove affected
connections first. Saving/running requires all settings to be applied or
discarded. Connection dropdown choices are temporary and reset at frame
replacement; choosing ports does not enter history or recovery.

Accepted content-changing operations are rename, add node, apply node settings,
connect nodes, remove connection, and remove node. One operation constructs and
validates a complete candidate before publication; rejection changes no editing
data. The `guardedEdit` token includes the originating frame and edit request.
No-op operations preserve both history stacks. Adding a node selects it;
configuration keeps its selection; deleting the selected node clears selection
and removes all attached connections. Other edits preserve resolving selection.
Publish graph, selection, and history as one session update. Components reset
forms and move focus after acceptance, never on every unrelated signal change.

## Bounded History

On an accepted edit, push the previous frame onto undo and clear redo. Bound
each stack to 50 frames and drop its oldest frame when needed. Selection-only
operations do not enter history. Undo pushes the current frame to redo and
restores the latest undo frame; redo does the inverse. Resolve unapplied input
first. Empty stacks disable their operation. Re-evaluate graph findings against
the current library after a move without altering restored identities.

Opening, creating, restoring, and confirming a save clear both stacks. Failed
saves leave stacks and baseline intact. Opening/creating requires deliberate
discard of a dirty graph; cancellation leaves frame, forms, history, recovery,
and editor context unchanged. Persona writes and runs are outside graph history.
Restoring a previous graph does not restore previous persona contents or a
previous saved revision.

## One Recovery Slot

Use browser localStorage key `flowdesk.workflow-draft.v1`. Store a strict
`workflow-draft-recovery` record with format `v1`, ISO capture timestamp, frame,
and optional confirmed baseline as `rememberedSaved`. Exclude forms, history,
library copies, run input/results, and pending request context. Store no model
credentials. A remembered baseline must have the same workflow ID as the frame.
Reuse generated draft/saved schemas, strengthening frame invariants separately;
do not accept arbitrary unknown fields or silently strip unsupported formats.

At startup, read the slot before initialization can write to it. A valid record
requires Restore or Discard. Malformed/unsupported data produces a visible
message and explicit removal choice; it does not become a graph or fabricate an
empty server library. Failure to read storage is reported and releases editing
with recovery unavailable. A pending record must not be overwritten by initial
library loading. Loaded-library assessment has an explicit unavailable state if
the backend load failed; that state is not a successful empty library.

After accepted edits/history moves and selection changes, synchronously attempt
to write the current dirty frame. Failure preserves the in-memory edit and old
record, reports that the latest state is not protected, and permits explicit
retry. Do not claim the latest draft is recoverable before the write succeeds.
When undo makes the graph clean, remove its matching slot. A confirmed save or
deliberate discard likewise attempts removal. Removal failure must remain visible
because an obsolete record may be offered on the next reload. Never delete a
record belonging to a different workflow implicitly. Before switching workflows,
resolve any pending record and the existing draft's discard decision; this
increment keeps one slot rather than a library of local drafts.
If removal fails during deliberate discard, retain the current frame/offer and
block replacement with another workflow until explicit removal retry succeeds.
Further in-memory editing of the current frame remains possible when no startup
offer is pending; do not silently overwrite a different record.

Restore validates the record, publishes its frame under a new editing-session
ID, resets forms/history, and retains remembered provenance separately. It does
not install `rememberedSaved` as a submission-ready baseline. The restored graph
is unsaved until Save succeeds, even if its content matches a loaded record.
Preserve the existing slot and remembered provenance until that explicit save
or discard; subsequent recovery writes retain it. Compare provenance with the
loaded library when available. A changed revision or an existing record with no
remembered provenance requires deliberate overwrite approval before Save. Retain
the restored draft when that approval is cancelled. An absent saved record may
be saved under its preserved workflow ID. Missing personas prevent running,
but allow recovery and saving a structurally valid incomplete definition.
No conditional PUT or cross-client conflict merge is promised; do not infer
concurrency protection from the UI overwrite decision.

## Service Completion Context

Allocate a new UUID per service request; include the current editing-session
UUID (an initial UUID also exists before a graph is opened). Operation determines
which optional fields are required: save-workflow captures workflow ID;
save-persona captures persona ID; submit-run captures workflow ID and confirmed
revision; load-run captures requested run ID. Load-library needs neither.
Capture the submitted payload separately, as immutable operation data.

`accept-editor-service-result` produces a completion decision of accepted,
ignored, or invalid. Compare editor lifetime, active request ID, operation,
session ID, and relevant workflow/revision or requested run identity. Ignore
obsolete callbacks without changing pending/error/success state, recovery,
history, or forms. A matching malformed/mismatched success produces visible
invalid-response feedback and ends only its own pending operation. A matching
failure preserves editing data and ends only that pending operation. Existing
HTTP validation remains necessary; passing it alone does not establish context.

For Save, confirm workflow identity and returned declared content against the
captured submitted draft using the existing transport normalization, then
install the returned frame/baseline and clear history. Preserve selection if it
resolves. For persona Save, confirm the normalized submitted values as well as
stable identity before updating the library or closing the form; preserve
identity and form values on failure.
For Submit, retain a known receipt, then start a new context for result GET;
the retrieved snapshot must match the submitted workflow/revision, declared
graph, normalized input, and receipt executor/status. Retain these submission
expectations with a matching receipt through GET failures and explicit retry.
Do not compare saved snapshot personas to the current browser library: the
backend captures saved persona values at submission, not versions pinned in
the workflow revision. Historical retrieval clears unrelated submission
expectations only when deliberately starting a different requested run.
For historical GET, require the requested run ID but allow another workflow's
snapshot without replacing the editor graph. Failed GET keeps a matching receipt
available. Retry performs GET only. Unknown POST outcome never automatically
resubmits. Current `busy` behavior remains; obsolete-context cases are exercised
with controlled completions and editor teardown rather than claiming concurrent
UI workflow switching is available.

## Stage Integration Inputs

The stage-one Interface, Workspace, Behavior, and scoped request are prepared;
installation is described in [README.md](README.md). They cover accepted renaming
and coordinated state with history capture. The
[history/recovery stage](stages/history-recovery/README.md) prepares explicit
undo, redo, restore, discard, recovery retry, and visible recovery/history states.
The [service-context stage](stages/service-context/README.md) prepares contextual
completion and result retry. Its acceptance operation is an internal callback
boundary, not a new Interface user action.
Bind new Flow triggers deliberately; do not infer them from action names.
Migrate only conflicting current Behavior statements about session-only edits,
preserving historical Chapter 11/12 evidence. Prepare stage-specific Workspace
output maps and bounded materialization requests. The stage-one map declares
planned Angular outputs; no implemented results are asserted by these inputs.
