import type { Snapshot, ReceiptDocument } from '../desktop/api'
import { membershipDaysRemaining } from '../utils/membership'
import type { WebSnapshot, WebRow } from './protocol'

export function decodeWebSnapshot(value:unknown):WebSnapshot {
  const v=value as WebSnapshot
  if(!v||v.protocolVersion!==1||!v.account||!['Administrator','Reception'].includes(v.account.role)||typeof v.account.userId!=='string'||typeof v.account.userName!=='string'||typeof v.account.canWrite!=='boolean'||!/^\d{4}-\d{2}-\d{2}$/.test(v.today)||!Number.isFinite(Date.parse(v.fetchedAt))||!Number.isSafeInteger(v.sequence)||!Array.isArray(v.records)||v.records.some(r=>!r||typeof r.table!=='string'||typeof r.id!=='string'||!r.data||typeof r.data!=='object'||Array.isArray(r.data)))throw new Error('The server returned an incompatible website response.');
  return v
}
const s=(r:WebRow,k:string)=>typeof r[k]==='string'?r[k] as string:''
const n=(r:WebRow,k:string)=>{const v=r[k];if(v===undefined||v===null)return 0;if(!Number.isSafeInteger(v))throw new Error('The server returned an invalid numeric value.');return v as number}
const nullable=(r:WebRow,k:string)=>r[k]===null||r[k]===undefined?null:s(r,k)
const newest=(a:{occurredAt:string;id:string},b:{occurredAt:string;id:string})=>b.occurredAt.localeCompare(a.occurredAt)||b.id.localeCompare(a.id)

export function webSnapshot(v:WebSnapshot):Snapshot {
  const tables=new Map<string,WebRow[]>()
  for(const row of v.records){const list=tables.get(row.table)??[];list.push(row.data);tables.set(row.table,list)}
  const rows=(t:string)=>tables.get(t)??[]
  const map=(t:string,k='id')=>new Map(rows(t).map(r=>[String(r[k]),r]))
  const members=map('members'),profiles=map('member_profiles'),details=map('invoice_details','invoice_id'),receipts=map('payment_receipts','payment_id')
  const deleted=new Set(rows('member_deletions').map(r=>r.id)),staffDeleted=new Map(rows('staff_deletions').map(r=>[r.id,r.deleted_at]))
  const expenseVoids=map('expense_voids','expense_id')
  const reversed=new Map(rows('payments').filter(r=>r.reverses_id!==null).map(r=>[r.reverses_id,r]))
  const released=new Map(rows('allocation_reversals').map(r=>[r.allocation_id,r.payment_reversal_id]))
  const effective=rows('payment_allocations').filter(r=>!reversed.has(r.payment_id)&&!released.has(r.id))
  const paid=(id:unknown)=>effective.filter(a=>a.invoice_id===id).reduce((sum,a)=>sum+n(a,'amount_minor'),0)
  const used=(id:unknown)=>effective.filter(a=>a.payment_id===id).reduce((sum,a)=>sum+n(a,'amount_minor'),0)
  const periods:Snapshot['periods']=rows('membership_periods').map<Snapshot['periods'][number]>(r=>{const days=membershipDaysRemaining(s(r,'ends_on'),v.today,s(r,'starts_on'));return {id:s(r,'id'),memberId:s(r,'member_id'),planId:s(r,'plan_id'),planName:s(r,'plan_name'),priceMinor:n(r,'price_minor'),startsOn:s(r,'starts_on'),endsOn:s(r,'ends_on'),status:s(r,'starts_on')>v.today?'Scheduled':days===0?'Expired':days!==null&&days<=8?'Expiring':'Active'}}).sort((a,b)=>b.startsOn.localeCompare(a.startsOn)||b.id.localeCompare(a.id))
  const payments:Snapshot['payments']=rows('payments').map<Snapshot['payments'][number]>(r=>{const allocation=used(r.id),isReversal=r.reverses_id!==null,isReversed=reversed.has(r.id),fee=n(r,'amount_minor');return {id:s(r,'id'),memberId:s(r,'member_id'),memberName:s(r,'member_name'),amountMinor:fee,method:s(r,'method') as 'Cash'|'Card'|'Transfer',businessOn:s(r,'business_on'),createdAt:s(r,'created_at'),actor:s(r,'actor'),reversesId:nullable(r,'reverses_id'),netAmountMinor:isReversal?-fee:fee,allocatedMinor:allocation,unallocatedMinor:isReversal||isReversed?0:fee-allocation,status:isReversal?'Reversal':isReversed?'Reversed':allocation===fee?'Allocated':allocation?'Partly allocated':'Recorded',receiptNumber:receipts.get(s(r,'id'))?s(receipts.get(s(r,'id'))!,'number'):'',reversalReason:rows('payment_reversal_details').find(d=>d.payment_id===r.id)?.reason as string|null??null}}).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id))
  const invoices:Snapshot['invoices']=rows('invoices').map<Snapshot['invoices'][number]>(r=>{const d=details.get(s(r,'id')),allocated=paid(r.id),fee=n(r,'amount_minor');return {id:s(r,'id'),number:d?s(d,'number'):'',memberId:nullable(r,'member_id'),memberName:d?s(d,'member_name'):'',membershipPeriodId:nullable(r,'membership_period_id'),amountMinor:fee,paidMinor:allocated,outstandingMinor:fee-allocated,description:d?s(d,'description'):'',issuedOn:s(r,'issued_on'),createdAt:s(r,'created_at'),status:allocated===fee?'Paid':allocated?'Partial':'Unpaid'}}).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id))
  const settings=rows('gym_settings')[0],admission=rows('admission_settings')[0]
  const audit:Snapshot['audit']=rows('audit').map(r=>({id:s(r,'id'),action:s(r,'action'),entity:s(r,'entity'),entityId:s(r,'entity_id'),user:s(r,'actor'),deviceId:s(r,'device_id'),beforeJson:nullable(r,'before_json'),afterJson:s(r,'after_json'),timestamp:s(r,'created_at')})).sort((a,b)=>b.timestamp.localeCompare(a.timestamp)||b.id.localeCompare(a.id))
  const snapshot:Snapshot={
    today:v.today,pending:0,auditCount:audit.length,restoreRequiresReconciliation:false,
    removalAuthorization:{allowed:false,userId:null,user:null,reason:'Removal controls are available in the desktop application.'},
    businessSync:{available:true,acknowledged:v.sequence,pending:0,conflicts:[],lastError:null,lastSuccessOn:v.fetchedAt},
    profile:{version:settings?n(settings,'version'):0,name:settings?s(settings,'name'):v.account.gymName,location:settings?s(settings,'location'):'',phone:settings?s(settings,'phone'):'',email:settings?s(settings,'email'):'',admissionMinor:admission?n(admission,'amount_minor'):0,admissionVersion:admission?n(admission,'version'):null},
    members:rows('members').filter(r=>!deleted.has(r.id)).map(r=>({id:s(r,'id'),version:n(r,'version'),name:s(r,'name'),phone:s(r,'phone'),email:s(r,'email'),nfcId:s(r,'nfc_id'),joinedOn:s(r,'joined_on'),active:r.archived_at===null,archivedAt:nullable(r,'archived_at'),archivedByUserId:nullable(r,'archived_by_user_id'),canDelete:false,gender:profiles.get(s(r,'id'))?.gender as 'Male'|'Female'|undefined??null,genderVersion:profiles.get(s(r,'id'))?n(profiles.get(s(r,'id'))!,'version'):null})),
    plans:rows('plans').map(r=>({id:s(r,'id'),version:n(r,'version'),name:s(r,'name'),durationMonths:n(r,'duration_months'),priceMinor:n(r,'price_minor'),active:r.active===1,activeMembers:new Set(periods.filter(p=>p.planId===r.id&&['Active','Expiring'].includes(p.status)&&members.get(p.memberId)?.archived_at===null&&!deleted.has(p.memberId)).map(p=>p.memberId)).size})),periods,
    attendance:rows('attendance').map(r=>({id:s(r,'id'),memberId:s(r,'member_id'),name:s(r,'member_name'),gender:profiles.get(s(r,'member_id'))?.gender as 'Male'|'Female'|undefined??null,cardId:nullable(r,'card_id'),cardUid:s(r,'card_uid'),type:s(r,'kind') as 'Check-in'|'Check-out',source:s(r,'source') as 'NFC'|'Manual',businessOn:s(r,'business_on'),occurredAt:s(r,'occurred_at'),voidsId:nullable(r,'voids_id')})).sort(newest),
    staffAttendance:rows('staff_attendance').map(r=>({id:s(r,'id'),staffId:s(r,'trainer_id'),name:s(r,'staff_name'),cardId:nullable(r,'card_id'),cardUid:s(r,'card_uid'),type:s(r,'kind') as 'Check-in'|'Check-out',source:s(r,'source') as 'NFC'|'Manual',businessOn:s(r,'business_on'),occurredAt:s(r,'occurred_at')})).sort(newest),
    memberTrainers:rows('member_trainers').map(r=>({memberId:s(r,'id'),trainerId:nullable(r,'trainer_id'),version:n(r,'version')})),
    trainers:rows('trainers').map(r=>({id:s(r,'id'),version:n(r,'version'),name:s(r,'name'),phone:s(r,'phone'),nic:s(r,'nic'),salaryMinor:n(r,'salary_minor'),trainingFeeMinor:n(r,'training_fee_minor'),active:r.active===1&&!staffDeleted.has(r.id),deletedAt:staffDeleted.get(r.id) as string|null??null,nfcId:rows('staff_nfc_cards').find(c=>c.trainer_id===r.id&&c.revoked_at===null)?.uid as string|undefined??'',assignedMembers:rows('member_trainers').filter(a=>a.trainer_id===r.id&&members.get(s(a,'id'))?.archived_at===null).length,unpaidTrainingMinor:0})),
    trainingCharges:rows('training_charges').map(r=>({id:s(r,'id'),invoiceId:s(r,'invoice_id'),memberId:s(r,'member_id'),trainerId:s(r,'trainer_id'),trainerName:s(r,'trainer_name'),feeMinor:n(r,'fee_minor'),startsOn:s(r,'starts_on'),endsOn:s(r,'ends_on')})),staffPayouts:[],staffTrainingAllocations:[],
    invoices,payments,allocations:rows('payment_allocations').map(r=>({id:s(r,'id'),paymentId:s(r,'payment_id'),invoiceId:s(r,'invoice_id'),amountMinor:n(r,'amount_minor'),reversedBy:released.get(r.id) as string|null??null})),
    financialAccounts:rows('members').map(m=>{const outstanding=invoices.filter(i=>i.memberId===m.id).reduce((sum,i)=>sum+i.outstandingMinor,0),credit=payments.filter(p=>p.memberId===m.id).reduce((sum,p)=>sum+p.unallocatedMinor,0);return {memberId:s(m,'id'),memberName:s(m,'name'),outstandingMinor:outstanding,creditMinor:credit,netBalanceMinor:outstanding-credit}}),
    products:rows('products').map(r=>({id:s(r,'id'),version:n(r,'version'),name:s(r,'name'),sku:s(r,'sku'),costMinor:n(r,'cost_minor'),priceMinor:n(r,'price_minor'),reorderLevel:n(r,'reorder_level'),stock:rows('stock_movements').filter(m=>m.product_id===r.id).reduce((sum,m)=>sum+n(m,'delta'),0)})),
    sales:rows('sales').map(r=>({id:s(r,'id'),totalMinor:n(r,'total_minor'),method:s(r,'method') as 'Cash'|'Card'|'Transfer',businessOn:s(r,'business_on'),createdAt:s(r,'created_at'),actor:s(r,'actor'),reversesId:nullable(r,'reverses_id'),items:rows('sale_items').filter(i=>i.sale_id===r.id).map(i=>({id:s(i,'id'),productId:s(i,'product_id'),name:s(i,'name'),sku:s(i,'sku'),quantity:n(i,'quantity'),priceMinor:n(i,'price_minor'),costMinor:n(i,'cost_minor')}))})),
    expenses:rows('expenses').map(r=>{const voided=expenseVoids.get(s(r,'id'));const reversesId=nullable(r,'reverses_id');return {id:s(r,'id'),title:s(r,'title'),category:s(r,'category'),amountMinor:n(r,'amount_minor'),method:s(r,'method') as 'Cash'|'Card'|'Bank',businessOn:s(r,'business_on'),createdAt:s(r,'created_at'),actor:s(r,'actor'),reversesId,effectiveAmountMinor:reversesId===null&&!voided?n(r,'amount_minor'):0,status:reversesId?'Reversal':voided?'Voided':'Recorded',voidReason:nullable(voided??{},'reason'),voidedAt:nullable(voided??{},'created_at'),voidedBy:nullable(voided??{},'actor'),voidedByUserId:nullable(voided??{},'actor_user_id')}}),audit,users:[],
    existingMembers:audit.filter(a=>a.entity==='existing_member'&&a.action==='create existing_member').map(a=>JSON.parse(a.afterJson)).filter(v=>v.formatVersion===1),
  }
  return snapshot
}

export function webReceipt(v:WebSnapshot,paymentId:string):ReceiptDocument {
  const r=v.records.find(r=>r.table==='payment_receipts'&&r.id===paymentId)
  const payment=webSnapshot(v).payments.find(p=>p.id===paymentId)
  if(!r||!payment)throw new Error('This receipt is unavailable. Refresh and try again.')
  const snapshot=JSON.parse(s(r.data,'snapshot_json')) as ReceiptDocument['snapshot']
  if(snapshot.formatVersion!==1||snapshot.payment?.id!==paymentId||snapshot.number!==r.data.number)throw new Error('The saved receipt is incompatible.')
  const reversal=v.records.find(r=>r.table==='payments'&&r.data.reverses_id===paymentId)
  return {number:String(r.data.number),currentStatus:payment.status,reversalReceiptNumber:reversal?String(v.records.find(r=>r.table==='payment_receipts'&&r.id===reversal.id)?.data.number??''):null,snapshot}
}
