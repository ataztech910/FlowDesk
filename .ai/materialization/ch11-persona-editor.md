# Chapter 11: Persona Editor

Continue from the shell on branch 587-11. Preserve all existing uncommitted
changes. Read AGENTS.md, the current DSL references, workflow-editor Interface,
agent-persona Artifact, persona-editor Behavior, and workspace map.

Materialize the Artifact as agent-persona.schema.ts with an inferred TypeScript
type in agent-persona.ts. Keep form-specific nonblank/trim rules in
persona-form.schema.ts; do not silently strengthen the base Artifact schema.
No provider-specific temperature ranges or availability claims.

Implement a child Reactive Forms component with persona input and applied and
cancelled outputs. The workspace owns the session persona collection.
Create gives a stable generated identifier; edit retains it. Cancel never
changes the collection. Required strings are nonblank after trimming.
Blank optional temperature is omitted, not coerced to zero; otherwise accept
only finite numeric input. Show associated field errors and retain form input.
Focus the name field on open, return focus to the library heading on close.
Require Apply or Cancel before opening another persona to avoid silent draft loss.

Permitted outputs: agent-persona.ts, agent-persona.schema.ts,
persona-form.schema.ts, persona-form.ts/html/scss, persona-editor.spec.ts,
workflow-editor.ts/html/scss and its shell test under src/app/workflow-editor/.
Zod is an explicitly approved dependency in package.json/package-lock.json.
Add edit-persona and cancel-persona-editor Interface actions; keep
triggers empty. Update workspace entries for files actually created.
Shared contract/form schema and test ownership is described by their map entries.

Do not implement graph editing, model calls, persistence, tools, or ADK.
Keep the session notice; no credentials in forms or contracts.
Run all tests and production build. Verify create/edit/cancel/invalid input,
optional temperature, focus, and reload in the browser. Record npm audit
findings without running broad dependency fixes.
