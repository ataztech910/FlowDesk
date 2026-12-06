# FlowDesk ADK/Kitana/Claude Execution Contract

Prepared 2026-10-29; not installed or accepted by application execution. This is
an explicit project semantic companion to the six existing specification types,
not a seventh Architecto DSL. Read the prepared Artifact, Flow, Interface,
Policy, Behavior and Workspace snapshots and their declared profiles together.

## Selection and Compatibility

The trusted host selects educational-v1 or adk-kitana-claude-v1 at startup.
Normal chapter integration instructions select Claude explicitly. Deterministic
regression fixtures select educational-v1 explicitly and retain their six
acceptance IDs. An absent selection preserves the existing educational default;
an unknown value fails startup. Browser requests cannot choose a runtime or
supply command paths, credentials or provider switches. No silent fallback is
allowed when Claude is selected but unavailable.

The request contract is unchanged: submissionId, workflowId, workflowRevision
and idea. Replay matching remains the existing normalized scoped request, not
the current host mode. Return a matching retained terminal receipt before any
new-runtime prerequisites, graph/profile checks or provider calls. Pending and
conflicting bound requests retain their existing outcomes. Access verification
still precedes every protected lookup and replay.

For a new Claude admission require exactly the product-plan graph subset: one
Input, one plan Agent, one review Agent, one Condition and two distinct Outputs;
five edges connect Input.idea to plan.idea, plan.plan to review.plan, review.review
to Condition.review, and Condition approved/revision to the respective Outputs.
Use actual node identities and ports, not labels or array order. Ordinary graph
validity and saved-revision checks still apply. Other structurally valid graphs
are unsupported-runtime-profile, never approximated by another graph.

Each referenced persona must have provider claude, model sonnet and no explicit
temperature value. Existing Artifact/form persistence remains broad and unchanged;
runtime capability is checked at admission, not inferred from storage validity.
An explicit zero temperature is unsupported too. Retain and explain incompatible
saved values instead of silently dropping parameters. Compose role/instructions
into the Agent instruction; never treat that text as runtime permissions or as
a substitute for the plan/review schema.

Missing required runtime binaries or unavailable existing CLI login yield HTTP
503 runtime-unavailable before a new run/binding. Unsupported graph/profile
yields HTTP 422 unsupported-runtime-profile, also with no new registration.
Readiness may be checked outside the library lock, but final exclusive admission
must recheck binding, saved revision, graph, personas and capacity before capture.
A login lost after registration instead becomes a recorded provider failure.

## Records and Payloads

workflow-run 2.0.0 and workflow-run-receipt 1.0.0 accept exactly the two executor
IDs; never arbitrary strings. Old educational records remain readable without
rewriting their executor. A Claude initial capture requires runtime metadata:
provider claude, requestedModel sonnet, and the actual ADK, Kitana adapter/core,
Claude CLI and Node versions. The optional Artifact field becomes mandatory
conditionally for the new executor; educational records may omit it. Reject
contradictory runtime metadata, and preserve it through execution/retrieval.

The original workflow, revision, personas, idea, run identity and submission
binding remain immutable. CLI/model sessions are ephemeral, scoped to run/node;
no conversation is shared across nodes, operators or runs. Persistence stays in
the parent repository. ADK events are not persisted wholesale as domain records.

The graph payload envelopes stay idea, plan and review. A Claude plan has two to
four nonempty string steps, each at most 1000 Unicode code points. A review has
approved boolean, nonempty feedback at most 4000 code points and the identical
accepted plan. Require complete JSON and strict allowed keys; do not extract a
convenient JSON substring, repair braces, strip arbitrary prose or regenerate
until acceptance. These are executor-specific semantic constraints, not a global
change to educational payload semantics. Bound raw Agent completion text to
32768 UTF-8 bytes before parsing; exceeding the bound is invalid-model-output.

Record actual input/output on completed nodes, preserve the normal connection
invariants, and route only from the validated review boolean. The unselected
Output is skipped without payload. reportedModels, when present, contains the
CLI's observed model-usage names (1–16 nonempty names, at most 200 characters
each) on a non-skipped Claude Agent result, never a fabricated pinned-model
claim. A successful Claude Agent requires nonempty reportedModels and its actual
validated output. No credentials, raw CLI transcript or malformed model text
are stored in domain records. Keep all existing secret-exclusion rules.

## Local Runtime Authority and Lifetime

The model path is ADK -> Kitana -> existing host Claude CLI with chain [claude].
Request only the supported sonnet alias; retain observed model metadata, which
may include CLI auxiliary usage. No Ollama, Codex, API-key fallback or unrequested
local model may run. Runtime host paths come from trusted configuration only.
No provider or package is automatically installed and no interactive login is
launched by a request.

The host Claude CLI owns its existing authentication. Do not copy raw credentials
into the backend API, worker environment, persona, snapshots, logs or browser.
Allowlist required non-secret configuration such as trusted executable/home/temp
paths; do not forward the whole environment. Keep invocation away from the
application checkout. Completion-only execution permits no native CLI/ADK tools,
user/project hooks, plugin loading or inherited project MCP actions. The current
Kitana disallowed-tools list alone is not proof of that boundary; materialization
must enforce and test it or fail closed. No shell interpolation of model or
persona content is permitted. This trusted-host account is not a per-browser
Claude identity or a production multi-tenant security boundary.

At most one graph runs locally. Each of the two Agents permits one ADK LLM call
and one CLI completion, with no integration-owned retry, text repair or provider
fallback. SDK/CLI-internal network behavior does not gain an exactly-once claim.
The initial execution choices are 45000 ms per Agent and 120000 ms for the whole
Claude run, measured from dispatch after durable registration and including
startup. Educational execution stays at 5000 ms under its own condition.

Own the runtime/CLI descendant process group. Deadline expiry requests TERM,
allows 5000 ms grace, then requests KILL for remaining owned local work. Confirm
local settlement before terminal timeout persistence and release capacity only
after that persistence succeeds. If local settlement or persistence cannot be
confirmed, retain uncertainty/capacity rather than claiming a completed cleanup.
A run with accepted prior nodes may retain those results; unfinished nodes carry
timeout skips with no fabricated output. No other local operation is queued.
Remote processing is outside the guarantee of local termination.

## Response and Error Boundaries

Submission wait becomes 130000 ms for the shared SubmitWorkflowRun service,
including educational mode; maximum two explicit attempts, zero automatic retries
and frozen retry identity remain unchanged. This exceeds the selected execution
plus ordinary TERM grace but does not bound disk completion or promise an HTTP
confirmation. GET waiting stays at 5000 ms and three explicit attempts. An early
client disconnect or wait expiry does not authorize another execution identity.

After registration, unsuccessful CLI completion/auth loss or ADK provider error
becomes node/run provider-failure. Successfully returned but malformed,
oversized, schema-invalid or plan-changing model output becomes
invalid-model-output. Unexpected internal adapter exceptions remain
execution-failed. Deadline expiry has execution-timeout precedence. Failed Agents
have no output; prior accepted results are preserved where available and later
dependent nodes are skipped. Persist a sanitized terminal result with the original
run/submission identity. These are recorded domain failures, not an unavailable
FlowDesk API or automatic HTTP retry instruction.

The inspector must use the receipt/record's actual executor and runtime metadata.
Before any run exists, use neutral guidance rather than asserting the educational
executor is the mechanism currently connected. Show educational splitting/checklist
instructions only for educational records. New runtime-profile rejection and
unavailability feedback preserve editor work and do not claim a confirmed save
or run. Persona form temperature can already be omitted; no storage migration
or coercion of existing persona values is required.

## Evidence and Installation Gates

All thirteen new Behavior scenarios are planned. The existing isolated Claude
probe supports API compatibility only; it does not accept graph admission,
provider-error mapping, tool restrictions, process-group cleanup or application
inspection. Use deterministic controlled boundaries for structural/failure tests
and separate opt-in real Claude observations. Do not make hosted CI consume the
operator's CLI login. Add explicit browser mappings before new browser outputs.

The prepared 116-entry Workspace preserves primary ownership, adds two entries
for previously unowned existing backend files and seven new planned outputs.
No application files change during specification preparation. Materialize in
isolated increments, check the tested Node/package combination against the
whole application, preserve the Chapter 15 baseline and only then transfer
reviewed files. Screenshots must follow actual asserted states and identify
whether they show a controlled result, a live provider result or a specification.

## Chapter 18 portability increment

The later ch18-backend-portability.md supersedes the earlier educational default and CLI-only authentication clause for new admissions. Historical records retain their captured metadata.
