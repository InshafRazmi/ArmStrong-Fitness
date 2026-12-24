import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildWebCommand, businessDate, packageEnd, webCommand } from '../src/web-commands.ts';
import { stateFrom, applyChanges } from '../src/business-protocol.ts';
import { authorizeStandardBatch } from '../src/account-access.ts';

const actor={userId:randomUUID(),name:'Approved staff',email:'staff@example.invalid',role:'Reception',gymId:randomUUID(),deviceId:randomUUID()};
const now=new Date('2026-10-16T04:00:00.000Z'),planId=randomUUID();
function baseline(){return stateFrom([
  {table_name:'plans',record_id:planId,data:{id:planId,name:'Monthly',duration_months:1,price_minor:600050,active:1,version:1}},
  {table_name:'gym_settings',record_id:'1',data:{id:1,name:'Synthetic gym',location:'Matale',phone:'',email:'',version:1}},
  {table_name:'admission_settings',record_id:'1',data:{id:1,amount_minor:50000,version:1}},
]);}
function execute(state:ReturnType<typeof baseline>,command:string,payload:unknown,time=now,requestId=randomUUID()){
  const input=webCommand({requestId,command,payload:typeof payload==='function'?payload(requestId):payload});
  const built=buildWebCommand(structuredClone(state),actor,input,time);
  if(built.batch){authorizeStandardBatch(built.batch,state,actor.userId,actor.email);applyChanges(state,built.batch.changes);}
  return built.result;
}
const registration=(id:string)=>({gender:'Female',trainerId:null,trainerVersion:null,member:{requestId:id,name:'Synthetic member',phone:'0771234567',email:'',nfcId:'web-card',planId,planVersion:1,startsOn:'2026-10-16',expectedAdmissionMinor:50000}});
test('website Standard registration, exact minor-unit invoices, partial collection, saved credit and immutable receipt effects use the native journal contract',()=>{
  const state=baseline(),created=execute(state,'register_member',registration),memberId=created.id;
  assert.equal(state.get('members')!.get(String(memberId))!.nfc_id,'WEB-CARD');
  assert.equal(state.get('membership_periods')!.values().next().value!.ends_on,'2026-11-15');
  const invoices=[...state.get('invoices')!.values()];
  assert.equal(invoices.reduce((n,i)=>n+Number(i.amount_minor),0),650050);
  const paid=execute(state,'receive_payment',(id:string)=>({payment:{requestId:id,memberId,amountMinor:700000,method:'Cash',invoiceId:null},invoiceIds:invoices.map(i=>i.id)}));
  const receipt=JSON.parse(String(state.get('payment_receipts')!.get(String(paid.id))!.snapshot_json));
  assert.equal(receipt.unallocatedAtIssueMinor,49950);
  assert.equal(receipt.allocations.reduce((n:number,a:any)=>n+a.amountMinor,0),650050);
  const renewed=execute(state,'renew_membership',(id:string)=>({renewal:{requestId:id,memberId,planId,planVersion:1,expectedLastPeriodId:[...state.get('membership_periods')!.keys()][0],startsOn:'2026-11-16',endsOn:'2026-12-15'},payment:null}));
  const invoice=[...state.get('invoices')!.values()].find(i=>i.membership_period_id===renewed.id)!;
  execute(state,'allocate_payment',(id:string)=>({requestId:id,paymentId:paid.id,invoiceId:invoice.id,amountMinor:49950}));
  assert.equal(JSON.parse(String(state.get('payment_receipts')!.get(String(paid.id))!.snapshot_json)).unallocatedAtIssueMinor,49950,'Saved issue-time receipt is immutable');
  assert.throws(()=>execute(state,'allocate_payment',(id:string)=>({requestId:id,paymentId:paid.id,invoiceId:invoice.id,amountMinor:1})),{code:'allocation_changed'});
});
test('website refuses stale master/plan/admission versions, duplicate cards and forged command fields before a commit',()=>{
  const state=baseline(),first=execute(state,'register_member',registration);
  assert.throws(()=>execute(state,'register_member',registration),{code:'card_already_assigned'});
  assert.throws(()=>execute(state,'register_member',(id:string)=>({...registration(id),member:{...registration(id).member,nfcId:'other-card',planVersion:2}})),{code:'plan_changed'});
  assert.throws(()=>execute(state,'register_member',(id:string)=>({...registration(id),member:{...registration(id).member,nfcId:'other-card',expectedAdmissionMinor:0}})),{code:'admission_changed'});
  const edit={member:{id:first.id,version:1,name:'Renamed',phone:'0772222222',email:'',nfcId:'new-card'},gender:'Female',genderVersion:1,trainerId:null,trainerVersion:null,assignmentVersion:null};
  execute(state,'update_member',edit);
  assert.throws(()=>execute(state,'update_member',edit),{code:'member_changed'});
  assert.throws(()=>webCommand({requestId:randomUUID(),command:'receive_payment',payload:{},role:'Administrator'}),{code:'invalid_fields'});
  for(const command of ['sql','push_business','delete_member','reverse_payment','save_plan'])assert.throws(()=>webCommand({requestId:randomUUID(),command,payload:{}}),{code:'web_command_not_allowed'});
});
test('a partial renewal pays the new membership invoice before selected previous dues',()=>{
  const state=baseline(),created=execute(state,'register_member',registration),memberId=created.id;
  const previous=[...state.get('invoices')!.keys()];
  const renewed=execute(state,'renew_membership',(id:string)=>({renewal:{requestId:id,memberId,planId,planVersion:1,expectedLastPeriodId:[...state.get('membership_periods')!.keys()][0],startsOn:'2026-11-16',endsOn:'2026-12-15'},payment:{amountMinor:100000,method:'Cash',invoiceIds:previous}}));
  const payment=[...state.get('payments')!.values()][0];
  const allocation=[...state.get('payment_allocations')!.values()][0];
  const invoice=state.get('invoices')!.get(String(allocation.invoice_id))!;
  assert.equal(invoice.membership_period_id,renewed.id);
  assert.equal(allocation.amount_minor,100000);
  assert.equal(payment.amount_minor,100000);
  assert.equal(state.get('payment_allocations')!.size,1,'Previous dues receive none of the partial renewal collection');
});
test('website attendance uses server Colombo dates, ignores a held-card duplicate and preserves member gender',()=>{
  const state=baseline(),created=execute(state,'register_member',registration);
  const input=(id:string)=>({requestId:id,memberOrCard:'web-card',source:'NFC'});
  const first=execute(state,'record_attendance',input);
  assert.equal(first.type,'Check-in');
  assert.equal(execute(state,'record_attendance',input,new Date(now.getTime()+1000)).duplicate,true);
  assert.equal(execute(state,'record_attendance',input,new Date(now.getTime()+120_000)).type,'Check-out');
  assert.equal(state.get('attendance')!.size,2);
  assert.equal(state.get('member_profiles')!.get(String(created.id))!.gender,'Female');
  assert.equal(businessDate(new Date('2026-10-16T18:30:00Z')),'2026-10-17');
  assert.equal(packageEnd('2026-01-31',1),'2026-02-28');
  assert.equal(packageEnd('2028-01-31',1),'2028-02-29');
});

function attendanceFixture(staff:boolean) {
  const state=baseline();
  const people=[0,1].map(index=>{
    const card=`${staff?'STAFF':'MEMBER'}-CARD-${index}`;
    if(!staff) {
      const created=execute(state,'register_member',(id:string)=>({...registration(id),member:{...registration(id).member,nfcId:card}}));
      return {id:created.id,card};
    }
    const id=randomUUID(),cardId=randomUUID();
    state.get('trainers')!.set(id,{id,name:'Synthetic staff',phone:'0771234567',nic:`90000000${index}V`,salary_minor:0,training_fee_minor:0,active:1,version:1});
    state.get('staff_nfc_cards')!.set(cardId,{id:cardId,trainer_id:id,uid:card,assigned_at:now.toISOString(),revoked_at:null});
    return {id,card};
  });
  const input=(person=people[0],source='NFC')=>(id:string)=>({requestId:id,[staff?'staffOrCard':'memberOrCard']:source==='NFC'?person.card:person.id,source});
  return {state,people,input,command:staff?'record_staff_attendance':'record_attendance',table:staff?'staff_attendance':'attendance'};
}

for(const staff of [false,true]) {
  const label=staff?'staff':'member';
  test(`website ${label} NFC guard lasts exactly two minutes per person after both check-in and check-out`,()=>{
    const {state,people,input,command,table}=attendanceFixture(staff);
    const at=(elapsed:number)=>new Date(now.getTime()+elapsed);
    const first=execute(state,command,input());
    assert.equal(first.type,'Check-in');
    assert.equal(execute(state,command,input(people[1]),at(1)).type,'Check-in','Another card works immediately');
    const before=JSON.stringify([...state.get(table)!.values()]);
    for(const elapsed of [0,2000,60_000,119_999]) {
      const duplicate=execute(state,command,input(),at(elapsed));
      assert.equal(duplicate.duplicate,true);
      assert.equal(duplicate.id,first.id);
    }
    assert.equal(JSON.stringify([...state.get(table)!.values()]),before,'Repeated taps leave attendance untouched');
    const ignoredRequest=randomUUID();
    assert.equal(buildWebCommand(structuredClone(state),actor,webCommand({requestId:ignoredRequest,command,payload:input()(ignoredRequest)}),at(119_999)).batch,null,'Ignored taps produce no journal changes');
    const second=execute(state,command,input(),at(120_000));
    assert.equal(second.type,'Check-out','Repeated taps do not restart the timer');
    assert.equal(execute(state,command,input(),at(239_999)).duplicate,true);
    assert.equal(execute(state,command,input(),at(240_000)).type,'Check-in');
    assert.equal(state.get(table)!.size,4);
  });
  test(`website ${label} NFC guard spans Colombo midnight`,()=>{
    const {state,input,command,table}=attendanceFixture(staff);
    const midnight=new Date('2026-10-16T18:29:59.000Z');
    const first=execute(state,command,input(),midnight);
    for(const elapsed of [1000,119_999]) {
      const duplicate=execute(state,command,input(),new Date(midnight.getTime()+elapsed));
      assert.equal(duplicate.duplicate,true);
      assert.equal(duplicate.id,first.id);
    }
    assert.equal(state.get(table)!.size,1);
    const next=execute(state,command,input(),new Date(midnight.getTime()+120_000));
    assert.equal(next.type,'Check-in','New business days retain their daily attendance rule');
    assert.equal(state.get(table)!.get(String(next.id))!.business_on,'2026-10-17');
  });
  test(`website manual ${label} attendance works during the NFC guard without clearing it`,()=>{
    const {state,input,command}=attendanceFixture(staff);
    const first=execute(state,command,input());
    assert.equal(execute(state,command,input(undefined,'Manual'),new Date(now.getTime()+1000)).type,'Check-out');
    const duplicate=execute(state,command,input(),new Date(now.getTime()+119_999));
    assert.equal(duplicate.duplicate,true);
    assert.equal(duplicate.id,first.id);
    assert.equal(execute(state,command,input(),new Date(now.getTime()+120_000)).type,'Check-in');
  });
}
