# FlowDesk Workspace Verification Profile

Profile ID: flowdesk-workspace-verification. Version: 1.0.0 (2026-10-18).
This additive project profile extends `.ai/dsl/workspace.md` for developer
verification outputs. It does not redefine the base DSL or imply a runtime plugin.

Two materialization strategies are added:

- `verification-command`: a repository-owned command that runs declared checks,
  preserves individual results/diagnostics and propagates required failure.
- `ci-workflow`: provider configuration invoking the declared verification command
  with explicit environment, installation, permissions and artifact retention.

Entries using either strategy must be owned by an existing Behavior specification.
They retain the base entry fields, relative-path rules, unique ownership and
current/planned lifecycle. A workflow file does not establish that a hosted run
occurred. Documentation outputs continue to use the base documentation strategy.

Validation must accept only these two additions for this profile, validate their
Behavior references and lifecycle, and keep them distinct from legacy project
strategies inherited before this profile. Existing server/state/browser strategy
names are preserved but are not retroactively validated by this extension.
