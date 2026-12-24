import { randomUUID } from 'node:crypto';
import { ApiError, uuid } from './protocol.ts';
import { byTable, parseBatch } from './business-protocol.ts';
import type { State, Row, Change } from './business-protocol.ts';

const NFC_ATTENDANCE_COOLDOWN_MS = 120_000;

export type WebActor = {userId:string;name:string;email:string;role:string;gymId:string;deviceId:string};
export function fields(value: unknown, required: string[], optional: string[] = []): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || required.some(k=>!Object.hasOwn(value,k)) || Object.keys(value).some(k=>![...required,...optional].includes(k))) throw new ApiError(400,'invalid_fields');
  return value as Record<string, any>;
}
export function webCommand(body: unknown) {
  const v=fields(body,['requestId','command','payload']);
  uuid(v.requestId);
  if (!['register_member','update_member','receive_payment','allocate_payment','renew_membership','record_attendance','record_staff_attendance'].includes(v.command)) throw new ApiError(403,'web_command_not_allowed');
  return v as {requestId:string;command:string;payload:unknown};
}
export function businessDate(now: Date) {
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Colombo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  return ['year','month','day'].map(k=>parts.find(p=>p.type===k)!.value).join('-');
}
function validDate(v: unknown): string {
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v<'1900-01-01'||v>'2200-12-31'||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw new ApiError(400,'invalid_date');
  return v;
}
export function packageEnd(value: string, months: number): string {
  const start=new Date(validDate(value)+'T12:00:00Z');
  const target=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+months,1,12));
  const last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();
  target.setUTCDate(Math.min(start.getUTCDate()-1,last));
  return validDate(target.toISOString().slice(0,10));
}
function text(v: unknown,max:number,required=true): string {
  if(typeof v!=='string'||v.length>max||/\u0000/.test(v)||(required&&!v.trim()))throw new ApiError(400,'invalid_fields');
  return v.trim();
}
function amount(v: unknown,positive=true): number {
  if(!Number.isSafeInteger(v)||Number(v)<(positive?1:0)||Number(v)>100_000_000_000)throw new ApiError(400,'invalid_amount');
  return Number(v);
}
const conflict=(code:string):never=>{throw new ApiError(409,code);};

// Generate effects only from validated commands and authoritative locked state.
// The common business validator rechecks every row/reference before committing.
export function buildWebCommand(state: State, actor: WebActor, command: ReturnType<typeof webCommand>, now=new Date()) {
  const changes:Change[]=[], day=businessDate(now), instant=now.toISOString();
  const rows=(table:string)=>[...state.get(table)!.values()];
  const get=(table:string,id:unknown)=>state.get(table)!.get(String(id));
  const need=(table:string,id:unknown)=>get(table,id)??conflict('record_unavailable');
  function put(table:string,row:Row) {
    const id=String(row[byTable.get(table)!.key]), before=get(table,id)??null;
    changes.push({table,id,before:before?{...before}:null,after:row}); state.get(table)!.set(id,row);
  }
  let identity=rows('users').find(u=>u.subject===actor.userId);
  if(!identity){identity={id:randomUUID(),subject:actor.userId,email:actor.email,display_name:actor.name,active:0,version:1};put('users',identity);}
  const actorId=identity.id;
  function audit(entity:string,id:unknown,after:unknown,before:unknown=null) {
    put('audit',{id:randomUUID(),actor:actor.name,device_id:actor.deviceId,action:`${before?'update':'create'} ${entity}`,entity_id:String(id),before_json:before?JSON.stringify(before):null,after_json:JSON.stringify(after),created_at:instant,entity,actor_user_id:actorId});
  }
  function member(id:unknown) {
    const m=need('members',id);
    if(m.archived_at!==null||get('member_deletions',id))conflict('member_inactive');
    return m;
  }
  function plan(id:unknown,version:unknown) {
    const p=need('plans',id);
    if(p.active!==1||p.version!==version)conflict('plan_changed');
    return p;
  }
  function invoice(m:Row,value:number,description:string,period:string|null=null) {
    if(!value)return null;
    const id=randomUUID(),number=`AF-I-${actor.deviceId}-${id}`;
    put('invoices',{id,member_id:m.id,membership_period_id:period,sale_id:null,amount_minor:value,issued_on:day,created_at:instant});
    put('invoice_details',{invoice_id:id,number,description,member_name:m.name,actor:actor.name,legacy:0});
    audit('invoice',id,{id,memberId:m.id,amountMinor:value,description});return id;
  }
  function period(m:Row,p:Row,starts:unknown,ends?:unknown) {
    const start=validDate(starts),end=ends===undefined?packageEnd(start,Number(p.duration_months)):validDate(ends);
    if(actor.role==='Reception'&&end!==packageEnd(start,Number(p.duration_months)))throw new ApiError(403,'package_dates_required');
    if(start>end||rows('membership_periods').some(v=>v.member_id===m.id&&String(v.starts_on)<=end&&String(v.ends_on)>=start))conflict('membership_overlap');
    const id=randomUUID();
    put('membership_periods',{id,member_id:m.id,plan_id:p.id,plan_name:p.name,price_minor:p.price_minor,starts_on:start,ends_on:end,created_at:instant});
    audit('membership_period',id,{id,memberId:m.id,planId:p.id,planName:p.name,startsOn:start,endsOn:end,priceMinor:p.price_minor});
    return {id,invoiceId:invoice(m,Number(p.price_minor),`${p.name}: ${start} to ${end}`,id)};
  }
  function gender(m:Row,value:unknown,version:unknown) {
    if(!['Male','Female'].includes(String(value)))throw new ApiError(400,'gender_required');
    const before=get('member_profiles',m.id);
    if((before?.version??null)!==(version??null))conflict('member_changed');
    if(before?.gender===value)return;
    const row={id:m.id,gender:String(value),version:Number(before?.version??0)+1};put('member_profiles',row);audit('member_gender',m.id,row,before);
  }
  function assignment(m:Row,id:unknown,version:unknown,expected:unknown) {
    const before=get('member_trainers',m.id);
    if((before?.version??null)!==(expected??null))conflict('member_changed');
    if(id!==null&&id!==undefined){const t=need('trainers',id);if(t.active!==1||t.version!==version||get('staff_deletions',id))conflict('trainer_changed');}
    if((before?.trainer_id??null)===(id??null))return;
    const row={id:m.id,trainer_id:(id??null) as string|null,version:Number(before?.version??0)+1};put('member_trainers',row);audit('member_trainer',m.id,row,before);
  }
  function card(m:Row,value:unknown) {
    const uid=text(value,128,false).toUpperCase();
    if(uid&&!/^[!-~]+$/.test(uid))throw new ApiError(400,'invalid_card');
    if(uid&&[...rows('nfc_cards'),...rows('staff_nfc_cards')].some(c=>c.revoked_at===null&&c.uid===uid&&c.member_id!==m.id))conflict('card_already_assigned');
    if(uid===(m.nfc_id??''))return;
    for(const c of rows('nfc_cards').filter(c=>c.member_id===m.id&&c.revoked_at===null))put('nfc_cards',{...c,revoked_at:instant});
    if(uid)put('nfc_cards',{id:randomUUID(),member_id:m.id,uid,assigned_at:instant,revoked_at:null});
    m.nfc_id=uid||null;
  }
  const reversedPayments=()=>new Set(rows('payments').filter(p=>p.reverses_id!==null).map(p=>p.reverses_id));
  const effectiveAllocations=()=>{const reversed=reversedPayments(),released=new Set(rows('allocation_reversals').map(r=>r.allocation_id));return rows('payment_allocations').filter(a=>!reversed.has(a.payment_id)&&!released.has(a.id));};
  function due(i:Row) { return Number(i.amount_minor)-effectiveAllocations().filter(a=>a.invoice_id===i.id).reduce((n,a)=>n+Number(a.amount_minor),0); }
  function allocate(p:Row,i:Row,value:number) {
    const used=rows('payment_allocations').filter(a=>a.payment_id===p.id).reduce((n,a)=>n+Number(a.amount_minor),0);
    if(p.member_id!==i.member_id||p.reverses_id!==null||reversedPayments().has(p.id)||value>Number(p.amount_minor)-used||value>due(i))conflict('allocation_changed');
    const row={id:randomUUID(),payment_id:p.id,invoice_id:i.id,amount_minor:amount(value)};put('payment_allocations',row);audit('allocation',row.id,row);
  }
  function collect(input:Record<string,any>,invoiceIds:unknown) {
    fields(input,['requestId','memberId','amountMinor','method','invoiceId']);
    if(input.requestId!==command.requestId)throw new ApiError(400,'invalid_request_id');
    const m=member(input.memberId),value=amount(input.amountMinor);
    if(!['Cash','Card','Transfer'].includes(input.method))throw new ApiError(400,'invalid_method');
    if(!Array.isArray(invoiceIds)||invoiceIds.length>1000||new Set(invoiceIds).size!==invoiceIds.length)throw new ApiError(400,'invalid_invoices');
    const chosen=invoiceIds.map(id=>need('invoices',id));
    if(chosen.some(i=>i.member_id!==m.id||due(i)<=0))conflict('invoice_changed');
    const id=randomUUID(),number=`AF-R-${actor.deviceId}-${id}`;
    const p:Row={id,member_id:m.id,member_name:m.name,amount_minor:value,method:input.method,business_on:day,created_at:instant,actor:actor.name,reverses_id:null};put('payments',p);
    let remaining=value;
    for(const i of chosen){const v=Math.min(remaining,due(i));if(v){allocate(p,i,v);remaining-=v;}}
    const settings=get('gym_settings',1);
    const allocations=rows('payment_allocations').filter(a=>a.payment_id===id).map(a=>{const i=need('invoices',a.invoice_id),d=need('invoice_details',i.id);return {invoiceNumber:d.number,description:d.description,amountMinor:a.amount_minor,outstandingMinor:due(i),released:false};});
    const receipt={formatVersion:1,number,payment:{id,memberId:m.id,memberName:m.name,amountMinor:value,method:input.method,businessOn:day,createdAt:instant,actor:actor.name,reversesId:null},gym:{name:settings?.name??'ArmStrong Fitness',location:settings?.location??'',phone:settings?.phone??'',email:settings?.email??''},allocations,unallocatedAtIssueMinor:remaining,originalReceiptNumber:null,reason:null,issuedAt:instant,legacy:false};
    put('payment_receipts',{payment_id:id,number,snapshot_json:JSON.stringify(receipt),issued_at:instant,legacy:0});audit('payment',id,{...receipt.payment,receipt});
    return {id,paymentId:id,receiptNumber:number};
  }
  let result:Record<string,unknown>={};
  const input=command.payload;
  if(command.command==='register_member') {
    const v=fields(input,['member','gender','trainerId','trainerVersion']);
    const m=fields(v.member,['requestId','name','phone','email','nfcId','planId','planVersion','startsOn'],['expectedAdmissionMinor','admissionFeeMinor']);
    if(m.requestId!==command.requestId)throw new ApiError(400,'invalid_request_id');
    const defaultAdmission=Number(get('admission_settings',1)?.amount_minor??0);
    if((m.expectedAdmissionMinor??0)!==defaultAdmission)conflict('admission_changed');
    const admission=amount(m.admissionFeeMinor??defaultAdmission,false);
    const row:Row={id:randomUUID(),name:text(m.name,120),phone:text(m.phone,40),email:text(m.email,254,false),nfc_id:null,joined_on:day,version:1,archived_at:null,archived_by_user_id:null};
    card(row,m.nfcId);put('members',row);audit('member',row.id,{id:row.id,name:row.name,phone:row.phone,email:row.email,nfcId:row.nfc_id,joinedOn:day});
    gender(row,v.gender,null);assignment(row,v.trainerId,v.trainerVersion,null);
    if(m.planId!==null)period(row,plan(m.planId,m.planVersion),m.startsOn);
    else if(m.planVersion!==null||m.startsOn!==null)throw new ApiError(400,'invalid_package');
    invoice(row,admission,'Admission fee');
    if(v.trainerId){const t=need('trainers',v.trainerId),fee=Number(t.training_fee_minor);if(fee>0){const start=validDate(m.startsOn??day),end=packageEnd(start,1),invoiceId=invoice(row,fee,`Personal training: ${t.name} (${start} to ${end})`)!;const charge:Row={id:randomUUID(),invoice_id:invoiceId,member_id:row.id,trainer_id:t.id,trainer_name:t.name,fee_minor:fee,starts_on:start,ends_on:end};put('training_charges',charge);audit('personal_training',charge.id,charge);}}
    result={id:row.id};
  } else if(command.command==='update_member') {
    const v=fields(input,['member','gender','genderVersion','trainerId','trainerVersion','assignmentVersion']);
    const m=fields(v.member,['id','version','name','phone','email','nfcId']);
    const before=member(m.id);if(before.version!==m.version)conflict('member_changed');
    const row:Row={...before,name:text(m.name,120),phone:text(m.phone,40),email:text(m.email,254,false),version:Number(before.version)+1};
    card(row,m.nfcId);put('members',row);audit('member',row.id,{id:row.id,name:row.name,phone:row.phone,email:row.email,nfcId:row.nfc_id,joinedOn:row.joined_on},before);
    gender(row,v.gender,v.genderVersion);assignment(row,v.trainerId,v.trainerVersion,v.assignmentVersion);result={id:row.id};
  } else if(command.command==='receive_payment') {
    const v=fields(input,['payment','invoiceIds']);result=collect(v.payment,v.invoiceIds);
  } else if(command.command==='allocate_payment') {
    const v=fields(input,['requestId','paymentId','invoiceId','amountMinor']);if(v.requestId!==command.requestId)throw new ApiError(400,'invalid_request_id');
    const p=need('payments',v.paymentId);member(p.member_id);allocate(p,need('invoices',v.invoiceId),amount(v.amountMinor));result={};
  } else if(command.command==='renew_membership') {
    const v=fields(input,['renewal','payment']);
    const r=fields(v.renewal,['requestId','memberId','planId','planVersion','expectedLastPeriodId','startsOn','endsOn']);
    if(r.requestId!==command.requestId)throw new ApiError(400,'invalid_request_id');
    const m=member(r.memberId),p=plan(r.planId,r.planVersion),last=rows('membership_periods').filter(p=>p.member_id===m.id).sort((a,b)=>String(b.ends_on).localeCompare(String(a.ends_on))||String(b.id).localeCompare(String(a.id)))[0];
    if((last?.id??null)!==r.expectedLastPeriodId)conflict('membership_changed');
    const saved=period(m,p,r.startsOn,r.endsOn);result={id:saved.id};
    if(v.payment!==null){const pay=fields(v.payment,['amountMinor','method','invoiceIds']);if(!Array.isArray(pay.invoiceIds))throw new ApiError(400,'invalid_invoices');result={...result,...collect({requestId:command.requestId,memberId:m.id,amountMinor:pay.amountMinor,method:pay.method,invoiceId:null},[...new Set([...(saved.invoiceId?[saved.invoiceId]:[]),...pay.invoiceIds])])};}
    result.id=saved.id;
  } else {
    const staff=command.command==='record_staff_attendance',v=fields(input,['requestId',staff?'staffOrCard':'memberOrCard','source']);
    if(v.requestId!==command.requestId||!['Manual','NFC'].includes(v.source))throw new ApiError(400,'invalid_attendance');
    const key=text(v[staff?'staffOrCard':'memberOrCard'],128),cardTable=staff?'staff_nfc_cards':'nfc_cards',table=staff?'staff_attendance':'attendance';
    const c=rows(cardTable).find(c=>c.uid===key.toUpperCase()&&c.revoked_at===null);
    if(v.source==='NFC'&&!c)conflict('card_not_linked');
    const personId=v.source==='NFC'?(staff?c!.trainer_id:c!.member_id):key;
    const person=staff?need('trainers',personId):member(personId);
    if(staff&&(person.active!==1||get('staff_deletions',person.id)))conflict('staff_inactive');
    const history=rows(table).filter(r=>(staff?r.trainer_id:r.member_id)===person.id&&(!('voids_id' in r)||r.voids_id===null)&&!rows('attendance').some(x=>x.voids_id===r.id)).sort((a,b)=>String(b.occurred_at).localeCompare(String(a.occurred_at))||String(b.id).localeCompare(String(a.id)));
    const previous=history.find(r=>r.business_on===day),recentNfc=history.find(r=>r.source==='NFC');
    const elapsed=recentNfc?Date.parse(instant)-Date.parse(String(recentNfc.occurred_at)):Infinity;
    if(recentNfc&&v.source==='NFC'&&elapsed>=0&&elapsed<NFC_ATTENDANCE_COOLDOWN_MS)result={id:recentNfc.id,duplicate:true,entity:staff?'Staff':'Member'};
    else {const id=randomUUID(),kind=previous?.business_on===day&&previous.kind==='Check-in'?'Check-out':'Check-in';
      const row:Row={id,[staff?'trainer_id':'member_id']:person.id,card_id:v.source==='NFC'?c!.id:null,[staff?'staff_name':'member_name']:person.name,card_uid:v.source==='NFC'?c!.uid:'',kind,source:v.source,business_on:day,occurred_at:instant,...(staff?{}:{voids_id:null})};
      put(table,row);audit(staff?'staff_attendance':'attendance',id,row);result={id,duplicate:false,entity:staff?'Staff':'Member',name:person.name,type:kind};}
  }
  const batch=changes.length?parseBatch({protocolVersion:2,operationId:command.requestId,deviceId:actor.deviceId,actorSubject:actor.userId,operationIds:[command.requestId],changes}):null;
  return {batch,result};
}
