# Current Chapter 16 Runtime

The ADK/Kitana/Claude setup is documented in [adk-runtime.md](../docs/adk-runtime.md).
Use the pinned Node 26.8.1 setup for current verification. The following sections
retain their historical Chapter 12–14 stage context.

# Local Persistence and Run API

Chapter 14 access increment: start with runtime-only FLOWDESK_WORKSPACE_ID,
FLOWDESK_READER_KEY and FLOWDESK_OPERATOR_KEY. The workspace ID is stable (letters,
digits, hyphen/underscore, at most 64 characters). Keys are distinct base64url
values generated from at least 32 random bytes, supplied from private local
configuration outside the repository. Never print real keys, put them in URLs,
record headers, or paste them into personas. Missing/invalid configuration fails
startup before data recovery. No unauthenticated test/development mode exists.

Open /workspace-access and enter the corresponding credential into the masked
field. Reload requires verification again; memory-only suspended work cannot
survive a reload unless it was already protected in the scoped recovery slot.
Readers can read and edit local drafts; only operators can save or submit.
GET /api/workspace-access verifies the Authorization header and returns only
workspaceId, principalId, canWrite and canRun. All protected API routes enforce
the same capability rules. Recovery v2 is scoped by workspace/principal; only an
operator can explicitly claim a legacy v1 record. Lock/route departure resolves
unapplied forms and protects accepted edits before clearing active access.

The Chapter 12/13 browser companions and historical verification sections below
record their original stages. They do not establish current access behavior and
cannot run unchanged against the authenticated API. Use scripts/ch14-access.playwright.js
with isolated synthetic credentials and the documented book evidence setup.
Execution limits, worker environment isolation, submission IDs and retry budgets
are later increments, not implemented by this access stage.

Persistence and educational run services are implemented and connected to the
editor at `/workflows`. There is no ADK or model-provider integration here.

Use Node 24.11.1 (the version used for verification) and the existing dependencies.
From the FlowDesk root, run `npm run server:start` and, in another terminal,
`npm start`. The API binds to 127.0.0.1:4312; Angular proxies `/api/**` to it.
No permissive CORS is enabled. This bounded local teaching access profile is not a public deployment design. The Angular development proxy is not production deployment wiring.

`GET /api/workflow-library` retrieves the library. `PUT /api/personas/:id` and
`PUT /api/workflows/:id` upsert the JSON body by identity. Encode IDs as URL path
segments; they never become filenames. PUT requires application/json and accepts
at most 1 MiB. Workflow responses contain `{ draft, revision }`; every confirmed
workflow save assigns a new opaque revision. Incomplete drafts may be saved.

Storage defaults to `.flowdesk-data/library.json` relative to this project,
independent of the shell working directory. `FLOWDESK_DATA_DIR` overrides that
directory; use an absolute path to avoid ambiguity. `PORT` overrides the API port
for isolated tests (the Angular proxy still targets 4312).

The repository serializes the entire read/validate/update/write operation in one
process. Each write uses a unique temporary file beside the library, closes it,
then renames it before confirming success. Failed writes clean up their temporary
files. Process crashes may leave ignored `.library-*.tmp` files; these are never
read as library data and can be removed while the server is stopped. Only ENOENT
means an empty library. Invalid JSON, invalid shapes, and other read failures do
not cause a reset. This is not a multi-process database or a power-loss guarantee.

## Sources and Ownership

The composite backend scope is authorized by `.ai/materialization/ch12-persistence.md`.
No backend generator is added to the Angular Workspace DSL.

| Output                           | Governing sources                                                                                                    |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `server/contracts.mjs`           | agent-persona, workflow-draft, saved-workflow, workflow-library Artifacts; workflow-persistence Behavior refinements |
| `server/repository.mjs`          | save-agent-persona, save-workflow-definition, load-workflow-library Flows; workflow-persistence Behavior             |
| `server/server.mjs`              | the three persistence Flows; persistence-error Artifact; HTTP rules in the materialization request                   |
| `server/persistence.test.mjs`    | workflow-persistence Behavior                                                                                        |
| `fixtures/ch12-persistence.json` | shared valid/invalid examples for persona and draft contracts                                                        |

During the initial persistence increment, Angular schemas composed the Chapter 11
shapes and tightened validation while leaving the editor session-only. The editor
is now connected to those services. Services expose `execute`,
return cold Observables, validate unknown responses, and never subscribe or retry
internally. Use one subscription per operation. Errors distinguish invalid-input,
invalid-response, transport, and validated server failures. A transport error does
not prove that a save failed on the server.

## Verification

Run `npm run server:test`, `npm test -- --watch=false`, and `npm run build`.
Backend tests use temporary directories and ephemeral loopback ports, never the
author's library. The restart test launches two separate child server processes
against the same directory. Both Angular and backend tests consume the shared
JSON fixtures. Backend tests also inject a pre-rename failure and verify byte-for-
byte preservation of the previous document plus successful subsequent writes.

The initial persistence increment was verified without browser integration.
Current browser results are recorded under Observed Integration Verification
below; the earlier results remain as historical checkpoints.

### Historical Persistence Verification, 2026-10-05

On branch `587-12`, preserving the uncommitted Chapter 11 baseline:

- `npm run server:test`: 7 tests passed, including the two-process restart test.
- `npm test -- --watch=false`: 63 tests passed across 10 files.
- `npm run build`: production build passed.
- Ruby YAML inspection: 47 workspace entries, no duplicate output paths; all
  current outputs exist and referenced source roots match their declared kinds.
- `git diff --check`: passed for tracked changes.

Angular MCP `list_projects` found the Angular 21 workspace. The call to
`get_best_practices` failed with `Unexpected response type`; no successful
standards retrieval is claimed. Implementation edits and test execution used
local tools, not a claim that MCP itself generated or ran the backend.

These checks do not establish full DSL validation, production readiness,
browser integration, execution support, or power-loss durability. Dependencies
were not upgraded or audited in this increment. No commit was created.

## Run Increment

`POST /api/workflow-runs` accepts `{ workflowId, workflowRevision, idea }` and
returns 201 with `{ runId, executor: "educational-v1", status }` only after a
terminal record has been saved. Both completed and failed executions return a
receipt. `GET /api/workflow-runs/:uuid` retrieves that record without executing
anything. The Angular services expose `execute` and make no automatic retries.
A lost POST response means uncertain submission, not proof of nonexecution.

Capture and initial registration share the library transaction queue. Each run
stores its saved definition/revision, the referenced personas at submission time,
and trimmed input. Later edits cannot change that snapshot. Files live under
`FLOWDESK_DATA_DIR/runs/<uuid>.json`; arbitrary client strings never become paths.
Recovery happens before listening: running records become failed/interrupted,
preserving valid existing results and marking missing ones skipped. They are not
replayed. Invalid stored data or failed recovery writes stop startup.

The educational executor processes the graph in topological order with node-ID
tie-breaking and output fan-out. Plan splits the idea on semicolons. Review
approves two or more steps of at least ten Unicode code points each. Condition
chooses approved/revision and forwards the review; inactive nodes have no fabricated
payload. A plan without segments fails and remaining nodes are skipped. Neither
persona instructions nor model settings cause real inference.

Try these inputs after saving a runnable graph: `Draft release notes; Review
acceptance criteria` (approved), `Draft release notes` (revision), and `; ;`
(execution failure). Rejection is distinct: stale revision is 409, missing persona
or invalid graph 422, missing workflow/run 404, invalid input 400, storage or corrupt
records 500. Request bodies retain the 1 MiB limit.

### Run Ownership

The scope is authorized by `.ai/materialization/ch12-runs.md`.

| Output                            | Governing sources                                                                                              |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `server/run-contracts.mjs`        | workflow-run-request, workflow-run, workflow-run-receipt Artifacts; workflow-runs and workflow-graph Behaviors |
| `server/run-repository.mjs`       | submit-workflow-run and get-workflow-run Flows; workflow-runs Behavior                                         |
| `server/educational-executor.mjs` | submit-workflow-run Flow; workflow-runs and workflow-graph Behaviors; educational rules in the request         |
| `server/runs.test.mjs`            | workflow-runs Behavior and explicit materialization checks                                                     |
| `fixtures/ch12-runs.json`         | shared initial snapshot and observed educational results, consumed by both test suites                         |

The server and library repository additionally support the run Flows and
run-service-error Artifact. These remain composite backend outputs, not invented
Angular generator entries.

### Regenerating Pure Contracts

`run-contracts.mjs` is compiled from pure TypeScript schemas and graph rules, not
Angular services. It imports only Zod and the existing backend persistence
schemas. The backend test suite checks exact synchronization. From the root:

```sh
node --input-type=module <<'JS'
import ts from 'typescript';
import { readFileSync, writeFileSync } from 'node:fs';
const files = ['workflow-graph.rules.ts', 'workflow-payloads.schema.ts',
  'runs/workflow-run-request.schema.ts', 'runs/workflow-run-receipt.schema.ts',
  'runs/workflow-run.schema.ts'];
const printer = ts.createPrinter();
const chunks = files.map(file => {
  const source = ts.createSourceFile(file,
    readFileSync(`src/app/workflow-editor/${file}`, 'utf8'),
    ts.ScriptTarget.ES2022, true);
  return printer.printFile(ts.factory.updateSourceFile(source,
    source.statements.filter(statement => !ts.isImportDeclaration(statement))));
});
const output = ts.transpileModule(chunks.join('\n'), { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022,
} }).outputText;
const header = '// Generated from the pure Angular graph/payload/run schema modules. See server/README.md.\nimport { z } from "zod";\nimport { savedWorkflowSchema, personaSchema as persistedPersonaSchema } from "./contracts.mjs";\n';
writeFileSync('server/run-contracts.mjs', header + output);
JS
```

Do not hand-edit or format the generated output separately. Regenerate after
changing its sources. Shared persistence fixtures check the independently
materialized backend persistence schemas against the Angular ones. This scoped
compilation is not a generic DSL generator and does not establish ADK compatibility.

### Historical Run Verification, 2026-10-05

On `587-12`, after the run increment:

- `npm run server:test`: 22 tests passed across persistence and run suites.
- `npm test -- --watch=false`: 78 tests passed across 12 files.
- `npm run build`: production build passed.
- Workspace YAML inspection: 55 entries, unique output paths, existing current
  outputs, and matching referenced source kinds.
- `git diff --check`: passed for tracked changes.

The backend checks include real HTTP submission/retrieval, distinct run UUIDs,
approved/revision/failed outcomes, graph reordering and fan-out, immutable snapshots,
shared capture/save serialization, terminal-write failure, retained partial results,
two-process restart, interrupted recovery without replay, and corrupt-record startup
failure. Tests use temporary storage, not the author's library. Angular checks
cover response validation, identity mismatch, API errors, and uncertain POST without
automatic resubmission. A synchronization test compares compiled backend contracts
with their current pure TypeScript sources.

Angular MCP workspace inspection succeeded; `get_best_practices` again returned
`Unexpected response type`. Local editing, compilation, and terminal tests supplied
the implementation and verification; these are not claimed as MCP server actions.

At that checkpoint, `.ai/materialization/ch12-editor-integration.md` had not yet
been installed, and the live Interface and editor remained at the Chapter 11
stage. Browser integration and screenshots were verified in the subsequent
increment documented below.
No model calls, dependencies, commits, manuscript edits, or Word edits were added
in this increment.

## Editor Integration

The third increment connects the five Interface triggers to their services.
Loading, saving, submission, and result retrieval block competing actions. Only
validated saves update the saved library/revision. New persona IDs survive failed
save attempts; workflow IDs are fresh UUIDs, not a shared session identity.
Unapplied node fields and unsaved graph changes prevent submission. Switching
workflows requires discard confirmation; browser reload still loses unsaved edits.

Run results come from their own snapshots. Demo remains a separate fixed fixture.
After a receipt, a failed GET can be retried without another POST. Known run IDs
can be retrieved after restart; a lost submission receipt does not supply a
recoverable ID. No automatic resubmission or hidden browser-storage fallback exists.

The live `persona-editor` and `workflow-shell` Behaviors are now version 1.0.0:
their earlier session-only persistence expectations were replaced by confirmed
saves and library loading. Identity, cancel, focus, graph editing, and route
regressions remain covered. Historical Chapter 11 companion inputs were not edited.

### Browser Replay

From the FlowDesk root, create the isolated directory once in the backend
terminal. Keep the printed absolute path for the restart check:

```sh
export FLOWDESK_DATA_DIR="$(mktemp -d)"
printf 'Keep this storage path: %s\n' "$FLOWDESK_DATA_DIR"
npm run server:start
```

In a second terminal, also at the FlowDesk root, start Angular:

```sh
npm start -- --host 127.0.0.1 --port 4300
```

Use Playwright MCP `browser_run_code_unsafe` with
`scripts/ch12-editor.playwright.js` as its filename. If the MCP server allows
only the book root, use the identical companion copy under
`drafts/ch12/evidence/ch12-editor.playwright.js`. This file is an async function,
not an installed Playwright test-runner suite. Run it against a new empty library.
Set `page.__ch12EvidenceDir` to an existing allowed screenshot directory to capture
the three images; otherwise it runs without image output. It performs 20 checks
and returns run IDs. Its injected GET abort and persona-save HTTP 500 are deliberate
failure simulations, not evidence of spontaneous server failure.

Restart testing is separate. Stop the backend with Ctrl+C, keep the same terminal
open, and run only `npm run server:start` again. Its exported FLOWDESK_DATA_DIR
still points to the original library. Do not repeat the `mktemp` assignment.
If using a new terminal, export FLOWDESK_DATA_DIR with the previously printed
absolute path before starting the server. Reload the editor and use Load Run
with a returned UUID, rather than rerunning the empty-library browser scenario.
Verify the retained result without POST. Do not confuse page reload with server
restart.

### Observed Integration Verification

Final automated check on 2026-10-06: 87 Angular tests across 13 files passed,
22 backend tests passed, and the production build passed. Focused Workspace YAML
inspection checked 57 entries for unique paths, current output existence, and
matching source kinds. No commits were made.

The browser run on 2026-10-05 completed the companion function's 20 checks.
It saved two personas and a six-node workflow, restored them after page reload,
recorded approved/revision/failed runs, and verified GET-only retry and retained
persona form input with explicitly injected failures. A separate actual backend
stop/start retained one workflow, two personas, and the known approved run;
the UI retrieval issued zero POST requests.

The book companion stores the detailed report at
`drafts/ch12/evidence/editor-integration-verification.md` and the three screenshots
with Figure 12.3-12.5 captions in `drafts/ch12/figures/README.md`. A scoped axe scan
found no violations in the loaded historical-run main region for WCAG A/AA tags;
this is not a full accessibility audit. No ADK, PWA, mobile, or production hosting
claim follows from these checks.

### Chapter 14 execution increment

Run POST now requires UUID `submissionId` along with workflowId, workflowRevision,
and normalized idea. The server binds workspace/principal/submissionId to the
initial run file before dispatch. Matching terminal duplicates return 200 (new
runs 201); active duplicates return 409 submission-pending with runId; changed
payload returns 409 submission-conflict. Index rebuilding uses retained files;
historical files without metadata stay readable. Restart interrupts running
records and never reexecutes them. Run deletion/expiry is not introduced.

One workspace has one active execution and no queue. Admission bounds are 32
nodes, 64 connections, and 4000 Unicode code points after trimming. Oversize work
returns 422 execution-limit; occupied capacity returns 429 execution-capacity.
The educational adapter runs in a worker with empty env and execArgv, private
drained output streams, and a 5000 ms deadline including startup. Main process
persistence follows worker exit. A terminal write failure retains the occupied
slot until recovery. This is a single-process boundary, not hard real-time or
exactly-once external effects.

The browser waits 10000 ms for POST and 5000 ms for GET. Recovery offers one
explicit identical POST after uncertain confirmation, and result inspection
allows three explicit GET attempts. No automatic retry, response cache or
offline queue is added. Identity is per-editor memory, never draft recovery.
`ch14-execution.playwright.js` requires an isolated configured fixture and the
book companion's controlled CPU-bound executor bootstrap for its timeout case;
that bootstrap is test infrastructure, not a production runtime setting.

### Chapter 14 response and feedback increment

The common API reply function remains the owner of `Cache-Control: no-store`
for successful and unsuccessful responses. `response-policy.test.mjs` exercises
metadata, reads, writes, admission and access failures, malformed/body-limit
rejections and storage failure. A conditional library GET still reaches the
repository and returns current data; no ETag or response replay is introduced.

The editor derives transient feedback only after request/access completion
acceptance. It labels denied capability, admission, connection, client waiting,
confirmation and record/storage failures separately, preserving applied work.
A validated recorded execution failure is displayed as a stored outcome.
The new feedback metadata is not included in local draft recovery. No response
cache, offline queue, automatic retry or new dependency is introduced.

## Chapter 18 portability adapters

| Setting                            | Meaning                                                                                |
| ---------------------------------- | -------------------------------------------------------------------------------------- |
| `HOST`                             | Listener hostname/IP; default `127.0.0.1`. Set `0.0.0.0` in a container.               |
| `PORT`                             | Decimal port 0–65535; default 4312. Port 0 is useful in local tests.                   |
| `AGENT_RUNTIME`                    | `local-cli` (default) or `api-key` (Anthropic through Kitana).                         |
| `FLOWDESK_CLAUDE_BIN`              | Absolute installed Claude CLI path for local-cli admission.                            |
| `ANTHROPIC_API_KEY`                | Externally injected secret required for api-key admission.                             |
| `FLOWDESK_EXECUTOR=educational-v1` | Explicit deterministic test executor; takes precedence over production auth transport. |

`Repository` and `RunRepository` share one injected `Store`; they no longer
perform filesystem I/O. `JsonStore` retains the JSON layout, atomic rename,
private file modes and serialization within one instance. That guarantee does
not cover separate JSON instances/processes. The reusable contract suite is
`registerStoreContract` in `server/store.contract.test.mjs`.

A distributed Store must implement shared transaction serialization, refreshable
durable submission bindings and lease-aware recovery listings. Admission reads
durable records inside the Store transaction; recovery uses the recovery flag
to avoid interrupting another live owner's work. The JSON adapter assumes one
owner. Its methods and flush semantics are defined in `server/store.mjs`.

`AgentRuntime` is defined in `server/agent-runtime.mjs`. It admits the existing
graph/profile, reports available runtime metadata and returns a cancellable
execution handle. CLI and API transports reuse ADK/Kitana, domain output schemas
and owned process boundaries. API keys are passed in memory/IPC, not stored in
run records or process environment. Required CI uses controlled fixtures; a
live provider check is separately selected through the existing opt-in command:

```sh
AGENT_RUNTIME=api-key FLOWDESK_EXECUTOR=adk-kitana-claude-v1 FLOWDESK_ADK_LIVE=1 npm run verify:adk:live
```

Inject `ANTHROPIC_API_KEY` through the CI secret mechanism, not the command text.
The required regression workflow sets the authentication transport to api-key;
its deterministic scenarios explicitly select the educational executor and the
API contract tests supply a controlled HTTP response. No key is required for
those tests. They do not establish live provider availability.

Both termination signals stop HTTP/work admissions, cancel owned execution,
record still-running work as failed/interrupted, flush storage and close the
server. The total shutdown deadline is five seconds; failure to settle or flush
exits nonzero. A pending HTTP connection is closed after one second. Completed
records are retained; late execution cannot overwrite interrupted records.

`GET /healthz` returns only `200 {"status":"ok"}` outside `/api/**`.
All protected API paths retain workspace authorization. Container defaults are `HOST=0.0.0.0` and `AGENT_RUNTIME=api-key`; native
non-container defaults remain `127.0.0.1` and `local-cli`. Container startup
still requires the existing workspace access variables. The image does not install
or authenticate the Claude CLI; choose api-key for an API-based runtime.

The Dockerfile follows the official [Node container guidance](https://github.com/nodejs/docker-node/blob/main/docs/BestPractices.md)
and uses the [Node 26 LTS line](https://nodejs.org/en/about/previous-releases).
All release-profile prerequisites remain unverified; local adapter/container
checks are not observations of a Firebase or Cloud Run deployment.
