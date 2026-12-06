# Validation and Release Workspace Profile 1.0.0

Prepared 2026-11-26. Inherit the base Workspace DSL and Chapter 15, 16 and 17
profiles, preserving all installed primary owners. Add these project strategies:

- `verification-module`: a Node development-check module owned by a Flow, Artifact
  or Policy. It is separate from the inherited backend/runtime server-module.
- `node-test`: a Node verification-module test owned by a Behavior.
- `release-configuration`: a declarative release/hosting input owned by a Policy.

The inherited verification-command and ci-workflow strategies remain Behavior-
owned. New strategies do not imply a CLI generator. Reject undeclared strategy
names. Treat profile/contract/validation-registry files as intentional companions,
not orphan generated application outputs. Test fixtures and raw evidence are
not generated outputs merely because a file exists.

The prepared 1.10.0 map has 153 entries. All 143 installed output owners remain;
ten outputs are added as planned and three existing CI/documentation entries
are marked planned for revision. With the three inherited planned entries,
16 paths are planned. The installed map remains 1.9.0 / 143 until implementation
is accepted. A missing planned output alone is not an error; its path, ownership
and declared profile still need validation. Unresolved planned prerequisites must
remain visible and cannot make a release eligible.

Explicitly register three retained legacy strategies for this bounded profile:
`test-helper` and `browser-companion` are Behavior-owned test support and browser
checks; `angular-state` is Flow- or Policy-owned state coordination. These names
were already present in the installed map. This declaration accepts their
placement/ownership vocabulary without claiming a review of their implementation.

Portability adds backend-configuration for Flow- or Policy-owned container inputs.
