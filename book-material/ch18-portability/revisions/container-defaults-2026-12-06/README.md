# Corrected Chapter 18 container material

This revision supersedes the earlier Dockerfile excerpt and container smoke
observation. It retains all previous outputs in their original locations.

The image defaults are HOST=0.0.0.0 and AGENT_RUNTIME=api-key. Native non-container
startup still defaults to 127.0.0.1 and local-cli. The smoke command supplies
PORT=8080 and non-secret workspace access fixtures, but does not supply HOST,
AGENT_RUNTIME or any provider key. The observed image environment and run command
are saved in outputs/docker-defaults.stdout.txt and docker-smoke.commands.json.

Use these verbatim outputs for the chapter:

- outputs/curl-healthz.stdout.txt: HTTP 200 and JSON status ok.
- outputs/curl-protected.stdout.txt: HTTP 401 for a protected API without credentials.
- outputs/verify-ci-final-line.txt: final line copied byte-for-byte from the final CI stdout file.
- outputs/release-qualify.stdout.txt: release assessment with the same six unverified prerequisites.
- outputs/docker-build.* and docker-run.*: actual build/run streams and exit records.

excerpts/Dockerfile is the corrected listing. Store, backendConfig, AgentRuntime
and lifecycle excerpts are also included as exact current copies. API-key
selection does not establish a successful live provider call; no provider key
was used in the container liveness check. Hosting deployment is outside this container correction.
