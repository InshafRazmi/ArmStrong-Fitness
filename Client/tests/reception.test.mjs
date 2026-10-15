import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { nativeSnapshot } from './native-snapshot.mjs'
const server=await createServer({server:{middlewareMode:true,hmr:false,ws:false},optimizeDeps:{noDiscovery:true,include:[]}})
try {
  const {renewalDefaults,filterMembers,memberCreationDates,incomeDays}=await server.ssrLoadModule('/src/utils/reception.ts')
  const {desktopData}=await server.ssrLoadModule('/src/desktop/adapter.ts')
  const {NfcConnectionStatus}=await server.ssrLoadModule('/src/components/ui/NfcConnectionStatus.tsx')
  const {DashboardPage}=await server.ssrLoadModule('/src/pages/DashboardPage.tsx')
  const {GymContext}=await server.ssrLoadModule('/src/context/GymContext.tsx')
  const native=nativeSnapshot()
  assert.deepEqual(renewalDefaults(native,native.members[0].id),{planId:'sqlite-plan',startsOn:'2026-11-01',endsOn:'2026-11-30',amount:'6000.50'})
  assert.equal(renewalDefaults({...native,today:'2026-12-10'},native.members[0].id).startsOn,'2026-12-10','expired member restarts today instead of charging an unrequested gap')
  const jan={...native,today:'2028-01-31',periods:[]}
  assert.equal(renewalDefaults(jan,native.members[0].id).endsOn,'2028-02-29','inclusive month-end uses the existing date utility')
  const future={...native,periods:[...native.periods,{...native.periods[0],id:'future',endsOn:'2026-12-31',startsOn:'2026-12-01',status:'Scheduled'}]}
  assert.equal(renewalDefaults(future,native.members[0].id).startsOn,'2027-01-01','scheduled periods cannot overlap')
  const snapshot={...native,members:['z','a','missing'].map((id,i)=>({...native.members[0],id,name:['Zara','Amal','Unknown'][i]})),periods:[],audit:[
    {entity:'member',action:'create member',entityId:'z',timestamp:'2026-10-05T00:00:00Z'},
    {entity:'member',action:'update member',entityId:'z',timestamp:'2026-12-01T00:00:00Z'},
    {entity:'member',action:'create member',entityId:'a',timestamp:'2026-10-01T00:00:00Z'},
  ],financialAccounts:[{memberId:'z',outstandingMinor:300025,creditMinor:0},{memberId:'a',outstandingMinor:0,creditMinor:10000}]}
  const members=desktopData(snapshot).members
  const base={query:'',status:'',plan:'',balance:'',sort:'name',direction:'asc'}
  assert.deepEqual(filterMembers(members,snapshot,base).map(m=>m.id),['a','missing','z'])
  assert.deepEqual(filterMembers(members,snapshot,{...base,sort:'createdAt',direction:'desc'}).map(m=>m.id),['z','a','missing'])
  assert.deepEqual(filterMembers(members,snapshot,{...base,sort:'createdAt'}).map(m=>m.id),['a','z','missing'])
  assert.equal(memberCreationDates(snapshot).get('z'),'2026-10-05T00:00:00Z','edits do not change creation date')
  assert.equal(memberCreationDates(snapshot).has('missing'),false,'joining dates are never invented as creation dates')
  assert.deepEqual(filterMembers(members,snapshot,{...base,balance:'due'}).map(m=>m.id),['z'])
  assert.deepEqual(filterMembers(members,snapshot,{...base,balance:'credit'}).map(m=>m.id),['a'])
  assert.equal(filterMembers(members,snapshot,{...base,query:'zArA'}).length,1)
  const days=incomeDays({payments:[{businessOn:native.today,netAmountMinor:12345},{businessOn:native.today,netAmountMinor:-2345},{businessOn:'2020-01-01',netAmountMinor:900000}],sales:[{businessOn:native.today,totalMinor:40100}]},native.today,7)
  assert.equal(days.length,7);assert.equal(days.at(-1).amountMinor,50100);assert.equal(days[0].date,'2026-09-27');assert.equal(days[0].amountMinor,0)
  for(const [reader,label,css] of [[null,'Checking connection','checking'],[{state:'connected',readers:[{name:'Reader',cardPresent:false}]},'Connected','connected'],[{state:'no_readers',readers:[]},'No connection','disconnected'],[{state:'unavailable',readers:[]},'No connection','disconnected']]) {
    const html=renderToStaticMarkup(h(NfcConnectionStatus,{reader}))
    assert.ok(html.includes(label)&&html.includes(`nfc-connection ${css}`));assert.ok(!html.includes('cardPresent'))
  }
  const followup={...native,members:Array.from({length:12},(_,i)=>({...native.members[0],id:`expiry-${i}`,name:`Expiring person ${i}`})),periods:Array.from({length:12},(_,i)=>({...native.periods[0],id:`p-${i}`,memberId:`expiry-${i}`,status:'Expiring',endsOn:'2026-10-05'}))}
  const html=renderToStaticMarkup(h(GymContext.Provider,{value:{data:desktopData(followup),desktop:{snapshot:followup}}},h(DashboardPage,{navigate:()=>{throw new Error('unexpected navigation')}})))
  assert.equal((html.match(/aria-label="Renew membership for Expiring person/g)??[]).length,12,'every expiry row is rendered in the scroll region')
  assert.ok(html.includes('All expiring memberships')&&html.includes('Income trend')&&!html.includes('Local storage'))
  console.log('PASS renewal defaults, real creation-date sorting, balances, income reversals, live reader states and complete expiry list')
} finally {await server.close()}
