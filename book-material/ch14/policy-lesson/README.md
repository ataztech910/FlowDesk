# Chapter 14 policy materialization lesson

Isolated, tested teaching overlay for Angular 21.2.24 / RxJS 7.8, prepared against FlowDesk main `cff16ca52025276b2eaea012ff1d9aed0cc1b87a`. The main application, routes, backend, specifications and Workspace are unchanged. The main task outputs remain planned. This directory is not a production cache/auth package.

## Reproduce in a disposable checkout

Use the repository's Node 26.8.1/npm 11.19.0 toolchain and `npm ci` first. From the repository root:

```sh
node book-material/ch14/policy-lesson/tools/generate.mjs
cp -R book-material/ch14/policy-lesson/overlay/src/app/policy-lesson src/app/
node --test book-material/ch14/policy-lesson/tools/generate.test.mjs
NG_BUILD_MAX_WORKERS=1 npm test -- --watch=false --include=src/app/policy-lesson/policy-lesson.spec.ts
```

Expected: 6 generator tests and 24 Angular tests in one file. Configuration is generated from YAML and the explicit lesson profile; do not edit the generated file manually. The checked-in overlay is copied unchanged into the isolated checkout. No production routes/providers are installed by these commands. The tests compile and exercise the overlay with the existing WorkspaceAccess contract.

## Inputs and boundaries

The three historical policy files in `inputs/` are byte-identical copies from `specs/policies/` at the base commit. `cache-api-variant.yaml` explicitly changes targeting for the exercise; the actual TaskDashboardData service still reads `tasks.json`. `/api/tasks` exists only as a testing-backend response. `GET /api/*` means one nonempty path segment in this lesson profile; only `/api/tasks` is allowlisted. No workflow response is eligible. The fixed loopback origin belongs to this isolated profile, not a deployment default.

The cache stores public JSON only, in memory, keyed within verified workspace/principal/epoch. It honors shorter max-age/Age and non-storage, excludes bearer requests and Vary, copies bodies, invalidates on mutations, and bounds entries. It is intentionally not a complete RFC HTTP cache. The existing server's `no-store` responses remain unchanged.

The base auth policy requires verified authentication without adding roles. `operator-auth-variant.yaml` uses the declared `operator-grant` condition resolved by `lesson-profile.json` to an operator role derived from server-verified capabilities. Guards provide navigation feedback; the API still owns authorization.

The McpOrchestrator is a lesson-only tool-port adapter, not an installed MCP server or replacement for development-time Angular MCP. Its tests inject an Observable-based deterministic tool. Leading-only throttle drops repeats without a trailing queue; exhaustMap prevents overlap. No provider or model executes. It is not server capacity enforcement or a distributed limiter.

## Evidence

`evidence/generator-final.log`: six passing Node tests. `evidence/angular-attempt-2.log`: 24 passing Angular tests. The initial Angular attempt is preserved: it failed compilation because the test helper inferred a header type too narrow for Age/Vary; the helper now accepts Record<string,string>. The initial generator run also passed. `format-attempt-1.log` records source formatting. Test logs are actual captured outputs; workspace prefixes were normalized to `<workspace>` for publication. `publication-manifest.json` records original/published SHA-256 for each log. No full application suite, backend suite, production build or browser UI journey was rerun for this isolated lesson. The test bundle size in the log is not the application's initial production bundle.

The chapter retains its historical workflow tests and 13 original UI captures separately. This lesson adds no new application UI to capture.
