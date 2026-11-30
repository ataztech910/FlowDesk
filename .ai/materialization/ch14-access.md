# Materialize Access and Secret Boundaries

Read the current Angular workspace through MCP and inspect installed contracts before edits. Preserve branch 587-12 and uncommitted Chapter 11-13 work. Work in an isolated copy before checked transfer.

Install only stage-one inputs under inputs/stages/access plus the Policy profile, infrastructure contract, four access/secret/isolation policies and the stage-one workflow-access-boundaries Behavior. Reconcile Interface shapes against the existing DSL before installation.

Implement the eleven new mapped outputs, scoped recovery v2, access epochs, legacy claim, role restrictions, metadata, and fail-closed API enforcement. Integrate app.routes.ts/app.config.ts, workflow editor TS/template/styles and workflow.routes.ts, recovery state/schema/storage, API server/README, and persistence/run error schemas. Retain existing endpoint and snapshot semantics. Update existing test authentication and scoped recovery fixtures without deleting their assertions. Add dedicated access/transport/storage/epoch regression tests. Keep package manifests, locks, historical task policies, fixtures and prior browser companions unchanged.

Use FLOWDESK_WORKSPACE_ID, FLOWDESK_READER_KEY and FLOWDESK_OPERATOR_KEY as runtime-only configuration; credentials are distinct base64url values from at least 32 random bytes. API construction also requires an explicit verified config; no test or development unauthenticated bypass. Never log credential values. Runtime executor isolation and environment stripping belong to the next increment and must not be reported complete here.

Run Angular and backend suites, production build, formatting and focused spec checks. Exercise real services in an isolated browser/data directory, including operator/reader, direct denial with zero writes, wrong key, lock cancellation, scoped/legacy recovery, storage fault and access loss. Capture original masked access and reader/editor UI states only after assertions. Record actual results, corrections, screenshots and remaining boundaries. Transfer only reviewed changed files after original hash checks; no commit/tag.
