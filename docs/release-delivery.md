# Angular Delivery Declaration and Local Rehearsal

The selected project profile is flowdesk-angular-delivery-v1. firebase.json names
only the browser output, ordered API rewrites and the index fallback, plus a
conservative no-store HTTP header. release-profile.json records the proposed
flowdesk-api / europe-west1 target and six unverified prerequisites. No Firebase
project/site, cloud account or credentials are selected. Publication remains
not-published; a local result is no permission or proof of cloud readiness.

No Firebase
or gcloud command, account/credential inspection, hosted CI or deployment belongs
to this increment. Public reference documentation informs these local files only.

Run npm run hosting:rehearse after a production build. It listens on 127.0.0.1:4174
and substitutes a plain numeric-loopback API origin (default 127.0.0.1:4312).
FLOWDESK_REHEARSAL_PORT and FLOWDESK_API_ORIGIN configure those local values.
The command never resolves or invokes the proposed Cloud Run service. This is a
bounded project model of the declared subset, not the Firebase Hosting emulator:
CDN/TLS/IAM/pinTag/provider reserved namespaces and deployed behavior are untested.
Unsupported declaration features fail instead of being silently approximated.

The rehearsal captures immutable built-file bytes and target-input digests.
It rejects static API files, symlinks and outside-root input paths. Static files
precede the selected index fallback. API root/subtree requests preserve their
path/query/status/type through the local substitution. Non-GET/HEAD requests to
static routes fail. The existing server/serve-desktop behavior is unchanged.
New origins have separate local drafts; no browser-store migration is implied.

npm run verify:delivery uses only a test-owned API peer returning JSON 503. It
checks configuration, transport, real Angular feedback, worker cache exclusions
and fresh cached loading after stopping the test delivery host. No machine
internet-loss, cloud backend, provider or standalone-installation claim follows.
The native screenshot and receipt are written below ci-artifacts/angular-delivery.

All twelve CI stages are required. The new angular-delivery stage follows the
previous eleven. Unit tests run in spec-tests with one test-file worker. Root
firebase.json and release-profile.json participate in source identity; their
bytes and the semantic companion also define the target digest. The build digest
covers captured publishable paths/bytes, including generated worker metadata.
