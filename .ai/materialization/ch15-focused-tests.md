# Chapter 15: Focused Regression Assertions

Status: prepared, not executed (2026-10-18).

Read AGENTS.md, existing Behavior/Workspace DSLs, and current tests before editing.
Use the book's `drafts/ch15/inputs/` snapshots as reviewed inputs. Recheck the
preparation manifest's baseline hashes against the current application; if an
input changed, inspect and reconcile it without overwriting user changes. Record
the actual working tree; HEAD 5c30fbc alone does not reproduce the chapter state.

Install the new workflow-regression-acceptance Behavior, the four quoted-value
repairs in persona-editor and workflow-graph, and the cumulative Workspace. Keep
`e2e/workflow-regression.spec.ts` planned. Do not generate a browser file or mark
its acceptance scenarios passed in this increment.

Read regression-acceptance-plan.yaml and the named existing suites. Strengthen
only missing assertions in:

- `src/app/workflow-editor/persona-editor.spec.ts`: with all other persona fields
  valid, a blank role retains entered input and makes no persistence operation.
- `src/app/workflow-editor/workflow-graph.spec.ts`: an incompatible connection
  between different nodes retains the complete applied graph and submits no run.
- `server/runs.test.mjs`: real HTTP submits/retrieves approved, revision and failed
  educational runs; assert exact literal output values and skipped branches,
  correlated by receipt/run identity. A failed plan Agent has no output and its
  dependent nodes are skipped. Use request literals and independent expectations,
  not the executor's own output as the assertion oracle.

Preserve current primary Workspace ownership for these existing outputs. Reuse
actual test setup, scoped test grants and isolated storage. Add tests only where
current assertions do not already establish the declared detail. Inspect final
diffs for meaningful assertions rather than duplicating implementation logic.

No product feature, runtime behavior, package dependency, test runner, historical
companion, capture, old task policy, or CI workflow change is in this increment.
If an assertion exposes a runtime defect, record it and prepare a focused
specification-backed correction before claiming acceptance. Do not relax expected
values just to obtain a pass.

Run noninteractive Angular checks, the complete backend suite, production build,
and available changed-source formatting checks using the inspected tools. Record
exact commands and versions, actual test counts, skipped cases, bundle warnings,
source/transfer hashes and any corrective request. Do not reuse old logs as new
results. No branch switch, commit, tag, push, DOCX or Word change.
