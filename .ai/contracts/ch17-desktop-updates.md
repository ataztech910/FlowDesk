# Installed Desktop Update Coordination

Installed 2026-11-03. The root App instantiates DesktopDelivery so version events
are observed across Angular route changes. The installed Angular 21.2.24
VersionEvent type has VERSION_DETECTED, VERSION_READY, VERSION_INSTALLATION_FAILED
and NO_NEW_VERSION_DETECTED. SwUpdate.unrecoverable is separate. Do not add a
newer event from documentation without checking the installed type.

The common banner appears in verified and local editing. Check for updates maps
to check-desktop-update; its logical updateContext comes from the enabled platform
and current service state, not an HTTP DTO supplied by a user. Continue editing
is local presentation with no Flow trigger. Protect and reload maps explicitly
to apply-desktop-update; its logical request is the current readiness plus the
owning component's live editing/request/protection context and consent decisions.
No generic Flow runtime or service-worker transport for domain calls is implied.

A detected version is still downloading. Only VERSION_READY enables normal reload.
Installation/check failures show truthful feedback without replacing the page;
an unrecoverable condition offers a protected recovery reload without promising
that the current version remains usable. Unsupported service-worker sessions make
no update calls and preserve normal connected operation. Do not call activateUpdate
or automatically reload. Version hashes remain internal evidence, not user labels.

Explicit reload first guards in-flight, known pending and uncertain operations,
then obtains consent and a deliberate unapplied-input decision. Preserve all
fields on cancellation or failed preparation: do not reset forms before reload.
Protect the applied frame only. Local mode confirms its desktop-v1 copy by existing
write/readback rules. Verified mode protects through existing scoped v2 recovery
and reads back its actual frame and saved provenance; never opt into credential-free
local access to satisfy update safety. Unresolved recovery decisions block reload.
A clean server-saved frame needs no new local draft. Authentication is renewed
after full-page reload. Applied local frames are offered again deliberately.

Capture frame/session identity and access epoch immediately before protection;
recheck both and request state synchronously afterward. Service rechecks update
readiness/version after the owner callback. A changed frame, epoch or ready version
invalidates that decision. Full-page reload is the production action; an injection
token supplies a counting replacement only in unit tests. No asynchronous gap
between protection and that action is introduced. Storage callbacks/test hooks
are not normal UI concurrency; these guards are not multi-tab/OS atomicity.

Known submitted-pending ownership is held in a separate memory signal so opening
an unrelated run in the inspector cannot erase the reload block. Only a validated
terminal result for that original run clears it. Feedback includes the pending
run ID so it can be retrieved. Existing request identity, bounded retry, backend
capacity and runtime semantics remain unchanged; no pending owner is serialized
into a draft or promised across a manual/browser restart.

The browser stage uses two actual SW hash manifests on one controlled origin.
It copies the production output, changes only index release metadata/appData and
regenerates both manifests with installed ngsw-config. Compiled JS is identical:
this establishes the update lifecycle, not a second source release or deployment.
Local checks observe readiness/Continue, cancelled discard, controlled setItem
failure, and B reload/recovery with no API. A separate verified context observes
v2 recovery after fresh verification, with no desktop opt-in. No domain write/run
is triggered by update decisions. The controlled storage refusal is not real
quota exhaustion. Unit events cover error branches separately from real SW events.
