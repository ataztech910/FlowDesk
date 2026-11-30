# Chapter 11: Workflow Editor

## Scope and Inputs

Continue on 587-11 with uncommitted shell and persona changes intact.
Read AGENTS.md, current DSLs, workflow-editor Interface, workflow-draft,
workflow-payloads and agent-persona Artifacts, workflow-graph Behavior,
and the workspace map. No new dependencies, backend, ADK, storage, or PWA work.

## Port Contract

Input outputs idea (string). Agent operation plan consumes idea and outputs
plan (object with steps: string[]). Agent operation review consumes plan and
outputs review (approved: boolean, feedback: string, plan containing steps).
Condition consumes review; approved and revision outputs both carry that
unchanged review, selected by review.approved. Output consumes review.
Operation is explicit and independent of the assigned persona's name or prose.
These are application contracts, not native ADK formats or provider capabilities.

The graph is a DAG. Reject self edges, cycles, duplicates, nonexistent nodes
or ports, mismatched contract IDs, and multiple sources for a single input.
Output fan-out is allowed. Incomplete drafts are editable: report unconnected
ports, missing/excess Input nodes (exactly one required), absent Output nodes,
unreachable nodes, duplicate identifiers, blank labels, missing Agent operation,
and missing persona references. Non-Agent nodes must not carry Agent settings.
Passing these checks does not establish executability or tool/model availability.
Changing an operation must reject any change invalidating existing connections.
Removing a node removes incident edges atomically. Do not silently repair input.
Unapplied node settings are discarded on selection change; state that in the UI.
Block graph changes while the persona form is open, preserving its input.

## Rendering and Demo

Use an intentionally bounded fixed vertical layout: Angular buttons for nodes,
decorative SVG arrows, and a textual edge list with source/target port names.
Native select controls create connections and support keyboard use.
No drag/drop, pan/zoom, graph-library abstraction, or execution scheduler.
The interface remains desktop-only and uses the existing visual language.

View Demo Run shows a separately labeled fixed product-plan-v1 trace. It never
evaluates the user's graph. Its payload fixture is parsed by the payload schema.
Include completed Input, Analyst, Reviewer, Condition and approved Output steps;
mark revision Output skipped. Show input/output data for a selected demo step.
No fake progress animation or success claim for a user draft.

## Outputs and Checks

Add workflow-draft.ts, workflow-draft.schema.ts, workflow-payloads.schema.ts,
workflow-graph.rules.ts, workflow-canvas.ts/html/scss, workflow-demo.ts,
workflow-graph.spec.ts under src/app/workflow-editor/.
Extend workflow-editor.ts/html/scss only for integration; retain shell and persona
tests. Add remove-node and remove-connection Interface actions and current map
entries. Preserve / and /tasks. Update planned/current honestly.
Rules and demo are governed by workflow-graph Behavior; base schemas by Artifacts.

Use Angular MCP inspection, then scoped file edits and terminal verification.
Run full tests/build and Playwright browser checks for a complete assembled
example, rejected connection, persona selection, settings, and demo provenance.
Save the real prompt/checks in the manuscript. Report failures and limitations.
