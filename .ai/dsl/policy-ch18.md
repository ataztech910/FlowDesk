# Validation and Release Policy Profile 1.0.0

Prepared 2026-11-26. Read the base Policy DSL and inherited Chapter 14, 16 and
17 profiles. These additions are project policy actions, not standard Architecto
commands. Keep all installed meanings unchanged.

Each new action has exactly `type` and `profile`. Target kind is `operation`.
Unknown action/profile pairs and extra action fields fail the selected structural
profile. The semantic companion defines obligations beyond structural checking.

| Action                       | Target name                        | Required profile             |
| ---------------------------- | ---------------------------------- | ---------------------------- |
| require-validation           | workspace-specification-validation | flowdesk-spec-validation-v1  |
| require-release-evidence     | angular-release-qualification      | flowdesk-release-v1          |
| preserve-delivery-boundaries | angular-release-delivery           | flowdesk-angular-delivery-v1 |

`require-validation` accepts only a fresh matching passed report and zero command
exit before dependent implementation checks. `require-release-evidence` requires
matching successful evidence and target readiness before eligibility.
`preserve-delivery-boundaries` requires distinct Angular navigation/API responses
and declared environment/cache/runtime obligations. A validator recognizing these
actions does not prove their enforcement; implementation acceptance remains
separate. See `.ai/contracts/ch18-validation-release.md`.
