# Desktop PWA Shell

The Angular shell and explicit local-draft entry/editing are implemented.
Coordinated update/reload controls are implemented for verified and local editing. The workflow
route still requires a verified API grant and successful library initialization.

Use Node 26.8.1 / npm 11.19.0 as declared by this workspace. Angular core,
service worker and the retained PWA schematic are locked to 21.2.24. The schematic
added a caret service-worker range; explicitly pinning it avoided a peer mismatch
with a later patch. No force or legacy-peer-deps override is used.

Build with `npm run build`. Start the separately configured local API using the
existing runtime instructions; installing the PWA does not start that API.
Run `npm run desktop:serve` to serve production files at
`http://127.0.0.1:4173`. The host forwards `/api` and `/api/**` to
`http://127.0.0.1:4312` by default. `FLOWDESK_DESKTOP_PORT` sets the frontend port;
`FLOWDESK_API_ORIGIN` accepts a plain local HTTP origin. Keep the frontend origin
stable to retain browser-profile storage and service-worker installation.
This deliberately local host is not a public deployment server or a TLS setup.

The manifest opens `/workspace-access` in standalone display, with application-owned
192/512 PNG icons. Only application assets and all required lazy chunks are
prefetched. Protected API responses and legacy task JSON are excluded from both
caching and navigation fallback; no data group is configured. The host preserves
JSON API failures and returns no-store headers; service-worker configuration is
checked separately. A first uncached disconnected visit is not supported.

`npm run verify:pwa:shell` expects an existing production build and uses bundled
Playwright Chromium. It serves production files through the real desktop host,
forwards controlled API rejection responses, inspects caches, stops the delivery
host and opens a fresh page in the same browser profile/cache. It also exercises
explicit browser offline emulation, API/task navigation exclusions and Chromium
installability. No actual Agent backend or model is started. Screenshots and a
sanitized summary are written under `ci-artifacts/desktop-shell/`. It does not
install an OS application or claim a standalone window was observed.

The required `npm run verify:ci` now includes this distinct shell stage after the
six unchanged educational browser scenarios. Tests requiring local hosts and
browsers need an execution environment that permits those operations. Installed
browser-window evidence, local editing and two-version update coordination remain
separate acceptance tasks for later chapter increments. Do not force a reload
from a service-worker notification while editor work is unprotected.

## Local Copies

After verifying operator access and opening a workflow, choose Make available
locally and read the browser-profile disclosure. This creates a separate desktop
copy. The access page links to /local-drafts without a grant. Only deliberate
copies appear there; legacy/protected recovery remains behind verification.

Local editing offers name/label and graph changes plus session undo/redo. Applied
frames are written and confirmed after each change. Unapplied form fields and
history are not restored. Persona references remain visible but unavailable for
reassignment. A failed local write keeps edits in memory and blocks app-offered
navigation; retry protection before leaving. Browser eviction or forced process
termination remains outside a durable recovery promise.

Reconnect requires a freshly supplied matching operator credential, current
library comparison and an explicit Continue in verified editor decision. Other
protected recovery blocks handoff; replacing same-workflow recovery requires
confirmation. The verified editor receives the actual local frame with saved
provenance and requires explicit saving before any run. No automatic save/run
occurs on connectivity changes. Current revision review is not atomic server
concurrency control.

`npm run verify:pwa:local` expects a production build. It uses a real isolated
educational API for setup/library/save and restarts a test-owned Chromium profile
to observe offline recovery. API-seeded setup is distinct from UI opt-in, edits,
reconnection and explicit saving. No run POST or model call is made. It retains
sanitized requests, captures and a summary in ci-artifacts/desktop-local. The
required verification command includes this eighth stage after the shell check.

## Application Updates

Check for updates asks Angular for an available version. Continue editing keeps
the current version and input. Protect and reload requires explicit consent,
resolution of unapplied fields and confirmed applied-frame protection. Cancellation
and failed protection retain the form input. Pending/uncertain submissions and
in-flight requests block the action; retrieve the original pending result first.

Verified edits use their scoped v2 recovery, without creating a credential-free
copy. After reload verify access again and restore deliberately. Local editing
uses its enabled desktop copy and returns to the local list after reload. Both
paths protect applied frames only. There is no in-place activation or automatic
reload. Unsupported/error states do not claim update readiness. An unrecoverable
version offers protected reload but cannot guarantee continued editing.

`npm run verify:pwa:update` expects a production build. It generates A/B shell
fixtures differing only in index metadata/appData with the installed Angular SW
CLI. Its real VERSION_READY and reload observations are distinct from unit event
fixtures; compiled JS is identical. It checks local copy recovery, blocked reload
on a controlled storage write refusal and protected recovery without desktop
opt-in. No run or automatic save occurs. The ninth required verification stage
writes sanitized receipts and native captures in ci-artifacts/desktop-update.
Actual installed desktop-window observation remains a separate acceptance task.
