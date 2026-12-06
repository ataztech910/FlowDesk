# Remaining Cloud Run work

| Required work | Prerequisite evidence it contributes |
| --- | --- |
| Implement a Firestore Store, then test cross-instance serialization, durable submission replay, atomic failure, ownership leases and orphan-only recovery. JsonStore currently serializes one instance and assumes a single owner. | durable-data-and-concurrency; restart-and-termination |
| Inject Anthropic credentials into the already implemented API-key AgentRuntime and perform an explicit live provider check. Then verify it from the eventual deployed backend, including outbound access and cancellation. | claude-runtime-and-authentication |
| Deploy the reviewed backend image to the selected Cloud Run service and verify ingress/listener configuration and health. | cloud-run-ingress |
| Verify Hosting-to-Cloud-Run API routing, preserved JSON/status outcomes, workspace authentication and rejected unauthorized writes end to end. | api-routing-and-access |
| Observe interruption/restart in the deployed environment using the distributed Store and lease-aware recovery; demonstrate no duplicate dispatch or late overwrite. | restart-and-termination |
| Select/configure the Firebase project and site, deploy only when requested, and compare the hosted Angular entry-document bytes with the reviewed build. | firebase-project-and-site |

An adapter implementation alone does not close an environment prerequisite.
All six entries in release-profile.json remain unverified. Local Docker health,
local signal tests and controlled API responses are separate observations.

The API-key adapter now exists. The host reads ANTHROPIC_API_KEY from its
environment and passes it to the owned runtime through private IPC; it is not
forwarded in the child environment or stored in domain records. The actual
API/ADK/Kitana path was tested with an intercepted controlled HTTP response.
No live Anthropic success is claimed, and no real key was used for these tests.

A distributed Store must provide shared transactions and recovery listings
that exclude work leased by another live owner. Repository admission already
refreshes durable bindings within the Store transaction; it does not rely on a
process-local binding cache. Future adapter-specific tests must exercise the
multi-owner/lease guarantees in addition to the reusable single-adapter suite.

The container supplies production dependencies and a non-root process. It does
not bundle a configured Claude CLI/login. Use AGENT_RUNTIME=api-key for an API
runtime, and supply workspace access configuration externally. The default CLI
path remains available for a trusted local installation with its configured CLI.
