# FlowDesk Data Compatibility Profile 1.0.0

This explicit project profile preserves the installed snapshots.
Add integer to Artifact scalar types: finite whole numeric values. Add optional
title (string) to current Interface roots. Neither changes runtime validation.

The historical specs/dashboard.interface.yaml uses the earlier dashboard shape.
Recognize only its declared path, kind/id and exact SHA-256 dc3630ce203dbf725341564dbe4b8e7584792d7f4b5391979a3acb30d19dedd8.
Parse it and require the known identity, but do not claim current Interface
conformance or use it as a current Flow trigger source. Record this pinned
legacy snapshot and the exclusion in every report. Changed bytes fail until
the compatibility contract is deliberately revised; no general legacy bypass.
The current task-dashboard and workflow interfaces use normal strict validation.

Support acyclic YAML aliases with parser maxAliasCount 100. Reject cyclic or
excessive alias expansion, unsupported tags and duplicate keys. Existing access
Flows use simple shared arrays; alias identity must not mutate captured bytes.
Artifact field references may descend through array item fields (nodes.id).

Register context.editingSession, context.inputDecision, context.recoveryRecord
and context.loadedLibrary only for workflow-editor trigger mappings. Their
runtime types/ownership still require implementation tests. Other Interfaces
cannot inherit those context sources merely because their strings match.
