# Backend portability additions

The isolate-agent-execution action additionally accepts authentication_owner=host-selected-claude-auth. provider_chain=[claude] still restricts the vendor: AGENT_RUNTIME selects the local CLI or the Kitana api-key transport with an Anthropic key; it does not permit provider fallback. CLI authentication remains host-owned. API authentication is injected in memory and excluded from payloads, persisted records and diagnostics. The runtime defaults and metadata additions are defined in ch18-backend-portability.md.
