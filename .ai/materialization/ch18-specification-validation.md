# Bounded Specification Validator Materialization

Executed from the prepared Chapter 18 inputs on 2026-11-26. Angular MCP supplied
project discovery and Angular 21 guidance; local tools inspected the DSL and
implemented the Node verification boundary in an isolated application copy.

## Outcome and Allowed Scope

Materialize only `validate-workspace-specifications`, its validation-report
Artifact, require-validation Policy and the eight validation-specific scenarios.
Use a stage-specific Behavior and retain release/CI scenarios as future inputs.
Create the project validation module, CLI, focused Node tests and documentation.
Declare and lock the parser; preserve every earlier locked dependency version.
Install only the validation subset of the prepared Workspace/profile inputs,
preserving all 143 primary owners and three inherited planned outputs.

Keep Angular component/state/backend/runtime sources, the nine-stage runner,
GitHub workflow, six browser acceptance IDs and PWA behavior unchanged. Do not
publish, start a model or access author data. New project reports belong under
ignored validation-artifacts; they must not overwrite source inputs.

## Concrete Inputs

Use `inputs/specs/artifacts/specification-validation-report.yaml`,
`inputs/specs/flows/validate-workspace-specifications.yaml`,
`inputs/specs/policies/require-specification-validation.yaml`, the validation
scenarios from `specification-release-acceptance`, the two additive DSL profiles,
JSON registry and `.ai/contracts/ch18-validation-release.md`. Read the installed
six base DSLs and inherited profiles before determining supported vocabulary.

Inspection additionally found the historical `specs/dashboard.interface.yaml`,
optional Interface title, Artifact integer, dotted references through arrays,
existing acyclic YAML aliases and workflow-editor context mappings. Resolve these
through explicit compatibility declarations and correct structural traversal;
do not rewrite historical specifications or add a general unknown-field bypass.
Pin the historical dashboard by path/kind/ID and exact hash, record it separately
and exclude current-Interface conformance for that one snapshot. New bytes fail.

## Review and Verification

Require independent failure cases for malformed/duplicate/tagged/cyclic YAML,
strict shapes/versions/IDs, Artifact paths, Flow tokens, triggers/context scope,
Behavior boundaries, current/planned paths, strategy/Policy vocabulary, missing
inputs, symlink/path containment, digest changes and command/report failure.
Inspect error text for raw-source-value leakage. A passed report must declare its
six rule groups and exclusions. CI wiring remains a subsequent increment.

Check a clean `npm ci --ignore-scripts` against the lock in private dependencies,
then the focused tests and validator using that installation. Run source-format
checks and the existing nine required stages against the resulting unchanged
Angular/runtime source. Review file changes and recheck all 289 main baseline
hashes before transfer. Preserve the source/result identity of accepted checks.
Capture a deliberately missing trigger target and restoration in a test-owned
fixture, retaining real exit/stdout/report observations. The book's browser
transcript must identify its role and must not impersonate hosted CI or product UI.
