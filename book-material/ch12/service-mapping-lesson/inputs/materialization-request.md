# Chapter 12 isolated service-mapping practice

Read AGENTS.md and inspect the Angular project through the available Angular MCP
tools. Read the Flow/Artifact DSL and every YAML in this lesson input directory.
Use a disposable study workspace; these exercise IDs must not overwrite the
workflow editor's installed specification set.

Preserve the Chapter 6 Task fields id, title, status and createdAt. Use the supplied
title-only task-draft and explicit ai-result status recommendation; do not infer
an existing provider payload. Implement TaskService and AIClassifyService in
src/app/ch12-service-lesson/ with the shared Zod schemas and contract tests.
Map validate-task, classify-task and create-task to typed methods. Pass the
validated draft and classification to creation. Validate unknown responses and
match the returned task title/status. Propagate critical failures with context;
never swallow them, retry writes or classify again after failed creation.

Use HttpTestingController for the two /api/lesson/ boundaries. Do not describe
these controlled replies as model responses or persisted task records. Verify
success, lazy requests, input validation, classification-before-creation,
malformed/failed classification preventing creation, and failed creation without
retry. Existing workflow editing and its services remain the main example.

In the save-mapping exercise, preserve SaveWorkflowDefinition.execute while
exposing private validateDraft and persistDefinition methods, and preserve the
existing error/identity semantics. Test its critical failures and both policies
of the optional synchronous observation helper. A skipped observation supplies
no token required by another step. Report the exact commands and observed results.
