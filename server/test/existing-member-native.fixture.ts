import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { applyChanges, parseBatch, stateFrom } from '../src/business-protocol.ts';

test('native paper records retain history and synchronize only opening dues and later real collections', async () => {
  assert.ok(process.env.ARMSTRONG_EXISTING_MEMBER_FIXTURE_PATH, 'Generate the native existing-member fixture first');
  const fixture = JSON.parse(await readFile(process.env.ARMSTRONG_EXISTING_MEMBER_FIXTURE_PATH, 'utf8'));
  const state = stateFrom([]);
  for (const request of fixture.requests) applyChanges(state, parseBatch(request).changes);
  assert.equal(state.get('members')!.size, 2);
  const entries = [...state.get('audit')!.values()].filter(row => row.entity === 'existing_member');
  assert.equal(entries.length, fixture.expected.paperEntries);
  const history = JSON.parse(String(entries.find(row => row.entity_id === fixture.expected.memberId)!.after_json));
  assert.equal(history.joinedOn, '2024-01-15');
  assert.equal(history.membershipPaidMinor, 300025);
  assert.equal(history.admissionPaidMinor, 150000);
  assert.equal(history.reference, 'Book 1, page 12');
  assert.equal(history.openingDueMinor, 200025);
  const member = state.get('members')!.get(fixture.expected.memberId)!;
  assert.equal(member.joined_on, history.joinedOn);
  const period = state.get('membership_periods')!.get(history.membershipPeriodId)!;
  assert.equal(period.price_minor, history.membershipFeeMinor);
  assert.equal(period.starts_on, history.startsOn);
  assert.equal(period.ends_on, history.endsOn);
  const invoices = [...state.get('invoices')!.values()];
  assert.equal(invoices.length, 1, 'fully paid paper fees generate no new invoice');
  assert.equal(invoices[0].membership_period_id, null);
  assert.equal(invoices[0].amount_minor, history.openingDueMinor);
  assert.ok(String(state.get('invoice_details')!.get(String(invoices[0].id))!.description).startsWith('Opening balance'));
  assert.equal(state.get('payments')!.size, 1);
  assert.equal(state.get('payment_receipts')!.size, 1);
  assert.equal(state.get('training_charges')!.size, 0);
  const income = [...state.get('payments')!.values()].reduce((sum, row) => sum + Number(row.amount_minor), 0);
  const allocated = [...state.get('payment_allocations')!.values()].reduce((sum, row) => sum + Number(row.amount_minor), 0);
  assert.equal(income, fixture.expected.incomeMinor);
  assert.equal(Number(invoices[0].amount_minor) - allocated, fixture.expected.outstandingMinor);
  const last = parseBatch(fixture.requests.at(-1));
  const audit = last.changes.find(change => change.table === 'audit' && change.after.entity === 'existing_member')!;
  assert.throws(() => parseBatch({ ...last, changes: [{ ...audit, before: audit.after, after: { ...audit.after, after_json: '{}' } }] }), /immutable_business_history/);
  const saved = stateFrom([...state].flatMap(([table_name, rows]) => [...rows].map(([record_id, data]) => ({ table_name, record_id, data }))));
  applyChanges(state, last.changes);
  assert.deepEqual(state, saved, 'identical baseline delivery preserves all balances and history');
  const memberChange = last.changes.find(change => change.table === 'members')!;
  assert.throws(() => applyChanges(state, [{ ...memberChange, after: { ...memberChange.after, name: 'Changed paper record' } }]), /business_revision_conflict/);
  const duplicateId = randomUUID();
  const duplicateInvoice = { ...invoices[0], id: duplicateId, membership_period_id: history.membershipPeriodId, amount_minor: period.price_minor };
  const duplicateDetails = { ...state.get('invoice_details')!.get(String(invoices[0].id))!, invoice_id: duplicateId, number: `AF-I-${duplicateId}` };
  assert.throws(() => applyChanges(state, parseBatch({ ...last, operationId: randomUUID(), changes: [
    { table: 'invoices', id: duplicateId, before: null, after: duplicateInvoice },
    { table: 'invoice_details', id: duplicateId, before: null, after: duplicateDetails },
  ] }).changes), /paper_membership_already_carried_forward/, 'an older client cannot bill the full imported period again');
});
