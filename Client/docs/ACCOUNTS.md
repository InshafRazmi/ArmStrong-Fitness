# Application account access

The approved `armstrong@gmail.com` account is the Administrator for ArmStrong.
`armstaff@gmail.com` is confirmed and approved as **ArmStrong Staff**, a Standard
user. Its password is the one configured in Supabase Auth; approval does not
change it. The live API advertises the required account-policy version.
Other approved gym logins are displayed as **Standard user**. The existing
protocol/database role is called `Reception`; it creates no employee, trainer,
salary or staff-attendance profile.

| Task | Administrator | Standard user |
| --- | --- | --- |
| Add/edit members and link member cards | Yes | Yes |
| Member/staff NFC and manual attendance | Yes | Yes |
| Receive payments, partial collections and receipts | Yes | Yes |
| Allocate saved member credit | Yes | Yes |
| Renew membership, including unpaid renewal | Yes | Yes |
| Individual prices, invoices, receipts and member balances | Yes | Yes |
| Income dashboard cards and financial charts | Yes | Hidden |
| Reports and financial summary exports | Yes | No |
| Plan prices, arbitrary membership dates and paper opening records | Yes | No |
| Expenses, inventory, payroll and payment reversals | Yes | No |
| Permanent deletion, account approval and backups | Yes | No |

Standard renewals use the selected package's inclusive dates. The native app
refuses a changed duration before saving. The API checks permitted row effects,
package prices/dates, invoice links and authenticated actor references before
the existing transactional finance/history validation. Unknown native commands
and private transaction tables require Administrator access.

The restricted snapshot keeps operational member amounts, removes expenses,
retail, payroll, staff NIC/salary/earnings, other account listings and private
conflict payloads. New top-level snapshot fields stay private until reviewed.
Member creation history remains available for sorting. Role changes clear the
previous UI snapshot and close private screens. Offline grants retain their
verified role; an old Administrator grant cannot survive demotion or an owner
email change, and a Standard grant cannot become Administrator locally.

The synchronization engine still retains complete gym history on the approved
workstation. This feature controls application screens, native commands and
authorized server writes; it does not encrypt a separate database for each app
login or protect records from someone who controls the operating-system account.
Existing transaction request IDs, actor attribution and retained-operation rules
are preserved. A different account cannot transmit another actor's pending
transactions; synchronize before switching accounts when possible.

## Account and computer approval

An Auth sign-up does not grant gym access. Create and confirm the email/password
identity in the selected Supabase Auth project, then approve it through a
controlled owner session. Ordinary API credentials cannot assign roles.

In `server/`, keep the existing owner connection and Administrator credentials in
the ignored `.env`. Create an ignored `.env.standard-account` containing:

```dotenv
STANDARD_ACCOUNT_EMAIL=person@example.com
STANDARD_ACCOUNT_NAME=Reception login
```

Review, then apply the fixed Standard role:

```sh
npm run accounts:check
npm run accounts:approve
```

The command verifies the Administrator online before SQL, uses verified database
TLS, refuses another gym's identity and never accepts a target role or user UUID.
It leaves the Auth password unchanged and prints only registration state. The
owner-only SQL function cannot be executed by public/Auth/API runtime roles.
Reapproval/reactivation is explicit; unapproved or inactive registrations stay
locked. The owner account cannot be registered as Standard through this command.

Both approved accounts can sign in on a fresh computer with their own email and
password. Production migration 14 is activated. No prior Administrator sign-in is
required. First sign-in needs internet, and a new native installation downloads
the existing gym history before Standard users save changes. Standard sign-in
cannot reactivate a revoked computer, enable an existing read-only computer or
replace another computer's possession proof. Card UIDs never grant app access.

The hosted website also accepts either approved account on a fresh browser or
device. Its first approved sign-in initializes the server-owned web writer;
the browser receives no desktop device proof. Website access needs internet.

## Deployment

The source change requires server migration **12**,
`20261016100913_restricted_application_accounts.sql`, and the updated API.
Migration 12 is applied and restricted-runtime readiness verified in production
as of 2026-10-16. The selected account is approved and the live API advertises
`accountPolicyVersion: 1`. Arch Linux 0.1.16 is built/verified under
`Client/dist-linux/v0.1.16/`; Windows 0.1.16 packaging is in progress.
The private per-gym account policy binds the actual owner identity and confirmed
email; unrelated gyms retain their existing policy. Finance protocol/native
SQLite schema stays **12** and existing business data is retained.

Deploy the migration before the API: startup checks require the narrow role
lookup function. Updated Standard enrollment replies carry `accountPolicyVersion:
1`; new desktops refuse Standard sign-in against an older API. Existing owner
Administrator sign-in remains compatible during rollout. Build/install the new
Windows version after the coordinated server update; published **v0.1.15** still
has its original Administrator-only desktop login.

Migration **14**, `20261016150103_approved_accounts_new_computers.sql`, removes
the earlier requirement for an Administrator to enroll a Standard user's fresh
computer first. It preserves existing roles, revocations and financial history.
The hosted website additionally requires migration 13 and the website API/origin
configuration. Migration 14 is committed and both actual approved identities passed rollback-only
fresh-device SQL enrollment checks in production. No test registrations remain.
Website migration 13 and the website API are still pending deployment.

Verify the deployed `/v2/health` includes `accountPolicyVersion: 1` and
`businessSchemaVersion: 12`. Test first sign-in on separate fresh profiles using
each approved account directly, then synchronize. Test member creation,
a partial collection and receipt, renewal, attendance, and denied private
screens/commands. Existing actor-owned pending transactions must synchronize
under their original account before switching where possible.

Current verification uses isolated SQLite, real Linux webviews and an isolated
PostgreSQL/API test. Reader input and the UI test's account grant are simulated;
the SQL test mocks Auth while exercising real role functions and financial
transactions. Physical Windows/reader/printer acceptance remains separate.
