# Arch Linux x86_64 desktop

Version 0.1.20 includes the two-minute NFC attendance guard and deleted-member
card reuse. Repeated member/staff taps within two minutes show **NFC already
tapped**; manual attendance remains available. Permanently deleted members no
longer reserve their card, while archived members still do. Historical records
are retained. Native schema 13 upgrades existing data automatically; upgrade
every desktop sharing the gym before reusing deleted members' cards. The live
API advertises `memberCardReuseVersion: 1`.

The approved Standard account `armstaff@gmail.com` is
approved for member registration/editing, payments/receipts, renewals and
NFC/manual attendance. Financial dashboard totals/charts, private modules,
reports, backups, price changes, reversals and deletion require the Administrator.
The sole Administrator remains `armstrong@gmail.com`. Server migration 12 is
applied and the live API advertises `accountPolicyVersion: 1`. Production
migration 14 lets either approved account sign in on a fresh computer without
an Administrator signing in first. Roles and private-data restrictions remain
enforced by the server and native application.
The account password remains the one set in Supabase Auth. See
[application accounts](ACCOUNTS.md).

NFC attendance now works from Dashboard and every page. Connection status stays
on NFC Attendance and in Settings; the shared header has no connection indicator.
Card linking/testing takes priority over attendance.

The package retains the shared Receive/payment/renewal window, three member-row
actions, configurable checkbox columns and Quick look with member histories and
receipts. The dashboard has income analytics and complete scrollable expiry
lists. All seven reports
export branded PDFs through native Save As, including total membership details
with member names. See [reception and reports](RECEPTION_AND_REPORTS.md).

Existing-member paper entry, original dates/payments and opening dues are retained;
prior payments do not add new cash income. No business schema migration is needed.

Valid Administrator sign-in approves the current computer.
Profiles marked by the approved production reset recover automatically after a
validated durable local backup, using a fresh device identity. Shared data
requires server migration 11 and the schema-12 API. See
[production reset](https://github.com/InshafRazmi/ArmStrong-Fitness/blob/v0.1.11/Client/docs/PRODUCTION_RESET.md).

This is an acceptance build, not a final all-features release. Windows remains
the mandatory release platform. The native app embeds its frontend and the
approved public Render/Supabase connection settings. Node and Rust are not
required on the destination computer.
The packaged frontend excludes browser demo login/data. A missing native bridge
keeps gym records locked; `npm run dev` remains the separate browser prototype.

Update Arch fully before installing the supplied package. Arch rolling
libraries must be kept together; this build used glibc 2.44 and WebKitGTK 4.1.

```sh
sudo pacman -Syu
sudo pacman -U ./armstrong-fitness-0.1.20-1-x86_64.pkg.tar.zst
armstrong-fitness
```

The package declares its GTK/WebKitGTK, curl and libsecret dependencies.
ACR122U/PC/SC support in the reader fix also needs the optional `pcsclite` and
`ccid` packages and an active `pcscd.socket`. See [reader setup](NFC_READER.md);
this package includes the native PC/SC reader path and retains keyboard/HID entry.
Linux sign-in requires an unlocked persistent Secret Service default collection
(for example GNOME Keyring). Passwords/device secrets stay in native HTTPS/OS
storage; they are not placed in process arguments, the frontend or a packaged
env file. If credential storage is unavailable, unlock/configure it through your
desktop session rather than replacing existing application credentials.

First sign-in needs either approved account, internet and server-side
account/gym registration. The app prepares its computer credential automatically.
The new account-based computer approval endpoint must be deployed/enabled on the
API; the older endpoint still needs manual computer approval. An active
Administrator can read and write from any valid enrolled computer. Migration 11
reactivates ordinary computers with valid possession proof and upgrades older
read-only enrollments. Reset-marked profiles remain revoked and receive the
specific recovery directive; their original credential is never replaced. If an open session still reports read-only access, sign out and
sign in online to obtain the current permission.
This update includes Staff, monthly personal-training invoices, combined member
payments and salary-plus-collected-fee payouts. It also includes compact login/
dashboard layouts, staff NFC/manual attendance with its own dashboard panel,
Male/Female member profiles and daily counts, permanent removal from both member
lists while retaining history, and review/retry for retained sync transactions.
Native schema 13 preserves existing records and queued transactions on upgrade.
Version 0.1.8 adds configurable admission fees, automatic membership and admission
invoices at registration, visible dues, Receive payment and Pay salary shortcuts.
The latest update aligns deletion confirmation checkboxes, adds Administrator
permanent staff deletion from active/inactive lists with retained payment history, and displays larger male/female
attendance counts at the top of a dashboard that fills the available height.
The NFC page has a larger amber card, spacious reader panel and larger scan
controls. Deleted staff remain in **Show deleted staff** for history and final
payments; they cannot be edited or reactivated.
Shared records require server migrations 6–10 and the matching schema 12 API. Production
deployment status is recorded in the delivery guide. Upgrade every desktop sharing the gym. See
[staff payments](STAFF.md) and [deployment](DELIVERY.md).
All gym modules use the native HTTPS worker after online sign-in, with bounded
automatic retries and a manual action in Settings. Shared download preserves
atomic financial/stock groups and refuses conflicting local history. Deploy the
updated protocol-2 source before acceptance. Same-computer online backup recovery
is implemented; live recovery acceptance, general conflict review and large/legacy
bootstrap remain release work. See [restore recovery](RESTORE_RECOVERY.md).

After a verified online login, **Continue offline** uses this OS user's vault
grant for up to seven days, including application restart. Signing out removes
that grant. Missing/changed credentials, account mappings, expiry, clock rollback
or a restored backup keep access locked and retain local records. Revocation
cannot be checked while offline; connect/sign in to obtain current permissions.
Network outages retain transactional SQLite records and pending changes. Gym
sync retries while the online session is valid. An open app renews its session
using rotating credentials held only in native memory, rechecking the online
identity and server enrollment before extending access. A refusal locks access
and removes offline approval; an outage never extends an unverified session.
After token expiry during an outage, use Continue offline. An offline restart
needs another online sign-in before syncing. Real native production HTTPS and
actual outage/reconnect acceptance remain unfinished.

The application data directory is `~/.local/share/lk.armstrong.fitness/` under
the standard XDG layout. Package removal does not remove gym data or OS vault
items. Export a backup from Settings and keep a copy off the computer.

Package creation, archive contents and dynamic-library resolution are verified on
the build host. Real Linux webview local forms, staff attendance, gender counts,
finance receipts and process restart passed in an isolated database. Production login/keyring/network acceptance must
still be completed in a normal desktop session.
Verify the package checksum with `sha256sum -c SHA256SUMS-LINUX` before installation.
The release includes a separate Linux checksum file beside the Arch package.

Source rebuild:

```sh
cd Client
npm ci
npm run desktop:arch:build
```

The builder uses locked Rust dependencies and the `desktop`, `custom-protocol`
and `packaged-auth` features, plus the Linux window configuration. Its release
build includes no smoke commands. See Tauri's official
[Linux prerequisites](https://v2.tauri.app/start/prerequisites/#linux).
