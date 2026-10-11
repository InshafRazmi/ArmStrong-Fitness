# Existing members from paper records

Sign in as Administrator and open **Members → Add existing member**.

1. Enter the member's name, gender, phone, original joining date and optional
   email/NFC card.
2. Select their current membership package and copy its original start and
   expiry dates. Enter the fee actually agreed in the book, even if the package
   costs a different amount today. Use **No membership — details only** when
   there is no membership to carry forward.
3. Enter the membership and admission amounts already paid. The agreed admission
   fee is the historical amount for this person. Copy zero if it was waived;
   today's admission setting does not add another charge.
4. Add the book page or receipt reference, review **Due to pay**, and save.

For a membership fee of Rs. 5,000.50 with Rs. 3,000.25 already paid, the opening
membership due is Rs. 2,000.25. A fully paid admission fee adds no opening due.
Fully paid members create no opening invoice; unpaid fees create only the
remaining admission/membership balances.

Already-paid amounts are historical records. They do not create a new cash
payment, receipt, income or trainer earnings. Collect money received after entry
through the normal **Receive** action and select the saved opening invoices.
That collection reduces dues and issues its normal receipt on the collection
date. Renew later memberships through **Renew membership** as usual.

Use **Membership dates → Paper records** to review the original fees, amounts
paid, opening dues and reference. This section retains the balances at entry;
Members and Payments show current dues after later collections. The saved paper
entry is immutable audit history. Membership-specific invoicing refuses a second
full invoice for its imported period. Exact retries do not repeat the entry;
another record with the same name/phone or assigned NFC card is refused.

This is individual manual entry of member details, the selected membership and
opening balances. It does not import Excel/scans, complete historical attendance,
or individual past receipts. No real paper-book member data is included with the
implementation. The existing schema-12 backend, synchronization and validated
backups retain the entry without a new database migration.

Version 0.1.12 includes this entry form. Deploy the updated API validation guard, which refuses
an older client's attempt to invoice the complete imported membership again.
The entry itself uses the existing synchronization contract. The implementation
uses schema 12 without a migration. See [delivery status](DELIVERY.md) for
installer publication and API deployment verification.
