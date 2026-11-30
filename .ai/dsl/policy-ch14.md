# FlowDesk Policy Profile 1.0.0

This proposed project profile supplements the inspected `.ai/dsl/policy.md`.
Read both documents when validating Chapter 14 inputs. It retains the base root,
target kinds, conditions, actions, and defaults. Unknown fields and actions must
be rejected. Historical policies retain their base meanings; absence of the new
`profile` parameter does not silently apply the Chapter 14 access model.

The following additions use the operation rules in `infrastructure-contract.md`
as normative semantics. Profile changes follow semantic versioning: changing a
required parameter, limit, permission, identity scope, or outcome is breaking.
Policy instances begin at version `1.0.0`; this profile version is separate.

## Additional Action Fields

All listed fields are required unless explicitly identified as optional. Integer
limits are positive; `automatic_retries` is a non-negative integer. Lists must
be nonempty and contain no duplicate strings. No coercion or implicit defaults
apply to new actions.

| Action | Compatible target | Fields and values |
| --- | --- | --- |
| `require-auth` | Existing target rules | Optional `profile`, with the sole new value `local-workspace-v1`. Existing optional `fallback` remains route-only when this profile is selected. |
| `exclude-runtime-secrets` | `operation` | `profile: local-workspace-v1`; `excluded_from`: list of surfaces declared by the contract. |
| `bound-execution` | `flow` | Integer `max_active_runs`, `max_nodes`, `max_connections`, `max_idea_codepoints`, `deadline_ms`; `overflow: reject`; `deadline_outcome: execution-timeout`. |
| `deduplicate-submission` | `api` POST | `identity_field: submissionId`; `scope: workspace-principal`; `retention: run-lifetime`; `matching: normalized-request-v1`; `pending_status: 409`; `conflict_status: 409`. |
| `bound-retries` | `service` | Integer `max_attempts`, `wait_timeout_ms`; integer `automatic_retries`; `identity: same-submission` or `same-run`. |
| `no-store` | `api` | `scope: protected-responses`. |
| `isolate-access-context` | `operation` | `scope: workspace-principal-epoch`; `recovery_format: v2`; `legacy_recovery: explicit-operator-claim`. |

For `bound-retries`, total attempts include the first request, and
`automatic_retries < max_attempts`. `same-submission` applies only to
`SubmitWorkflowRun`; `same-run` applies only to `GetWorkflowRun`. A wait timeout
is a client outcome and does not assert server cancellation.

`bound-execution` targets `submit-workflow-run`. Admission size/capacity checks
precede new registration; the execution deadline starts immediately before
executor dispatch after registration. Its timer does not bound disk I/O.
The duplicate decision precedes admission of a new operation.

`deduplicate-submission` is valid only for `POST /api/workflow-runs`.
`no-store` with `/api/**` includes successful and unsuccessful API replies.
For this profile, `**` matches the remaining path under `/api/`; it does not
match another origin or a similarly prefixed path such as `/api-other`.

The allowed exclusion surfaces are `browser-persistence`, `domain-payloads`,
`run-snapshots`, `responses`, `diagnostics`, and `executor-environment`.
Authentication request headers and the runtime configuration owner are the
explicitly permitted credential channels, not response or domain surfaces.

## Semantic Validation

Validate base structure first, then profile fields and cross-policy consistency.
All nine companion policies require this profile when used together. Confirm
that the POST wait deadline exceeds the execution deadline. Report missing
routes, access metadata, registered operations, and their planned implementation
outputs separately from syntax errors. Do not declare target resolution merely
because a named operation appears in this document.

Access verification precedes protected lookup and duplicate replay. A retry
policy never overrides denial, invalid input, conflicting identity, or retention
rules. A route fallback never substitutes for API enforcement. These rules are
part of profile composition, not policy-file ordering.
