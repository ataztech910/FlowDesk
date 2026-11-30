# Angular Delivery Profile 1.0.0

Selected profile: flowdesk-angular-delivery-v1. This is a frontend configuration
and bounded local rehearsal, not Firebase emulation or a completed deployment.

Publishable output is dist/flowdesk/browser. firebase.json declares the exact
API root and subtree rewrites before the index fallback. Reject publishable
static API paths because Hosting static files take precedence over rewrites.
Only the declared public/ignore/rule/header subset is accepted by this project's
checker; unknown supported-provider features require a new project profile.
The selected global Cache-Control value is no-store, a conservative HTTP policy.
The worker's explicit versioned application cache is separately observed; API
responses and legacy task data remain excluded from worker storage.

release-profile.json binds the configuration/semantic paths and proposed target
flowdesk-api / europe-west1 / pinTag true. No project/site/account is selected.
Its six backend/cloud prerequisites are unverified and publicationStatus stays
not-published. Neither a JSON file nor passing local checks upgrades readiness.
The existing CLI backend, data persistence and process/restart assumptions are
unchanged; full-stack cloud compatibility remains unresolved.

The local rehearsal reads the actual two declarations, captures immutable bytes
of the selected built files and serves only that memory snapshot. A separately
provided plain loopback HTTP origin substitutes for the declared Cloud Run
target. Never contact the proposed cloud service or allow a remote upstream.
Preserve full API path/query, status and content type. Return JSON transport
failure when the local peer is unreachable. Only GET/HEAD serve static/fallback
content. Firebase reserved namespaces are unsupported and rejected explicitly.
This model does not implement Firebase CDN, TLS, IAM, deployments or pinTag.

Record framed SHA-256 target/build identities, actual conditions and zero model
calls. Target identity includes the declaration, firebase.json and this companion;
source capture must include both new root files. Capture exact static bytes
subject to the declared ignore list; reject symlinks or API-path collisions.
Expose no local filesystem outside the captured publishable set. Always close
owned browser/server resources in finally, including on failed observations.
A warmed-cache host-outage result is not an uncached first visit or physical
internet loss. A new origin does not inherit local drafts from another origin.

The required verifier follows all eleven earlier stages as angular-delivery.
Its unit checks also run in spec-tests. Dependencies and existing browser IDs
remain unchanged. No deployment or model invocation is authorized by this profile.
