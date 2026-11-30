# FlowDesk Validation and Release Contract

Prepared 2026-11-26. This companion defines the project semantics supplied to
materialization; it is not evidence of implemented checks or cloud publication.
Read the six base DSL references and the inherited/additive Policy and Workspace
profiles. The candidate scope is validation and release qualification of the
Angular PWA, preserving the existing API and execution contracts.

## Captured Inputs and Bounded Validation

Discover every `.yaml` and `.yml` below the selected repository's `specs/` in
stable repository-relative path order. Reject escaped/symlinked inputs or
references rather than following them outside the repository. Capture bytes
before evaluating them; never rewrite, repair or generate source while validating.
A project-owned registry `.ai/validation/flowdesk-spec-validation-v1.json` names
the enforced rules, source DSL/profile paths and explicit exclusions. Read it
from the selected root, not from another installed workspace. The materializer
must pin the parser in the application's lock; no ambient global/cache package
may be required by the resulting command.

Profile identity hashes the registry plus every named base/profile/semantic
companion path and raw bytes with a documented length-framed SHA-256 encoding.
Input identity hashes the profile digest plus sorted specification paths/bytes
with the same encoding. Missing or unreadable inputs cannot have a complete
identity. Report missing digests as absent on failed IO outcomes; never substitute
an empty or fabricated digest. Qualification requires complete identities.

The named first profile enforces the following bounded checks:

1. Document syntax/shape: one mapping with one known spec root; no duplicate keys,
   unsupported tags, unknown declared structural fields, wrong required field
   types or duplicate identifiers within the appropriate scope. Apply declared
   optional defaults during checks without rewriting bytes. Check explicitly
   supplied versions as semantic versions; omitted optional versions remain valid.
2. Artifact structure/references: declared scalar/object/array/enum/reference
   forms, recursively unique field names and resolvable Artifact field references.
   These are declared data relationships, not proof of Zod/runtime equivalence.
3. Flow graph: enabled steps have valid token sources, unique producers, acyclic
   dependencies and reachable outputs; disabled steps provide no tokens. Critical
   steps require fail behavior. Document order never defines execution order.
4. Interface and Behavior references: triggers resolve same-Interface actions,
   existing Flows, exact Flow input names and declared action parameters. Any
   non-action mapping source needs an explicit registry declaration. Contract-kind
   Behavior coverage resolves its ID; route/service/operation coverage uses an
   explicit boundary registry rather than pretending that its name is a spec ID.
5. Workspace map: contained relative paths, unique output ownership, matching
   source kind, declared strategy/owner compatibility and current/planned rules.
   Missing current output fails. Missing planned output alone does not fail;
   retain it in `plannedOutputs`. A planned owner/dependency not yet available
   is reported as a planned prerequisite, never treated as resolved. Current
   owner/dependency references must resolve. Generated-path coverage is limited
   to paths the map claims; global orphan/unowned-file discovery is excluded.
6. Policy/profile vocabulary: validate inherited/additive action fields, target
   shapes and permitted values against explicit declarations. Reject unknown
   values. Merely accepting a named policy does not establish target enforcement
   or every cross-policy semantic composition rule.

Explicitly excluded claims: completeness of prose requirements, human judgments
such as meaningful component placement, runtime mapping-value compatibility,
semantic correctness of a named operation, global orphan/unowned-file discovery,
all cross-policy semantic compositions, Angular/Zod equivalence, browser/access
behavior, provider quality, merge enforcement and deployment success. The report
must identify these exclusions; `passed` means the declared rules passed only.

## Reports and Failure Propagation

A validation report names profile, complete input/profile digests where available,
status, checked rules, exclusions, planned outputs/prerequisites and diagnostics.
Each error has a stable code, category, repository-relative path, JSON pointer
(or empty pointer if unavailable) and actionable non-secret message. Sort errors
by path, pointer and code. Never copy full input values, credentials or source
bodies into diagnostics. No timestamp or absolute path belongs in an identity.

Expected invalid input becomes diagnostic data so the Flow can still produce a
failed report; it is not a reason to discard every other independent diagnostic.
Dependent reference checks are skipped where malformed declarations prevent
them. An IO/internal failure must never yield a passed report. The project command
returns 0 only for a complete passed report and 1 for invalid input or check/
report failure. If the report cannot be written, stderr describes that failure
and exit remains nonzero. Report output stays outside `specs/` and source inputs.

The CI runner captures source identity and then executes required specification
validation before formatting/types/tests/build. Its existing nine stages and six
educational browser acceptance IDs remain required. Nonzero exit, failed/missing
report or mismatched report identity fails the new stage; later stages remain
not-run. Keep earlier results for the current invocation, retain available
failure diagnostics, and never reinterpret a previous invocation as current.
Editor-on-save integration is not part of this profile.

## Release Qualification and Delivery

A release request captures source/specification identities, validation profile,
implementation receipt, built-file manifest and target declaration. Source is
identified by paths/bytes including uncommitted changes; Git HEAD is optional
metadata, not proof that tested bytes match. Build identity covers the exact
publishable output files and their paths, including generated SW/asset metadata.
The target digest covers both the declaration and the actual routing/header/hosting
configuration paths it selects, including root files such as `firebase.json`.
Include these new root release inputs in verification source capture where used;
the old runner's fixed root-file list does not automatically discover them.
The candidate binds all captured identities and stores only non-secret values.
Recheck for changed bytes before qualification and again before any publication;
qualification is not an atomic filesystem lock and adds no concurrent-publisher
guarantee. Publishing must use the reviewed immutable build candidate.

A passed bounded validation report, every required passing implementation result,
matching source/lock/profile/build identities and a complete target declaration
are necessary for `eligible`. Absent, failed, skipped, stale or mismatched evidence
produces `blocked` with explicit reasons. Missing digests may be omitted from a
blocked candidate; eligible candidates require all digest fields and no blockers.

The target declaration names publication scope, origin/routing/cache rules,
API endpoint/access contract, ingress, durable data/concurrency ownership,
executor/authentication provisioning and restart/termination responsibilities
where the selected scope requires them. Full-stack readiness cannot be inferred
from static Hosting configuration. Cloud Run remains a planned target with the
audit's unresolved persistence/runtime prerequisites; no complete target profile
or provider credentials are invented in this preparation step. Publishing to a
new origin also does not migrate browser-profile local drafts from the old one.

For the Angular delivery contract, application routes receive the shell, whereas
API paths preserve their declared status and JSON response, outside shell
fallback/cache. Explicitly declare resource cache/update headers and ensure the
published manifest/resources belong to the same accepted build. Preserve fresh
access verification, deliberate local copies and editor-owned update decisions.
A new hosted backend must not relax existing scope, retry or execution admission.

The qualification Flow records eligible or blocked findings without publishing.
Its command exits 0 for eligible and 1 for blocked/report failure. Candidate
`publicationStatus` is always `not-published`. Any later publication must have its
own outcome and environment observations; neither qualification nor publication
executes a model automatically. Structural/fixture checks, local rehearsals,
hosted runs and native screenshots retain their own scope.
