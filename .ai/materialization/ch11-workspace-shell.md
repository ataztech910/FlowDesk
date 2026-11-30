# Chapter 11: Workspace Shell

## Inputs and Scope

Read AGENTS.md, the Interface, Artifact, Behavior, and Workspace DSLs,
specs/interfaces/workflow-editor.yaml, specs/artifacts/agent-persona.yaml,
specs/behaviors/workflow-shell.yaml, and the workspace map.

The Interface describes the chapter destination, not the completion claim of
this pass. Implement only /workflows, the four structural regions, the empty
state, and create-workflow as a blank session draft. Selection, persona editing,
graph connections, invalid forms, and demo traces remain deferred.
No API, model calls, storage, graph package, Zod dependency, or provider keys.

The desktop presentation uses a warm paper background, dark ink, restrained
teal accents, a dotted canvas, and visibly distinct regions. Keep keyboard
focus clear, use semantic headings and native controls. Do not add decorative
buttons suggesting unimplemented capabilities. State that reload discards the
draft and that no executor is connected.

## Outputs

- src/app/workflow-editor/workflow-editor.ts
- src/app/workflow-editor/workflow-editor.html
- src/app/workflow-editor/workflow-editor.scss
- src/app/workflow-editor/workflow-editor.spec.ts
- src/app/workflow-editor/workflow.routes.ts
- src/app/app.routes.ts (integration only)

Preserve / and /tasks. The existing shared app.routes.ts is an explicit
composition exception to the Workspace DSL single-source rule: retain its
existing source attribution and add a dependency on workflow.routes.ts, whose
source is the workflow-editor Interface. Do not add a duplicate path entry.
The description must identify shared ownership; this does not authorize
rewriting earlier routes.

Keep new outputs planned until created, then mark them current. Reserve persona
model/schema outputs as planned; their source spec is intentionally not
materialized in this pass. Existing planned policies remain unchanged.

## Acceptance

Opening /workflows shows the empty canvas and all four regions.
Create Workflow creates one empty in-memory draft, shows Untitled workflow,
and moves focus to the canvas heading. No node, connection, save, or run is
invented. A reload returns to empty. A Task example link reaches /tasks.
Run tests and production build; verify desktop behavior with Playwright MCP.
Report limitations, failed tools, and checks not performed.
