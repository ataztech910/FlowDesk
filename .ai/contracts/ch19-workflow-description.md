# Workflow Description Evolution Contract

Prepared 2026-11-28. These are materialization inputs, not installed behavior.
Start from Chapter 18's accepted 324-path source and the Chapter 19 consumer audit.
No provider/model, cloud/account access, hosted CI or publication is authorized.

## Value and Data Shape

Add optional `description: string` to every declared workflow draft shape,
including frame.draft, rememberedSaved.draft, saved/library drafts and run
snapshot workflows. This is author-written workflow metadata, not an execution
input or instruction. Node/port identities, graph rules, provider payloads,
access and submission behavior retain their existing contracts.

Raw description form input must be a string. Normalize CRLF and standalone CR
to LF, then apply JavaScript String.trim(); do not normalize Unicode composition
or collapse internal whitespace. At most 1000 Unicode code points are permitted
after normalization (not UTF-16 code units). A normalized empty string clears the
field: omit the property from a committed/serialized draft. Undefined is permitted
as absence at trusted internal boundaries; never coerce null, numbers or objects
into user text. Canonical nonempty strings contain at most 1000 code points.

Normalize only explicit description edit input. Data read from storage/API/run
records must validate as absent or a canonical nonempty description. Reject
invalid/noncanonical supplied descriptions rather than silently trimming stored
values. Preserve all unrelated draft fields and strict unknown-field rejection.
The base Artifact declares type/optionality; these normalization/range semantics
are supplied by this companion and Behavior, not invented DSL constraint keys.

## Applying the Value in Angular

Expose a labeled Description multiline input with an explicit Apply description
action in both verified and local editors. Show field validation feedback without
discarding the user's raw input or changing the applied frame on failure. An old
draft with no description displays empty input without mutating its stored bytes.

Both Interfaces explicitly bind their apply-workflow-description action to the
new Flow. Its inputs are editingSession, description and inputDecision; output is
updatedSession. The Flow guards pending-input decisions and normalizes/validates
the string, constructs a description edit, and delegates to the existing pure
edit/history transition before returning the same accepted/no-op/rejected decision
family used by that pipeline. No separate history or direct frame mutation.

Extend the edit union with `describe` carrying normalized description or absence.
The declaredDraft/sameDraft projection must include description with absent and
undefined treated equivalently; description-only change must produce an accepted
frame and one history entry. Canonically identical input is a no-op. Clearing
deletes the property. Undo/redo restore the prior value/absence. Selection, node
graph, IDs, scope and saved revision are not changed by a description edit.

The new Flow's pure helper does not save or write storage. Existing coordinators
must commit accepted results through the same state/effects path as other edits:
protected recovery when appropriate, confirmed synchronization of opted-in desktop
copies, dirty state and navigation/protection feedback. Preserve the prior order
and failure semantics of those operations rather than inventing a global atomic
transaction. This input joins existing unapplied-input/navigation/update decisions;
typing alone never counts as applied or protected work.

## Compatibility Directions and Format Identification

The new matched Angular/API implementation must read accepted old drafts lacking
description: saved definitions/library, editing frames, protected v2 recovery,
legacy v1 candidates, desktop-v1 copies and old run snapshots. Absence means no
description, not an invented default persisted on load. Reads must not rewrite
records, change revisions, claim ownership or perform a save. Retain their exact
original bytes until a separately authorized edit/claim/save writes a record.

Keep existing storage prefixes and outer format literals v1, v2 and desktop-v1.
This optional nested addition has an absent representation that the new readers
can accept directly, so it needs no on-disk converter or startup rewrite. Update
specification contract versions independently. This is a deliberate backward-read
decision, not a claim of bidirectional compatibility or changed-code PWA update
compatibility.

Old strict readers may reject nonempty descriptions in new output. Downgrading or
mixing an old frontend/API with new descriptive records is unsupported. Do not
strip descriptions to manufacture rollback compatibility. Keep Angular and API
contract updates matched in the local fixture. Retain a frozen old reader/schema
fixture to demonstrate rejection and unchanged input bytes; it does not establish
cross-version deployment or a universal old-browser guarantee.

Unknown outer formats, extra fields, malformed JSON, invalid frames, mismatched
scope/keys, invalid description values or oversized desktop records remain
rejected. Preserve original bytes, show existing bounded failure feedback and
retain current in-memory work. No automatic deletion/reset or format promotion.

The legacy claim retains its explicit verified-operator and scoped-slot conditions.
Both its old-frame input and new scoped output must accept the description shape
when valid. Do not add automatic claims or claim atomic multi-key/readback recovery.
Desktop consent, limits, readback, fresh verified handoff and separate explicit
Save remain. In records containing rememberedSaved, validate/preserve that nested
draft's own description; an unsaved edit cannot rewrite saved provenance.

## Save, Run Records and Ownership

Update client persisted/library shapes and server/contracts.mjs together. Preserve
all existing persona/library exports and RepositoryError behavior. Existing PUT
validation and saved response checks must preserve the description and revision
semantics; library reads must accept old data without an implicit write. Run-record
readers must accept historical snapshots lacking description without executing
them, and preserve canonical description when it exists. Do not inject metadata
into model payloads or start a real/educational workflow just to test these reads.

Preserve all 159 current Workspace primary owners. Add four genuinely new output
paths: a description schema helper, Flow transition helper, focused Angular test,
and local verification command. Also declare server/contracts.mjs as a planned
Artifact-owned server-module; it exists but was outside the old generated map.
This adds ownership, not a new backend file or permission to overwrite its other
contracts. The prepared 1.15.0 map has 164 entries. Revise affected existing
outputs under their previous owners and depend on the new Flow/Behavior/companion.
Keep three inherited planned outputs. Install only a reviewed accepted subset.

## Required Evidence and Release Identity

Behavior cases must distinguish old-to-new reads, canonicalization, invalid input,
description-only edits, no-op, clear/undo/redo, local restart, recovery/legacy claim,
saved provenance and explicit save, old run reading, invalid/unknown records,
pending-input/update decisions and the unsupported old-reader direction.
Use controlled old/new fixtures; never user browser data or existing private files.

Integrate focused Angular tests into the existing suite. The proposed
verify-workflow-evolution.mjs command must use the actual built Angular application
and test-owned local API/storage fixtures, recording native screenshots of applied
description and restored/unsupported data feedback plus request/value evidence.
No live provider/model is needed. Close owned resources and record cleanup.

Before final acceptance, add workflow-evolution as a required thirteenth CI stage
while preserving the prior twelve and six educational browser identifiers. Update
release-contract required stages and its controlled receipt fixtures, CI stop-count
assertions, formatting and documentation to the new list. Retain fresh source,
spec/profile reports, exact production build and release result. The old receipt
cannot accept new source. Cloud prerequisites remain unverified/not-published.

This companion participates in CI source capture through .ai/. It does not change
the six-rule validation profile or its exact source registry. Structural report
admission does not certify the new value semantics or runtime compatibility.
