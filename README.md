# FlowDesk

Angular PWA and Node.js backend used in **Spec-Driven Development with Angular MCP**.
The project includes architectural specifications, a workflow editor, controlled
Agent execution, local persistence, PWA behavior and repeatable verification.

## Branches

- `main`: the locally verified Chapter 18 portability implementation with corrected container defaults.
- `chapter-18`: the original Chapter 18 specification-validation and release-evidence snapshot.
- `chapter-18-portability`: replaceable Store/AgentRuntime boundaries, lifecycle handling and container checks.
- `chapter-19`: the accepted specification-evolution snapshot, retained separately.
- Earlier local branches retain their original names and history.

## Verify locally

Use Node.js 26 (the project requires >=26.8.1 and <27; CI selects 26.8.1).

```sh
npm ci --ignore-scripts --no-audit --no-fund
npx playwright install chromium
npm run verify:ci
```

The required verification command runs twelve stages and uses explicit
educational fixtures and controlled API responses. No model API key is required
for that deterministic suite. The workflow supplies Linux browser dependencies.

## Backend

See [backend configuration and adapter documentation](server/README.md).
Native startup defaults to `HOST=127.0.0.1`, `PORT=4312` and
`AGENT_RUNTIME=local-cli`. Configure the existing workspace access variables
(`FLOWDESK_WORKSPACE_ID`, `FLOWDESK_READER_KEY`, `FLOWDESK_OPERATOR_KEY`) and the
local CLI path/authentication before running Agent work.

`AGENT_RUNTIME=api-key` selects Anthropic authentication through ADK/Kitana;
provide `ANTHROPIC_API_KEY` externally. Secrets do not belong in repository files.

```sh
npm run server:start
```

`GET /healthz` returns a minimal liveness response. Protected `/api/**` routes
require workspace authorization.

## Container and release evidence

The Dockerfile defaults to `HOST=0.0.0.0` and `AGENT_RUNTIME=api-key`, runs as a
non-root user and installs production dependencies. Supply PORT and workspace
access configuration for the target environment; supply the API key when
admitting real Agent execution.

The JSON Store serializes one instance and assumes a single owner. A distributed
Store and deployed-environment observations remain separate work. The release
profile retains six unverified prerequisites, so `npm run release:qualify`
reports `blocked` even when local CI passes.

[Portability material](book-material/ch18-portability/README.md) contains exact
code excerpts, verbatim local outputs and remaining environment work. The latest
[container-default correction](book-material/ch18-portability/revisions/container-defaults-2026-12-06/README.md)
retains the successful check without HOST/runtime overrides.

This initial repository import retains the existing locally verified snapshots;
its import commits skip hosted CI. The workflow remains enabled for subsequent
changes and manual dispatch.
