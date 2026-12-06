# Local Angular Release Qualification

Run `npm run verify:ci` against a stable working copy, retain its exact browser
build, then run `npm run release:qualify`. Qualification is separate from the
thirteen-stage CI command: an unready target blocks release while local checks
can pass. No rebuild, cloud API, hosted CI, provider, deployment or model call
is performed.

The command reads only five fixed contained files: `ci-artifacts/summary.json`,
`ci-artifacts/source-manifest.json`, `ci-artifacts/specifications.json` and
`ci-artifacts/angular-delivery/summary.json` and
`ci-artifacts/workflow-evolution/summary.json`. Their sorted paths and exact bytes
are length-framed with `flowdesk-release-receipt-v1` to form
`implementationReceiptDigest`. This binds the attachments to the candidate;
it does not authenticate a producer or replace trust in the local CI evidence.

Source uses the existing verification inventory and SHA-256 of its compact JSON.
Specification/profile identity reuses fresh bounded validation. Exact published
files use the existing browser-build framed digest. Target identity reuses the
strict delivery declaration including the semantic companion. Main `dist` is
not inferred to match a build elsewhere; run qualification in the retained tested
working copy. Uncommitted bytes participate. All thirteen required results must be
present, ordered, passed with exit zero, without timeout/signal, with admitted
specification evidence and final source confirmation. Identity comparisons and
evidence byte checks repeat at the boundary; no atomic filesystem lock is claimed.

Default output is `release-artifacts/candidate.json`. Optional `--root` selects a
local working copy; `--report` accepts a contained `.json` path strictly below
`release-artifacts/`. Symlinks, escaping paths, duplicate/unknown arguments and
readiness overrides are rejected. A previous selected report is removed before
checking. Missing inputs omit unavailable digests. Invalid inputs become blocked
findings. Report IO failure emits a generic error and returns one.

Exit zero means eligible, one means blocked or command/report failure.
`publicationStatus` is always `not-published`. The actual selected target permits
only six unverified prerequisites, so it remains blocked. Pure unit fixtures test
verified facts to exercise eligible without changing the real declaration or
claiming cloud acceptance. A future ready-target profile requires separately
reviewed provisioning and environment evidence. Publication needs its own result
and a fresh identity check using the reviewed immutable build.

Evolution evidence must pass all six declared groups and match captured source,
build and target. It joins the exact-byte framed receipt alongside the four
previous artifacts. Missing or stale evolution evidence blocks qualification.
Description metadata keeps old records readable in the new matched client/API;
nonempty new values are unsupported by frozen old strict readers. Reading old
absence does not perform a migration or storage write. No downgrade or mixed
frontend/backend deployment compatibility is claimed.
