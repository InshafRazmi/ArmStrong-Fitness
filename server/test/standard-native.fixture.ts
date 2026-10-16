import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {authorizeStandardBatch} from '../src/account-access.ts';
import {parseBatch,stateFrom,applyChanges} from '../src/business-protocol.ts';

test('real native Standard-user batches preserve registration, payment, renewal, receipts and attendance',async()=>{
  assert.ok(process.env.ARMSTRONG_STANDARD_FIXTURE_PATH,'Generate the native Standard-account fixture first');
  const fixture=JSON.parse(await readFile(process.env.ARMSTRONG_STANDARD_FIXTURE_PATH,'utf8'));
  const batches=fixture.batches.map(parseBatch);
  const first=batches.findIndex((b:any)=>b.changes.some((c:any)=>c.table==='members'));
  assert.ok(first>0,'Administrator baseline precedes Standard operations');
  const state=stateFrom([]);
  for(const [index,batch] of batches.entries()){
    if(index>=first) authorizeStandardBatch(batch,state,batch.actorSubject!);
    applyChanges(state,batch.changes);
  }
  assert.equal(state.get('members')!.size,1);
  assert.equal(state.get('payments')!.size,2);
  assert.equal(state.get('payment_receipts')!.size,2);
  assert.equal(state.get('membership_periods')!.size,2);
  assert.equal(state.get('attendance')!.size,1);
  const payment=batches.find((b:any)=>b.changes.some((c:any)=>c.table==='payments'));
  const spoofed=structuredClone(payment);
  spoofed.changes.find((c:any)=>c.table==='audit').after.actor_user_id='forged-account';
  assert.throws(()=>authorizeStandardBatch(spoofed,state,payment.actorSubject!),{code:'administrator_required'});
  const privateBatch=batches.find((b:any)=>b.changes.some((c:any)=>c.table==='expenses'));
  assert.throws(()=>authorizeStandardBatch(privateBatch,state,payment.actorSubject!),{code:'administrator_required'});
});
