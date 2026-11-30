# Chapter 12: Persistence Increment

This is a generation input, not a report of existing implementation. Start from
the completed Chapter 11 editor. Preserve its uncommitted changes; do not commit,
reset, or switch branches without the author's authorization.

## Sources and Scope

Read AGENTS.md and the Flow, Artifact, Behavior, and Workspace DSL references.
Read these concrete sources in the implementation checkout:

- specs/flows/save-agent-persona.yaml
- specs/flows/save-workflow-definition.yaml
- specs/flows/load-workflow-library.yaml
- specs/artifacts/agent-persona.yaml
- specs/artifacts/workflow-draft.yaml
- specs/artifacts/saved-workflow.yaml
- specs/artifacts/workflow-library.yaml
- specs/artifacts/persistence-error.yaml
- specs/behaviors/workflow-persistence.yaml
- specs/workspace/flowdesk-angular-workspace.yaml

Do not implement submission/retrieval flows, execution, new UI controls, durable
frontend state, authentication, or ADK. Chapter 11's session-only UI and tests
remain unchanged until the editor-integration increment. Implement no fallback
from a failed API to static demo data.

## Payload and Validation Rules

The library is { personas: AgentPersona[], workflows: SavedWorkflow[] }.
SavedWorkflow is { draft: WorkflowDraft, revision: string }. Revision is an opaque,
nonblank server-generated identifier renewed on each successful workflow save.
It is not an Artifact version. Use the request body's id as the record identity;
never key by display name. Persona updates retain the same id. New IDs belong
to callers; do not silently collapse records onto the editor's session-workflow id.

Embedded fields in the Artifact inputs deliberately repeat the existing shapes:
the DSL has no whole-object import field. Compose the existing Zod schemas where
their semantics agree; test that embedded shapes still match their source
Artifacts. Do not turn reference fields into embedded persona objects.

Require nonblank persona id, name, role, instructions, provider, and model.
Trim persona form text consistently with the existing form schema. Temperature
is optional and finite, with no invented provider-independent range. Require
nonblank workflow id/name, unique node IDs, and unique connection IDs. Reject
malformed shapes but allow missing connections and unresolved/unassigned personas
in saved drafts. Do not apply execution-readiness validation during Save.
Library validation includes uniqueness of persona and workflow IDs and nonblank
revisions. Reject unsupported/unknown request fields rather than silently storing
credentials or dropping data. Apply the same rules to stored documents.

Angular operations validate supplied data without mutating callers' objects,
send HTTP requests, and validate unknown responses. Verify returned record
identity against the request. Report distinct invalid-input, invalid-response,
transport, and server failures in the error channel; never emit an empty library
as a substitute for failure. A malformed error response is not a trusted
PersistenceError. Do not retry or subscribe internally. One consumer subscription
per operation is the intended UI use; multiple subscriptions can send duplicates.

## Local API and Repository

Use a Node.js server with built-in HTTP and filesystem modules, ECMAScript .mjs
source, and the existing Zod dependency. No new runtime dependencies. Backend
schemas in server/contracts.mjs implement the same Artifact/Behavior contracts;
do not import Angular services into Node. Shared valid/invalid JSON fixtures must
exercise both schema implementations to detect divergence.

Bind only 127.0.0.1:4312. Angular's development proxy forwards /api/** to it;
browser services use relative /api URLs. Do not enable permissive CORS or expose
the unauthenticated backend on all network interfaces.

| Request | Success Body | Success Status |
| --- | --- | --- |
| GET /api/workflow-library | WorkflowLibrary | 200 |
| PUT /api/personas/:id | AgentPersona | 200 |
| PUT /api/workflows/:id | SavedWorkflow | 200 |

Path id and body id must agree. PUT upserts by id; encoding IDs as path segments
must not turn them into filesystem paths. Unsupported routes/methods get explicit
404/405 responses. Request validation failures use 400 with PersistenceError
code invalid-input; storage failures use 500/storage-failure; malformed stored
data uses 500/invalid-stored-data. Do not return internal paths or stack traces.
Enforce JSON input and a bounded 1 MiB request-body limit; oversized bodies get
413 and no write. Error bodies use the declared code/message shape.

Store one document at FLOWDESK_DATA_DIR/library.json, defaulting to .flowdesk-data
relative to the project root. Resolve/document the root independently of accidental
working-directory changes. Ignore .flowdesk-data and temporary repository files
in Git. Tests use isolated temporary directories, never the author's library.
Only a genuinely missing file means an empty library. Corrupt files and permission
errors must fail visibly, without automatic reset or overwrite.

Serialize the entire read/validate/update/write sequence, not just the write call,
within the single server process. Write a temporary file in the same directory,
close it, and rename it over the prior document before confirming success. Clean
up abandoned temporary files safely. Reads must see a complete old or new document.
This targets process restart persistence, not multi-process transactions or a
guarantee against every power-loss/filesystem failure. A failed queued operation
must not prevent later operations from running.

## Authorized Outputs

Create Angular outputs under src/app/workflow-editor/persistence/:

| File | Governing Source | Generator |
| --- | --- | --- |
| saved-workflow.schema.ts | saved-workflow Artifact | angular-schema |
| workflow-library.schema.ts | workflow-library Artifact | angular-schema |
| persistence-error.schema.ts | persistence-error Artifact | angular-schema |
| save-agent-persona.ts | save-agent-persona Flow | angular-service |
| save-workflow-definition.ts | save-workflow-definition Flow | angular-service |
| load-workflow-library.ts | load-workflow-library Flow | angular-service |
| persistence-contracts.spec.ts | workflow-persistence Behavior | angular-unit-test |
| persistence-services.spec.ts | workflow-persistence Behavior | angular-unit-test |

Export inferred TypeScript types from schema files. Each schema module may add
the explicit validation refinements above; record Behavior as supporting context
in its map description. Add or merge planned entries in the existing workspace
map; use actual specs/... file references, avoid duplicate paths, and mark outputs
current only after creating them. Preserve unrelated entries.

Also allow server/contracts.mjs, server/repository.mjs, server/server.mjs,
server/persistence.test.mjs, fixtures/ch12-persistence.json, and server/README.md.
These supporting backend files have composite ownership from the three Flows,
three new Artifacts, and workflow-persistence Behavior, explicitly authorized
here. Do not invent a backend generator in the Angular-only Workspace DSL.
List these files and their source relationships in server/README.md instead.

Integration exceptions: package.json/package-lock.json only for scripts and
necessary metadata; proxy.conf.json; .gitignore; angular.json only if needed for
proxy/test fixture wiring. Preserve dependencies and existing routes. The current
app.config.ts already supplies provideHttpClient(); do not add it twice.
No editor component/template changes in this increment. Add server:start and
server:test scripts, and document Node version and exact launch commands.

## Verification

Run the full Angular suite, production build, and server:test. Test empty-library
and corruption separately, invalid requests and nominally successful malformed
responses, identity mismatch, revision changes, two concurrent saves, request
size limits, and failed writes. Verify exact old persisted data remains after
an injected pre-rename failure and a later save succeeds.

The server suite must start a real server against a temporary directory, save
personas and a referencing workflow through HTTP, stop that process, start a
new process on the same directory, and retrieve the exact saved values. Merely
reconstructing a repository object in one process is not the restart test.
The Angular suite separately verifies HTTP request/response handling and Zod
validation. Browser UI persistence is not yet an acceptance claim.

Record commands, outputs, failures, changed files, source-to-output mappings,
and unverified checks. Do not invent a successful generation or test report.
