import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { applyChanges, parseBatch, stateFrom } from '../src/business-protocol.ts';

test('native member card reassignment preserves deleted profile, attendance, payments and immutable requests', async () => {
  assert.ok(process.env.ARMSTRONG_MEMBER_CARD_REUSE_FIXTURE_PATH, 'Generate the native member card reuse fixture first');
  const batches = JSON.parse(await readFile(process.env.ARMSTRONG_MEMBER_CARD_REUSE_FIXTURE_PATH, 'utf8'));
  const state = stateFrom([]);
  for (const request of batches) applyChanges(state, parseBatch(request).changes);
  const removedId = [...state.get('member_deletions')!.keys()][0];
  const original = state.get('members')!.get(removedId)!;
  const replacement = [...state.get('members')!.values()].find(m => m.id !== removedId)!;
  assert.equal(original.nfc_id, 'REUSE-CARD');
  assert.equal(replacement.nfc_id, original.nfc_id);
  assert.equal(replacement.archived_at, null);
  const cards = [...state.get('nfc_cards')!.values()];
  assert.equal(cards.length, 2);
  assert.notEqual(cards.find(c => c.member_id === removedId)!.revoked_at, null);
  assert.equal(cards.find(c => c.member_id === replacement.id)!.revoked_at, null);
  assert.equal(state.get('attendance')!.size, 2);
  assert.deepEqual(new Set([...state.get('attendance')!.values()].map(e => e.member_id)), new Set([removedId, replacement.id]));
  for (const table of ['payments', 'invoices']) assert.ok([...state.get(table)!.values()].every(r => r.member_id === removedId));
  assert.equal(state.get('payments')!.size, 1);
  assert.equal(state.get('payment_receipts')!.size, 1);
  assert.equal(state.get('payment_allocations')!.size, 1);
});
