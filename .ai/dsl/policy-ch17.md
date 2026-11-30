# Desktop Shell Policy Profile 1.0.0

Installed shell subset on 2026-11-03. Read the base and inherited Policy profiles.
Add cache-application-shell for operation desktop-application-delivery with
required profile desktop-shell-v1. It requires complete versioned application
resource caching, no domain data cache, and explicit API/task-data navigation
exclusions. This is a project action, not an Angular CLI command. Existing access
and execution policies remain unchanged. At the shell increment local-access/update actions remained prepared book inputs;
the installed local extension is declared below.

Local subset installed 2026-11-03: add allow-local-draft for operation
desktop-local-draft-entry with profile desktop-local-v1. It admits explicit
browser-profile local copies without server authority; require visible consent,
scoped/validated/size-bounded records and confirmed protection. See
.ai/contracts/ch17-local-drafts.md. Update-reload policy was still unimplemented at that local increment; the installed update extension is declared below.

Update subset installed 2026-11-03: add protect-update-reload for operation
desktop-update-reload with required profile desktop-update-v1. Read
.ai/contracts/ch17-desktop-updates.md. Reload needs readiness or explicit
unrecoverable recovery, user consent, confirmed applied-frame protection and
a final frame/epoch check, with pending/in-flight/uncertain work blocked.
