# Description Materialization — 2026-11-28

The section materializes the prepared optional description contract in Angular
and the local API, preserving the existing edit, history, protected recovery,
local copy, access, explicit save and run boundaries. Angular MCP supplied
project discovery/guidance; local tooling performed the implementation and
verification. No new model execution was needed.

## Accepted Source and Transfer

The isolated application at `/private/tmp/flowdesk-ch19-evolution-az5cogu4/flowdesk`
started from all 324 Chapter 18 accepted source paths. The accepted run captures
332 paths. The [reviewed change list](reviewed-changes.json) and
[diff](reviewed-source.diff) retain 38 changed/new paths, including eight additions.
Exact outputs are retained under `../../inputs/stages/materialization/`.
[Original backups](backups-before-transfer/) and the
[transfer result](transfer-result.json) preserve the main-copy boundary.
All 324 original hashes were checked before writes; all 332 accepted hashes
matched afterward. Existing package dependencies/lockfile, hosted workflow,
Firebase declaration, release profile and service-worker configuration are
unchanged. Workspace 1.15.0 contains 164 entries, preserves all 159 previous
primary owners and retains three inherited planned outputs. There are 100 YAML
specifications. [Fresh main validation](main-specifications.json) matches the
accepted bounded report. No main-directory build is claimed by this transfer.

## Verification and Captures

The [accepted CI receipt](ci-artifacts/summary.json) records all thirteen required
stages passed and source unchanged during verification. Counts: 90 focused tests,
218 Angular tests, 82 backend tests, six unchanged educational browser scenarios,
plus existing PWA shell/local/update/delivery checks. The required evolution stage
passes six groups in [its receipt](ci-artifacts/workflow-evolution/summary.json).
The production build passes with its 722.58 kB initial bundle warning against the
existing 500 kB threshold. No dependency or budget threshold was changed.

Three actual built Angular screenshots are copied unchanged into Figures
19.4–19.6: applied description before Save, restored local description after a
fresh browser process, and unsupported-record feedback. Their values, browser,
conditions and hashes are retained in the receipt and
[figure provenance](../../figures/native-captures.json). All were visually
inspected, as was Mermaid Figure 19.3. Supplementary author-selected axe 4.11.4
inspection reports zero violations in each captured state. It adds no runtime
dependency and does not establish comprehensive accessibility conformance.

The browser uses its own profile and synthetic old-shape fixtures with the new
matched client/API. Restart occurs online while test host/API are running. This
is not a test of an actual old compiled PWA upgrade, mixed deployment, installed
window or offline description restoration. Frozen old schema rejection proves
only the exercised reader direction. Historical runs are read without execution.
One explicit Save produces one PUT; workflow POST/model calls are zero. Old
library bytes and read-only old local-copy opening remain unchanged. Unsupported
record bytes are retained. Owned profile/data and listening resources are removed.

## Corrections and Release Scope

Earlier logs remain retained: the first CI found a formatting error, corrected
before acceptance. A sandbox build exited 134 before output; its cause was not
established. An attempted browser run consequently had no build. A subsequent
bounded production build succeeded. The first real browser assertion compared
old local bytes across an explicit Lock action, which legitimately synchronizes
an opted-in copy. The corrected comparison begins after Lock and before local
read-only opening; timestamps are not ignored. The next standalone browser and
final full CI pass. Failed receipts are historical, not current acceptance.

An attempted main validator CLI invocation used an unsupported absolute report
path and exited before writing a report. The read-only exported validator was
then run on main, saving its successful result in this book directory. This did
not require changes to the validator's path restrictions.

[Release qualification](candidate.json) exits 1 with exactly six existing
`target.unverified` conditions and `not-published`. Current implementation
receipts are accepted; publication readiness is not confirmed because routing/
access, runtime authentication, Cloud Run ingress, durability/concurrency,
hosting identity and restart behavior have not been verified in a deployment
environment. These are assumptions awaiting external verification, not locked
files or failed evolution tests. No cloud account, credentials, remote backend,
publication, hosted CI, model call, Ollama, Git write or Word operation occurred.

The next manuscript increment interprets compatibility and stored-draft evidence;
the chapter as a whole still requires its remaining sections and final review.
