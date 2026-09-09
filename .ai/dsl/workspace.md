# Workspace DSL Reference

A Workspace specification describes the generated file map of an Angular
project. It connects source specifications to concrete output paths and names
the generator strategy that should be used for each output.

The DSL is structural. It describes file ownership, source specs, generation
strategy, and validation rules. It does not describe Angular component bodies,
templates, service implementations, validation logic, route configuration
objects, or test assertions.

## Root Structure

A Workspace specification must use the following root structure:

```yaml
workspace:
  id: string
  description: string
  version: string
  structure: []
```

## Workspace Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `id` | string | Yes | - | Unique identifier of the workspace specification. |
| `description` | string | Yes | - | Human-readable description of the workspace map. |
| `version` | string | No | `0.1.0` | Semantic version of the workspace contract. |
| `structure` | WorkspaceEntry[] | Yes | `[]` | Generated file entries controlled by the workspace map. |

Omitted optional fields must be interpreted using their declared default values.

## Workspace Entry Structure

Each entry describes one generated output path and the spec that controls it.

```yaml
- path: src/app/task-dashboard/task-dashboard.ts
  generated_from:
    kind: interface
    ref: specs/interfaces/task-dashboard.yaml
  generate_with: angular-component
  status: current
```

## Workspace Entry Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `path` | string | Yes | - | Repository-relative output path controlled by this entry. |
| `generated_from` | SourceSpec | Yes | - | Source specification that owns the output path. |
| `generate_with` | string | Yes | - | Generator strategy used to materialize the output. |
| `status` | string | No | `current` | Output lifecycle status: `current` or `planned`. |
| `description` | string | No | - | Optional human-readable purpose of the generated file. |
| `depends_on` | string[] | No | `[]` | Other repository-relative paths this output depends on. |

## Source Spec Structure

The `generated_from` field connects a file to a source specification.

```yaml
generated_from:
  kind: behavior
  ref: specs/behaviors/task-dashboard-empty-state.yaml
```

## Source Spec Fields

| Field | Type | Required | Default | Description |
|---|---|---:|---|---|
| `kind` | string | Yes | - | Source specification type. |
| `ref` | string | Yes | - | Repository-relative path to the source specification. |

## Supported Source Kinds

The DSL supports the following source kinds:

- `flow`
- `interface`
- `artifact`
- `policy`
- `behavior`
- `workspace`

## Supported Angular Generators

The DSL supports the following initial Angular generator names:

- `angular-component`
- `angular-template`
- `angular-style`
- `angular-route`
- `angular-service`
- `angular-model`
- `angular-schema`
- `angular-guard`
- `angular-interceptor`
- `angular-unit-test`
- `angular-e2e-test`
- `angular-fixture`
- `documentation`

Generator names describe materialization intent. They do not prescribe a
specific implementation technique.

## Entry Rules

1. `path` must be repository-relative.

2. `path` must not escape the project root.

3. Each generated output path must appear at most once in a Workspace
   specification.

4. `generated_from.ref` must point to an existing source specification unless
   the entry has `status: planned`.

5. `generated_from.kind` must match the type of source specification named by
   `generated_from.ref`.

6. `generate_with` must use a supported generator name.

7. `status` must be either `current` or `planned` when declared.

8. Entries with omitted `status` must be interpreted as `status: current`.

9. Entries with `status: current` should point to output paths that already
   exist or are being created in the current materialization pass.

10. Entries with `status: planned` declare future output paths and must not be
   treated as already materialized files.

11. `depends_on` values must be repository-relative paths.

12. Workspace entries describe file placement and ownership. They must not
   contain Angular implementation code.

13. A file generated from more than one source specification should be split
   into separate outputs unless the project explicitly supports composite
   generation for that file.

## Validation Requirements

A valid Workspace specification must satisfy all of the following conditions:

- the root `workspace` object exists;
- the workspace `id` is unique within the specification workspace;
- all required fields are present;
- all field values use the declared types;
- version values follow semantic versioning;
- every `structure` entry has a unique `path`;
- every `path` is repository-relative and remains inside the project root;
- every `generated_from.kind` value is supported;
- every `generated_from.ref` points to an existing specification or is
  declared with `status: planned`;
- every source kind matches the referenced specification;
- every `generate_with` value is supported;
- every `status` value is either `current` or `planned`;
- every `depends_on` path is repository-relative;
- generated outputs that exist in the repository but have no workspace entry
  are reported as unowned files;
- source specifications that have no workspace entry are reported as orphan
  specs unless they are intentionally documentation-only;
- implementation code is not encoded in the Workspace specification.

When validating a Workspace specification, report structural and semantic
issues separately.

Do not infer missing source specifications.
Do not modify the specification unless explicitly requested.
Do not generate implementation during validation.
