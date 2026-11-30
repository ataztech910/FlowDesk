# Workflow Infrastructure Contract 1.0.0

These are proposed requirements, not implementation observations. Values are
bounded teaching choices for the local educational executor, not production
sizing guidance. The companion Policy profile gives the YAML fields their
declared semantics.

## Local Access Profile

One backend data directory represents one workspace with a configured stable
`workspaceId`. Two independently generated local bearer credentials map on the
server to stable principals `local-reader` and `local-operator`. Both may read
the library and recorded runs; only the operator may save personas/workflows
or submit runs. No user registry or external identity provider is introduced.
This grants access to the shared workspace, not per-person record ownership.

The server obtains credentials from runtime configuration, requires both values
to be distinct and nonempty, and fails startup if configuration is invalid.
Generated values contain at least 32 random bytes. No real values belong in
specifications, source control, screenshots, examples, or terminal logs. The
materialization request will name environment variables and safe local setup.

The planned `/workspace-access` page accepts a masked credential, sends it only
in the Authorization header to same-origin `/api/` boundaries, and clears the
input after verification. `GET /api/workspace-access` returns only workspace
ID, principal ID, and capabilities after server verification. The client keeps
the credential in memory until Lock, replacement, or reload; it is never put
in URL parameters, cookies, browser storage, or the Angular bundle. A bearer
credential authenticates the local grant holder; it does not establish a named
person's identity. The bounded HTTP demonstration stays on loopback; any
deployment beyond that scope needs HTTPS and a separately reviewed access model.

Every API request verifies the credential before protected reads, mutations,
duplicate lookup, or executor calls. Missing/invalid credentials return HTTP
401 with `unauthenticated`; a valid reader attempting PUT or run POST receives
403 with `forbidden`. All GET operations listed above are available to either
principal. Unknown authorized routes retain 404 behavior. Authentication errors
never echo the submitted header. Only the API server determines capabilities;
the client cannot select its role by submitting a principal name.

The `/workflows` guard verifies access metadata before mounting the editor and
uses `/workspace-access` as a planned fallback. Direct API checks remain
mandatory. A reader may inspect and locally edit a draft, but Save and Run are
unavailable and remain rejected if called directly.

## Access Transitions and Recovery

The named operation `workflow-access-transition` owns Lock, credential
replacement, and loss of verified access. Each transition increments a browser
access epoch before accepting further completions. That epoch supplements the
editing-session/request context; it is not a bearer credential or server identity.
Library values, run inspection, notices, retry state, and any application cache
from the old epoch cannot populate the new editor.

Deliberate Lock or replacement resolves unapplied forms and protects the applied
frame under the old scope before clearing active state. Cancellation preserves
the current context. Storage failure requires visible retry or deliberate
discard, never a false claim of recovery. An unexpected 401 immediately hides
protected UI and suspends requests. Accepted in-memory edits may be held in a
private suspended frame, accessible only after re-verifying the same workspace
and principal or resolving explicit discard before switching. Never display
that frame under another principal. This preserves work without granting access
on the basis of a stale client flag.

Recovery format `v2` wraps the validated applied frame and remembered saved
provenance with `workspaceId` and `principalId`; it contains no credential,
access epoch, history, retry identity, or run data. Select the local slot by
workspace/principal and verify the embedded scope as well as structural data.
The legacy v1 slot is left untouched until an operator explicitly claims it for
the current workspace or discards it. A reader cannot claim it. Never infer its
owner from a currently typed credential or silently overwrite it. This scoping
prevents accidental UI reuse; browser storage is not encrypted isolation from
other code with access to the same origin or OS profile.

## Secret Boundary

The named operation `workflow-runtime-secrets` separates runtime credentials
from domain data. The educational executor needs none. Its worker receives
the validated run snapshot and an explicitly empty environment, not inherited
access credentials. No configuration object containing secrets crosses into
worker input, run storage, error messages, HTTP responses, or diagnostics.
Free-form user input is not promised to undergo arbitrary-secret detection.
Tests use synthetic configured sentinels and never log credential headers.

## Admission and Execution

One workspace permits one active execution, with no waiting queue. New work
may have at most 32 nodes, 64 connections, and 4,000 Unicode code points in the
normalized idea. Keep the existing 1 MiB HTTP body limit and graph validation.
Size rejection returns 422 `execution-limit`; occupied capacity returns 429
`execution-capacity`. Rejected new work creates no run or submission binding.

The execution deadline is 5,000 ms from dispatch, including executor startup.
The synchronous educational adapter must run outside the API event loop in a
terminable worker. The main process owns all persistence. On expiry, request
termination and await worker exit before persisting a failed terminal run with
`execution-timeout` and releasing capacity. A late message cannot change the
terminal result. This is an execution bound plus termination latency, not a
hard real-time or filesystem deadline. Crash and timeout records may contain
no partial node results; remaining nodes are skipped with the declared reason.
Unknown adapter exceptions produce `execution-failed` with a sanitized message.
A controlled adapter can report `provider-failure` for classification tests;
that does not establish provider integration. A confirmed terminal failure is
still a valid run receipt, not an HTTP transport failure.

## Submission Identity and Durability

Add required UUID `submissionId` to the run request. Allocate it once per
deliberate submission and freeze workflow ID, confirmed revision, and normalized
idea for its lifetime. The browser request UUID remains independent. The server
key is `(workspaceId, principalId, submissionId)`; changing the payload under an
existing key returns 409 `submission-conflict` without any mutation.

Normalize request text exactly as the existing transport contract does. Compare
workflow ID, revision, and idea; persona contents come from the originally
captured snapshot. Authenticate and validate the request, then look up the key
before current revision/capacity checks. Matching terminal duplicates return
HTTP 200 with the original receipt, even if the library has since changed.
Matching active duplicates return 409 `submission-pending` with the known
`runId`; they never dispatch an executor. New accepted operations return 201
after terminal persistence. Rejections before registration leave the key unbound.

Persist the scoped submission identity with the initial run registration before
dispatch, inside the same single-process exclusive admission boundary. The
existing atomic run-file write is the binding's durable source; indexes rebuilt
from retained run records must reject conflicting bindings at startup. No
independent index may assert a binding without a recoverable run. A crash before
durable registration cannot have dispatched work. Startup marks registered
running operations interrupted and never executes them again.

Bindings last as long as retained run records. This chapter adds no automatic
expiry or record-deletion API; an explicit isolated data-directory reset ends
that namespace. Historical records lacking submission metadata remain readable
but cannot acquire a guessed binding. This is bounded local deduplication, not
exactly-once external effects or a multi-process admission guarantee.

## Retry, Waiting, and Feedback

`SubmitWorkflowRun` allows at most two HTTP attempts for one frozen submission:
the initial attempt and one explicit recovery after an uncertain transport,
timeout, or invalid confirmation. Both use the same `submissionId` and payload.
There are zero automatic retries. A known pending run switches to explicit GET
retrieval; definitive denial, conflict, or admission rejection is not automatically
replayed. Recovery requires the same verified principal. The identity is kept
in memory, excluded from draft recovery, and lost on reload; the UI must then
retain uncertainty rather than create a replacement submission automatically.

Each POST wait is bounded at 10,000 ms. Timeout/connection loss cannot establish
whether registration or execution happened. `GetWorkflowRun` permits three
attempts for an inspection context, each with a 5,000 ms client wait and zero
automatic retries. Retry changes neither run ID nor submission expectations;
a deliberate new inspection establishes a new context. These client budgets
are not a server rate limiter. Ordinary library/save requests retain explicit
user retry and no automatic replay in this increment.

All API replies retain `Cache-Control: no-store`. Add no response cache or
offline queue. In-memory values and local recovery obey the access-transition
rules above. Failures distinguish unauthenticated, forbidden, limit/capacity,
submission conflict/pending, transport, client wait expiry, malformed response,
and recorded execution/provider failure. A 403 preserves the current authorized
draft; a 401 follows access-loss handling. No retrieval failure fabricates a
terminal run outcome.

## Required Contract Changes Before Implementation

Version `workflow-run-request` to 1.0.0 for required `submissionId`. Add optional
submission metadata outside the run snapshot so historical runs remain valid;
new registrations require it. Extend run/node error and skip-reason enums for
timeout/provider outcomes. Extend persistence/run API error Artifacts with
access/admission/conflict codes and optional UUID `runId`, permitted only on
`submission-pending`. Update service failure classification and completion
expectations so these outcomes do not become generic invalid-response failures.

Add an access-context Artifact containing non-secret verified identity and
capabilities. Version recovery to v2 with explicit legacy handling. Update the
Interface for access, Lock, reader restrictions, submission recovery, and bounded
GET retry. Update submission, retrieval, recovery, and completion Flows and
their Behaviors. Each increment must preserve historical compatibility tests
and declare exact planned output ownership in its Workspace before generation.

## Primary References

Per-endpoint authorization and HTTPS deployment requirements are supported by
the [OWASP REST Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html).
The local credential profile, chosen limits, and replay semantics above are
project decisions, not OWASP defaults. The proposed synchronous-adapter isolation
uses the termination boundary documented for
[Node 24.11.1 workers](https://nodejs.org/download/release/v24.11.1/docs/api/worker_threads.html#workerterminate).
Worker isolation is an implementation choice; the policies specify outcomes.
