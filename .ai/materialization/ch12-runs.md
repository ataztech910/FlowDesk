# Chapter 12: Run Services Increment

This is an implementation request, not evidence of completed generation.
Prerequisite: materialize and verify ch12-persistence.md first. Preserve existing
work. Do not switch branches or commit without authorization.

## Sources

Read AGENTS.md and the existing Flow, Artifact, Behavior, and Workspace DSLs.
Read specs/flows/submit-workflow-run.yaml and specs/flows/get-workflow-run.yaml;
the workflow-run-request, workflow-run, workflow-run-receipt, and run-service-error
Artifacts in specs/artifacts/; and specs/behaviors/workflow-runs.yaml.
Also read agent-persona, workflow-draft, workflow-payloads, saved-workflow,
workflow-library, workflow-graph Behavior, the workspace map, and the persistence
materialization document. Inspect the implemented persistence services and server.

## API and Snapshots

POST /api/workflow-runs accepts WorkflowRunRequest. Validate unknown fields,
nonblank IDs/revision/trimmed idea, and the existing 1 MiB body limit. Resolve
the saved workflow by workflowId; workflowRevision must match its current revision.
Validate graph readiness independently on the server: exactly one Input, an
Output, nonblank unique node/connection IDs, existing typed endpoints, matching
ports, no self/duplicate/cyclic edges, no multiple sources for an input, connected
required ports, reachability, and existing valid Agent personas and operations.
Do not trust prior browser checks. Permit output fan-out.

Serialize capture and run registration against library saves using the existing
repository queue. Capture the complete saved workflow envelope and a deep copy
of all referenced personas with their current saved settings, plus the trimmed
idea. Deduplicate personas by id. Persona edits do not increment a workflow
revision: the snapshot records persona values as resolved at submission. The
client cannot pin an earlier persona configuration with workflowRevision alone.

Generate a fresh run UUID on the server and persist a running record with no
results before executing. Store records in FLOWDESK_DATA_DIR/runs/<uuid>.json
using the same safe replacement discipline. Validate UUID route IDs before path
construction; never derive filenames from arbitrary client text. Do not change
the existing library document shape. Release the repository queue after capture
and registration, before execution. Subsequent saves cannot mutate the snapshot.

For this small educational executor, POST waits until the terminal record has
been persisted, then returns 201 with WorkflowRunReceipt, including failed runs.
A failed execution is a successfully recorded run outcome, not HTTP success for
the execution itself. GET /api/workflow-runs/:id returns 200/WorkflowRun and never
executes or changes that run. A valid but unknown run ID produces 404/not-found.

Request errors use RunServiceError: 400/invalid-input; missing saved workflow
404/not-found; revision conflict 409/stale-workflow; unresolved persona
422/missing-persona; incomplete/invalid graph 422/invalid-graph; persistence
500/storage-failure; corrupt stored record 500/invalid-stored-data. Do not create
a run for rejected requests. Reuse loopback binding, proxy, and body limits.
Never disclose stack traces or internal paths in error responses.

On server startup, before accepting requests, mark leftover running records as
failed with an interrupted error; do not execute them again. If recovery cannot
validate or persist a record, fail startup explicitly rather than silently reset
it. Terminal-write failure must not return a receipt. A lost POST response is
an uncertain submission, not proof that nothing executed. No automatic retry.

## Educational Executor Rules

Executor identity is educational-v1, never ADK. No model, provider, network,
arbitrary code, or interpretation of persona instructions is involved.

- Input forwards the snapshot idea as the idea payload.
- Agent/plan splits its incoming idea on semicolons, trims segments, and drops
  empty segments. Its output is { steps: string[] }. If no steps remain, fail
  that node with execution-failed and no output.
- Agent/review accepts a plan and approves it only when it has at least two
  steps and every step contains at least ten Unicode code points. Use explicit
  feedback: Approved by educational checklist. or Add at least two steps of
  ten characters each. Return { approved, feedback, plan } unchanged in shape.
- Condition reads review.approved and forwards the entire review only through
  approved or revision. Record selectedOutput as that exact port identifier.
- Output records its received review as both input and output.

Traverse the actual graph, not an expected array order, node label, or hardcoded
six-node fixture. Use topological order; break ties by node id for deterministic
result ordering. Execute a node only when its input has an active value. Forward
outputs to all connected matching consumers. Nodes on untaken branches are
skipped with a reason and no input/output/error. If execution fails, stop further
execution; mark remaining nodes skipped with an execution-stopped reason.
Do not call those skipped nodes successful or give them fabricated payloads.

Payload envelopes contain exactly one key: idea, plan, or review, matching the
node's declared port contract. Input nodes record the supplied idea in both input
and output. Completed nodes require both envelopes; failed nodes require an
error and no output, with input present only if it was received. Skipped nodes
require a reason and neither payload. Node errors use execution-failed and the
affected nodeId. Unexpected adapter exceptions become failed run outcomes with
an error; preserve actual results already produced, never fabricate missing ones.

The run Artifact cannot express these conditional constraints. Add explicit
Zod refinements and tests. Completed runs have no error and one result per
snapshot node, with completed or branch-skipped statuses. Failed runs require
an error and one result per node; during interrupted recovery, fill missing
results as skipped/interrupted, retaining any valid already-recorded results.
Running records initially have an empty nodeResults array and no error.
Validate result IDs against snapshot nodes, uniqueness, allowed envelopes,
Condition port choices, and status/error consistency. Receipt status is terminal.

## Angular Services and Authorized Outputs

Create these files under src/app/workflow-editor/runs/:

- workflow-run-request.schema.ts, workflow-run.schema.ts,
  workflow-run-receipt.schema.ts, run-service-error.schema.ts: each owned by its
  corresponding Artifact, generator angular-schema; export inferred types.
- submit-workflow-run.ts: submit-workflow-run Flow, angular-service.
- get-workflow-run.ts: get-workflow-run Flow, angular-service.
- run-contracts.spec.ts and run-services.spec.ts: workflow-runs Behavior,
  angular-unit-test.

Use unknown HTTP responses and validate before emission. GET verifies returned
run identity equals requested identity. Submission verifies a terminal receipt
from educational-v1. No internal subscription, implicit resubmission, empty-result
fallback, or static demo fallback. Preserve caller data. Return transport/API/
invalid-response failures distinctly. Do not infer execution failure from a
failed GET. The UI must later distinguish failed receipts from completed ones.

Add server/run-contracts.mjs, server/run-repository.mjs,
server/educational-executor.mjs, server/runs.test.mjs, and fixtures/ch12-runs.json.
Extend server/server.mjs, server/repository.mjs, server/README.md, existing test
scripts, and the workspace map only as needed. Library capture and run creation
must use the same queue as persistence; no independent locks that permit mixed
snapshots. Preserve all persistence behavior and tests.

Backend modules have explicit composite ownership from the run Flows, run
Artifacts, and workflow-runs/workflow-graph Behaviors. Document it in server/README;
do not invent unsupported backend generators. Reuse pure schemas or shared test
fixtures across frontend and backend; compare against existing payload contracts.
No new dependencies, editor changes, auth, parallel scheduler, streaming, ADK,
new DSL fields, or background job system. Map generated outputs honestly.

## Required Checks

Run full Angular tests/build and both backend suites. HTTP tests must submit
saved six-node graphs, retrieve receipts/results, and restart the backend before
retrieving again. Approved input: Draft release notes; Review acceptance criteria.
Revision input: Draft release notes. Failure input: ; ; (nonblank but no plan
segments). These are ordinary payloads processed by the stated rules, not hidden
magic test switches.

Also test stale revision, missing persona, invalid graph, reordered node arrays,
renamed nodes, fan-out, invalid successful responses, mismatched GET identity,
and a second submission producing a different run ID. Change saved workflow and
persona values after a run, then prove its recorded snapshot/results are unchanged.
Use controlled repository/adapter failures for storage and interruption tests,
never a public debug endpoint. Seed/recover a running record across process restart
and prove no re-execution. Test uncertain POST response handling without replaying
the request. Use only isolated temporary storage. Report evidence, not intentions.
