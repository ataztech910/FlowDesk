# FlowDesk Verification in CI

The GitHub Actions workflow is a prepared provider configuration. No Git remote
was configured when it was authored; no hosted run is implied by this file.
Checkout, setup-node and upload-artifact use full official commit SHAs verified
on 2026-10-18. The target is Ubuntu 24.04 and Node 26.8.1, with contents read
permission and no checkout credentials persisted. Push, pull_request and manual
workflow_dispatch are supported when this repository is hosted on GitHub.

From a clean workspace run `npm ci --ignore-scripts --no-audit --no-fund`.
Install the pinned browser with `npx playwright install --with-deps chromium` on
Linux; on supported macOS use `npx playwright install chromium`. Then run
`npm run verify:ci`. The command explicitly selects bundled Chromium, regardless
of a local FLOWDESK_E2E_CHANNEL=chrome setting. The previous Chrome observation
and this Chromium rehearsal are separate evidence. Linux system dependency
installation and GitHub Actions execution require their own observed result.

Required checks run sequentially: specification validation and report admission,
focused specification/gate tests, selected verification-source formatting,
strict E2E types, all Angular tests, all backend tests, production build, all six
browser acceptance scenarios, desktop shell, local draft and update coordination.
All thirteen stages are required; angular-delivery follows the earlier eleven. Specification validation writes
`ci-artifacts/specifications.json`. A zero child exit alone is insufficient:
the runner compares the complete report with fresh bounded validation and checks
the captured source inventory/bytes before and after that comparison. Admission
records the input/profile/source identities in the current summary. Missing,
corrupt, stale, failed or mismatched evidence fails the stage and leaves every
later stage not-run, including the focused tests. Report-admission errors are
retained in the specification-stage log. This comparison is a bounded check,
not an atomic workspace lock; do not edit inputs during verification. After
all thirteen stages, a final source comparison must still match before aggregate
success is recorded.

The second stage runs `scripts/spec-validation.test.mjs` and
`scripts/ci-specification-gate.test.mjs`, plus the delivery unit tests. Controlled command fixtures verify
invalid input and zero-exit missing/corrupt/stale report rejection without
running browser/build stages. Scope/exclusions and the pinned legacy document
remain visible; CI admission does not add semantic rules to the validator.

The shell stage verifies production service-worker caches, controlled API
forwarding/exclusions, fresh reopening after host shutdown, browser offline
emulation and Chromium installability; it does not install an OS app.
The local-draft stage exercises the real isolated educational API, browser-profile
restart under network emulation, revision review and explicit saving, with zero
run POSTs or model calls.
The update stage generates two metadata-distinct production shell manifests,
observes actual SW readiness and verifies local/scoped protection before explicit
full-page reload. It makes no provider call or run submission.
Build runs once; the command invokes the
browser runner directly after build, while the interactive npm test:e2e entry
point retains its pretest build. Six exact browser IDs must each pass once;
skips, focused tests, flaky status or missing required cases cannot accept CI.
Retries remain zero and Playwright's whole-run deadline is three minutes.

A required failure returns nonzero, stops later commands and preserves their
not-run status. Each executed check has its own log and exit status; summary and
source manifest include platform, Node version, lockfile/source identity and
execution context. Process-group termination is bounded for each command.
Do not invoke verification concurrently in one workspace. At command start,
its own previous ci-artifacts, test-results and playwright-report are removed
so old success/diagnostics cannot be presented as fresh results.

The workflow uploads available ci-artifacts, test-results and playwright-report
even after failed checks, with seven-day retention. This includes per-test native
captures, JSON results and failure traces produced by the browser fixture. It
cannot upload artifacts that were never created, and runner cancellation or a
job hard timeout can prevent finalization. Fixture credentials are temporary
synthetic values; do not supply production credentials or author data directories.

No deployment, publication, repository push or secret configuration occurs.
No aggregate coverage percentage, full accessibility result or live provider
claim is inferred. The bundle warning remains visible against the unchanged 500 kB warning budget;
consult the current build log for the measured size. A local macOS
rehearsal validates commands and browser behavior there; it does not validate
Ubuntu packages, action execution, artifact transport or a remote green check.

The angular-delivery stage reads firebase.json and release-profile.json from the
project root, which are now required source-capture inputs. It uses only a
test-owned loopback API substitution and a native production Angular browser
journey; it is not Firebase emulation or hosted acceptance. Cloud account access
and publication are explicitly prohibited by the author. See release-delivery.md.

The spec-tests stage also exercises release qualification. After all thirteen
stages, `npm run release:qualify` separately evaluates the exact retained source,
build and evidence. Current unverified target prerequisites intentionally block
release; qualification does not run as a required passing CI stage. See
[release qualification](release-qualification.md).

The workflow-evolution stage uses the actual production build with test-owned local
API, library and browser profile. It checks description Apply/history, old-shape
reads without writes, browser-process restart, verified handoff, explicit saving,
unsupported-record preservation and frozen-reader/run-schema compatibility.
Its summary binds source/build/target and retains native screenshots. No workflow
run or provider call is needed. Earlier stage counts describe historical increments.
