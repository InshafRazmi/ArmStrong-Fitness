import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {authorizeStandardBatch,authorizeStandardShape} from '../src/account-access.ts';
import {stateFrom,type Batch,type Row} from '../src/business-protocol.ts';
import {registerStandardAccount} from '../src/registration.ts';

const request=(table:string,after:Row,before:Row|null=null):Batch=>({protocolVersion:2,operationId:randomUUID(),deviceId:randomUUID(),actorSubject:randomUUID(),operationIds:[],changes:[{table,id:String(after.id),before,after}]});
test('Standard API authority refuses private modules, destructive history, reversals and unknown tables',()=>{
  for(const table of ['gym_settings','admission_settings','plans','trainers','staff_payouts','expenses','expense_voids','products','sales','stock_movements','member_deletions','staff_deletions','payment_reversal_details','allocation_reversals','roles','future_table']){
    assert.throws(()=>authorizeStandardShape(request(table,{id:randomUUID()})),{code:'administrator_required'},table);
  }
  assert.throws(()=>authorizeStandardShape(request('payments',{id:randomUUID(),reverses_id:'previous'})),{code:'administrator_required'});
  assert.throws(()=>authorizeStandardShape(request('members',{id:randomUUID(),archived_at:'2026-10-01',archived_by_user_id:'actor'})),{code:'administrator_required'});
  assert.throws(()=>authorizeStandardShape(request('membership_periods',{id:'period'},{id:'period'})),{code:'administrator_required'});
  assert.throws(()=>authorizeStandardShape(request('audit',{id:randomUUID(),entity:'existing_member',action:'create existing_member'})),{code:'administrator_required'},'Cannot forge authoritative paper opening records through audit');
});
test('Standard identity references cannot impersonate the owner email or another subject',()=>{
  const subject=randomUUID(),state=stateFrom([]);
  const batch=request('users',{id:subject,subject,email:'standard@example.test'});
  authorizeStandardBatch(batch,state,subject,'standard@example.test');
  for(const patch of [{subject:randomUUID()},{email:'armstrong@gmail.com'}]){
    const bad=structuredClone(batch);Object.assign(bad.changes[0].after,patch);
    assert.throws(()=>authorizeStandardBatch(bad,state,subject,'standard@example.test'),{code:'administrator_required'});
  }
});
test('Standard renewals require current package price, exact inclusive dates and a matching new invoice',()=>{
  for(const [start,end] of [['2026-01-31','2026-02-28'],['2024-01-31','2024-02-29'],['2026-10-01','2026-10-31']]){
    const state=stateFrom([]);state.get('plans')!.set('plan',{id:'plan',name:'Monthly',active:1,duration_months:1,price_minor:300000});
    const batch=request('membership_periods',{id:'period',member_id:'member',plan_id:'plan',plan_name:'Monthly',price_minor:300000,starts_on:start,ends_on:end});
    batch.changes.push({table:'invoices',id:'invoice',before:null,after:{id:'invoice',member_id:'member',membership_period_id:'period',sale_id:null,amount_minor:300000}});
    authorizeStandardBatch(batch,state,batch.actorSubject!);
    for(const patch of [{price_minor:1},{ends_on:'2027-12-31'},{plan_name:'Unauthorized package'}]){
      const bad=structuredClone(batch);Object.assign(bad.changes[0].after,patch);
      assert.throws(()=>authorizeStandardBatch(bad,state,bad.actorSubject!),{code:'administrator_required'});
    }
    assert.throws(()=>authorizeStandardBatch({...batch,changes:[batch.changes[0]]},state,batch.actorSubject!),{code:'administrator_required'});
  }
});
test('Standard registration is owner-authorized, fixed-role, read-only by default and cannot assign another gym',async()=>{
  const actor=randomUUID(),gym=randomUUID(),user=randomUUID();const queries:string[]=[];
  const client={async query(sql:string){queries.push(sql);return{rows:sql.startsWith('SELECT role')?[{role:'Administrator'}]:sql.startsWith('SELECT id FROM auth.users')?[{id:user}]:sql.startsWith('SELECT gym_id')?[]:sql.startsWith('SELECT armstrong.approve_standard_account')?[{approval:{state:'created',role:'Reception'}}]:[]}}};
  const input={gymId:gym,email:'standard@example.test',name:'Standard user'};
  assert.deepEqual(await registerStandardAccount(client,actor,input),{state:'create',role:'Reception'});
  assert.ok(queries.every(sql=>/^(BEGIN|SELECT|COMMIT)/.test(sql)));
  assert.ok(!queries.some(sql=>sql.includes('approve_standard_account')));
  queries.length=0;
  assert.deepEqual(await registerStandardAccount(client,actor,input,true),{state:'created',role:'Reception'});
  assert.ok(queries.some(sql=>sql.includes('approve_standard_account')));
  await assert.rejects(registerStandardAccount(client,actor,{...input,email:'armstrong@gmail.com'},true));
  const denied={async query(sql:string){return{rows:sql.startsWith('SELECT role')?[{role:'Reception'}]:[]}}};
  await assert.rejects(registerStandardAccount(denied,actor,input,true),/Administrator/);
});
