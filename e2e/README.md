# Desktop Browser Acceptance

Run `npm ci`, then `npx playwright install chromium`, then `npm run test:e2e`.
The npm lifecycle builds production assets before invoking the pinned Playwright
runner. To use an installed desktop Chrome explicitly, set
`FLOWDESK_E2E_CHANNEL=chrome`; this is the author's recorded local choice, not an
observation of the bundled Chromium revision. No dev server or user data is used.

Six tests correspond to workflow-regression-acceptance scenario IDs. Each receives
a new browser context, empty temporary repository, random synthetic test keys and
owned frontend/API processes on ephemeral ports. The test-only static host serves
`dist/flowdesk/browser` and proxies to the ordinary API with its educational
executor. There is no model or provider fixture substitution. The primary approved
case creates personas and the graph through the UI; targeted cases declare API
seeding. Nothing depends on preceding tests. Retries are zero.

Test teardown stops the owned server, escalates termination after five seconds
if needed, waits for exit, removes temporary storage and attaches lifecycle data.
JSON results and per-test evidence are in ignored `playwright-report/` and
`test-results/`. Passing approved, failed and restored states have native PNG
captures after assertions. Failures retain screenshots and traces. All fixture
credentials are synthetic; diagnostic artifacts can include those temporary test
values. Do not substitute real credentials or the author's storage directory.

Typecheck with `npx tsc -p e2e/tsconfig.json`. No CI workflow or remote run is
provided by this increment. The static/proxy host is test support, not production
hosting or PWA/offline implementation. Coverage is desktop Chrome/Chromium only;
no Firefox, WebKit, mobile or full accessibility-conformance claim is implied.
