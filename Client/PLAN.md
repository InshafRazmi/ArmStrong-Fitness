# Core release plan

## Dashboard profit/cash figures and admission fee controls — 2026-12-25

Implemented the admin dashboard's daily net profit and all-time recorded cash
balance from posted payments, sales, expenses, and reversals. Added an editable
per-registration admission fee, with the Gym Profile value as the prefilled
default. Native and website registration payloads accept the chosen LKR minor
unit amount and issue the corresponding invoice. Existing admission history is
preserved. Build/compilation status and the known cash-opening-balance and live
deployment limits are in `STATUS.md`.

## Wake the API before synchronization — 2026-10-20

Add a credential-free readiness request before first/resumed native business
sync. Cache recent successful API activity, honor retry deadlines before waking,
and retain staff/session/receipt checks after the network call. Use a bounded
request suitable for a sleeping API. Verify failure recovery without changing
live gym data, and deliver a local Linux update preserving the previous package.

Implemented: five readiness checks, two worker tests and a real native public
probe pass. The live probe passed on retry after an initial connection timeout;
it does not establish cold-start or authenticated staff acceptance. Completed:
279 native tests (four probes ignored by default), 26 adapter checks, 40 interface
checks, local 0.1.22 packaging and independent source/archive/payload/dependency/
Auth/frontend/checksum verification pass. Installation/live staff and forced
cold-start acceptance remain separate; see STATUS.md.

## Improve staff/owner synchronization recovery — 2026-10-20

Implement safe failure categories, visible retry times, immediate manual retry
that respects server rate limits, a shorter maximum client backoff, and bounded
business HTTPS timeouts that allow a slow API wakeup. Preserve original requests,
financial history, staff permissions and verified receipt/session checks. Build
a local Linux update from published 0.1.20 plus these scoped changes; preserve
unfinished website work and the previous package.

Implemented and verified: baseline build, 272 native tests (three existing probes
ignored), 26 adapter checks and 40 interface checks pass. The local Linux 0.1.21
package is built; archive/payload, dependencies, packaged Auth/frontend and
checksum verification pass. Live staff acceptance and confirmation of the actual
hosting plan remain separate; see STATUS.md.

## Rebuild latest Linux package — 2026-10-20

Completed: confirmed published v0.1.20 is latest, checked the isolated source
against its manifest and release, preserved the previous delivery, and rebuilt
the Arch Linux x86_64 package. Frontend/interface, packaged-auth and Standard-user
checks, archive/payload/permissions/dependencies and checksums pass. Current
package and installation notes are under `dist-linux/v0.1.20/`; see STATUS.md.
Actual staff password login on the affected computer remains an acceptance step.

## Linux 0.1.20 package — 2026-10-19

Build the existing Arch Linux x86_64 package from published v0.1.20 source,
including both NFC corrections and packaged public Auth. Keep unfinished website
work separate. Update the packaged Linux instructions, verify the source and
package payload, runtime libraries and checksums, and deliver locally. Record
Linux webview, installation and hardware acceptance separately.

Completed: the local v0.1.20 Arch package and delivery evidence are built and
verified. All 267 native tests (three existing probes ignored), 39 interface
groups, real Wayland forms and process restart pass. Record the host audio-sink
warning and remaining physical/install/login acceptance separately; see STATUS.md.

## Publish Windows 0.1.20 NFC update — 2026-10-18

The owner explicitly requests building and releasing the update, authorizing
the scoped release commit/tag/push and GitHub publication. Prepare isolated
source from published v0.1.18 containing both NFC corrections, schema 13 and the
matching API validator. Keep unfinished website work in this workspace. Verify
release-source tests, Windows CI, exact installer payload/hash, updater signature
and feed before publishing latest. Package the matching API source; activate it
only through confirmed Render access and verify `memberCardReuseVersion: 1`.
No PostgreSQL migration or production business-data change is required.

Completed: scoped source/tag pushed and signed Windows v0.1.20 published as
latest. Windows CI, installer/payload/source/updater verification and all ten
remote asset size/digest checks pass. Live API health reports the card-reuse
capability; hosting deployment occurred externally. See `STATUS.md` and
`dist-windows/v0.1.20/RELEASE-STATE.json` for exact source, build and checksum.

## Reuse NFC cards after member deletion — 2026-10-18

Keep deleted profiles and card/attendance history immutable, but reserve each
NFC number only for members who have not been permanently deleted. Replace the
SQLite profile-wide NFC constraint with deletion-aware checks through an explicit
schema upgrade, preserving all rows and frozen synchronization envelopes. Apply
the same rule in native saves, legacy member import and server business validation.
Verify clearing/saving, previous deletions, new deletions, duplicate protection,
restart, backup/restore and cross-device synchronization before delivery.

Completed locally: schema 13, native/import/conflict-review/server checks,
preservation regression tests, frontend build, native/server suites and rolled-back
real PostgreSQL acceptance pass. Existing v0.1.19 delivery is unchanged. Matching
API deployment and upgraded desktop installers remain release steps.

## Windows 0.1.19 NFC guard installer — 2026-10-18

Build and verify a local Windows x64 installer containing the approved two-minute
member/staff NFC guard and **NFC already tapped** notice. Prepare isolated source
from v0.1.18 with the native fix, tests, documentation and matching 0.1.19 package
versions. Preserve the earlier release and unrelated staged website work. Use the
pinned local MSVC cross-build tools, packaged Auth, static C runtime and embedded
WebView2 offline installer. Verify release-source tests, NSIS integrity, exact
app/WebView2 payload, version/architecture, NFC imports, public Auth and exclusion
of test/demo hooks; deliver the installer with checksums. Record Windows runtime
acceptance separately. This request is local installer delivery.

Completed: the 0.1.19 installer, source patch/manifest, checksums and verification
report are delivered locally. Build, release-source NFC/interface checks and
installer/payload acceptance pass. Windows execution and physical NFC acceptance
remain separate; see `STATUS.md` for the exact installer and checksum.

## Windows 0.1.18 release — 2026-10-16

The owner requests a new Windows build and publication. Prepare an isolated
release from v0.1.17, preserving the v0.1.16 native black/amber presentation and
the removed attendance notice. Include migration 14 and corrected fresh-device
account instructions/tests; exclude all unfinished website/browser/API work.
Keep v0.1.17 and older immutable releases intact. Verify source versions, native
authorization/business tests, frontend/interface checks, Windows CI, exact
installer payload, updater signature and manifest before publishing latest.
The earlier no-push instruction remains until scoped release-push approval is
obtained; prepare reviewable release source first. Do not push website work or
deploy the API/database as part of the installer release.

## Fresh-device sign-in and native appearance correction — 2026-10-16

The owner requires both approved Administrator and Standard accounts to sign in
on a fresh device with their own email/password, without an Administrator
signing in first. Add a forward-only enrollment migration preserving role
checks, revoked/read-only devices, possession proofs and reset recovery. Let
either approved account initialize the server-owned website writer. Verify
fresh enrollment, denials and transactional operations in rolled-back test SQL.
Production activation must be recorded separately. Restore v0.1.16 native
Dashboard/Members markup and colors; restrict the new responsive styling to
browser presentation. Keep all changes local; do not push Git.

## Live hosted website integration — 2026-10-16

Replace the hosted build's browser-demo entry with real Supabase sign-in and
authenticated API data. Use approved account policy and server-derived gym/role;
never expose private tables, database credentials or device secrets to browsers.
Implement online member registration/editing, payments/renewals and attendance
through validated server commands and the existing atomic business journal so
desktop synchronization receives website changes. Preserve money/date/history
rules, replay protection, account revocation and Standard-user filtering. Keep
native reader setup/backups in the desktop app. Use an explicit web-origin
allowlist; test PostgreSQL changes with disposable rolled-back fixtures before
production activation. Keep all work local and do not push Git. Prepare reviewed
migration/API/site deployment instructions and report activation separately.

## Website-only hosting build — 2026-10-16

The owner clarified that delivery is the website build for manual hosting and
requested no Git push. Provide `npm run build:web`, separate `dist-web/` output
with relative asset URLs and the report-font license, a static-files ZIP and
hosting instructions. Preserve the existing explicitly labeled browser demo;
live browser authentication/shared gym data are a separate integration scope.
The actual built website passes responsive/control checks; the archive passes
integrity/static-file checks. All changes remain local.

## Dashboard and Members presentation — 2026-10-16

Refresh only Dashboard and Members with a premium charcoal/amber presentation,
responsive cards and chart grids, a unified member directory and member cards on
phones. Adapt their shared navigation/header for narrow screens while retaining
the existing shell on all other routes. Preserve native actions, account gates,
membership/finance calculations and stored records; add no dependencies or
backend changes. Verify phone/tablet/desktop widths, navigation keyboard focus,
member controls, both roles and the native webview/process-restart workflows.
Rebuild the normal authenticated executable after native smoke acceptance.
This source update does not publish a website or replace existing installers.

## Windows 0.1.17: remove the attendance page notice — 2026-10-16

Remove the requested informational sentence below the NFC reader status on
NFC Attendance. Keep the existing app-wide card attendance and account controls.
Build/verify a new signed Windows x64 installer as 0.1.17, preserve immutable
prior tags and the verified Linux 0.1.16 package, and supersede the older pending
Windows build. Run the frontend/interface/packaged checks and Windows workflow,
then verify the installer and updater files before publication.

## Standard-user rollout — 2026-10-16

`armstaff@gmail.com` is approved as Standard and the live API now advertises
`accountPolicyVersion: 1`. The owner additionally requested the Linux version.
Build/verify Arch x86_64 0.1.16 alongside Windows 0.1.16, preserve prior releases
and the immutable application tag, then complete destination login acceptance.

Production migration 12 and restricted-runtime readiness are verified; business
record/operation/journal/device counts are unchanged. Fresh native, server,
interface, rolled-back PostgreSQL and real Linux restart acceptance pass.
Prepare Windows 0.1.16 with the Standard-user contract added to Windows CI.
Finish account approval after the owner identifies the email, deploy the updated
API after Render is connected, and verify the new Windows installer. The public
API health must include `accountPolicyVersion: 1` before Standard login acceptance.

## Restricted application accounts — 2026-10-16

Keep armstrong@gmail.com as the sole approved Administrator. Other approved
application accounts use the existing Reception protocol role, displayed as
Standard user; employee profiles remain independent. Allow member registration/
profile work, NFC/manual attendance, receiving payments/receipts, saved-credit
allocation and membership renewal. Hide financial dashboard cards/charts and
block financial reports, expenses, inventory, payroll, backups, destructive
history changes and account/role administration. Enforce permissions in native
IPC and server transactions, preserve exact financial rules and sync identity,
and retain restrictions across logout, renewal and offline unlock.

Add controlled registration for approved non-admin Auth identities, without
granting access to arbitrary sign-ups or trusting user-editable metadata.
Verify both roles with native, API and rendered interface tests. Preserve
existing data and published tags/installers. Production enrollment/deployment
and any new installer must be reported separately from source verification.

Completed in source: native command authorization and filtered snapshots,
role-bound online/offline access, restricted screens, server transaction checks,
private owner policy and controlled Standard-account approval. Frontend, native,
API, real webview/restart and rolled-back PostgreSQL integration checks pass.
Activation remains pending the account email, production deployment access,
coordinated migration/API update and a new Windows installer. Published v0.1.15
and production data are unchanged. See STATUS.md and docs/ACCOUNTS.md.

## Authorized Windows 0.1.15 release — 2026-10-16

Build and publish the completed app-wide NFC attendance and requested header
cleanup as a new signed Windows x64 release. Preserve existing data, schema 12,
prior immutable tags/artifacts and the updater signing key. Run final interface,
native webview/restart and packaged checks; commit/tag reviewed source and use
the Windows runner for native/Auth/contract checks and the signed installer.
Release builds use the signing step as their installer build; unsigned acceptance
builds retain the existing standalone build step. Verify the final installer,
embedded version/payload, updater manifest/signature and checksums before
publication. Keep repository visibility unchanged and document private-download/
updater access. No backend deployment or production data changes; no new Linux
package is requested for this milestone.

Completed: local frontend/interface/NFC/PDF, Windows-settings, native webview/
restart and normal packaged-auth builds pass. Immutable tag `v0.1.15` selects
`6f3cd9f6d86be93b624579d37e916fd47d585b28`; Windows CI and installer/updater
signature, payload and checksum checks pass. Published as latest with all six
asset sizes/digests verified. Private download/updater limitations are documented;
all ten 0.1.14 assets and production data are preserved. See STATUS.md.

## Interactive NFC demonstration across pages — 2026-10-16

Open the isolated native sample preview on Dashboard with clearly labelled
member/staff demo tap buttons and a cancellable tour across all ten pages.
Simulate only reader snapshots; use the real app-wide listener and native SQLite
attendance commands. Verify a saved dashboard confirmation before marking the
preview ready. Keep demo controls in the ui-smoke preview script, preserve the
removed shared-header indicator, and leave production data/packages untouched.

Implemented and opened on Linux. Browser/packaged frontend and preview syntax
checks pass. Native startup verifies the dashboard confirmation and exactly one
sample SQLite attendance/outbox write through simulated reader input. The owner
can now try member/staff taps or run the ten-page tour. See STATUS.md.

## Remove shared-header NFC status — 2026-10-16

Remove the NFC connection indicator from the shared header and its unused
styles. Keep connection information on NFC Attendance and in reader settings;
retain attendance taps and saved-event confirmations across all pages.
Update existing native checks to observe polling/account state directly.

Completed in source. Browser/packaged frontend builds and existing interface
checks pass; the adjusted native script passes syntax checking. Global scan
handling remains in the app-wide provider.

## NFC attendance throughout the signed-in app — 2026-10-16

Allow ACR122U/PC/SC taps on Dashboard and every other page using one shared
reader subscription and the existing authorized attendance command. Retain
member/staff detection, check-in/out, native presentation IDs, duplicate guards,
saved-event confirmation and audio. Give explicit member/staff card capture and
reader testing priority over attendance; a captured/tested presentation must
never become attendance after leaving the form. Stop attendance on logout or
loss of write access. Verify route changes, busy saves, capture handoff, errors,
duplicate suppression and restart with isolated records. Preserve manual and
keyboard card entry, production data and the published 0.1.14 artifacts.

Implemented in source. Browser/packaged frontend, full interface/NFC/PDF and
shared-reader regressions pass. Real Linux webview/restart acceptance passes;
simulated hardware snapshots drive real SQLite attendance writes on all ten
pages, with capture/test priority, focus preservation, busy navigation, unknown
card refusal and access cleanup verified. The final normal packaged-auth build
passes and excludes test hooks. The new Windows installer is published as 0.1.15;
physical Windows/reader acceptance remains. Production data and prior packages
are preserved.

## Authorized Windows and Linux release 0.1.14 — 2026-10-16

Package the completed reception/dashboard/NFC/PDF/member-table changes as 0.1.14.
Run final native, packaged-auth, UI and native/server contract checks. Commit the
reviewed source and immutable version tag, build the signed Windows installer on
the existing Windows runner and the Arch Linux x64 package locally. Verify source
versions, installer/update signatures, payloads and SHA-256 files before making
the release public/latest. Preserve existing production records and release tags;
no backend deployment or production database changes are included.

Published as latest after Windows CI and local installer/signature/Linux checks.
All ten published asset sizes and GitHub SHA-256 digests match the checked files;
the immutable tag is preserved. Distribution remains pending an owner decision:
the repository is private, so anonymous downloads and the configured in-app
updater return HTTP 404. Keep visibility unchanged until the owner chooses the
distribution setup. A new updater URL needs a rebuilt release. See STATUS.md.

## Compact member table and unified Receive — 2026-10-16

Keep three row actions: Receive, Quick look and More. Put renewal inside Receive
with payment/renewal modes and retain partial collections, dues selection,
existing credit allocation, unpaid renewal and saved receipts. Move Edit,
Membership dates/history and permanent deletion into More, retaining native
permissions and confirmation. Add a checkbox Columns dialog with Apply, Cancel,
Reset and mandatory Member/Actions fields; save display choices per computer.
Quick look opens a side panel with profile, membership history, invoices,
payments/receipts and attendance, using the selected member's latest snapshot.

Implemented. Native column preferences persist separately from business records
and synchronization, without a schema-12 migration. Checkbox cancellation,
navigation and separate-process restart, three row actions, all detail tabs,
nested receipt viewing and unchanged business records pass real native UI
checks. Browser/UI/PDF checks, native preference tests and strict Clippy pass.
See STATUS.md for final packaged/preview checks and platform limitations.

## Interactive native feature preview — 2026-10-16

Provide the owner with the actual desktop UI using isolated sample records and
all reception/dashboard/report changes. Keep production data and packaged login
unchanged. Add a repeatable `ui:preview` launcher with a marked temporary SQLite
profile and test-only seeding through real native commands. Verify bundled PDF
assets and a real Save As export before opening the interactive window.

Implemented the launcher, 24-member sample profile and same-origin PDF asset
policy. Native Save As produced the named four-page membership register. Full
native and UI/PDF checks pass. Final native restart checks and normal packaged
build are recorded in STATUS.md; physical Windows acceptance remains separate.

## Additional total membership details PDF — 2026-10-16

Add a seventh branded report with every current/archived member, original joining
date, contacts, selected membership dates/status/fee, current account dues and
credit, summary counts and current-member plan breakdown. Treat it as a current
snapshot independent of report date filters; retain the existing Membership
report and all financial/registration/sync behavior. Reuse native Save As.
Verify complete pagination, exact balances, current/scheduled period precedence,
archived/unassigned records and preservation of the other reports.

Completed: seventh report, current snapshot semantics, plan breakdown and native
Save As reuse. Frontend/native report tests, PDF exact totals/65-member pagination
and strict Clippy pass; the sample PDF was visually reviewed. No production data
or release changes. See current STATUS.md.

## Authorized reception and reporting improvements — 2026-10-16

Implement shared Renew/Receive member shortcuts and a transactional renewal/payment
checkout with optional partial payment and unpaid renewal. Replace dashboard storage
card with real 7/30-day income analytics; scroll every expiring/expired member and
provide Renew shortcuts. Add Members/Payments filters and ascending/descending sorting
for names, actual creation dates and relevant amounts. Show live compact NFC reader
connection status. Export all six reports as branded A4 PDFs through a native Save As
dialog on every export. Preserve existing financial/date calculations, imports,
permissions, audit, backup and sync contracts; no production data or release changes.
Verify checkout rollback/retries and sync, filtered report totals, PDF pagination and
export cancellation plus frontend/native regression checks.

Completed in source: all reception/dashboard/filter/NFC changes and six PDF exports.
Browser/packaged builds, native regressions and protocol contracts, PDF content,
strict Clippy, Linux webview and separate process-restart checks pass. Native
Save As saving is verified on Linux; manual Cancel and physical Windows/printer acceptance remain;
Windows cross-compilation is blocked by the missing MSVC `lib.exe` build tool.
No release or production-data change was made. See current STATUS.md.

## ACR122U reader detection on Windows and Linux — 2026-10-12

The connected reader is ACS ACR122U (USB 072f:2200). The released app only
accepts keyboard/HID input, so this PC/SC reader cannot supply card IDs. Add
native reader enumeration, read-only UID scanning and connection/service errors
using Windows WinSCard and Linux pcsc-lite. Show actual detection in Settings;
use physical scans for attendance and member/staff card capture. Keep native
authorization, unique-card checks and idempotent attendance saves. A held card
must produce one presentation until removal/re-tap. Preserve keyboard input.

Prioritize Windows compatibility, verify both native ABIs/builds and test with
the connected Linux reader when CCID and pcscd are available. Driver/service
setup and a Windows hardware check are distinct from compilation. Do not claim
a published installer or physical Windows acceptance from Linux checks.

## Local animation and sound preview — 2026-10-11

The owner wants to check NFC confirmation animation and sound in a test version
without signing into the deployed gym. Add an explicit localhost preview using
the production confirmation component, styles and chime. Provide member/staff
check-in/check-out buttons without gym data access or attendance writes. Verify
first-click audio unlock and that packaged builds exclude the test page. This
does not change deployed release 0.1.12 or replace physical Windows acceptance.

Completed: `npm run feedback:preview` opens a separate localhost test entry with
all four buttons and shared animation/audio. First-click audio and frontend
checks pass; the running preview and shared styles respond successfully. The
owner can now check motion and speaker output directly without signing in.

## Existing members from paper records — 2026-10-11

The owner has around 20 existing members, including paid admission/membership
fees and unpaid dues. Add an Administrator-only Existing member form with the
original joining and membership dates, actual agreed fees and amounts already
paid. Preserve paper-book references and paid amounts in immutable audit history;
create opening invoices for unpaid amounts only. These prior payments must not
create cash receipts, income or trainer earnings. Later real collections use
normal receipts and reduce the opening dues. Keep current registration unchanged.

Use the existing schema-12 member/period/invoice/audit sync contract. Save the
entire entry, opening invoices, audit and idempotency receipt atomically. Validate
dates, money, reviewed plan version, duplicate records and native Administrator
access. Verify fully paid/partial/unpaid records, later collection, rollback,
restart, backup/restore and server compatibility before delivery. Paper records
are not supplied; no actual member data is entered by this work.

Completed: the Administrator form, original-date registration, remaining-dues
invoices, immutable paid history, duplicate-billing guards and schema-12 sync.
Paid/partial/unpaid, rollback, expiry/role, replay, restart, backup/restore,
two-computer native sync and real isolated Auth/Postgres checks pass. Signed
Windows and Arch 0.1.12 packages are public/latest. Windows CI passes all native,
packaged Auth, API-contract and interface checks. Installer signatures, package
payloads, the public updater and full anonymous downloads are verified.

The updated API validation guard is published and passes the isolated live test,
including rollback of an older client's duplicate invoice. Render deployment
remains pending the unconnected account; the existing schema-12 API accepts
valid entries, and upgraded clients enforce their native invoice guard.
Successful Administrator form interaction and physical Windows/hardware
acceptance remain separate. No real paper records were supplied or entered.
See [entry guide](docs/EXISTING_MEMBERS.md) and current STATUS.md.

## Administrator sign-in on any computer — 2026-10-11

The owner confirms that valid Administrator credentials must approve the current
computer automatically. Fresh computer enrollment already works, but the six
pre-reset identities were revoked and still fail sign-in. Add a private marker
for those reset profiles, return a specific recovery directive after verified
Administrator/device proof, and let native login register a fresh identity and
replace the old test profile only after a validated durable backup. Routine
Administrator sign-in can reactivate its computer without a separate approval.
Keep inactive/demoted accounts, other gyms and wrong possession proofs refused.
Verify real Postgres/Auth, cancellation, expiry, backup and rollback behavior;
publish the fix as 0.1.11 for Windows and Arch without changing older artifacts.

Completed: migration 11 and all six private reset markers are applied atomically
with existing gym/business rows preserved. Real isolated Auth/Postgres,
rollback-only production SQL, native backup/expiry/rollback, UI/restart and
Windows CI checks pass. The Windows installer and Arch package are public as
0.1.11; the configured updater and full anonymous downloads match verified sizes
and checksums, and the Windows updater signature passes. Earlier artifacts and the protected production backup are
preserved. Production Administrator sign-in on the affected computer and physical
Windows/hardware interaction remain acceptance steps. Updated API source is
published; the released client supports the existing deployed API while Render
connection is pending.

## Authorized version 0.1.10 release — 2026-10-11

The user requests completing and publishing the latest version. Commit and push
the staff/NFC/dashboard changes, build and verify signed Windows and Arch Linux
0.1.10 packages, deploy the schema-12 API and verify the public updater/download.
Server migration 10 and the user-authorized ArmStrong Fitness data reset are
already applied. Preserve the protected cloud backup, unrelated gyms, earlier
releases and local records. Previously revoked desktops require the documented
fresh profile with their old data directory retained as a backup; do not silently
erase installed databases. The existing AttendancePage formatting is retained
in the feature file and included in the authorized source release.

Completed: source is committed/tagged, signed Windows and Arch packages are
verified and 0.1.10 is public/latest. The deployed API reports schema 12;
production Administrator sign-in and rollback-only fresh-device enrollment
pass. The configured updater returns the verified release manifest. The isolated
staff-rejoin test passes after applying schema DDL before the rollback-only
fixture transaction. Existing release tags and the protected reset backup are
preserved. Physical Windows installation and NFC/printer interaction remain
separate acceptance checks.

## First-sign-in retained profile repair — 2026-10-09

The current screenshot includes the initial verified sign-in user reference,
which 0.1.6 incorrectly excluded. Extend the narrow recovery to preserve that
unchanged inactive identity reference and its audit. Verify the native, server
and real isolated backend contracts for both seed shapes and keep edited
identities/business records refused. Deliver signed 0.1.7 with the existing key;
preserve both published versions and the user's unrelated attendance formatting.
Actual Windows confirmation and recovery follow installation of this update.

## Retained default-profile repair — 2026-10-09

Continue the Windows repair after the supplied three-record review identified an
unchanged installation profile and two audits. Verify native eligibility, keep a
validated backup and the immutable original transaction, upload the audits with
stable retry identity, then apply complete verified shared history atomically.
Never apply this path to edited profiles or business records. Deliver the repair
through a new signed updater version 0.1.6; keep the published 0.1.5 tag/artifacts
unchanged. Actual installed Windows recovery remains an acceptance step.

Completed: signed v0.1.6 is public/latest. The configured updater feed and a full
anonymous installer download match the verified cross-build and embedded signing
key; v0.1.5 remains unchanged. Native, packaged desktop, live isolated backend
and Windows verification steps pass. A separate Windows acceptance-only installer
build is pending; installation and recovery on the affected computer remain open.

## Authorized release — 2026-10-09

Publish the tested synchronization fixes as signed Windows version 0.1.5 through
the application updater. The user explicitly authorized commit/push, the release
tag and publication for this milestone. Preserve saved Windows data and frozen
requests. Confirm the public updater JSON, version, installer URL and signature
after publication; actual Windows conflict reconciliation remains separate.

Completed: v0.1.5 is public and latest; the exact configured updater endpoint
returns HTTP 200, and an anonymous installer download matches its recorded
SHA-256 and verifies with the existing application signing public key. Windows
native, HTTPS, server contracts, bundled login and interface checks pass. The
published package is the verified cross-build of the unchanged version tag.
Real Windows upgrade and existing conflict reconciliation remain open.

## Active release gates — 2026-10-08

Permanent deletion for active/inactive staff, retained financial/attendance
history, larger NFC card/controls, dashboard counts and the updated Arch package
are checked. Production migrations 6–8 are applied with all existing data
fingerprints retained; actual restricted-runtime readiness/TLS checks pass.
Render still runs the older API. Deploy the current source before retrying the existing batch;
preserve its operation ID and queued transactions. See current STATUS.md.

Staff/personal training is implemented locally with schema 10 and tested against
the isolated authenticated backend. Production has server migrations 1–8.
Deploy the matching API, then upgrade all sharing desktops
before staff NFC/profile/removal synchronization acceptance. The user handles commit/push. Confirm
the salary-plus-collected-fee workflow with actual gym operation; monthly billing
uses explicit training invoices. See [staff workflow](docs/STAFF.md).

Windows installation remains mandatory; Arch is optional. Preserve the
black/amber UI, transactional SQLite, stored identities/history and existing
queues. The user now requires active Administrator accounts to read and write
from any valid enrolled computer. Retain online identity verification, device
possession/revocation, gym isolation, transaction locks, stale-write refusal and
immutable history; complete real multi-computer offline/reconnect and conflict
recovery acceptance before calling this a final release.

Implemented and checked: packaged public settings, account/computer onboarding,
seven-day OS-vault offline access, native renewal/logout fencing, bounded
all-module HTTPS retries and atomic shared-data download. Real native envelopes
pass the server contract; isolated Supabase Auth/PostgreSQL and Linux local
webview/restart acceptance pass. Production migrations 1–5 and the approved
Administrator/gym are provisioned; restricted-runtime TLS/catalog checks pass.
Migration 5 grants editing access on online Administrator enrollment, including
older read-only devices; credentials and existing data remain preserved. Real
Auth/PostgreSQL tests cover writes from two devices, exact retries and stale
conflicts. Full offline/reconnect acceptance remains a gate.

1. Publish this reviewed all-module source. Earlier changes are on GitHub main
   `ef1faa0a729db3c74aa21c8c4dd5d6a498bbc9df`; current changes remain local.
   The user will commit and push the finished changes from this workspace.
   The verified source patch is available for transfer to another checkout.
   Tracked env is removed;
   historically exposed database/Auth/Administrator credentials still need rotation.
2. Production migrations 6–8 are applied; preserve their exact checksums and
   keep owner credentials outside the runtime service.
   Deploy current Render source with `AUTOMATIC_DEVICE_ENROLLMENT=true`,
   restricted runtime login and the existing verified CA. Verify deployed
   revision, real native login/enrollment/download, dropped-response/restart
   retries, offline/reconnect, logout, renewal and revocation. Public health is
   reachable but does not certify these workflows.
3. Accept the new same-computer online restore path on a real desktop; finish
   general stale master/financial conflict resolution (safe exact business retry is implemented) and bounded large/legacy bootstrap. Unreconciled
   backups and conflicting financial/master transactions remain blocked,
   retaining queues/history. Existing legacy cloud members must
   be reconciled explicitly; the approved production gym currently has none.
4. The local Windows x64 NSIS installer is rebuilt in `Client/dist-windows/`
   on 2026-10-08 from current schema-10 source with staff deletion, the larger NFC
   layout, attendance counts and the signed updater. Its updater signature,
   archive integrity and native/WebView2 payload checks pass. It retains the
   HTTPS child's Windows system environment correction and specific connection
   failures. Actual Windows installation/runtime acceptance remains open. Shared data requires
   migrations 6–8 (applied) and the updated API. Confirm sign-in on the reporting Windows PC;
   Linux login and browser API health do not establish Windows app Auth connectivity.
   Run the Windows Actions workflow and obtain a Windows-runner installer. Verify
   fresh install, Credential Manager, offline saves/restart, live reconnect,
   upgrades preserving data, NFC HID and physical receipt printing.
5. Rebuild final installers only after these gates pass. Current packages are
   acceptance builds; system-dialog printing and manual updates are implemented.

See [delivery](docs/DELIVERY.md), [current status](STATUS.md) and
[protocol limits](../server/docs/BUSINESS_SYNC.md). Historical sections below do
not override the active gates.

## Windows installation required; Linux optional, 2026-10-05

User chose an installed desktop app, with Windows mandatory and Linux optional,
and supplied `InshafRazmi/ArmStrong-Fitness`. Current public settings are bundled
into the Windows build so login requires no per-computer configuration file.
The NSIS builder includes WebView2 for installation without destination internet;
Windows Actions/build and acceptance artifacts are being prepared/verified.

GitHub's connector rejected file creation with 403 despite the account's push
permission. Deliver the tested source patch preserving the latest main/backend
changes; apply/push it from a writable checkout or restore connector write scope
before the actual Windows Actions run and artifact download. No PR was opened.

Next: finish account-authorized device onboarding, new-computer data download,
secure offline unlock/restart/renewal and genuine reconnect sync for all required
modules. Preserve stored records/queues and verify multi-computer conflicts,
financial/inventory consistency, Windows hardware/printing and upgrades.
The API's current approved-device/one-writer gates remain until their replacement
is implemented and tested. Packaging is not full offline/sync release acceptance.

The public repository currently tracks a populated server env file. Remove that
tracked file in the proposed change, preserve the local private copy and rotate
exposed database/Administrator/privileged Auth credentials through the account.
Keep server credentials out of build inputs/artifacts and the desktop client.

## Revised target: login from any desktop and continue during network outages

The latest user clarification requires account-based access from supported
desktops with durable offline work and actual synchronization on reconnect.
Manual per-computer server file edits and the existing one-writer pilot are not
the requested final experience. Browser website versus installed app versus both
is awaiting the user's response; preserve offline access in every selected mode.

Before extending the current onboarding path, select delivery mode, implement
real Administrator/gym access with automatic or in-app computer setup, finish
durable shared-data synchronization and define offline unlock/restart behavior.
First use of a new computer requires internet to authenticate/download data.
Cover cross-computer data visibility, persisted offline queues, dropped-response
retries, conflicts, logout/expiry, reconnect and financial/inventory invariants.
The browser demo is not a production frontend and the current cloud API is
member-only; retain these gaps in the release scope. Do not silently clear local
data, pending operations or the existing authorization guards to simplify login.

## Hosted API responds — desktop registration and sign-in next, 2026-10-05

The user supplied the exact expected live `/health` service/protocol response
from `https://armstrong-fitness.onrender.com`. Record this as user-reported
process health; independent HTTP status/revision checks remain unavailable in
this DNS-restricted environment. The public origin is saved in the private local
runtime configuration with existing credentials and registration settings intact.

Prepare the actual desktop's OS-stored credential, add its existing SQLite path
and verified hash locally, review/apply Administrator/device registration, then
provision the three public desktop fields and verify native sign-in/enrollment.
Keep member scheduling disabled until genuine synthetic sync acceptance passes.
Remaining modules, restore reconciliation, offline restart policy and Windows/
hardware/printing/installer acceptance are still required for the full release.

## Render role-refusal cause confirmed — owner URL still active

The supplied Render setting uses `postgres.<project-ref>`. The existing runtime
role is already provisioned; replace the complete deployed DATABASE_URL with the
prepared `armstrong_api` connection. Its CA path now matches the supplied
`/etc/secrets/hi3.crt`, and production validation passes. Confirm that certificate
secret, save/deploy, restore `npm start` after diagnosis and verify actual
Node/pg password/TLS/HTTPS/health before native enrollment and release work.
No remote SQL/credential rotation or business-data changes were needed.

## Restricted runtime login ready — Render settings pending, 2026-10-05

The reported production role error is handled by provisioning the previously
absent `armstrong_api` with the private API's exact table/column grants. Real SQL
checks pass for required reads/locks/zero-row writes and 16 denied operations.
LOGIN is enabled with a fresh private password; existing owner settings and
business rows remain intact. Production validation accepts the prepared
`server/.env.render`; the CA upload copy is `server/certs/prod-ca-2021.crt`.
Role attributes, lack of other-role memberships/table ownership/schema creation,
six RLS flags and no anon/authenticated access are confirmed from the real catalog.

Update Render's DATABASE_URL from the prepared private file, mount the CA under
the deployed filename, save/deploy and verify actual Node/pg password/TLS/API
health. The local new-login probe remains blocked at DNS; SQL SET ROLE checks
cannot establish a password/TLS login. Preserve the runtime guard, finish
native enrollment and remaining release gates, and review the recorded existing
security advisor findings. The guide and source-only upload bundle are current.

## Render startup failure — current diagnostic fix verified, 2026-10-05

Supplied cloud logs confirm a successful build and 66 passing tests followed by
a failed API startup. Missing required env/origin and invalid port/TLS settings
now report fixed configuration messages without private values; unrelated
errors remain redacted. Current local strict typing/provenance and 68 tests pass
with one sandbox subprocess skip, and the frontend build passes. The source-only
Render zip is refreshed; cloud source/settings and the exact failure remain
unconfirmed. Logs suggest older source lacking the Render-origin fallback,
so explicit actual `PUBLIC_API_ORIGIN` is a compatible setup step if needed.

Inspect variable names and repository/branch/commit, complete restricted login
and CA mounting, deploy current source and verify actual HTTPS/database startup.
Do not treat local diagnostic correction or cloud build success as a live API
pass. Continue native enrollment and remaining release work after these gates.

## Render setup selected — Free testing preparation complete

The user switched to Render after asking about free hosting and is completing
the dashboard's build form. Target Free in Singapore; retain Supabase/PostgreSQL
Auth and the desktop app. The selected Blueprint/guide, provider-neutral
`build:verify`, native env example and current source-upload zip are prepared.
Render startup now validates and uses its automatically assigned HTTPS origin;
explicit custom origins keep precedence and local desktop setup remains explicit.
Full strict typing/provenance, **66 checks PASS / 1 sandbox subprocess skip**
and the frontend build pass. Real Render/Node 24/HTTPS/database/restart acceptance
remains pending; the prior Koyeb archive predates these changes.

Continue through Render dashboard or the discovered integration once connected.
No integration installation/connection or remote service has been verified here;
the repository URL is requested. Restricted API SQL access is still absent in
the last real catalog query; mount the actual CA and preserve verified TLS and
the refusal of owner runtime logins. Then deploy, verify/copy the actual origin,
finish native preparation and Administrator/device registration/enrollment.
No fresh publication approval is needed for this selected setup; missing external
access and actual prerequisites remain concrete dependencies. Keep production
member scheduling disabled and the remaining release milestones open.

## Koyeb setup selected — local preparation complete

User selection/request now authorizes Koyeb setup, superseding the earlier
hosting decision gate for this provider. Target Singapore Eco Micro with one
fixed instance; keep Supabase PostgreSQL/Auth and the desktop SQLite application.
Node `24.x`, a production Procfile, strict/unit build command, private source
upload bundle and [Koyeb guide](../server/docs/KOYEB_SETUP.md) are prepared.
Strict typing/provenance, 65 local checks (one sandbox subprocess skip) and the
frontend build pass; source packaging is verified without env/CA/native data.

Account/repository access is pending: there is no configured Koyeb connection,
CLI/token or local Git remote. Fresh read-only SQL confirms the restricted
`armstrong_api` login is absent; owner credentials cannot run production.
Complete restricted access and Koyeb CA/env/service provisioning, then actual
hosted Node 24/HTTPS/database/restart checks and native enrollment. Account signup
and connection require the user's account access, not another publication
confirmation. No service, remote record/grant, registration or env credential
was changed by this preparation. Member scheduling and the remaining release
milestones stay open; see STATUS for measured evidence and limits.

## Installation names supplied; hosting decision pending

User-provided names **ArmStrong Fitness** / **ArmStrong** and a stable new gym
UUID are saved privately for registration; existing settings/remote records are
preserved. Readiness now validates those names/UUID locally; API origin and actual
device path/hash remain missing. The prepared Render guide covers Node service
settings, runtime role/CA prerequisites and Free versus paid timeout behavior.
No service, paid plan, region, registration or public deployment was created.
Recommendation discussion does not revoke the earlier no-public-deployment
instruction. Complete restricted runtime access/CA and actual device preparation
before authorized API hosting/enrollment and the remaining sync/release work.

## Current continuation — API/desktop setup tools and runtime guards, 2026-10-04

Local setup inspection, credential-free HTTPS process/protocol probe and separate
public desktop-config review/provisioning are implemented. Provisioning preserves
existing files and SQLite/device history. Public Auth settings share canonical
origin/key validation; production API startup refuses owner/reserved roles while
administrative commands keep owner access. The role-name guard does not verify
custom role grants. Commands and limits are in
[LOCAL_SETUP.md](../server/docs/LOCAL_SETUP.md).

Strict typing, 65 local checks (one Node subprocess skipped due sandbox EPERM),
direct isolated CLI review/write/retry/readiness and frontend build pass.
Read-only connector SQL reached the configured runtime project, confirming two
fixture-named gyms, no active Administrator, existing devices/member, private RLS
and no `armstrong_api` login. No records, env values, credentials, grants, schema
or hosting changed. Source and real-service evidence are separate in STATUS.

**Next:** obtain the existing approved API origin and installation display names;
preserve the existing fixture records and approve a stable installation gym;
prepare the actual OS device, register Administrator/device, provision and verify
restricted runtime access, native config and enrollment; finish member scheduling
and real synthetic sync acceptance. Other modules, restore reconciliation,
offline restart policy and Windows/hardware/installer acceptance remain open.
Retain the no-public-deployment instruction and disabled live sync.

## Previous milestone — full backend typing and clean install pass, 2026-10-04

Missing pg declarations are resolved with unchanged official DefinitelyTyped
source at an immutable commit, licensed and hash-verified in `server/vendor`.
The npm-generated lockfile installs that local dev package offline. Full strict
NodeNext typing now passes without shims or compiler suppressions. Probe TLS
streams and the driver-construction fixture have runtime narrowing compatible
with the official declarations. Runtime pg and Supabase schema/grants are intact.

Full server typing, 48 local/mock checks, a separate clean offline locked install
plus its typing/48 tests, and frontend build pass. Actual database probe still
fails DNS before TLS/SQL; no live test or deployment pass is claimed. Current
measurements use Node 26.10.0 against Node 24 declarations. STATUS records source
provenance, the local-cache recovery and remaining actual Node 24 acceptance.

**Next:** approved HTTPS/API/native configuration, real OS device preparation
and approved Administrator registration/enrollment; synthetic live member sync
acceptance and scheduler; remaining-module sync/restore reconciliation; offline
restart decision; Windows/hardware/printing/installer acceptance. The API origin
and registration settings are still absent. Retain no-public-deployment and all
live acceptance gates. Current restart requires online sign-in while the optional
first-release policy question remains pending.


## Previous milestone — member conflict review implemented, 2026-10-04

Native Administrator review now supports use-recorded-server and keep-current-
local choices for eligible member conflicts. Schema 6 preserves original edits,
requests, conflicts and financial history through an append-only resolution
ledger. Keep-local creates a new update UUID based on the reviewed remote
revision. Native role/writer/scope/restore checks, stale-review protection and
idempotency are enforced at commit. Unconfirmed requests and exceptional archive,
identity, card, deletion or history cases retain reconciliation gates.

142 core checks pass with two environment probes ignored; 16 UI adapter checks,
route/settings/conflict review renders, frontend build, fmt and full desktop
Clippy and normal desktop compilation pass. See current STATUS
and [review behavior](docs/MEMBER_CONFLICT_REVIEW.md).

**Next:** backend strict typing (`@types/pg`), approved API/native configuration,
actual OS/device registration and
Administrator enrollment; real synthetic sync acceptance and scheduler; remaining
module sync/restore reconciliation; offline restart policy; Windows/hardware/
printing/installer acceptance. Preserve the no-public-deployment instruction.
Do not claim a complete production release from local/mock checks.


## Previous native milestone — login/device wiring implemented, acceptance pending

Native OS credential storage/device preparation, real OS HTTPS transport,
Administrator login/logout/status and UI are now connected. Every configured
business IPC checks native identity, role, expiry and writer permission. Verified
actors are recorded for new business writes/receipts/audit/outbox; restart/logout
locks permissions, and restore preserves its actor and auth requirement. No
schema migration changed. Only device UUID/path/hash are exposed for server
registration, which now checks the native readback hash. Setup is documented in
[NATIVE_SIGN_IN.md](docs/NATIVE_SIGN_IN.md); STATUS separates implementation from
actual OS/TLS/API/GUI/Windows acceptance.

129 core checks pass with two environment-dependent probes explicitly ignored;
15 UI adapter checks, all routes/settings/native login render checks, frontend
build, core Clippy and normal desktop build pass. Backend has 47 local/mock checks
and focused registration typing passing; full typing still needs @types/pg.
The actual Linux credential service is unavailable/locked, the TLS probe cannot
bind its loopback listener, and GTK still blocks desktop execution. No actual
device credential, registration, live login or sync was enabled by Codex.

**Next:** approved HTTPS/API config and actual native device preparation,
administrative registration review/apply, real synthetic Auth/API/desktop tests,
then sync scheduler acceptance. Conflict/restore reconciliation, other-module
sync, offline restart policy and Windows reader/printer/installer acceptance
remain. Preserve no-public-deployment instruction. Full completion remains open.

## Current report milestone — implemented; native builds pass, GUI blocked

Native date-filtered summaries/CSV and Reports controls are complete locally.
103 Rust/SQLite tests, 13 adapter tests, interface rendering, frontend build,
fmt and core Clippy pass. Cash reversal posting dates, void history, Colombo
midnight, overlapping periods, invalid bounds and exact aggregate limits are
verified. Inventory is explicitly current stock. STATUS records details.

Recovered the full-disk build failure with targeted Cargo cleanup (2.6 GiB of
generated artifacts). Retried with incremental compilation disabled: frontend
and smoke binary compile, but GTK fails before UI execution. The normal desktop
binary has been rebuilt successfully without smoke hooks. Run the expanded
smoke in a usable graphical session, then rebuild normally. API origin and
registration settings are missing, pg typing needs installation, and native
production TLS/keyring/login UI remain unfinished. Live synthetic sync and
Windows/hardware acceptance are still required. Sync remains disabled; no
deployment or live application/database binding occurred. STATUS records commands.


## Current continuation — native protocol/login logic and report filters, 2026-10-04

Completed the unfinished HTTP adapter (eight mock/SQLite checks, 85 total tests
at that milestone) and private Auth/online-identity/enrollment plus atomic local
role/scope binding (eleven focused checks). No production HTTP/keyring transport
or login IPC/UI is connected; sync remains disabled. Cached base64 is pinned and
locked. Frontend build and 46 backend checks pass; full typing still needs pg
declarations and network DNS remains blocked. Actual API address and working-
terminal dependency installation are requested. STATUS records boundaries.

Reports/CSV and final local build/core/UI/lint checks are now complete above.
**Next:** native TLS/keyring/commands/UI,
approved registration and real synthetic sync acceptance. Retain no-public-
deployment instruction and Windows/hardware release gates. Do not label this
source-only internal milestone a live login or finished production release.


## Current focused milestone — registration tooling ready; live review needs local settings, 2026-10-04

Prepared runtime-only `registration:check` (read-only review) and
`registration:apply` (explicit administrative new-record writes). Identity comes
from the one real Auth login and must be confirmed in the SQL project. Matching
retries preserve IDs/permissions; conflicts refuse implicit replacement. Gym and
Administrator can be registered first; optional device approval reads the existing
SQLite device UUID and accepts only a hash of a native-stored credential. Secure
native generation/storage is still pending; do not invent a device ID or secret.
No account, role/device registration or SQLite binding was applied by Codex.

Fixed the original non-driver TypeScript diagnostics without suppressions or
relaxed checks. Full typing now reports eight missing-pg-declaration errors,
including the new CLI. A single `@types/pg` install attempt failed `EAI_AGAIN`;
dependency installation stopped with the exact command/output recorded in STATUS.
The existing driver/dependencies/lockfile are preserved. Render's prepared build
now includes dev dependencies and full typecheck before local tests; not deployed.

Fresh 46 local/mock/temporary-SQLite tests, focused strict typing, script/live-suite
syntax, frontend build and 77 Rust/SQLite core tests pass. Registration review
stops before network at three missing local `REGISTRATION_*` settings. The new
registration step in the real SQL/Auth suite is prepared but unrun; existing
isolation guards remain intact. None of these checks proves live enrollment/sync.

**Next:** configure approved gym UUID/name and Administrator display name privately
in `.env`, run `registration:check`, review/apply, then recheck existing records.
Install compatible pg declarations in the working terminal and measure full
typecheck; review least-privilege runtime access. Complete native login/enrollment/
OS credential storage/HTTPS transport and the verified API endpoint, then real
synthetic-data sync acceptance. Keep tests isolated and live sync disabled until
these prerequisites pass. See the updated server setup guide and STATUS.

## Current enable request — prerequisites remain incomplete, 2026-10-04

The user requests live sync. Inspection confirms no native production HTTPS
transport, login/enrollment, secure credential storage or sync IPC exists.
Runtime `PUBLIC_API_ORIGIN` is missing; an existing HTTPS Fastify endpoint is
being clarified. Do not substitute the Supabase Auth/database origin or bypass
persisted device/session/scope checks. The earlier no-public-deployment constraint
remains in force. One real Auth account has passed sign-in/online identity checks;
approved gym/Administrator/device records and real member-sync acceptance remain
unverified. No second operational account is required.

Fresh Codex npm ping exits 1 with `EAI_AGAIN`; runtime `npm run db:check` exits 2
with `EAI_AGAIN` before connection/TLS/SQL. Exact commands/output are in STATUS.
No installation, migrations, integrations, database writes, env/source changes
or deployment occurred. Only documentation changed; local tests were not rerun.

**Next:** establish the verified HTTPS API endpoint, complete approved enrollment
and native transport/login/credential storage, and pass synthetic-data real
member API plus desktop offline/restart/reconnect/pull/retry/conflict checks.
Preserve stable IDs, durable retries, push-before-pull and atomic pull/cursor
transactions. Live sync remains disabled until these prerequisites pass.

## Current milestone — real Supabase login verified; registration and enrollment next, 2026-10-04

The user-terminal `cd server && npm run auth:check` now **PASSES** real password
sign-in and separate online identity verification. This supersedes the initial
missing local probe settings; it does not verify gym/role/device registration or
desktop login. No application database changes occurred. Runtime SQL/TLS/schema
metadata and live Auth results are separately verified; end-to-end member sync
has not passed. No second staff login account is required.

**Next:** prepare and inspect approved registration for the one gym, this same
verified account's internal Administrator row, and the actual desktop's persisted
device UUID. Preserve existing registrations and IDs. Protect the device secret,
then verify `/v1/enrollment` with real Auth; gym/role access must still come from
server records. Complete native HTTPS/login/credential storage/session binding
and real member API/desktop offline/restart/reconnect/pull/retry/conflict checks.
Review restricted runtime grants and finish full server typing. Keep synthetic
acceptance data, isolated test configuration and existing SQLite safeguards;
attendance sync remains outside the member protocol. No public deployment or
live-sync enabling yet. Exact reported output and evidence limits are in STATUS.

Only documentation changed in recording this PASS; no tests, network/database
requests, registrations, migrations, environment edits or deployment occurred.

## Preceding account model — one Administrator login for all controls, 2026-10-04

The user clarifies one Administrator account handles attendance and all controls.
Keep Supabase Auth for that one login; map its verified subject internally to the
gym's Administrator permission/audit row. No extra operational staff/Reception
account, device-only identity migration or removal of API authentication is
needed. The earlier device-only/deferral choice is superseded. Existing member-
only sync scope and offline safeguards remain intact.

Prepared runtime-only `npm run auth:check` with optional private local probe
credentials. It signs in and verifies the identity online, with HTTPS/no redirects,
public Auth key only, no token/credential output, database writes or role grants.
Fresh 33 local/mock tests, focused Auth typing/syntax and frontend build pass;
full server typing still fails 79 existing errors. The actual command stops at
missing local `AUTH_CHECK_EMAIL`/`AUTH_CHECK_PASSWORD` before any network request.
Live SQL/TLS/schema evidence remains the user's preceding normal-terminal PASS.

**Next:** privately configure/run the ONE Admin Auth check, then prepare approved
gym/Admin/device records, authoritative native login/session and enrolled scope.
Verify real enrollment/member API behavior and desktop offline/reconnect/pull/
retry/conflict acceptance. Review runtime grants, finish typing and HTTPS/secure
credential storage before deployment or sync enabling. The account decision does
not implement attendance synchronization. Exact commands/results are in STATUS
and `server/docs/STAFF_DEVICE_SETUP.md`; no live Auth or desktop success is claimed.

## Preceding authentication interpretation — staff login declined; device option pending, 2026-10-04

The user declines staff-account authentication. Runtime database/TLS/migration
metadata verification remains complete in the user terminal. Replace the next
staff-account-creation step with a choice of enrolled-device authentication
without staff login, or deferred authentication with sync disabled. A choice
question is pending; no API authentication change is yet implemented.

For the device option, design server-derived gym scope, explicit approved device
permissions and device audit actors. Existing staff-referencing operation/archive
FKs and native actor reconciliation must migrate without fabricated identities or
history loss. Keep applied migration SQL/checksum immutable, preserve stable gym/
device/member IDs, durable retries, push-before-pull and atomic cursor/page saves.
Database credentials stay server-only; native enrollment must obtain scoped device
credentials over HTTPS and store them securely. Implement and verify the selected
contract before enabling sync. No staff sign-in setup, registration writes or
deployment occurs in this documentation step; exact boundaries are in STATUS.

## Preceding runtime SQL/TLS/schema milestone — normal-terminal verification passes, 2026-10-04

User-supplied `npm run db:verify` passes real runtime PostgreSQL/TLS, version 1
checksum, six required tables and six RLS-enabled flags. These are live SQL
metadata results, separately attributed from the local mocks and Codex DNS
failures. No Auth/enrollment/member API or desktop-sync pass is established.
No application, schema, env, migration or SQLite change occurs in recording them.

**Next:** establish whether a confirmed test staff Auth account exists in the
same runtime project. Prepare owner-approved gym/staff/device registration using
its online-verified subject and explicit role/device approval; use synthetic
acceptance data. Follow `server/docs/STAFF_DEVICE_SETUP.md`, including the existing
API's string-hashing convention and stable desktop device identity. Verify real
Auth and enrollment, then member API behavior; review least-privilege runtime
grants and resolve strict server typing. Keep integration tests separate and
complete native HTTPS/credential storage/scope binding plus actual desktop and
deployment acceptance before enabling live sync. No public deployment or real
member data is authorized. Exact results and boundaries are in STATUS.

## Preceding runtime migration reported successful — verify metadata before enrollment, 2026-10-04

The user reports `npm run migrate` succeeded against the authorized existing
runtime `.env` project. Added runtime-only `npm run db:verify` to check authorized
TLS/`SELECT 1`, version 1 ledger/checksum and the six private tables/RLS flags in
a read-only repeatable-read transaction. It exposes only status/counts and reads
no gym/member/staff/device rows; no repair, seed, Auth or migration runs. Migration
SQL, driver, env files, test isolation and SQLite safeguards remain unchanged.

Fresh checks pass 30 local/mock tests, new helper/CLI syntax, focused helper/test
typing and frontend build. Full strict server typecheck remains blocked by pg
declarations and existing typing; the new CLI also needs those declarations.
Codex `npm run db:verify` exits 2 with `EAI_AGAIN` before connection/catalog queries.
User-reported migration success and these local mocks are separate evidence.

**Next:** run the verifier in the working normal terminal. On metadata/TLS pass,
provision approved staff/device mappings with verified Auth subjects and least-
privilege runtime grants, then establish actual Auth/member API acceptance.
Keep integration tests isolated; do not drop/reset existing schemas. Native
HTTPS/login/enrollment/credential storage and actual desktop/Render/Windows
acceptance remain. No deployment or live-sync enabling; exact results are in STATUS.

## Preceding authorized runtime schema setup — use existing .env project, 2026-10-04

The user explicitly requests the existing runtime project in `server/.env` and
creation of the checked-in schema, without a fresh project. Proceed with that
authorized migration; the preceding isolated-test-before-runtime recommendation
does not block it. Keep test configuration separate and report outstanding real
Auth integration honestly. No deletion/reset, untracked-schema adoption, real
member data, deployment or live-sync enabling is authorized by this request.

Existing `cd server && npm run migrate` uses only runtime DATABASE_URL, verified
CA/TLS and the pg driver. Its transaction, advisory lock and checksum ledger
protect the unchanged six-table private migration. Codex attempted a read-only
runtime schema/ledger preflight but failed before SQL with redacted `EAI_AGAIN`
(exit 2); migration was not attempted here. Normal-terminal runtime TLS/SQL PASS
remains user-supplied. No source/env/database changes or new tests occurred.

**Next:** run `npm run migrate` in the working normal terminal, record its real
result, then verify table/ledger/checksum/RLS metadata. Provision approved staff
and devices with verified Auth subjects and restricted runtime grants as a later
step. Resolve real SQL/Auth acceptance, HTTPS/enrollment/native credential storage
and actual desktop sync before enabling synchronization. STATUS contains exact
execution boundaries and the retained isolated-test blocker.

## Preceding isolated schema is populated and untracked — resolve target before real Auth integration, 2026-10-04

User-terminal read-only `npm run test:inspect` passes target matching, real
Session pooler TLS and `SELECT 1`; catalogs report 15 application relation
objects, 3 routines, 12 types and 9 dependency records. The schema exists with
no public migration ledger or public application relations. It is populated;
row contents are unknown. Counts are consistent with the existing six-table,
nine-index, three-function migration, but do not verify definitions or prove
successful checksummed application. The existing isolation rejection is correct.

**Next:** preserve the current project and configure a fresh disposable test
project, or explicitly review/approve cleanup confined to this isolated test
project. No cleanup/reset, invented ledger, guard bypass or runtime migration is
authorized by the reported counts. Keep `.env` and `.env.test` separate and TLS
verified. After the empty prerequisite and read-only probe pass, execute the
real SQL/Auth suite, which owns migration execution. Live sync remains disabled
pending real Auth, HTTPS, staff/device enrollment and desktop acceptance. This
documentation update reruns no local or live test; exact evidence is in STATUS.

## Preceding runtime connection milestone — user terminal verifies PostgreSQL/TLS, 2026-10-04

User-supplied `cd server && npm run db:check` **PASS**: real runtime Session pooler,
authorized TLS and `SELECT 1`, no application data accessed. This verifies the
runtime database connection from the normal terminal; Auth, enrollment, schema
provisioning and desktop sync remain unverified. Codex's preceding runtime probe
still failed with redacted `EAI_AGAIN`; do not merge the two environments' results.
No migration or backend/application change was made while recording this result.

**Next:** resolve the isolated test schema blocker using the updated read-only
`npm run test:inspect` in the normal terminal. Inspect counts before any removal
decision; retain isolation and verified TLS. Complete the real PostgreSQL/Auth
suite on that isolated project before main-project migrations. Runtime and test
env files remain separate. Live sync stays disabled pending HTTPS, authenticated
staff/device enrollment and real desktop acceptance. Exact evidence is in STATUS.

## Preceding test-schema diagnosis — inspect contents before runtime migration, 2026-10-04

Latest user-terminal `npm run test:inspect` verifies matching local test target,
real Session pooler TLS and `SELECT 1`. Only the application schema presence
condition is true; ledger/public relations are absent. Schema contents remain
unknown. The updated command reads only system catalogs and adds numeric
relation/routine/type/dependency counts without names, data or credentials.
Fresh local checks pass: 27 unit/mock tests, probe/helper syntax, focused helper
typing and frontend build. These are not live catalog-query or real Auth results;
the whole-server typecheck remains historically blocked as recorded in STATUS.

**Next:** use the normal terminal's updated read-only inspection to assess the
current schema. Preserve the isolation guard and data; require an explicit
reviewed decision before removal. Complete one real SQL/Auth integration run in
the isolated project before applying the existing versioned migration to the
intended runtime project. Keep env files separate, verified TLS intact and live
sync disabled until HTTPS, enrolled identity/device and actual desktop
end-to-end acceptance. No runtime database operation or deployment is authorized
by this inspection milestone.

## Preceding verified SQL milestone — user terminal passes real PostgreSQL/mock Auth; live suite needs fresh project, 2026-10-04

User-supplied terminal evidence: `npm run test:db` verifies real Session pooler TLS and `SELECT 1`; `npm run test:integration:postgres` passes 1/1 with real SQL/Fastify but mocked Auth. The following `npm run test:integration:supabase` reaches PostgreSQL but correctly fails its empty-application-database guard (0 pass/1 parent failure) because the SQL/mock-Auth suite retained its schema, ledger and fixtures. Live Auth sign-ins and real-Auth integration cases remain unexecuted. Codex's separate live-suite attempt still fails DNS `EAI_AGAIN` before connection. Source inspection confirms this distinction; full results are recorded in STATUS.

**Next:** preserve existing fixtures/guards and configure a fresh disposable Supabase project, distinct from runtime, using ignored `.env.test` and exactly three confirmed synthetic Auth accounts. Use that project's Session pooler/CA/project/Auth settings; keep credentials private. In the normal terminal run test configuration, read-only test probe, then the **live Supabase** suite only after verified TLS/SQL success. Do not run manual migration or the mock-Auth PostgreSQL suite first in the new project. No automatic reset/deletion, production data, deployment or sync enabling. Complete real Auth, remaining strict backend typing, native HTTPS/enrollment/credential storage, desktop reconnect/pull/retry/conflict and Render/Windows checks before claiming live sync.

## Current Session pooler and verified TLS — implemented; local configuration blocks real connection, 2026-10-04

Keep the existing pg 8.23.0 driver. Shared server connection options now require Session pooler/5432, a project-matching role, `sslmode=verify-full`, a readable PEM CA and mandatory certificate/hostname verification. Runtime Fastify/migrations read DATABASE_URL from `.env`; isolated suites/probe read only TEST_DATABASE_URL from `.env.test`. No runtime fallback or driver replacement. Read-only `db:check`/`test:db` separate actual TLS/SQL connection evidence from `test:config` local checks; startup queries `SELECT 1` before listening and driver failures remain value-withheld.

Fresh results: 26 local/mock/driver tests and 23 server syntax checks pass; frontend build passes. Runtime probe stops before network for missing TLS URL settings; test config/probe/live integration stop because the test URL is direct, not the required Session pooler. Live integration exits 1 with 0 pass/1 parent failure, not a successful skip. Strict whole-server typecheck still fails on missing pg declarations and existing request/JSON/error typing. No actual database/Auth connection, migration, fixture write, API listener or deployment occurred.

**Next:** locally complete runtime TLS/CA and Supabase Auth settings; obtain the test project's actual Session pooler hostname from its Connect dialog, preserve isolated test credentials and fix its CA path. Rerun runtime probe, test local validation, test probe, then the live isolated SQL/Auth suite. Never guess the test endpoint or use runtime credentials for tests. Do not migrate test schema first. Full details/results and unchanged offline SQLite safeguards are recorded in STATUS. Keep deployment and live desktop sync disabled until actual HTTPS/Auth/enrollment/end-to-end acceptance; strict server typing and CA provisioning for deployment remain open.

## Current isolated Supabase integration — tests prepared; configuration missing, 2026-10-04

Prepared a real PostgreSQL/**real Auth** suite in `server/test/supabase.integration.ts` and a shared migration runner; migration SQL and all Client/SQLite safeguards remain unchanged. Separate ignored `server/.env.test` and eleven `TEST_*` settings are required, with a fresh disposable project and exactly three confirmed synthetic Auth accounts. Project/TLS/empty-schema/account checks run before any fixture writes. No runtime credential fallback, SQL/Auth mocks, automatic schema reset, deployment or sync enabling. Exact variables and safe setup are in `server/docs/SUPABASE_TESTING.md`/`.env.example`.

Fresh results: `npm run test:config` exits 2 (all settings missing); `npm test` passes 23 unit/mock tests; `npm run test:integration` exits 1 at missing-configuration preflight (0 pass, 1 parent failure, no real SQL/Auth cases run). The separately named `test:integration:postgres` is real-SQL/**mock Auth** and remains skipped. Twenty TypeScript syntax checks and the baseline frontend build pass. Earlier SQLite/Rust/desktop results remain historical, not fresh live evidence.

**Exact next task:** configure a new test-only Supabase project and local `.env.test`, then run `cd server && npm run test:config` and `npm run test:integration`. That command runs migrations itself after isolation guards; do not migrate manually first. Execute/resolve real constraints, staff/device authorization, gym isolation, retries/duplicates/conflicts and pulls, then record actual results separately from mocks. Retain fixtures for inspection; no reset of existing data. This milestone explicitly forbids deployment and live sync enabling. Native HTTPS/credential storage/sign-in/enrollment/session binding, real desktop reconnect/pull acceptance, runtime least-privilege grants, Render HTTPS and Windows verification remain subsequent work.

## Preceding backend enrollment continuation — installed packages usable, 2026-10-04

The retry `cd server && npm install --ignore-scripts --no-audit --no-fund --fetch-retries=0 --fetch-timeout=10000 --cache /tmp/armstrong-npm-cache` succeeded (exit 0, `up to date in 1s`) using existing installed Fastify/pg and a real lockfile. Fresh `npm ping --fetch-retries=0 --fetch-timeout=10000 --cache /tmp/armstrong-npm-cache` still fails (exit 1, `getaddrinfo EAI_AGAIN registry.npmjs.org`); the crates.io HTTPS probe also fails DNS (exit 6). Installation success does not establish fresh download or live backend access.

Implemented backend enrollment **verification** for already owner-approved staff/devices, deriving gym/role/permissions from verified server records with gym-lock rechecks and read-only retries. No self-approval/role-grant endpoint. Prepared `server/render.yaml` and canonical production HTTPS-origin validation with environment-only secrets; no public deployment or Render validation. Client/SQLite behavior and all existing safeguards remain unchanged; native login/enrollment/credential storage/HTTPS transport are still missing and sync stays unavailable.

Fresh checks: 18 backend unit/real-Fastify-route tests pass with SQL/identity mocks; TypeScript syntax passes. All 77 SQLite/Rust tests (14 labelled mock-engine cases), frontend UI/build, Rust fmt/desktop Clippy/normal desktop build pass. PostgreSQL integration is **skipped** (0 pass, 1 skip, `TEST_DATABASE_URL` absent); neither live Supabase enrollment nor real desktop end-to-end sync has passed. Full commands/results/errors are in current STATUS. PyYAML is absent, so no local parser/provider validation result is claimed for the prepared Blueprint.

**Exact next task:** configure a new disposable test PostgreSQL database and Supabase Auth project in ignored `server/.env`, keeping credentials out of chat; run migration/actual SQL integration and live test-staff/device enrollment. Restore Rust dependency access and implement audited native HTTPS, credential storage and authoritative session/scope binding, then connect a real transport on a dedicated connection. Verify offline create/restart/reconnect with one upload, remote change pull, retries/duplicates, denied auth and conflicting edits using test gym/member data. Complete HTTPS/provider/Windows acceptance before enabling live sync; never report mock tests as online proof. No public deployment or real data is authorized.

## Preceding real member-sync access check — dependency probes blocked, 2026-10-04

Fresh probes from `server/` both failed with exit code 1:

```sh
npm view fastify@5.12.5 version --fetch-retries=0 --fetch-timeout=10000 --cache /tmp/armstrong-npm-cache
npm view pg@8.23.0 version --fetch-retries=0 --fetch-timeout=10000 --cache /tmp/armstrong-npm-cache
```

Exact blocker: `npm error code EAI_AGAIN`, `syscall getaddrinfo`, `errno EAI_AGAIN`; both registry requests failed with `getaddrinfo EAI_AGAIN registry.npmjs.org`. Backend installation stopped as requested. Only documentation changed; no install, migration, application change, deployment or fresh test-suite result is claimed. The existing server source and offline SQLite engine remain intact, with live sync unavailable. Earlier passing mock/local checks below do not establish real backend connectivity.

Resume at dependency installation once access works. Keep backend files in `server/`; review installed pins, generate the lockfile and verify migrations/endpoints against a disposable PostgreSQL database. Implement verified staff/device enrollment with gym authorization derived from authenticated server records, native HTTPS/credential storage and Render HTTPS configuration using environment secrets. Supply the real desktop transport only after verified enrollment. Use test gym/member data for enrollment, offline creation/restart/reconnect with one confirmed upload, server-change pull, retries/duplicates, auth failures and conflicting edits. Run backend, SQLite, frontend and Rust checks and report mock tests separately from real end-to-end results. Preserve durable identity/binding, frozen retries, push-before-pull, transactional page/cursor and restore safeguards. Keep sync disabled until HTTPS/enrollment succeed and claim live success only after actual end-to-end tests pass. No public deployment or real member data is authorized.

## Current continuation — sync engine safeguards verified offline, 2026-10-04

The internal bounded engine now persists canonical server/gym/local-device binding and durable retry state. Device UUID survives database restart; gym identity is assigned only through a protected native enrollment seam and is never invented for an unbound database. There is no actual enrollment flow yet. Server source derives authorized gym access from verified staff/device records; the client gym ID is only a consistency assertion.

All pending member pushes must succeed before pull. Failed errors/deadlines are transactional and survive restart; prior acknowledgements remain intact. Permanent conflicts/unsupported pending member operations block pull. New writes during a pull defer the page inside its transaction without advancing its cursor. Reply commits recheck staff/session; page/history/cursor remain atomic. Fourteen explicitly labelled mock-server sync-engine tests pass; they do not verify live HTTPS/auth/backend connectivity. Settings and the native snapshot keep synchronization unavailable.

Verified: full 77-test Rust suite, final 14-test engine rerun, 10 backend unit tests, UI/render checks, frontend and normal desktop compilation, formatting and Clippy. Actual PostgreSQL/Fastify integration is skipped without a disposable test database. Dependency DNS still fails; no Fastify/pg/PostgreSQL/HTTPS installation is available.

**Exact next task:** restore dependency access, install/review backend packages and generate its lockfile; run actual PostgreSQL/Fastify integration against a new disposable database. Then implement audited native HTTPS, authenticated staff/device enrollment and native credential storage, call the existing protected scope binder only after verified server authorization, and supply a real transport/scheduler to the tested engine on a dedicated connection. Provider/offline-policy decisions, real token/role/reconnect tests, conflict/restore reconciliation and Windows acceptance remain required. Do not enable sync based on mock-server engine tests. No worker or identity-grant IPC is registered.

## Preceding member-sync source/storage milestone — 2026-10-03

The first backend source now lives in `/home/prinzz/development/Projects/ArmStrong/server/`, alongside Client. It retains the Fastify/Supabase PostgreSQL/Auth/Render proposal. No provider deployment or verified native staff enrollment exists yet.

Inspect/map → server README/config/migrations/authenticated member endpoints → durable SQLite member push/pull/conflicts → verification is the implementation order. Member IDs/NFC normalization, local/remote versions, archive actor references and history must be reconciled explicitly. Preserve nonmember outbox/history; acknowledge only server-confirmed operation IDs. Do not reuse browser simulated sync or synchronize other modules in this milestone.

The previous server-directory write restriction is resolved. README/ignored environment configuration, checksummed PostgreSQL migration, Supabase verification and staff/device authorization, idempotent member endpoints and ordered pull source are present. SQLite v5 implements internal frozen delivery, matching acknowledgement, independent remote revisions, atomic pull cursors, retained conflicts and backup compatibility. Settings displays conflicts and keeps sync disabled. Local archive actor subjects are checked against server receipt actors; pulled actors map to existing local subject/FKs or inactive references with no role/session grants. Other queues and all original outbox/history remain intact.

**Current blockers:** npm registry DNS fails (`EAI_AGAIN`), Fastify/pg are not cached (`ENOTCACHED`), PostgreSQL is absent, and the Rust HTTPS dependency is not cached. Backend syntax/protocol/auth-response tests and real SQLite tests pass; Fastify/PostgreSQL/live Supabase/HTTPS tests are unperformed. Native HTTP worker, verified sign-in/enrollment, OS credential storage, backoff/reconnect, actionable conflict resolution, server/gym binding, and restore reconciliation are not yet implemented. No server-confirmed production operation exists.

**Exact next task:** restore dependency/network access, install/review the pinned backend dependencies and generate its lockfile; provision a new disposable PostgreSQL database and run `cd server && npm test && npm run test:integration` with `TEST_DATABASE_URL` (without it the integration test is explicitly skipped). Fix actual SQL/route integration failures before deployment. Then integrate an audited Rust HTTPS client and verified native staff/device enrollment: bind configured server/gym/local device to this database, keep credentials native and out of backups/webview storage, recheck roles/expiry, establish the private session only from verified identity, retry frozen member requests before pulling, and wire these internal storage methods to real replies. Obtain provider/account/offline-policy decisions rather than granting demo identity. Add real dropped-response/restart/reconnect and token/role tests, implement authorized conflict/restore reconciliation and validate Windows/native GUI before enabling sync. Follow server/README for configuration and least-privilege provisioning; never add backend files inside Client.

## Preceding removal milestone — 2026-10-03

The user-authorized removal work adds member archive/unlinked deletion and reasoned expense voids while retaining history and existing styling. Audit/relationship map was updated before schema changes. V4 native operations, confirmation/history controls, derived effective expenses, audit/outbox/replay and backup compatibility are implemented and tested.

51 SQLite tests, 12 adapter/API tests, route/settings/browser/receipt/removal render checks, frontend build, Rust fmt/Clippy and Linux native compilation pass. Native GTK fails before window execution. More importantly, the current app has no verified staff login/enrollment, so protected saves remain locked and native commands deny the unauthenticated local operator. Test-only trusted sessions are transaction/permission tests, not a production login.

**Exact next task:** connect agreed native verified staff identity/offline enrollment to the private session, retaining active Administrator checks/expiry and no webview identity grant. Then verify native Administrator/Reception removal behavior in a usable GUI, including archive history, linked deletion denial, unlinked deletion, expense void/reason/duplicate/report/audit/restart. Run normal desktop build afterward. No synchronization/identity mock, demo privilege or OS package changes are authorized by this removal work.

## Preceding local finance milestone — 2026-10-03

The user-authorized finance milestone follows the completed interface/local-persistence work. Preserve the existing React interface, separate browser demo and native SQLite storage. The relationship map was updated before schema changes; STATUS contains current evidence and gaps.

| Milestone | Outcome |
| --- | --- |
| F1 — focused finance audit/map | Completed: inspected actual v2 schema, payments, explicit membership dates, migration/recovery and tests; documented current rules and decisions. |
| F2 — invoices/allocations/balances | Schema v3 and transactional commands implemented; member/optional membership invoices, repeated partial allocations, capped settlement and overpayment credit. Existing financial history and old request receipts retained. |
| F3 — renewal/reversal | Explicit successor dates + price-snapshotted membership/invoice transaction; captured plan/history guards. Full payment reversal appends matching cash/reason/releases/audit/outbox without deleting originals; duplicate protection tested. |
| F4 — saved receipts/interface | Immutable unique numbered saved payment/reversal snapshots, historical reprints, desktop finance forms, preview component and real system print action. Browser stays separate; signed cash reports and v3 backups/restore implemented. |
| F5 — verification/native acceptance | 42 core tests, nine adapter/API tests, route/settings/demo/receipt render checks, TypeScript/Vite build, Rust formatting/Clippy and normal Linux desktop build pass. GTK fails before window launch; native interactive form/restart and print-dialog/Windows printer acceptance remain unverified. |

No automatic renewal policy was invented. Dates remain staff-selected, inclusive and nonoverlapping; payment does not trigger activation/renewal. Membership correction, invoice cancellation, partial refunds and sale/expense reversals remain outside this bounded milestone. No tax/discount/printer/sync configuration options were added.

**Exact next task:** run expanded `npm run test:desktop` in a usable display session, then validate original/reversal receipt system preview/cancel/reprint/PDF/Windows printer without new financial writes. Run `npm run desktop:build` afterward to restore the normal binary. Use offline/resource flags in STATUS. Resolve automatic dates/month-end/gaps/grace/debt-admission and receipt format before extending policy. Do not change GLIBC/unrelated OS packages or implement synchronization before deployment topology/identity are agreed.

The remaining release plan is a proposal. Day 1's identity/backend/Windows gates are still open; local persistence and Linux compilation do not establish a production release or a three-day full-scope promise. Preserve the interface; exclude workouts/body progress.

## Architecture proposal

| Layer | Concrete choice |
| --- | --- |
| Desktop | Tauri 2, existing React/TypeScript/Vite UI; narrow Rust commands for validated business operations and authorization. No arbitrary SQL exposed to the webview. |
| Local storage | Rust `rusqlite`, bundled SQLite in app-data, versioned migrations, foreign keys, WAL, `synchronous=FULL`, busy timeout and serialized writes. One local database per device, never a shared network-drive database. |
| Online service | TypeScript/Fastify HTTPS API on Render; managed Supabase PostgreSQL and Supabase Auth. Desktop accesses business data through the API; database credentials and privileged keys stay on the server. Hosting/project creation still needed. |
| Authentication | Admin-provisioned Supabase accounts; API verifies access tokens and current gym/role membership. Rust stores refresh credentials in the OS credential store, enforces local roles and owns sessions. No demo credentials. |
| Offline access | After first online enrollment, a server-signed, device/user-bound role grant plus a separately enrolled local PIN hashed with Argon2id permits local unlock. Proposed expiry: seven days, pending owner decision. Rate-limit failures; keep grant/verifier protected locally. Revocation cannot take effect while disconnected until grant expiry; expired grants require online reauthentication. |
| Delivery | Linux development; Windows CI build and Windows hardware acceptance. NSIS installer with offline WebView2 provisioning; agree signing/release ownership. |

### Data and synchronization contract

- Normalize members, plans, membership periods, invoices/payment allocations, receipts, attendance events, products, sales/lines, stock movements, expenses, users/roles, audit, outbox and sync cursors. Use UUIDs internally, stable plan IDs, unique normalized nonempty NFC UIDs, positive quantities and integer minor-unit amounts. Snapshot sold prices and receipt details. Derive status/counts from records.
- Every business command commits its records, stock/ledger effects, actor/device audit and outbox operation in one SQLite transaction. Acknowledge success to the UI only after durable commit. Use UTC instants and explicit Asia/Colombo business dates; renewal dates are calendar dates.
- Rust worker pushes immutable operations with operation ID, device ID, schema version and expected entity version. API transaction validates permissions/business rules, records operation ID uniquely, applies all effects and appends a sequenced change record. Duplicate delivery returns the original result.
- Remove only individually acknowledged outbox IDs; retain new, rejected and failed operations. Retry transient failures with backoff. Show actual server acknowledgement and last successful sync; connectivity alone never means synced.
- Pull paginated changes after a durable server cursor; apply each page and cursor atomically. Include tombstones and initial bootstrap. Preserve unacknowledged edits during pulls. Conflicting versions become visible reconciliation tasks; do not use silent last-write-wins for money, memberships or stock.
- Recommend one authorized editing device for the three-day core, with backend-enforced writer registration. Design protocol for future devices, but defer multi-writer release unless explicitly required. Concurrent offline sellers cannot guarantee globally available stock without allocating stock per device or requiring online authorization; owner decision is a release gate.
- Posted financial records use linked reversals, not destructive edits. Current device/transaction-UUID receipt identifiers avoid offline collisions; a prescribed numeric sequence remains an owner receipt-format decision. Audit includes real user/device and before/after or event details; local audit alone is not tamper-proof against a machine administrator.
- Create versioned SQLite snapshots using the backup API, checksum manifest and restricted file access; include outbox/cursor consistently and exclude authentication secrets. Validate schema/integrity in a temporary database, take a pre-restore backup, then replace safely. Old-backup restores require server reconciliation before sync resumes so acknowledged operations are not duplicated. Keep an off-device copy and test recovery; cloud sync is not backup.
- Fresh production installs start empty. Import existing browser data only through an explicit validated migration, never automatically importing demo seeds.

References checked: [Tauri Windows packaging](https://v2.tauri.app/distribute/windows-installer/), [SQLite WAL](https://www.sqlite.org/wal.html), [SQLite backup API](https://www.sqlite.org/backup.html), [Supabase Auth](https://supabase.com/docs/guides/auth). The offline grant and synchronization protocol above are proposed application work, not built-in Supabase features.

## Three-day milestones and gates

| Milestone | Work | Required evidence |
| --- | --- | --- |
| Day 1: durable foundation | Tauri shell; migrations and transactional commands; empty production data; members/plans/membership periods; identity/roles; backend skeleton and early Windows build. | Build on Windows; restart persistence; rollback/constraint tests; role denial and offline unlock tests; renewal month-end/expiry tests. |
| Day 2: operations and real sync | Manual/HID attendance; membership renewal and payment allocation; receipt rendering/reprint; simple sales/stock, expenses; deployed API push/pull and visible failures. | Duplicate scan handling; atomic sale/payment tests; no oversell locally; real server persistence; dropped response/retry without duplicates; concurrent queue additions retained; disconnect/restart/reconnect. |
| Day 3: recovery and release | Date-filtered daily cash/attendance/membership/stock/expense reports and CSV; audit viewer; validated backup/restore; Windows installer, reader and printer acceptance. | Totals reconcile to ledgers; corrupt backup rejected; restore drill; pending writes survive forced restart; clean offline Windows install; receipt reprint does not create another payment; end-to-end staff walkthrough. |

Target a limited pilot: one editing PC, Admin/Reception roles, basic plans/renewals, simple retail sales, recorded payment methods (no card processing integration), essential reports and manual backups. Proposed deferrals: advanced analytics, unattended updates, complex promotions/freezes/refunds UI, multi-device offline editing and non-HID reader integrations. Owner must agree scope; do not claim deferred items complete.

The entire requested system is not credibly guaranteed tested in three days from this prototype. Identity, synchronization, Windows/hardware access and financial rules are substantial risks. Start the clock after critical decisions/access; retain failed release gates as blockers, never replace them with mocks. If time runs out, report a narrower pilot or delay release.

## Owner decisions needed

1. **Topology:** one or multiple editing PCs? Must each edit offline? If multiple, agree stock allocation/conflict ownership and revise schedule.
2. **Hardware/release:** Windows version/architecture, access to a Windows test PC, reader model and HID vs PC/SC mode, printer model/paper width, signing ownership.
3. **Hosting:** approve proposed providers/budget or identify existing infrastructure; nominate account owner, region and backup retention/location.
4. **Business rules:** renewal start/end and month-end handling, grace/freeze policies, partial payments/debt, discounts/refunds, receipt numbering/details and expired-member attendance behavior.
5. **Access/data:** role permissions, offline login duration and account recovery, existing real data/import requirements, expected member volume, and minimum day-three acceptance scope.


## Milestone 1a — local foundation test boundary

Implemented the decision-independent part of Day 1: Tauri shell, version-1 SQLite migration, empty database, member/card add/edit, plan add/edit and explicit membership-period entry/history. Each native command commits its record, audit and outbox together. The existing browser prototype remains separate and explicitly labeled; it is not migrated or silently imported.

This is a **local test build**, not a production core release. Authentication/roles could not be implemented as planned: online enrollment/hosting decisions remain unanswered and dependency downloads fail with DNS `EAI_AGAIN`; the proposed design's password-hashing library is not cached. No substitute password scheme or fake authorization was added. The native UI states that anyone operating this computer can edit these test records. Audit identifies an unauthenticated local test operator, not a staff account.

Policy pending: membership start/end dates are entered explicitly, with inclusive end date and no overlapping periods. The seven-day “Expiring” display is a test convention, not an approved admission policy. Plan duration is descriptive until renewal calculation is agreed. No payment is implied by membership creation. Periods cannot yet be corrected or reversed.

Verified: frontend build, Linux desktop compilation, nine SQLite tests and Rust core lint. Native UI/restart acceptance is blocked before launch by the host WebKitGTK/glibc mismatch (`GLIBC_2.44` required; host 2.43). Windows is untested. Details and test instructions are recorded in `STATUS.md`. Stop here for owner testing; do not start Day 2 or synchronization. Remaining Day 1 work: resolve topology/identity/hosting decisions, implement authenticated enrollment and roles, backend skeleton, approved renewal calculations and Windows compilation/acceptance. Do not mark Day 1 complete from Linux checks alone.

## Shared-interface integration — 2026-10-03

The subsequent user request authorizes reusing the complete existing React interface in Tauri. Both runtime entry paths now render the same nine-page app with one navigation registry. Desktop uses an independent provider for the existing SQLite commands; browser demo storage/sync remains separate. Native members/plans/period workflows are retained, while screens lacking native operations display their gaps and disable writes. No Day 2 business modules or synchronization were implemented.

Frontend/desktop compilation, core SQLite tests and all route/component rendering checks pass. The former glibc mismatch is resolved (host now 2.44), but actual native webview acceptance fails at GTK initialization in this sandbox. Next acceptance remains the expanded native UI/restart smoke test in a usable display session, then the normal build, Windows/hardware verification and the remaining Day 1 decisions/gates. See the current integration section in `STATUS.md` for screen-by-screen coverage.
