# Artifact DSL Reference

An Artifact specification describes the structure of data used across flows,
interfaces, validation schemas, Angular models, API payloads, event messages,
and agent tool contracts.

The DSL is framework-independent. It defines data contracts, not TypeScript,
Zod, SQL, Angular form definitions, or transport-specific payload syntax.

## Root Structure

An Artifact specification must use the following root structure:

```yaml
artifact:
  id: string
  description: string
  version: string
  fields: []
```

## Artifact Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `id` | string | Yes | - | Unique identifier of the artifact. |
| `description` | string | Yes | - | Human-readable description of the artifact purpose. |
| `version` | string | No | `0.1.0` | Semantic version of the data contract. |
| `fields` | Field[] | Yes | `[]` | Field declarations that define the data contract. |

Although `fields` may be empty during early drafting, it must be declared
explicitly.

## Field Structure

A field describes one named value within an artifact.

```yaml
- name: string
  type: string
  required: true
```

## Field Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `name` | string | Yes | - | Field name preserved across generated layers. |
| `type` | string | Yes | - | Declared field type. |
| `required` | boolean | No | `false` | Determines whether the field must be present. |
| `description` | string | No | `""` | Human-readable explanation of the field purpose. |
| `values` | string[] | No | `[]` | Allowed values for enum fields. |
| `items` | FieldItem | No | - | Item definition for array fields. |
| `fields` | Field[] | No | `[]` | Nested field declarations for object fields. |
| `references` | Reference | No | - | Relationship to another artifact field. |

Omitted optional fields must be interpreted using their declared default values.

## Supported Field Types

The DSL supports the following field types:

- `string`
- `uuid`
- `float`
- `boolean`
- `timestamp`
- `enum`
- `object`
- `array`
- `reference`

## Type Rules

1. `string` represents textual data.

2. `uuid` represents a stable unique identifier.

3. `float` represents numeric data that may contain fractional values.

4. `boolean` represents a true or false value.

5. `timestamp` represents a date-time value.

6. `enum` represents one value from a declared list of stable contract values.

7. `object` represents a nested structured value with its own fields.

8. `array` represents a collection of values described by `items`.

9. `reference` represents a relationship to another artifact field.

## Enum Rules

An enum field must declare `values`.

```yaml
- name: status
  type: enum
  required: true
  values:
    - open
    - in-progress
    - completed
```

Enum values must be unique. They should be stable contract values, not
presentation labels.

## Object Rules

An object field must declare nested `fields`.

```yaml
- name: metadata
  type: object
  required: false
  fields:
    - name: source
      type: string
      required: true
```

Nested field names must be unique within their object scope.

## Array Rules

An array field must declare `items`.

```yaml
- name: tags
  type: array
  required: false
  items:
    type: string
```

Array items may use scalar types, object definitions, enum definitions, or
references when supported by the materializer.

## Reference Structure

A reference declares that a field points to another artifact field.

```yaml
- name: assigneeId
  type: reference
  required: false
  references:
    artifact: user
    field: id
```

## Reference Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `artifact` | string | Yes | - | Target artifact identifier. |
| `field` | string | Yes | `id` | Target field identifier on the referenced artifact. |

## Reference Rules

1. A referenced artifact must exist in the specification workspace.

2. A referenced field must exist on the target artifact.

3. References describe structural relationships. They do not define database
   foreign-key behavior, query joins, or persistence implementation details.

4. Reference fields should use stable identifiers rather than presentation
   labels.

## Versioning Rules

1. The `version` field uses semantic versioning.

2. Adding an optional field may be a minor version change.

3. Removing a field, renaming a field, changing a field type, changing enum
   values, or changing a required flag may be a breaking change.

4. Version changes should describe contract compatibility, not implementation
   release numbers.

## Validation Requirements

A valid Artifact specification must satisfy all of the following conditions:

- the root `artifact` object exists;
- the artifact `id` is unique within the specification workspace;
- all required fields are present;
- all field values use the declared types;
- every field name is unique within its scope;
- every field uses a supported type;
- every enum field declares non-empty unique `values`;
- every object field declares nested `fields`;
- every array field declares `items`;
- every reference points to an existing artifact and field;
- field names remain structural rather than behavioral;
- artifact descriptions do not contain business process logic;
- artifact descriptions do not encode UI behavior;
- version values follow semantic versioning.

When validating an Artifact specification, report structural and semantic issues
separately.

Do not infer missing business requirements.
Do not modify the specification unless explicitly requested.
Do not generate implementation during validation.
