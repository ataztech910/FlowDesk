# FlowDesk ADK/Claude Policy Profile 1.0.0

Read the base Policy DSL, policy-ch14.md and this additive profile together.
It does not install a runtime or change historical meanings. The prepared
policy versions and ch16-adk-execution.md define the intended new composition.
Unknown fields, values and condition names are rejected.

Two named conditions are added. `educational-executor-selected` is true exactly
when the trusted host selected educational-v1 for a new admission;
`claude-executor-selected` is true exactly for adk-kitana-claude-v1. The host must
reject an unknown selection before serving requests, so these conditions never
leave new execution unbounded. A matching retained submission is resolved before
new runtime admission and retains its original executor.

The existing bound-execution action retains its exact fields. The two conditional
instances keep identical size/capacity rules but choose 5000 ms for educational
execution and 120000 ms for Claude execution. For this composition, the declared
submission wait must exceed the largest execution deadline plus termination
grace; 130000 > 120000 + 5000. This is not a disk-write completion guarantee.

## Additional Actions

`require-runtime-profile` targets submit-workflow-run and has exactly these
required fields: type, profile, allowed_executors, adk_provider, adk_models,
unsupported_parameters, unsupported_outcome, unavailable_outcome. Profile is
flowdesk-adk-claude-v1. Allowed executors are educational-v1 and
adk-kitana-claude-v1; provider is claude, supported model is sonnet, unsupported
parameter is temperature. Outcomes are unsupported-runtime-profile and
runtime-unavailable. Lists are nonempty, unique strings. This action uses the
supported graph/profile and fail-before-registration rules in the companion.

`isolate-agent-execution` targets execute-adk-workflow and has exactly these
required fields: type, profile, provider_chain, session_scope, max_agent_nodes,
max_llm_calls_per_node, node_deadline_ms, termination_grace_ms, automatic_retries,
tool_access, authentication_owner, completion_mode, invalid_output. Profile is
flowdesk-adk-claude-v1; provider_chain is [claude], session_scope is run-node,
max_agent_nodes is 2, max_llm_calls_per_node is 1, tool_access is none,
authentication_owner is host-claude-cli, completion_mode is nonstreaming and
invalid_output is invalid-model-output. Deadline/grace values are positive
integer milliseconds; automatic_retries is the integer zero. Require
2 * node_deadline_ms <= the selected run deadline and a positive termination
grace. Current teaching choices are 45000 and 5000 ms, not measured service-level
objectives. Integration-owned retry prohibition does not claim one upstream
HTTP request inside a CLI completion.

The secret-exclusion action is unchanged. No raw credential is supplied through
worker environment, domain payloads or responses. The trusted host-owned Claude
CLI is the authentication owner; only its existing credential mechanism may
access its login. Non-secret path/environment configuration is allowlisted.
This is a local trusted-operator installation, not multi-tenant identity isolation.

Validate structure first, then condition exclusivity, deadline composition,
reference resolution and all companion semantic rules. Prepared targets and
outputs remain unimplemented until their materialization checks pass.
