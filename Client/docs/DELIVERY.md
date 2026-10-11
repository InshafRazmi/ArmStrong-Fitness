# Desktop delivery

Version [0.1.10](https://github.com/InshafRazmi/ArmStrong-Fitness/releases/tag/v0.1.10)
is published as the latest Windows updater release, with an Arch Linux x86_64
package. It adds permanent staff deletion with NIC/card reuse, staff dashboard
attendance, matching payment shortcuts, stable Online/Offline status and NFC
success animation/sound. Member deactivate/archive actions are removed.

Server migrations 1–10 are applied to production. The deployed protocol-2 API
reports `businessSchemaVersion: 12`; native SQLite uses schema 12. Upgrade all
computers sharing the gym before creating new staff records. Current staff still
cannot share a NIC or NFC card; permanent deletion releases those identifiers
while keeping historical payroll and attendance available for final payments.

## Start production after the approved reset

ArmStrong Fitness's cloud business records, including invoice/payment history,
were cleared on 2026-10-11 at the owner's request. The Administrator account and
gym registration remain. A protected pre-reset backup is retained privately;
the other gyms were left unchanged. The six old computer registrations were
revoked so their local test history cannot upload into the clean production gym.

Previously enrolled computers must follow the
[one-time fresh-profile instructions](PRODUCTION_RESET.md). Close the app and
rename its data directory to a unique backup folder, then open version 0.1.10 and
sign in online. Keep the old folder. Configure the gym profile, admission fee
and membership plans before recording production activity. New computers can
install and sign in normally. Application updates preserve local databases;
installing an update alone does not perform this reset.

## Install the release

Download the Windows x64 setup executable from the release. It includes the
WebView2 offline installer and public connection settings. Node and Rust are not
needed on the destination computer. The signed updater is available in
Settings → Application updates. Its signature is checked with the existing app
public key; no Authenticode publisher certificate is configured.

Windows files are also retained locally under `Client/dist-windows/v0.1.10/`,
with `SHA256SUMS`, `latest.json`, the updater signature and `VERIFICATION.json`.
See [Windows installation and builds](WINDOWS_INSTALLER.md).

The Linux package is
`Client/dist-linux/v0.1.10/armstrong-fitness-0.1.10-1-x86_64.pkg.tar.zst`.
The release includes `SHA256SUMS-LINUX`, `VERIFICATION-LINUX.json` and
`BUILD-INFO-LINUX.json`. Update Arch fully before installing:

```sh
sha256sum -c SHA256SUMS-LINUX
sudo pacman -Syu
sudo pacman -U ./armstrong-fitness-0.1.10-1-x86_64.pkg.tar.zst
armstrong-fitness
```

Linux sign-in needs an unlocked persistent Secret Service collection. See
[Arch installation](ARCH_LINUX.md). Both platforms need internet for initial
Administrator sign-in and new-computer enrollment. Active Administrators can
read and write from any valid enrolled computer.

## Source and deployment

The immutable release tag `v0.1.10` selects source commit
`9e8ab127808f489075714109e80d477862c3c050`. The Windows workflow builds a draft
release from that tag; publication follows installer/signature checks. Existing
release tags and packages remain unchanged.

The deployed Render service uses root directory `server`, restricted runtime
database credentials and verified TLS. Its build/start commands are:

```text
Build: npm ci --include=dev --ignore-scripts --no-audit --no-fund && npm run build:verify
Start: npm start
AUTOMATIC_DEVICE_ENROLLMENT=true
```

Run owner migrations only in a controlled administrative session. The
checksummed runner verifies migrations 1–10; startup checks verify runtime
permissions, history guards and current-staff NIC uniqueness. Keep owner
credentials outside the runtime service.

`server/armstrong-render-source.zip` is the allowlisted API source snapshot,
including migration 10 and vendored types, with an adjacent SHA-256 file. It
excludes private environment files, credentials, certificates and databases.
Use GitHub's release tag for the complete application source. See
[automatic computer setup](../../server/docs/AUTOMATIC_COMPUTERS.md),
[business synchronization](../../server/docs/BUSINESS_SYNC.md) and
[staff payments](STAFF.md).

## Verification and acceptance

Native business/authorization, packaged Auth, server protocol and interface
checks pass on the Windows runner. Local Rust/Clippy, frontend builds, real
isolated Auth/Postgres staff rejoin and Linux desktop process restart also pass.
Production Administrator password sign-in passes, and a rollback-only probe
confirms fresh computer enrollment without leaving fixture records.

Installer archive/allowlist, x64/static runtime, embedded WebView2, updater
signatures, package payloads and SHA-256 checks pass. The configured public
updater feed and full anonymous Windows/Linux downloads match the verified
artifacts. GitHub's public asset digests also match the checked files. The release
includes verification reports.

Physical Windows installation, actual NFC reader/printer operation and complete
network outage/reconnect acceptance remain separate checks. General conflict
review and large/legacy bootstrap remain product work outside this update. See
[backup recovery](RESTORE_RECOVERY.md) and [current status](../STATUS.md).
