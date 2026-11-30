# Desktop Shell Contract

Installed shell subset on 2026-11-03. Read specs/policies/cache-desktop-application-shell.yaml
and docs/desktop-pwa.md. Cache the complete Angular shell, production lazy chunks,
manifest, favicon and owned icons. Exclude protected API responses and tasks.json
from assets, data groups and navigation fallback. Preserve the verified workflow
route and editor initialization; no local draft or update/reload interface is
installed. Manifest start is /workspace-access, scope is / and display standalone.
A warmed service-worker cache may deliver the shell while API verification fails.
No automatic credential reuse, save, run or reload is permitted. Installation
does not provide a backend or model. Test production same-origin routing and
cache contents with scripts/verify-desktop-shell.mjs; do not infer standalone
window observation from manifest validity.
