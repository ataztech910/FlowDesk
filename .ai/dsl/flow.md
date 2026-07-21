# Flow DSL Reference

A Flow specification describes how a bounded business process transforms declared inputs into declared outputs through a set of execution steps.

The DSL is framework-independent. It describes orchestration and execution intent, not Angular services, API endpoints, database queries, or other implementation details.

## Root Structure

A Flow specification must use the following root structure:

```yaml
flow:
  id: string
  description: string
  inputs: []
  outputs: []
  steps: []
```

## Flow Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `id` | string | Yes | — | Unique identifier of the workflow. |
| `description` | string | Yes | — | Human-readable description of the workflow purpose. |
| `inputs` | string[] | Yes | `[]` | Dependency tokens available before execution begins. |
| `outputs` | string[] | Yes | `[]` | Dependency tokens that must be available after successful completion. |
| `steps` | Step[] | Yes | `[]` | Operations participating in the workflow. |

Although `inputs`, `outputs`, and `steps` may be empty, they must be declared explicitly.

## Step Structure

A step describes one logical operation within the workflow.

```yaml
- id: string
  requires: []
  provides: []
  enabled: true
  critical: false
  onError: fail
```

## Step Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `id` | string | Yes | — | Unique identifier of the step within the workflow. |
| `requires` | string[] | No | `[]` | Dependency tokens that must exist before the step can execute. |
| `provides` | string[] | No | `[]` | Dependency tokens produced after successful execution. |
| `enabled` | boolean | No | `true` | Determines whether the step participates in execution. |
| `critical` | boolean | No | `false` | Indicates whether failure of the step invalidates the workflow result. |
| `onError` | enum | No | `fail` | Failure behavior. Allowed values: `fail`, `warn`, and `skip`. |

Omitted optional fields must be interpreted using their declared default values.

## Dependency Rules

1. Every token listed in `requires` must originate from either:
   - the workflow `inputs`; or
   - the `provides` field of another enabled step.

2. Every workflow output must be produced by an enabled step or be passed through directly from the workflow inputs.

3. Each produced token must have exactly one enabled producer.

4. A step may consume several tokens and may produce several tokens.

5. The physical order of steps in the YAML document does not define execution order. Execution order is derived from token dependencies.

6. Circular dependency chains are invalid.

7. A produced token should either:
   - be consumed by another step; or
   - appear in the workflow `outputs`.

## Execution Rules

1. A step with `enabled: false` does not participate in execution.

2. Removing a disabled step from the execution graph must not leave unresolved dependencies.

3. A step with `critical: true` must use `onError: fail`.

4. A non-critical step may use:
   - `onError: fail`;
   - `onError: warn`; or
   - `onError: skip`.

5. Continuing after a failed step is valid only when no downstream step depends on a token that the failed step did not produce.

## Validation Requirements

A valid Flow specification must satisfy all of the following conditions:

- the root `flow` object exists;
- the workflow `id` is unique within the specification workspace;
- every step `id` is unique within the workflow;
- all required fields are present;
- all field values use the declared types;
- every `onError` value belongs to the supported enumeration;
- every required token has a valid source;
- every workflow output is reachable;
- no enabled steps form a circular dependency;
- every produced token has no more than one enabled producer;
- disabled steps do not invalidate active dependency paths;
- every critical step uses `onError: fail`.

When validating a Flow specification, report structural and semantic issues separately.

Do not infer missing business requirements.
Do not modify the specification unless explicitly requested.
Do not generate implementation during validation.