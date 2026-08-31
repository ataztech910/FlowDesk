# Behavior DSL Reference

A Behavior specification describes user-observable scenarios that can be used
to generate or review Angular tests.

The DSL is framework-independent. It describes expected behavior, not Angular
TestBed setup, CSS selectors, Playwright commands, mock implementation details,
or database queries.

## Root Structure

A Behavior specification must use the following root structure:

```yaml
behavior:
  id: string
  description: string
  version: string
  covers: []
  scenarios: []
```

## Behavior Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `id` | string | Yes | - | Unique identifier of the behavior specification. |
| `description` | string | Yes | - | Human-readable description of the behavior contract. |
| `version` | string | No | `0.1.0` | Semantic version of the behavior contract. |
| `covers` | CoverageTarget[] | No | `[]` | Specifications, routes, services, or operations this behavior verifies. |
| `scenarios` | Scenario[] | Yes | `[]` | Given/when/then scenarios that define expected behavior. |

Although `covers` may be empty during early drafting, it should be declared
when the behavior is used for materialization.

## Coverage Target Structure

A coverage target connects the behavior spec to another architectural contract.

```yaml
- kind: interface
  ref: task-dashboard
```

## Coverage Target Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `kind` | string | Yes | - | Target category being verified. |
| `ref` | string | Yes | - | Stable identifier, route, service boundary, or operation name. |

## Supported Coverage Kinds

The DSL supports the following coverage kinds:

- `flow`
- `interface`
- `artifact`
- `policy`
- `route`
- `service`
- `operation`

## Scenario Structure

A scenario describes one behavior example.

```yaml
- id: string
  title: string
  given: []
  when: string
  then: []
```

## Scenario Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `id` | string | Yes | - | Unique identifier of the scenario within the behavior spec. |
| `title` | string | Yes | - | Human-readable scenario title. |
| `given` | Step[] | Yes | `[]` | Starting context or preconditions. |
| `when` | string | Yes | - | User action, system event, or service call being exercised. |
| `then` | Step[] | Yes | `[]` | Observable expected outcomes. |
| `tags` | string[] | No | `[]` | Optional classification such as `unit`, `e2e`, `edge-case`, or `policy`. |

## Step Structure

A step describes one context or expected result.

```yaml
- type: state
  value: task list is empty
```

## Step Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `type` | string | Yes | - | Step category. |
| `value` | string | Yes | - | Declarative statement of the context or outcome. |

## Supported Step Types

The DSL supports the following step types:

- `state`
- `data`
- `route`
- `user`
- `policy`
- `service`
- `error`
- `expectation`

## Scenario Rules

1. A scenario must describe one behavior, not an entire test suite.

2. `given` steps establish context. They must not contain Angular TestBed
   setup, CSS selectors, Playwright commands, or mock implementation code.

3. `when` describes one action or event.

4. `then` steps describe observable outcomes.

5. `then` steps must not contain SQL, implementation internals, or test runner
   syntax.

6. Scenario identifiers must be unique within the behavior spec.

7. Tags may guide materialization, but they must not replace the scenario
   contract.

## Validation Requirements

A valid Behavior specification must satisfy all of the following conditions:

- the root `behavior` object exists;
- the behavior `id` is unique within the specification workspace;
- all required fields are present;
- all field values use the declared types;
- every coverage target uses a supported kind;
- every coverage target refers to a stable architectural boundary;
- every scenario has a unique `id`;
- every scenario has a `title`;
- every scenario declares `given`, `when`, and `then`;
- every `when` describes one action or event;
- every `then` describes an observable expected outcome;
- steps avoid test implementation mechanics;
- version values follow semantic versioning.

When validating a Behavior specification, report structural and semantic issues
separately.

Do not infer missing business requirements.
Do not modify the specification unless explicitly requested.
Do not generate implementation during validation.
