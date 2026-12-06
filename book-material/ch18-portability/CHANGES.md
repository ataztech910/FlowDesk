# Changed files

- `.ai/contracts/ch16-adk-execution.md`: Point to the later portability contract for runtime defaults and authentication.
- `.ai/contracts/ch18-backend-portability.md`: Specify Store/runtime boundaries, configuration, interruption, recovery ownership and local acceptance.
- `.ai/dsl/policy-ch18-portability.md`: Declare the additive host-selected Claude authentication vocabulary.
- `.ai/dsl/workspace-ch18.md`: Declare backend-configuration ownership for container inputs.
- `.ai/validation/flowdesk-spec-validation-v1.json`: Include the new semantic/profile inputs in bounded validation identity.
- `.dockerignore`: Allow only production package manifests/server sources into the image; exclude test helpers and secrets.
- `.github/workflows/verification.yml`: Select API-key authentication configuration for CI while deterministic fixtures remain explicit.
- `Dockerfile`: Install production dependencies on Node 26 LTS, run as node and use configurable host/port.
- `scripts/ci-specification-gate.mjs`: Capture Dockerfile and .dockerignore as verification inputs.
- `scripts/spec-validation.mjs`: Recognize only the explicitly added profile files, strategy and authentication-owner value.
- `scripts/verify-ci.mjs`: Format/check the new implementation and contracts; the backend stage automatically runs the new test files.
- `server/README.md`: Document adapters, configuration, deterministic/live checks, non-root container and shutdown behavior.
- `server/adk-process.mjs`: Pass API credentials only through private IPC, select a single Kitana transport, observe model identity and cancel owned processes.
- `server/adk-runtime.mjs`: Forward cancellation through existing graph execution and Agent calls.
- `server/agent-runtime.contract.test.mjs`: Check real worker/process cancellation and the actual ADK/Kitana API transport against a controlled HTTP response.
- `server/agent-runtime.mjs`: Define AgentRuntime and expose execution result, status and cancellation handles.
- `server/backend-config.mjs`: Validate HOST, PORT, AGENT_RUNTIME and the explicit legacy executor selector.
- `server/backend-config.test.mjs`: Check defaults/invalid config and API-key admission without a live secret.
- `server/isolated-executor.mjs`: Terminate and settle the owned educational worker on cancellation.
- `server/json-store.mjs`: Retain atomic JSON replacement and per-instance serialization behind Store.
- `server/lifecycle.mjs`: Handle SIGTERM/SIGINT idempotently, stop admissions, interrupt, flush and exit with bounded shutdown.
- `server/lifecycle.test.mjs`: Exercise real SIGTERM/SIGINT, late HTTP-body rejection, persisted interruption and health/access boundaries.
- `server/repository.mjs`: Delegate persistence/serialization to an injected Store while retaining domain validation and save behavior.
- `server/run-contracts.mjs`: Regenerate backend schemas from the updated pure TypeScript contract.
- `server/run-repository.mjs`: Use Store, refresh durable submission bindings transactionally and record interruption without late overwrites.
- `server/runtime-configuration.mjs`: Default to local CLI, support explicit Anthropic API-key selection and keep deterministic execution opt-in.
- `server/server.mjs`: Use validated config, serve minimal health, install lifecycle handling and reject bodies completed after shutdown.
- `server/store.contract.test.mjs`: Provide a reusable Store contract and prove repositories work with a Store that has no filesystem directory.
- `server/store.mjs`: Define the minimal shared persistence interface and recovery-list ownership requirement.
- `specs/artifacts/workflow-run.yaml`: Describe API transport metadata without inventing a CLI version.
- `specs/behaviors/backend-portability.yaml`: Declare observable acceptance for the new backend boundaries.
- `specs/flows/operate-portable-backend.yaml`: Describe configuration, serving and bounded termination before implementation.
- `specs/policies/isolate-adk-agent-execution.yaml`: Permit host-selected Claude authentication without vendor fallback.
- `specs/workspace/flowdesk-angular-workspace.yaml`: Assign new outputs and preserve existing owners and inherited planned entries.
- `src/app/workflow-editor/runs/adk-run-contracts.spec.ts`: Verify old CLI records and new API metadata remain correctly distinguished.
- `src/app/workflow-editor/runs/workflow-run.schema.ts`: Accept API transport metadata and require the real CLI version for CLI records.

- `book-material/ch18-portability/`: verbatim command streams, exact code excerpts, smoke-test driver and verification notes.

`release-profile.json` is byte-identical to the Chapter 18 baseline; no prerequisite state changed. The book manuscript was not edited.
