# Interface DSL Reference

An Interface specification describes the observable contract of a user interface.
It defines where the interface is available, which user-visible states it may
present, which actions users may initiate, how the interface is structured, and
which actions trigger application flows.

The DSL is framework-independent. It describes interface intent, not Angular
components, templates, CSS, router objects, or event-binding syntax.

## Root Structure

An Interface specification must use the following root structure:

```yaml
interface:
  id: string
  route:
    path: string
  states: []
  actions: []
  components: []
  triggers: []
```

## Interface Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `id` | string | Yes | — | Unique identifier of the interface. |
| `route` | Route | Yes | — | Navigation entry point that exposes the interface. |
| `states` | State[] | Yes | `[]` | Observable user-visible conditions supported by the interface. |
| `actions` | Action[] | Yes | `[]` | Interactions that users may initiate from the interface. |
| `components` | Component[] | Yes | `[]` | Structural component hierarchy of the interface. |
| `triggers` | Trigger[] | No | `[]` | Bindings from interface actions to application flows. |

Although `states`, `actions`, `components`, and `triggers` may be empty, they
must be declared explicitly when used in a formal specification.

## Route Structure

```yaml
route:
  path: string
```

## Route Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `path` | string | Yes | — | Navigation path that activates the interface. |

The DSL defines the architectural route entry point only. It does not prescribe
Angular router configuration details.

## State Structure

A state describes an observable condition of the interface.

```yaml
- id: string
```

## State Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `id` | string | Yes | — | Unique identifier of the observable interface state. |

States represent user-visible conditions such as `loading`, `ready`, `empty`,
or `error`. They must not be used to mirror every internal step of a flow.

## Action Structure

An action describes an interaction that users may initiate.

```yaml
- id: string
  parameters: []
```

## Action Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `id` | string | Yes | — | Unique identifier of the action within the interface. |
| `parameters` | Parameter[] | No | `[]` | Values produced by the interaction and available for trigger mappings. |

## Parameter Structure

```yaml
- name: string
  type: string
  required: true
```

## Parameter Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `name` | string | Yes | — | Parameter name exposed by the action. |
| `type` | string | Yes | — | Declared value type. |
| `required` | boolean | No | `false` | Determines whether the parameter must be supplied when the action occurs. |

## Component Structure

A component describes a structural region within the interface.

```yaml
- id: string
  children: []
```

## Component Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `id` | string | Yes | — | Unique identifier of the structural component. |
| `children` | string[] | No | `[]` | Child component identifiers contained by this component. |

A component in the DSL is an architectural boundary, not necessarily a required
standalone Angular file.

## Trigger Structure

A trigger binds an interface action to an application flow.

```yaml
- action: string
  flow: string
  inputs: {}
```

## Trigger Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `action` | string | Yes | — | Identifier of the interface action that initiates behavior. |
| `flow` | string | Yes | — | Identifier of the target flow specification. |
| `inputs` | map | No | `{}` | Declarative mapping from flow inputs to action parameters or permitted interface context. |

## Trigger Mapping Rules

1. A trigger may reference only an action declared by the same interface.

2. A trigger must reference a flow that exists in the specification workspace.

3. Every required input of the target flow must be supplied by one of the following:
   - an action parameter;
   - explicit interface context permitted by the project; or
   - another explicitly declared mapping source.

4. Action parameters are referenced using `action.<parameterName>`.

5. Input mappings must remain declarative. They define value sources and
   destinations, not implementation logic.

6. An action may exist without a trigger when it affects only local
   presentation or navigation behavior.

7. Do not infer a trigger only because an action and a flow have similar names.

## Structural Rules

1. The interface `id` must be unique within the specification workspace.

2. Every state `id` must be unique within the interface.

3. Every action `id` must be unique within the interface.

4. Every component `id` must be unique within the interface.

5. Every action parameter name must be unique within its action.

6. Every child listed in `children` must refer to a declared component when the
   specification uses a fully declared component graph.

7. Every declared state should have a meaningful presentation location within
   the component structure.

8. Every declared action should belong to a meaningful structural region of the
   interface.

## Validation Requirements

A valid Interface specification must satisfy all of the following conditions:

- the root `interface` object exists;
- the interface `id` is unique within the specification workspace;
- all required fields are present;
- all field values use the declared types;
- the route `path` is declared explicitly;
- every state identifier is unique;
- every action identifier is unique;
- every component identifier is unique;
- every trigger references a declared action;
- every trigger references an existing flow;
- every trigger input mapping references valid action parameters or permitted
  context sources;
- mapped values are compatible with the target flow inputs;
- observable states do not merely duplicate internal flow steps;
- actions that represent only local presentation behavior are not modeled as
  flow triggers without architectural justification.

When validating an Interface specification, report structural and semantic
issues separately.

Do not infer missing business requirements.
Do not modify the specification unless explicitly requested.
Do not generate implementation during validation.
