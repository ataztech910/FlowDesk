# Project Specification Validation

Run `npm run verify:specs` or `npm run test:specs`. The standalone command writes
`validation-artifacts/specifications.json`, returns zero only for complete passed
validation and never changes specification source. `npm run verify:ci` invokes
the same validator with its own `ci-artifacts/specifications.json`; matched
report admission and all focused validation/gate tests precede the nine earlier
implementation stages. The aggregate command compares fresh evidence and
captured source identity, not exit alone. A final source comparison also rejects
changes introduced after admission; these checks are not an atomic workspace lock.

The six rule groups and explicit exclusions are declared by
`.ai/validation/flowdesk-spec-validation-v1.json`. Read
`.ai/contracts/ch18-validation-release.md` and `.ai/dsl/data-ch18.md`.
A passed report is not complete DSL semantics, runtime behavior or deployment.
The pinned historical dashboard is recorded separately from current Interfaces.

Identity uses SHA-256 with a length-framed encoding: every domain/path/byte string
is preceded by an unsigned 64-bit big-endian byte length. Profile identity covers
the sorted registry and declared reference sources. Specification identity covers
that profile digest followed by sorted selected file paths/raw bytes. Paths use
repository-relative forward slashes; timestamps and absolute roots are excluded.
The parser is declared as exact yaml 2.8.3 in devDependencies and the lockfile.

`--root` selects another repository root for a disposable fixture.
`--report` accepts only a contained `.json` path below validation-artifacts or
ci-artifacts, never specification/profile/source paths. Symbolic input/reference
paths and cyclic/excessive YAML aliases and unsupported tags are rejected. Error text contains stable
codes/pointers without raw source values or parser excerpts. Failed input IO
omits incomplete identity fields. Report-write failure is nonzero on stderr.

The current profile requires the named rule set and declared source companions.
Unknown structural fields, action/profile values and strategy/owner combinations
fail. Existing Policy semantic compositions, cross-process/runtime behavior and
unowned/orphan file discovery remain explicitly outside scope. Local data and
provider execution are not accessed by validation.
