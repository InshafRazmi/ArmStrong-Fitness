import assert from 'node:assert/strict'
import test from 'node:test'
import { nativeSnapshot } from './native-snapshot.mjs'
import { minorUnits, requireSnapshot } from '../src/desktop/api.ts'
import { desktopData, desktopMembers, emptyDesktopData } from '../src/desktop/adapter.ts'
import { colomboToday, membershipDaysRemaining, membershipEndDate } from '../src/utils/membership.ts'
import { attendanceTotals } from '../src/utils/attendance.ts'
import { updateCheckError } from '../src/desktop/update-errors.ts'
import { startPolling } from '../src/desktop/polling.ts'

test('live polling uses five-second ticks, skips slow requests and stops cleanly', async () => {
  const callbacks = new Map()
  const delays = []
  let timerId = 0
  const timers = {
    setTimeout: (callback, delay) => { delays.push(delay); callbacks.set(++timerId, callback); return timerId },
    setInterval: (callback, delay) => { delays.push(delay); callbacks.set(++timerId, callback); return timerId },
    clearTimeout: id => callbacks.delete(id), clearInterval: id => callbacks.delete(id),
  }
  let calls = 0, finish
  const stop = startPolling(() => { calls++; return new Promise(resolve => { finish = resolve }) }, undefined, timers)
  assert.deepEqual(delays, [0, 5000])
  callbacks.get(1)()
  const tick = callbacks.get(2)
  tick(); tick()
  assert.equal(calls, 1, 'slow requests never overlap or accumulate')
  finish(); await Promise.resolve()
  tick()
  assert.equal(calls, 2, 'next tick refreshes after completion')
  stop(); finish(); await Promise.resolve(); tick()
  assert.equal(calls, 2, 'no requests after unmount/logout cleanup')
  assert.equal(callbacks.size, 0)
})

test('a failed live refresh releases its slot so later ticks can recover', async () => {
  let tick, calls = 0
  const stop = startPolling(async () => { calls++; if (calls === 1) throw new Error('Temporary outage') }, undefined, {
    setTimeout: () => 1, clearTimeout: () => {},
    setInterval: callback => { tick = callback; return 2 }, clearInterval: () => {},
  })
  tick(); await Promise.resolve(); await Promise.resolve(); tick()
  assert.equal(calls, 2)
  stop()
})

test('unavailable release metadata explains recovery without hiding signature errors', () => {
  const message = updateCheckError('Could not fetch a valid release JSON from the remote')
  assert.ok(message.includes('published signed release') && message.includes('saved gym records are retained'))
  assert.equal(updateCheckError(new Error('Signature verification failed')), 'Signature verification failed')
})

test('daily attendance counts people once and separates gender without counting checkouts or voided visits', () => {
  const entry=(id,personId,gender,type='Check-in',date='2026-10-08',voidsId=null)=>({id,personId,gender,type,date,voidsId})
  const rows=[entry('a','man','Male'),entry('b','man','Male','Check-out'),entry('c','man','Male'),entry('d','woman','Female'),entry('e','unknown',null),entry('f','checkout-only','Female','Check-out'),entry('g','yesterday','Male','Check-in','2026-10-07'),entry('h','voided','Female'),entry('i','voided','Female','Check-in','2026-10-08','h')]
  assert.deepEqual(attendanceTotals(rows,'2026-10-08'),{total:3,male:1,female:1,unspecified:1})
})

test('package dates handle inclusive calendar months, leap years and supported bounds', () => {
  for (const [start, months, end] of [
    ['2026-10-05', 1, '2026-11-04'], ['2026-10-01', 1, '2026-10-31'],
    ['2026-01-31', 1, '2026-02-28'], ['2024-01-31', 1, '2024-02-29'],
    ['2024-02-29', 12, '2025-02-28'], ['2026-12-15', 3, '2027-03-14'],
    ['2026-01-30', 3, '2026-04-29'], ['2026-01-31', 3, '2026-04-30'],
    ['2026-10-05', 60, '2031-10-04'], ['2200-11-01', 1, '2200-11-30'],
  ]) assert.equal(membershipEndDate(start, months), end)
  for (const [start, months] of [['2026-02-30', 1], ['2026-2-01', 1], ['1899-12-01', 1], ['2200-12-31', 1], ['2026-10-05', 0], ['2026-10-05', 61], ['2026-10-05', 1.5]]) {
    assert.equal(membershipEndDate(start, months), '')
  }
})
test('remaining days include expiry day and exclude the wait for scheduled membership', () => {
  assert.equal(membershipDaysRemaining('2026-11-04', '2026-10-05', '2026-10-05'), 31)
  assert.equal(membershipDaysRemaining('2026-11-04', '2026-11-04'), 1)
  assert.equal(membershipDaysRemaining('2026-11-04', '2026-11-05'), 0)
  assert.equal(membershipDaysRemaining('2026-11-30', '2026-10-05', '2026-11-01'), 30)
  assert.equal(membershipDaysRemaining('2024-03-01', '2024-02-28'), 3)
  assert.equal(membershipDaysRemaining('', '2026-10-05'), null)
  assert.equal(membershipDaysRemaining('2026-02-30', '2026-10-05'), null)
  assert.equal(membershipDaysRemaining('2026-11-04', '2026-11-01', '2026-11-05'), null)
})
test('membership business date rolls over at Colombo midnight regardless of computer timezone', () => {
  assert.equal(colomboToday(new Date('2026-10-04T18:29:59Z')), '2026-10-04')
  assert.equal(colomboToday(new Date('2026-10-04T18:30:00Z')), '2026-10-05')
})
test('member registration sends a single native operation with the selected package version', async () => {
  const api = await import('../src/desktop/api.ts')
  const calls = []
  const input = {requestId:'registration-uuid',name:'New member',phone:'0771234567',email:'',nfcId:'CARD',planId:'plan-1',planVersion:3,startsOn:'2026-10-05'}
  globalThis.window = {__TAURI__:{core:{invoke:async(command,args)=>{calls.push({command,args});throw new Error('Package changed')}}}}
  try {
    await assert.rejects(api.registerMember(input), /Package changed/)
    assert.deepEqual(calls, [{command:'register_member',args:{input}}])
    assert.ok(!('endsOn' in calls[0].args.input), 'expiry is calculated by native storage')
  } finally { delete globalThis.window }
})

test('device preparation accepts no caller identity or credential and propagates vault failure', async () => {
  const api = await import('../src/desktop/api.ts')
  let fail = false
  const calls = []
  const approval = {deviceId:'native-device',sqlitePath:'/native/database.sqlite3',secretSha256:'b'.repeat(64)}
  globalThis.window = {__TAURI__:{core:{invoke:async (command,args)=>{
    calls.push({command,args})
    if (fail) throw new Error('OS credential storage is unavailable')
    return approval
  }}}}
  assert.deepEqual(await api.prepareNativeDevice(),approval)
  assert.deepEqual(calls[0],{command:'prepare_native_device',args:undefined})
  fail = true
  await assert.rejects(api.prepareNativeDevice(),/OS credential storage/)
  delete globalThis.window
})
test('desktop login exposes only email/password IPC and logout/status remain native', async () => {
  const api = await import('../src/desktop/api.ts')
  const calls = []
  globalThis.window = {__TAURI__:{core:{invoke:async (command,args)=>{calls.push({command,args});if(command==='desktop_login') throw new Error('Sign-in refused');return {authenticated:false}}}}}
  await api.desktopAuthStatus()
  await assert.rejects(api.desktopLogin('admin@example.test','private-test-password'),/Sign-in refused/)
  await api.desktopLogout()
  assert.deepEqual(calls,[{command:'desktop_auth_status',args:undefined},{command:'desktop_login',args:{email:'admin@example.test',password:'private-test-password'}},{command:'desktop_logout',args:undefined}])
  delete globalThis.window
})
test('offline unlock, session renewal and member sync expose no client identity, scope, credential or database path',async()=>{
  const api=await import('../src/desktop/api.ts')
  const calls=[]
  globalThis.window={__TAURI__:{core:{invoke:async(command,args)=>{calls.push({command,args});throw new Error('Native authorization refused')}}}}
  await assert.rejects(api.desktopUnlockOffline(),/authorization refused/)
  await assert.rejects(api.desktopRenewSession(),/authorization refused/)
  await assert.rejects(api.synchronizeMembers(),/authorization refused/)
  await assert.rejects(api.synchronizeMembers(true),/authorization refused/)
  assert.deepEqual(calls,[{command:'desktop_unlock_offline',args:undefined},{command:'desktop_renew_session',args:undefined},{command:'synchronize_members',args:undefined},{command:'synchronize_members',args:{retryNow:true}}])
  delete globalThis.window
})

const member = { id: 'member-1', version: 7, active: true, archivedAt: null, archivedByUserId: null, canDelete: false, name: 'Local Member', phone: '0771234567', email: '', nfcId: 'CARD', joinedOn: '2026-01-01' }
const plan = { id: 'plan-1', version: 3, name: 'Renamed plan', durationMonths: 1, priceMinor: 600050, active: true, activeMembers: 1 }
const period = { id: 'period-1', memberId: member.id, planId: plan.id, planName: 'Original plan', priceMinor: 500025, startsOn: '2026-10-01', endsOn: '2026-10-31', status: 'Active' }
const snapshot = (periods = [period]) => ({ ...nativeSnapshot(), members: [member], plans: [plan], periods, attendance: [], payments: [], products: [], sales: [], expenses: [], audit: [], pending: 12, auditCount: 12 })

test('fresh desktop data never supplies demo records or fake audit/outbox entries', () => {
  const empty = emptyDesktopData()
  assert.ok(Object.values(empty).every(records => records.length === 0))
  const data = desktopData(snapshot())
  for (const key of ['attendance', 'payments', 'products', 'sales', 'expenses', 'queue', 'audit']) assert.deepEqual(data[key], [])
})
test('native prices, versions and historical membership names survive the interface adapter', () => {
  const data = desktopData(snapshot())
  assert.equal(data.plans[0].price, 6000.50)
  assert.equal(data.plans[0].version, 3)
  assert.equal(data.plans[0].activeMembers, 1)
  assert.equal(data.members[0].version, 7)
  assert.equal(data.members[0].plan, 'Original plan')
  assert.equal(data.members[0].expiry, '2026-10-31')
  assert.equal(data.members[0].membershipStartsOn, '2026-10-01')
  assert.equal(data.members[0].nfcId, 'CARD')
})
test('current membership takes precedence over a later scheduled period', () => {
  const future = { ...period, id: 'future', startsOn: '2026-11-01', endsOn: '2026-11-30', status: 'Scheduled' }
  assert.equal(desktopData(snapshot([future, period])).members[0].status, 'Active')
  assert.equal(desktopData(snapshot([future, period])).members[0].expiry, '2026-10-31')
})
test('unassigned, scheduled and expired members are never presented as active demo members', () => {
  const unassigned = desktopData(snapshot([])).members[0]
  assert.equal(unassigned.status, 'No membership')
  assert.equal(unassigned.plan, 'No membership')
  assert.equal(unassigned.expiry, '')
  assert.equal(desktopData(snapshot([{ ...period, status: 'Scheduled' }])).members[0].status, 'Scheduled')
  assert.equal(desktopData(snapshot([{ ...period, status: 'Expired' }])).members[0].status, 'Expired')
})

test('operational snapshots preserve money, history, Colombo time and pending status', () => {
  const data = desktopData(nativeSnapshot())
  assert.equal(data.attendance[0].date, '2026-10-03')
  assert.equal(data.attendance[0].time, '00:05')
  assert.equal(data.payments[0].amount, 123.45)
  assert.equal(data.payments[0].status, 'Recorded')
  assert.equal(data.payments[0].syncState, 'pending')
  assert.equal(data.expenses[0].amount, 23.45)
  assert.equal(data.products[0].stock, 3)
  assert.equal(data.products[0].version, 2)
  assert.equal(data.sales[0].items[0].name, 'Historical bottle')
  assert.equal(data.sales[0].total, 401)
  assert.deepEqual(data.audit, nativeSnapshot().audit)
  assert.deepEqual(data.queue, [])
})
test('upcoming display chooses earliest scheduled membership', () => {
  const late = { ...period, id:'late', startsOn:'2026-12-01', endsOn:'2026-12-31', status:'Scheduled' }
  const early = { ...period, id:'early', startsOn:'2026-11-01', endsOn:'2026-11-30', status:'Scheduled' }
  assert.equal(desktopData(snapshot([late,early])).members[0].expiry,'2026-11-30')
})
test('incompatible native snapshots fail closed and currency never silently loses fractions', () => {
  assert.equal(requireSnapshot(nativeSnapshot()).pending,8)
  assert.throws(()=>requireSnapshot({members:[]}),/no demo data/)
  assert.throws(()=>requireSnapshot({...nativeSnapshot(),payments:undefined}),/incompatible/)
  assert.equal(minorUnits(6000.50),600050)
  assert.equal(minorUnits(0.29),29)
  for (const amount of [NaN,Infinity,-1,0.001,1_000_000_001]) assert.throws(()=>minorUnits(amount),/valid LKR/)
})

test('payment reversals have negative cash effect without altering original received amounts', () => {
  const native = nativeSnapshot()
  native.payments.push({...native.payments[0],id:'reversal',netAmountMinor:-12345,status:'Reversal',reversesId:'payment-1',unallocatedMinor:0})
  const data = desktopData(native)
  assert.equal(data.payments[0].amount,123.45)
  assert.equal(data.payments[1].amount,-123.45)
  assert.equal(data.payments[1].status,'Reversal')
  for (const field of ['invoices','allocations','financialAccounts']) assert.throws(()=>requireSnapshot({...native,[field]:undefined}),/incompatible/)
})
test('finance storage methods use exact native commands and payloads and propagate failures', async () => {
  const api = await import('../src/desktop/api.ts')
  const calls = []
  globalThis.window = {__TAURI__:{core:{invoke:async (command,args)=>{calls.push({command,args}); if(command==='reverse_payment') throw new Error('SQLite rollback'); return {id:'committed'} }}}}
  const input = {requestId:'operation',memberId:'member',amountMinor:50}
  await api.createInvoice(input)
  await api.allocatePayment(input)
  await api.receivePayment(input)
  await api.renewMembership(input)
  await assert.rejects(api.reversePayment(input),/SQLite rollback/)
  await api.paymentReceipt('saved-payment')
  assert.deepEqual(calls.map(call=>call.command),['create_invoice','allocate_payment','receive_payment','renew_membership','reverse_payment','payment_receipt'])
  assert.deepEqual(calls[0].args,{input})
  assert.deepEqual(calls[5].args,{paymentId:'saved-payment'})
  globalThis.window = {}
  await assert.rejects(api.receivePayment(input),/desktop application/)
  delete globalThis.window
})

test('archived members are hidden from normal data and remain in explicit history without hiding debts', () => {
  const native = nativeSnapshot()
  native.members[0] = {...native.members[0],active:false,archivedAt:'2026-10-03T02:00:00Z',archivedByUserId:'administrator'}
  const data = desktopData(native)
  assert.deepEqual(data.members,[])
  assert.equal(desktopMembers(native,true)[0].status,'Archived')
  assert.equal(desktopMembers(native,true)[0].plan,'Historical plan')
  assert.equal(data.payments[0].memberName,'SQLite member')
  assert.equal(native.financialAccounts[0].outstandingMinor,100000)
  assert.throws(()=>requireSnapshot({...native,members:[{...native.members[0],active:undefined}]}),/incompatible/)
  assert.throws(()=>requireSnapshot({...native,removalAuthorization:undefined}),/incompatible/)
})
test('voided expense history retains received fields and uses zero effective expense', () => {
  const native=nativeSnapshot()
  native.expenses[0]={...native.expenses[0],status:'Voided',effectiveAmountMinor:0,voidReason:'Duplicate',voidedAt:'2026-10-03T02:00:00Z',voidedBy:'Verified administrator'}
  const expense=desktopData(native).expenses[0]
  assert.equal(expense.amount,23.45)
  assert.equal(expense.effectiveAmount,0)
  assert.equal(expense.status,'Voided')
  assert.equal(expense.voidReason,'Duplicate')
  assert.equal(expense.recordedBy,'local-operator (unauthenticated)')
  assert.equal(expense.voidedBy,'Verified administrator')
})
test('removal adapter forwards committed native writes and propagates authorization denial', async () => {
  const api=await import('../src/desktop/api.ts')
  const calls=[]
  const input={requestId:'request',memberId:'member',version:7}
  globalThis.window={__TAURI__:{core:{invoke:async(command,args)=>{calls.push({command,args});throw new Error('Authenticated Administrator required')}}}}
  await assert.rejects(api.archiveMember(input),/Administrator/)
  await assert.rejects(api.deleteMember(input),/Administrator/)
  const expense={requestId:'request',expenseId:'expense',reason:'Duplicate'}
  await assert.rejects(api.voidExpense(expense),/Administrator/)
  assert.deepEqual(calls,[{command:'archive_member',args:{input}},{command:'delete_member',args:{input}},{command:'void_expense',args:{input:expense}}])
  delete globalThis.window
})

test('native date-filtered reports forward bounds and preserve summary/export failures', async () => {
  const api = await import('../src/desktop/api.ts')
  const calls = []
  const range = {fromOn:'2026-10-01',toOn:'2026-10-03'}
  globalThis.window = {__TAURI__:{core:{invoke:async(command,args)=>{
    calls.push({command,args})
    if (command === 'export_report') throw new Error('Invalid report dates')
    return {fromOn:range.fromOn,toOn:range.toOn,incomeMinor:12345,expenseMinor:2345,netMinor:10000}
  }}}}
  assert.equal((await api.reportSummary(range)).netMinor,10000)
  await assert.rejects(api.exportReport('Income report',range),/Invalid report dates/)
  assert.deepEqual(calls,[{command:'report_summary',args:{range}},{command:'export_report',args:{kind:'Income report',range}}])
  delete globalThis.window
})

test('member conflict IPC sends a native preview fingerprint and propagates stale review failure', async () => {
  const api = await import('../src/desktop/api.ts')
  const calls = []
  globalThis.window = {__TAURI__:{core:{invoke:async(command,args)=>{
    calls.push({command,args})
    if(command==='resolve_member_conflict') throw new Error('Member or conflict changed')
    return {fingerprint:'native-fingerprint'}
  }}}}
  assert.deepEqual(await api.previewMemberConflict('conflict-1'),{fingerprint:'native-fingerprint'})
  const input = {requestId:'review-request',conflictId:'conflict-1',fingerprint:'native-fingerprint',choice:'keep_local',reason:'Reviewed current edits'}
  await assert.rejects(api.resolveMemberConflict(input),/changed/)
  assert.deepEqual(calls,[{command:'preview_member_conflict',args:{conflictId:'conflict-1'}},{command:'resolve_member_conflict',args:{input}}])
  assert.equal('remote' in input,false)
  assert.equal('actorUserId' in input,false)
  delete globalThis.window
})

test('renewal checkout and PDF IPC keep stable inputs, return receipt IDs and handle cancelled saves', async () => {
  const api=await import('../src/desktop/api.ts')
  const input={renewal:{requestId:'operation',memberId:'member',planId:'plan',planVersion:3,expectedLastPeriodId:'latest',startsOn:'2026-11-01',endsOn:'2026-11-30'},payment:{amountMinor:200025,method:'Cash',invoiceIds:[]}}
  const range={fromOn:'2026-10-01',toOn:'2026-10-31'}
  const calls=[]
  globalThis.window={__TAURI__:{core:{invoke:async(command,args)=>{
    calls.push({command,args})
    if(command==='renew_membership_checkout')return {id:'period',paymentId:'payment',receiptNumber:'receipt'}
    if(command==='save_report_pdf')return null
    return {kind:'Income report'}
  }}}}
  assert.equal((await api.renewMembershipCheckout(input)).paymentId,'payment')
  await api.reportDocument('Income report',range)
  assert.equal(await api.saveReportPdf('encoded-pdf','ArmStrong-Income.pdf'),null)
  assert.deepEqual(calls,[{command:'renew_membership_checkout',args:{input}},{command:'report_document',args:{kind:'Income report',range}},{command:'save_report_pdf',args:{pdfBase64:'encoded-pdf',suggestedName:'ArmStrong-Income.pdf'}}])
  globalThis.window.__TAURI__.core.invoke=async()=>{throw new Error('Native access refused')}
  await assert.rejects(api.renewMembershipCheckout(input),/Native access refused/)
  await assert.rejects(api.saveReportPdf('encoded','report.pdf'),/Native access refused/)
  delete globalThis.window
})
