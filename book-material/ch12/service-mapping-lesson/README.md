# Chapter 12 service-mapping lesson

These are tested teaching companions for the Chapter 12 outline-alignment
revision. The book manuscript remains local. The main FlowDesk application is
unchanged: these examples live under book-material and are not installed into
src or the current specification workspace.

## Files

- [SaveWorkflowDefinition](overlay/src/app/workflow-editor/persistence/save-workflow-definition.ts):
  teaching refactoring into validateDraft and persistDefinition, retaining execute.
- [Optional observation helper](overlay/src/app/ch12-service-lesson/save-observation.ts):
  explicit warn/skip behavior after confirmed persistence.
- [TaskService](overlay/src/app/ch12-service-lesson/task.service.ts) and
  [AIClassifyService](overlay/src/app/ch12-service-lesson/ai-classify.service.ts).
- [Typed Zod contracts](overlay/src/app/ch12-service-lesson/lesson-contracts.ts).
- [Twelve lesson tests](overlay/src/app/ch12-service-lesson/flow-mapping-lesson.spec.ts).
- [Save-flow variant](inputs/specs/flows/save-workflow-definition.yaml),
  [task Flow](inputs/specs/flows/task-ingest.yaml),
  [task-draft](inputs/specs/artifacts/task-draft.yaml),
  [task](inputs/specs/artifacts/task.yaml), and
  [ai-result](inputs/specs/artifacts/ai-result.yaml).
- [Bounded materialization request](inputs/materialization-request.md).
- [Exact test output with local paths normalized](evidence/angular-tests.log),
  [bounded YAML inspection](evidence/input-inspection.json), and
  [copy hashes](publication-manifest.json).

## Running the lesson

Use a disposable clone of FlowDesk with installed dependencies. Copy the contents
of overlay/ to that study workspace root, preserving paths. This replaces only
SaveWorkflowDefinition and adds the ch12-service-lesson source directory. Retain
the existing persistence-services.spec.ts. With Node 26.8.1 and one build worker:

```bash
NG_BUILD_MAX_WORKERS=1 npm test -- --watch=false \
  --include=src/app/ch12-service-lesson/flow-mapping-lesson.spec.ts \
  --include=src/app/workflow-editor/persistence/persistence-services.spec.ts
```

Observed 2026-12-07 on scaffold commit
`2f6bd0435f7bb8c3772fccaef0e93ae8e0ece639`: **22 tests passed in two files**,
including 12 lesson tests and 10 existing persistence HTTP tests. No dependency
changes were needed. Five YAML inputs parsed and passed the bounded dependency/
error-policy inspection; that inspection is not the full specification validator.
This publication does not claim another execution of the unchanged tests.

## Exercise boundaries

The main workflow-editor story remains unchanged. The task exercise reuses the
names task, task-draft and ai-result. Task preserves the Chapter 6 fields id,
title, status and createdAt. Chapter 6 mentioned ai-result without a complete
field definition; this isolated exercise explicitly defines a recommended Task
status, rather than claiming an existing provider contract. It differs from
the earlier TaskIngest category example.

The /api/lesson/task-classifications and /api/lesson/tasks URLs are intercepted
by HttpTestingController; no backend routes, live AI model, classification
quality or durable task storage are claimed. Keep the exercise specification
IDs separate from the installed application specs. The optional observation
is synchronous and provides no downstream-required token. Historical Chapter 12
browser screenshots and acceptance counts are not replaced by this focused run.
