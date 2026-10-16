# Reception and PDF reports

Members provides three row actions: **Receive**, **Quick look** and **More (⋮)**.
Receive opens a shared window with **Receive payment** and **Renew membership**
modes. Payment mode collects saved dues or advance credit without changing dates;
it also offers **Use saved credit toward an invoice**. Renewal opens the same
checkout available from Payments and the dashboard expiry list. Switching modes
retains the unsaved draft for each mode and does not save anything by itself.

More contains **Edit member**, **Membership dates/history** and **Delete permanently**.
Existing native permissions and deletion confirmation still apply.
Quick look, also opened by clicking a member's name, shows a side panel with
Overview, Memberships, Payments and Attendance tabs. It includes contacts, NFC,
trainer, joining/creation dates, available original opening records, current
balances, saved history and receipt viewing/printing. Viewing details creates
no payments or changes to membership dates.

**Columns** opens a checkbox dialog. Select fields and press **Apply columns**;
**Cancel** keeps the previous selection, and **Reset to default** resets the draft
until applied. Member and Actions are always visible. The desktop remembers
choices on this computer in a separate preference database. Preferences do not
change reports, member records, financial totals, business backups or sync.

The checkout suggests the member's latest active paid plan. An unexpired or
scheduled membership continues on the following day; an expired membership
starts today. Start and last-valid dates remain editable and use the existing
inclusive calendar-month calculation. The saved plan version and latest period
are checked again by the native save operation.

**Renew & receive** saves the new period, invoice, payment, allocations and saved
receipt together. Money goes to the new renewal first, followed by previous dues
explicitly selected in the window. Partial payments leave a balance; extra money
remains credit. The saved receipt opens automatically. **Renew only — pay later**
creates the period and unpaid invoice without a payment. Existing saved credit
continues to use Allocate credit; it is not silently spent by a renewal.

The dashboard Income trend shows actual payment cash effects and retail sales
for 7 or 30 Colombo business days, including reversals. Hover, focus or select a
point to see its daily amount. Memberships expiring has separate Expiring soon
and Already expired views, with every matching member in a scrollable region.

Members can filter by status, plan and payment balance and sort names, creation
dates, expiry dates and amounts due in either direction. Created means the first
saved member-creation audit timestamp, not the original joining date. Missing
creation timestamps show a dash and sort last. Payments adds member/date/method/
status filters and sorting by creation date, signed amount or member name.
Balances and allocation history remain current saved history; invoice and
payment filters only change their displayed lists.

NFC attendance shows a green Connected indicator for a detected reader and a red
No connection indicator when detection is unavailable. A short Checking
connection state is shown during startup. Card presence is independent of
reader connection. Reader/service details remain available in Settings.

All seven Reports exports produce branded A4 PDFs: Attendance, Membership,
Total membership details, Income, Inventory, Expense and Audit. Every export opens the native Save As
dialog with a suggested `.pdf` filename. Choose the folder and filename each
time. Cancelling creates no report file or success message. Existing filenames
require the system dialog's overwrite confirmation. A write failure retains the
previous report; exports never alter business history.

Total membership details is a complete current register, independent of the
selected date range. It includes all members on file, including archived profiles,
original joining dates, contact details, the same selected membership shown in
Members, period dates/fee and current account dues and credit. Summary counts and
a current-member breakdown by plan are included. Active membership totals include
expiring memberships. Account balances include other invoices and are not inferred
from plan fees or prior paper payments. The ordinary Membership report keeps its
existing date-filtered period history.

PDFs use a single native snapshot for rows and totals, bundled Unicode
fonts, the existing gym logo, repeated table headings and page numbers. Memberships
include overlapping periods and today's status; inventory is current stock.
Income and expense calculations retain posted reversal dates and void history.
Audit PDFs retain full before/after values, including entries spanning pages.

Native Save As dialog interaction on Windows and physical printing remain
platform acceptance checks. Generated PDF content can be checked locally with
`npm run test:ui`. The native core tests cover payment rollback/replay and report
file validation/replacement; desktop smoke uses an isolated SQLite database.

## Try the native test UI

From `Client`, run `npm run ui:preview` to build and open a separate native
window with 24 sample members. The sample profile uses its own temporary SQLite
database; real gym records and the installed application's login are untouched.
The preview opens on Dashboard with **NFC DEMO · SAMPLE RECORDS** controls.
Choose any page and press **Tap member card** or **Tap staff card** to see the
same global confirmation and actual attendance changes in this sample database.
**Tour all pages** demonstrates a member tap on all ten screens; **Stop tour**
or clicking navigation stops the tour. Each click represents a new card tap,
and normal check-in/out and quick-repeat rules apply. Only reader input is
simulated; the app-wide listener and native SQLite saves are real. These demo
controls are excluded from the packaged application.

Member/card `TEST-0001` is available for manual attendance entry. Try Receive →
Renew membership in Members, or Renew on a dashboard expiry row. Switch the income graph period, filter/sort
Members and Payments, and choose any of the seven PDF exports in Reports.

Use `npm run ui:preview -- --open` to reopen the last prepared sample profile
without rebuilding or discarding your test changes. Running `npm run ui:preview`
again prepares a fresh sample profile. The window title identifies it as a test
UI, and the regular local-test notice remains visible. Native Save As writes real
PDF files wherever you choose. Do not enter real credentials or records in this
temporary sample profile. Packaged-auth builds exclude the sample seeding code.
