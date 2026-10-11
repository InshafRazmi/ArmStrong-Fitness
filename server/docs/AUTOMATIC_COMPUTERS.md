# Account-authorized computers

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
verifies SQL behavior; desktop login and OS credential acceptance remain separate.

Deploy the updated server source to Render, preserving the restricted runtime
login and verified TLS CA. Add the following environment variable:

```text
AUTOMATIC_DEVICE_ENROLLMENT=true
```

Updated API startup checks that its runtime login can execute the provisioned
function and that migration 11's private reset table exists.
The feature defaults to false until explicitly configured. `/v1/enrollment`
still verifies the bearer identity online before the function call. Native
desktop login now prepares its OS credential automatically and sends its own
device proof; ordinary users do not edit server env files per computer.

Migration 5 is applied to production and works with the existing automatic
enrollment endpoint: fresh online sign-in grants Administrator editing access.
The additional role-based API request checks remain local until source is
published/deployed. Production verification preserves all existing records;
real enrollment probes run inside a rolled-back transaction and preserve device
credentials. Shared financial/stock download, offline/reconnect acceptance and
general conflict recovery remain separate release gates.
