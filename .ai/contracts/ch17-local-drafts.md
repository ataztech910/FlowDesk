# Installed Desktop Local Draft Contract

Installed local subset on 2026-11-03 after the shell increment. Update/reload
coordination remains unimplemented. Keep existing protected /workflows and API
rules. The independent /local-drafts route clears in-memory access and lists
only flowdesk.desktop-draft.v1 keys, never protected v2/legacy keys.

A verified operator's Make available locally action maps to
prepare-desktop-local-draft. Resolve unapplied form input deliberately and disclose
that every user of the browser profile can open/edit/remove the copy without a
credential. Other-workflow replacement needs separate confirmation. The new
Artifact reuses the existing frame and rememberedSaved shapes, uses desktop-v1,
and records enabledAt plus capturedAt. Validate key/scope, timestamps, frame,
provenance and the 1 MiB UTF-8 JSON bound. Confirm writes by readback; failures
retain in-memory edits, show protection failure and block application navigation.
Do not claim browser storage is encrypted, permanent or an offline identity proof.

Local opening, applied edits, undo/redo, deletion and reconnection use the explicit
Interface mappings. Reuse pure editing/history/frame rules and WorkflowCanvas.
Local editing supports name/node-label/graph/connection changes; persona IDs stay
unresolved and no persona reassignment or runtime is exposed. No library is cached,
no verified ready state is fabricated and no API request occurs on local entry.
Unapplied fields and history are not restored across a browser restart.

Automatic local protection follows every committed local change. Connected edits
also synchronize a matching opted-in copy; a failed sync is visible and blocks
application navigation. No operation silently opts an existing protected recovery
record into credential-free local access. Discard removes only the explicitly
selected desktop key after confirmation, including an invalid record.

Reconnect maps to reconnect-desktop-local-draft: a freshly typed memory-only
credential verifies matching workspace/operator, then retrieves the current library.
Reject reader/mismatched grants before library access and retain local work.
Check the captured epoch on completion; an old failure cannot clear a newer grant.
Present missing/changed revision provenance and require a separate Continue in
verified editor action. This maps explicitly to handoff-desktop-local-draft;
its request is the component's current applied desktop record, verified epoch and
confirmed decision. The current frame is protected before handoff, and explicit
confirmation permits replacing only same-workflow protected v2 recovery. Unrelated,
legacy, invalid or unavailable protected recovery blocks handoff without deletion.

The handoff service confirms v2 storage and carries a one-use in-memory envelope
bound to the verified epoch. The main editor consumes it only for that scope and
restores after its library load. It retains original rememberedSaved, requires
explicit saving, and preserves existing overwrite confirmation. Revision review
is client-side and does not provide atomic compare-and-swap. Handoff and network
changes do not issue automatic PUT/POST or replay credentials. Failure leaves the
desktop copy intact. Do not claim atomic recovery across multiple keys or tabs.

The stage's eight Behavior scenarios are checked with Angular tests and a
production browser journey. Setup uses API-seeded personas/graph; UI performs
opt-in, local edits, a fresh browser-process restart under network emulation,
reader rejection, changed-revision review, handoff and explicit save. No run POST
or provider/model call occurs. This does not establish installed-window evidence,
physical network disconnection, multi-tab concurrency or update handling.
