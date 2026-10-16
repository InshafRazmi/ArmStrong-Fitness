# Account-authorized computers

Current production policy: migration 14 permits either approved Administrator or
Standard account to register a fresh desktop with its own email/password, without
an Administrator signing in first. It preserves the existing revoked/read-only
device restrictions, possession proofs, reset recovery and all account roles.
Initial native synchronization still precedes Standard saves. The migration was
verified with rolled-back fresh-device probes for both actual approved accounts.
No password or existing business/device/account row was changed. Historical
rollout details below describe the earlier policy.

The owner selected `armstrong@gmail.com`, gym **ArmStrong Fitness**, display name
**ArmStrong**. The confirmed, unbanned account has been linked to that gym in the
production private staff registry. No computer, device credential, fake writer
or local account session was created by that registration.

The owner migration runner supports versions 1–11. Migration 11 updates the
private enrollment function and adds owner-managed `production_reset_devices`
markers. Runtime has no SELECT/INSERT/UPDATE/DELETE access to these markers.
Public/anon/authenticated access and function EXECUTE remain revoked. The API
still verifies the bearer account online before invoking the restricted function.

The function derives one gym from an existing active Administrator subject. It
never creates a staff role, accepts a client gym/role/write permission or rotates
credentials. Verified active Administrator sign-in can reactivate its ordinary
computer using the correct existing possession proof. Reset-marked identities
remain revoked and return a scoped recovery directive instead. Populate markers
from the verified approved backup in the same transaction as migration 11; never
mark another gym or unrelated computer. Native version 0.1.11 saves a validated
durable backup before replacing the marked profile with a fresh identity. It
retains the old OS credential. Session renewal cannot reset local data. The
native app accepts both the deployed API's exact HTTP-200 forwarded SQL directive
and the updated API's HTTP-403 `production_profile_reset_required` envelope. See
[production recovery](../../Client/docs/PRODUCTION_RESET.md). Migration 5 removes the old single-writer
index. Every valid enrolled computer used by an active Administrator receives
editing access, including previously read-only computers on their next online
sign-in. Existing identity and credential hashes stay unchanged. The API also
derives Administrator editing access from the active private staff record; other
roles retain their device and operation restrictions. The gym transaction lock,
revision checks and immutable history still protect overlapping writes.
Public/anon/authenticated EXECUTE is revoked; only the restricted private API
login receives the extra function permission. It retains no direct staff/device
INSERT/UPDATE grant.

Real PostgreSQL regression in the test project covers multiple editing computers,
upgrading an existing read-only computer, exact retries, unchanged credentials,
wrong secrets, ordinary revoked-computer approval, reset-marker revocation,
unknown subjects, Reception, inactive/demoted
accounts and cross-gym/JWT-subject denials. Synthetic fixtures roll back. This
verifies SQL behavior. Real isolated Auth/Postgres API integration and native
backup, cancellation, expiry, vault-failure and rollback checks also pass. Actual
production Administrator sign-in on the affected computer remains an acceptance
step.

The current Render service already enables automatic enrollment. Preserve its
restricted runtime login, verified TLS CA and this environment variable when
deploying the published 0.1.11 API source:

```text
AUTOMATIC_DEVICE_ENROLLMENT=true
```

Updated API startup checks that its runtime login can execute the provisioned
function and that migration 11's private reset table exists.
The feature defaults to false until explicitly configured. `/v1/enrollment`
still verifies the bearer identity online before the function call. Native
desktop login now prepares its OS credential automatically and sends its own
device proof; ordinary users do not edit server env files per computer.

Production migrations 1–11 are applied. Migration 11 and all six markers from the
approved reset backup were committed atomically, with existing gym/business
table fingerprints unchanged. Reset-marked registrations remain inactive. The
owner and restricted runtime return the scoped directive using the approved
Administrator and existing OS-vault possession proof; production SQL regression
fixtures roll back. Marker privacy and function privileges pass verification.

Release 0.1.11 includes the updated API source archive. It has not been deployed
through this session's unconnected Render account. The existing API forwards the
SQL directive as HTTP 200, which the released native client supports; the update
can be deployed independently to use the explicit HTTP-403 envelope and startup
marker checks. Shared financial/stock download, offline/reconnect acceptance and
general conflict recovery remain separate acceptance work.
