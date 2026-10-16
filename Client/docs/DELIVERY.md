# Desktop delivery

Standard-user access is ready in the verified Arch Linux 0.1.16 package under
`Client/dist-linux/v0.1.16/`. Production migration 12 is applied, restricted-runtime
checks pass, `armstaff@gmail.com` is approved as Standard, and the live API reports
account policy version 1. Sign in/synchronize as Administrator before using the
Standard account on a workstation. Windows 0.1.16 packaging remains in progress;
the new release is still a draft. See [application accounts](ACCOUNTS.md).
The older published versions below retain Administrator-only desktop login.

Windows version 0.1.15 is published and verified. It adds NFC attendance
from Dashboard and every page, with saved-event confirmation above the current
screen. The shared header has no NFC connection indicator; status stays on NFC
Attendance and in reader settings. Card linking/testing takes priority over
attendance, held cards are delivered once and sign-out/read-only access stops
attendance. The sample demo controls are excluded from the installer. See the
[reader guide](NFC_READER.md).

The latest existing Arch Linux package remains version 0.1.14.
It includes shared Receive/payment/renewal, three member-row actions, configurable
checkbox columns, Quick look histories and receipts, dashboard income analytics,
scrollable expiry lists, compact NFC connection status, and seven PDF reports
with native Save As and member names in the total membership register. See the
[reception/report guide](RECEPTION_AND_REPORTS.md). Existing paper records,
balances, receipts and schema-12 synchronization are preserved. Windows 0.1.15
passes Windows CI and installer/updater-signature verification.

**Download access:** the GitHub repository is currently private. Download from
the [Windows release](https://github.com/InshafRazmi/ArmStrong-Fitness/releases/tag/v0.1.15)
while signed into a GitHub account with repository access. Anonymous downloads
and the configured in-app updater return HTTP 404. The owner is choosing between
public release hosting, making the existing repository public and private manual
installation; visibility has not been changed. A different updater URL requires
a rebuilt desktop release.

Valid Administrator sign-in automatically approves ordinary computers.
Profiles revoked by the approved production reset are recovered during online
sign-in: native code preserves a validated durable backup, enrolls a fresh
identity and replaces the old local profile atomically.

Server migrations 1–12 are applied to production. The deployed protocol-2 API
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

Install the latest verified Windows version and sign in online with the retained Administrator account.
For a reset-marked profile, the app retains the old database in a validated backup
and reports its path after recovery. Keep that backup. See
[production reset recovery](PRODUCTION_RESET.md). Configure the gym profile,
admission fee and membership plans before recording production activity. New
computers can install and sign in normally. Installing an update alone does not
reset local data; recovery requires verified interactive sign-in and the existing
computer's possession proof.

## Install the release

Download the Windows x64 setup executable from the release while signed into an
authorized GitHub account. It includes the WebView2 offline installer and public
connection settings. Node and Rust are not
needed on the destination computer. Settings → Application updates uses the
currently inaccessible private release endpoint. The release's updater signature
was verified with the existing app public key; no Authenticode publisher
certificate is configured.

Verified Windows files are retained locally under `Client/dist-windows/v0.1.15/`,
with `SHA256SUMS`, `latest.json`, the updater signature and `VERIFICATION.json`.
See [Windows installation and builds](WINDOWS_INSTALLER.md).

The Linux package is
`Client/dist-linux/v0.1.14/armstrong-fitness-0.1.14-1-x86_64.pkg.tar.zst`.
The 0.1.14 release includes `SHA256SUMS-LINUX`, `VERIFICATION-LINUX.json` and
`BUILD-INFO-LINUX.json`. Update Arch fully before installing:

```sh
sha256sum -c SHA256SUMS-LINUX
sudo pacman -Syu
sudo pacman -U ./armstrong-fitness-0.1.14-1-x86_64.pkg.tar.zst
armstrong-fitness
```

Linux sign-in needs an unlocked persistent Secret Service collection. See
[Arch installation](ARCH_LINUX.md). Both platforms need internet for initial
Administrator sign-in and new-computer enrollment. Active Administrators can
read and write from any valid enrolled computer.

## Source and deployment

The immutable tag `v0.1.15` selects Windows release source commit
`6f3cd9f6d86be93b624579d37e916fd47d585b28`. The Windows workflow succeeded and
the release was published as latest after installer/signature checks. All six
published asset sizes/digests match verified copies. Prior tags and packages remain unchanged,
including the 0.1.14 Linux package. Build verification files record the exact
source commit.

The deployed Render service uses root directory `server`, restricted runtime
database credentials and verified TLS. Its build/start commands are:

```text
Build: npm ci --include=dev --ignore-scripts --no-audit --no-fund && npm run build:verify
Start: npm start
AUTOMATIC_DEVICE_ENROLLMENT=true
```

Run owner migrations only in a controlled administrative session. The
checksummed runner verifies migrations 1–11; updated startup checks verify runtime
permissions, private reset markers, history guards and current-staff NIC
uniqueness. Keep owner credentials outside the runtime service.

`server/armstrong-render-source.zip` is the allowlisted API source snapshot,
including the paper-period invoice guard, migration 11 and vendored types, with
an adjacent SHA-256 file and a source verification report. It
excludes private environment files, credentials, certificates and databases.
The updated API source is published but deployment is not verified through
this session's unconnected Render account. Use Manual Deploy → Deploy latest
commit in the existing service after connecting access; a restart does not
replace its source. The new guard refuses older clients' full invoices linked
to imported paper periods; current upgraded clients also enforce this locally.
No new migration is needed for paper entry. The existing deployed API forwards the
SQL recovery directive in HTTP 200; version 0.1.12 supports that response and the
updated API's HTTP 403 envelope. Recovery therefore supports the existing API.
Use GitHub's release tag for the complete application source. See
[automatic computer setup](../../server/docs/AUTOMATIC_COMPUTERS.md),
[business synchronization](../../server/docs/BUSINESS_SYNC.md) and
[staff payments](STAFF.md).

## Verification and acceptance

Native business/authorization, packaged Auth, server protocol and interface
checks pass on the Windows runner. Local Rust/Clippy, frontend builds, real
isolated Auth/Postgres Administrator enrollment and Linux desktop process restart
also pass, including paper-entry history, later real collections, exact retries
and rejection of an older-client duplicate invoice with all fixture writes
rolled back. Production owner and restricted runtime SQL checks return the reset
directive for the approved Administrator and existing OS-vault possession proof.
Production Administrator password/API acceptance was not retested with an
approved account in this turn; sign-in on the affected computer remains an
acceptance step. The configured diagnostic account is outside the gym staff
registry and is correctly refused by the live API.

Installer archive/allowlist, x64/static runtime, embedded WebView2, updater
signatures, package payloads and SHA-256 checks pass. All ten published asset
sizes and GitHub SHA-256 digests match the checked files through authenticated
GitHub access. The release includes verification reports. Current anonymous
downloads and the configured updater return HTTP 404 because the repository is
private; historical public-download checks do not establish current access.

Successful Administrator paper-entry form interaction, physical Windows
installation, actual NFC reader/printer operation and complete
network outage/reconnect acceptance remain separate checks. General conflict
review and large/legacy bootstrap remain product work outside this update. See
[backup recovery](RESTORE_RECOVERY.md) and [current status](../STATUS.md).
