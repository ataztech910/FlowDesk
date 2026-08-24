# Policy DSL Reference

A Policy specification describes cross-cutting infrastructure rules that apply
to routes, API calls, services, components, flows, or named interaction
boundaries.

The DSL is framework-independent. It describes infrastructure intent, not
Angular interceptor implementation details, router configuration syntax, RxJS
operator chains, authentication provider internals, cache storage mechanisms,
or backend platform behavior.

## Root Structure

A Policy specification must use the following root structure:

```yaml
policy:
  id: string
  description: string
  version: string
  applies_to:
    kind: string
  action:
    type: string
```

## Policy Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `id` | string | Yes | - | Unique identifier of the policy. |
| `description` | string | Yes | - | Human-readable description of the policy intent. |
| `version` | string | No | `0.1.0` | Semantic version of the policy contract. |
| `applies_to` | Target | Yes | - | Target affected by the policy. |
| `condition` | Condition | No | `{}` | Optional condition that must be true for the policy to apply. |
| `action` | Action | Yes | - | Infrastructure action that must be materialized. |

Omitted optional fields must be interpreted using their declared default values.

## Target Structure

The `applies_to` field identifies the architectural target affected by the
policy.

```yaml
applies_to:
  kind: api
  pattern: GET /api/tasks/summary
```

## Target Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `kind` | string | Yes | - | Target category. |
| `pattern` | string | Conditional | - | Pattern used for API routes, Angular routes, or wildcard targets. |
| `name` | string | Conditional | - | Named target used for services, flows, components, or operations. |

## Supported Target Kinds

The DSL supports the following target kinds:

- `api`
- `route`
- `service`
- `component`
- `flow`
- `operation`

## Target Rules

1. `api` targets must declare `pattern`.

2. `route` targets must declare `pattern`.

3. `service`, `component`, `flow`, and `operation` targets must declare `name`.

4. API patterns may include an HTTP method and path, such as
   `GET /api/tasks/summary`.

5. Route patterns must describe application routes, not Angular router object
   syntax.

6. Named targets must refer to stable architectural names that can be located
   in the workspace.

7. Targets describe where a policy applies. They do not define implementation
   logic.

## Condition Structure

A condition describes when a policy applies.

```yaml
condition:
  environment: browser
```

## Condition Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `environment` | string | No | - | Runtime context such as `browser`, `server`, or `test`. |
| `when` | string | No | - | Declarative condition name or expression approved by the project. |

Conditions must remain declarative. They may identify a state, context, or
environment, but they must not contain executable code.

## Action Structure

An action describes the infrastructure behavior that must be materialized.

```yaml
action:
  type: cache-response
  ttl_seconds: 30
```

## Action Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `type` | string | Yes | - | Supported policy action type. |
| `ttl_seconds` | integer | Conditional | - | Cache duration for `cache-response`. |
| `fallback` | string | Conditional | - | Navigation fallback for `require-auth`, `allow`, or `deny`. |
| `window_ms` | integer | Conditional | - | Time window for `rate-limit`. |
| `strategy` | string | Conditional | `throttle` | Rate-limit strategy. |
| `reason` | string | No | - | Human-readable reason for allow or deny decisions. |

## Supported Actions

The DSL supports the following action types:

- `cache-response`
- `require-auth`
- `rate-limit`
- `allow`
- `deny`

## Action Rules

1. `cache-response` actions must declare `ttl_seconds`.

2. `cache-response` actions may target `api` or `service` boundaries. For an
   `api` target, the action describes HTTP response caching. For a `service`
   target, the action describes caching the returned service result.

3. `require-auth` actions may declare `fallback`.

4. `rate-limit` actions must declare `window_ms`.

5. `rate-limit.strategy` must be one of `throttle`, `debounce`, or `audit`.

6. `allow` and `deny` actions may declare `fallback` and `reason`.

7. Actions must describe observable infrastructure behavior rather than
   implementation internals.

8. Do not encode Angular class names, provider registration syntax, RxJS chains,
   database names, cache storage details, or authentication provider internals
   in the policy action.

## Versioning Rules

1. The `version` field uses semantic versioning.

2. Adding a new optional condition or action parameter may be a minor version
   change.

3. Changing a target, action type, required parameter, duration, fallback, or
   access decision may be a breaking change.

4. Version changes should describe policy contract compatibility, not
   implementation release numbers.

## Validation Requirements

A valid Policy specification must satisfy all of the following conditions:

- the root `policy` object exists;
- the policy `id` is unique within the specification workspace;
- all required fields are present;
- all field values use the declared types;
- the `applies_to.kind` value is supported;
- the target declares the required `pattern` or `name`;
- the `action.type` value is supported;
- action-specific required parameters are present;
- action-specific parameter values are valid;
- `ttl_seconds` and `window_ms` values are positive integers;
- the target kind is compatible with the action type;
- fallback routes are resolvable in the Angular workspace or reported as
  missing prerequisites;
- `condition.environment` values use project-approved runtime names;
- conditions remain declarative;
- targets refer to stable architectural boundaries;
- implementation details are not encoded in the specification;
- version values follow semantic versioning.

When validating a Policy specification, report structural and semantic issues
separately.

Do not infer missing business requirements.
Do not modify the specification unless explicitly requested.
Do not generate implementation during validation.
