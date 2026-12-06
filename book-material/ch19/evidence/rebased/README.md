# Chapter 19 on the portable main baseline

Recorded 2026-12-06. Chapter 19 workflow-description changes from `cfe0e4c` relative to `8ac1030` were integrated onto `main` at `341401e`. The editorial unlinking commit was made first. Store, AgentRuntime, lifecycle, `/healthz`, Docker defaults and the unchanged release profile are retained. The existing hosted workflow is unchanged; this evidence comes from local execution.

## Verified counts

| Measurement | Result |
| --- | --- |
| Source paths | 352 |
| Required CI stages | 13; all passed |
| Spec/delivery/qualification tests | 90 passed |
| Angular tests | 219 passed in 24 files |
| Backend tests | 95 passed |
| Educational browser scenarios | 6 passed |
| Evolution groups | 6 passed in CI and in a separate rerun |
| Workspace version | 1.16.0 |
| Workspace entries / primary-owner assignments | 175 unique output paths / 175 assignments |
| Current / planned outputs | 172 / 3 |
| Original primary owners retained | all 159; all 170 main and all 164 chapter-19 assignments also retained |
| YAML specifications | 102 |
| Initial production bundle | 722.58 kB; existing 500 kB warning remains |

The previous 332-path chapter-19 manifest plus 15 portability source paths and five published materialization-request files gives 352. The older phrase “159 primary owners” counted preserved baseline assignments; this combined map has 175 distinct output-path assignments. No primary owner was reassigned.

CI stages, in order: specifications → spec-tests → format → types → angular → backend → build → browser → desktop-shell → desktop-local → desktop-update → angular-delivery → workflow-evolution.

## Receipts and command outputs

- [Full CI receipt](ci-artifacts/summary.json), [source manifest](ci-artifacts/source-manifest.json), [specification receipt](ci-artifacts/specifications.json), and per-stage logs under `ci-artifacts/`.
- [Evolution inside CI](ci-artifacts/workflow-evolution/summary.json), with its own unchanged native screenshots.
- [Separate evolution rerun](evolution-rerun/summary.json), with a new browser profile and new captures below.
- [Release qualification](release-artifacts/candidate.json): `blocked`, `not-published`, with only the six unverified environment prerequisites.
- Complete outputs: [verify:specs](verify-specs.log), [verify:ci](verify-ci.log), [verify:evolution](verify-evolution.log), [release:qualify](release-qualify.log).

CI was executed on the final implementation working-tree bytes before their integration commit. Its `gitHead` therefore names the preceding editorial commit; the 352-entry source manifest and source digest identify the actual tested implementation. The exact tested source bytes were committed in `a3c64180b97dce02f0de55d9ba7a3013a38a804e`; later documentation-only cleanup is separate and does not constitute a new verification run.

Local project/user-home prefixes in publication copies are replaced with `<workspace>`; command results, values, statuses, identities and all PNG bytes are otherwise unchanged. [Publication manifest](publication-manifest.json) records original and published SHA-256 values for every captured file. Identity digests inside qualification refer to original run artifacts; normalized publication copies are reading copies. Exact raw originals remain local, separate from the published copies.

## New native screenshots for Figures 19.4–19.6

| Figure | Native screenshot from separate evolution rerun | Observed state |
| --- | --- | --- |
| 19.4 | [description-applied.png](evolution-rerun/description-applied.png) | Description applied in the verified Angular editor before explicit Save |
| 19.5 | [description-restored.png](evolution-rerun/description-restored.png) | Applied local description restored after a fresh browser process |
| 19.6 | [description-unsupported.png](evolution-rerun/description-unsupported.png) | Controlled future-format record rejected; original bytes retained |

These are unmodified Playwright screenshots from the actual production Angular build, Chromium 151.0.7922.34, viewport 1440 × 1000 CSS pixels and device scale factor 2. All three were visually inspected. Description-related UI is unchanged from the chapter-19 implementation. The browser uses synthetic records, its own profile and loopback API/host; restart is online. No model or cloud call occurred. The rerun confirms zero workflow POSTs/model calls, no page errors, preserved old bytes, and cleanup of owned resources. Earlier chapter evidence and earlier images were not replaced.

## Release blockers

- `target.unverified:api-routing-and-access`
- `target.unverified:claude-runtime-and-authentication`
- `target.unverified:cloud-run-ingress`
- `target.unverified:durable-data-and-concurrency`
- `target.unverified:firebase-project-and-site`
- `target.unverified:restart-and-termination`

These remain unverified deployment-environment prerequisites, not failed description or portability tests. No cloud commands or deployment were performed. The container image was not rebuilt in this integration task; its Dockerfile remains byte-identical to the already accepted main version.

## Store integration

The shared draft schema carries canonical optional description through the existing Store-backed repositories. The reusable Store contract now checks exact old-library bytes on read, 1000-code-point Unicode description roundtrip and unchanged bytes on invalid edits. The filesystem-independent Store/replay test also verifies description in the saved run snapshot and durable record. Existing lifecycle and runtime tests remain in the full backend suite.

[Machine-readable metrics](metrics.json).
