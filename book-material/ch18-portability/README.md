# Chapter 18 backend portability — local material

Latest correction: [container defaults revision](revisions/container-defaults-2026-12-06/README.md).
Use its corrected Dockerfile and new outputs for the chapter. The original
outputs/excerpts below retain the preceding acceptance and are preserved.

Implementation branch: `chapter-18-portability`, based on `chapter-18` commit
`8ac1030`. This directory contains engineering material, not manuscript prose.

- CHANGES.md: one-line file inventory.
- outputs/: original stdout/stderr streams and command/exit records. Final files
  use unqualified names; earlier attempts are retained in separate subdirectories.
- excerpts/: exact copies of the Store/AgentRuntime interfaces, JSON adapter,
  config module, shutdown handler and Dockerfile.
- REMAINING.md: deployed-environment work and live API verification still needed.

Normal backend configuration defaults to local CLI. AGENT_RUNTIME=api-key selects
Anthropic authentication. Required CI explicitly selects educational fixtures for
its deterministic scenarios and controls the API transport response in contract
tests; running those checks does not require or spend a real API key.

All recorded command streams are saved verbatim. verify-ci-final-lines.txt is a
byte-preserving suffix of the single final verify-ci stdout file. No terminal
images or composite command-output transcripts were generated for this task.
