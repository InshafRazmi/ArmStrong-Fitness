// Render the real React routes without a display server. Native click/IPC acceptance is separate.
import assert from 'node:assert/strict'
import { nativeSnapshot } from './native-snapshot.mjs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } })
try {
  const { GymContext } = await server.ssrLoadModule('/src/context/GymContext.tsx')
  const { pages, PageContent } = await server.ssrLoadModule('/src/pages/navigation.tsx')
  const { AppLayout } = await server.ssrLoadModule('/src/layout/AppLayout.tsx')
  const { DesktopScreenNotice } = await server.ssrLoadModule('/src/desktop/DesktopScreenNotice.tsx')
  const { DesktopSettingsPanel } = await server.ssrLoadModule('/src/desktop/DesktopSettingsPanel.tsx')
  const { BusinessRetryDialog } = await server.ssrLoadModule('/src/desktop/BusinessRetryDialog.tsx')
  const { desktopData, desktopMembers } = await server.ssrLoadModule('/src/desktop/adapter.ts')
  const { DesktopGymProvider } = await server.ssrLoadModule('/src/desktop/DesktopGymProvider.tsx')
  const { default: App } = await server.ssrLoadModule('/src/App.tsx')
  const { isDesktop } = await server.ssrLoadModule('/src/desktop/api.ts')
  const native = nativeSnapshot()
  const unexpected = () => { throw new Error('Render triggered a write or browser storage access') }
  const value = {
    mode: 'desktop', desktop: { authStatus: {requiresLogin:false,configured:false,authenticated:false,canWrite:false,userName:null,role:null,expiresAt:null,reason:''}, archiveMember: unexpected, deleteMember: unexpected, voidExpense: unexpected, snapshot: native, error: '', refresh: unexpected, createInvoice: unexpected, allocatePayment: unexpected, receivePayment: unexpected, renewMembership: unexpected, reversePayment: unexpected, paymentReceipt: unexpected, savePlan: unexpected, addPeriod: unexpected, saveProfile: unexpected, saveProduct: unexpected, exportBackup: unexpected, previewRestore: unexpected, restoreBackup: unexpected, exportReport: unexpected },
    data: desktopData(native), online: false, syncing: false, toasts: [], notify: unexpected,
    addMember: unexpected, updateMember: unexpected, updatePlan: unexpected,
    recordAttendance: unexpected, addPayment: unexpected, addExpense: unexpected,
    adjustStock: unexpected, completeSale: unexpected, restore: unexpected, syncNow: unexpected,
  }
  globalThis.localStorage = { getItem: unexpected, setItem: unexpected }
  globalThis.sessionStorage = { getItem: unexpected, setItem: unexpected }
  const names = ['Dashboard', 'Members', 'Staff', 'NFC Attendance', 'Memberships', 'Payments', 'Sales & Inventory', 'Expenses', 'Reports', 'Settings']
  const components = ['DashboardPage', 'MembersPage', 'StaffPage', 'AttendancePage', 'MembershipsPage', 'PaymentsPage', 'InventoryPage', 'ExpensesPage', 'ReportsPage', 'SettingsPage']
  assert.deepEqual(pages.map(page => page.name), names)
  for (const [index, page] of pages.entries()) {
    assert.equal(page.Screen.name, components[index], `${page.name} maps to the intended component`)
    const markup = renderToStaticMarkup(h(GymContext.Provider, { value }, h(AppLayout, { page: page.name, setPage: unexpected, onSelect: unexpected, onLogout: unexpected }, h(DesktopScreenNotice, { page: page.name }), h(PageContent, { page: page.name, navigate: unexpected }))))
    const escapedName = page.name.replaceAll('&', '&amp;')
    assert.ok(!markup.includes('premium-workspace'), 'native routes retain the v0.1.16 presentation')
    assert.ok(markup.includes(`<h1>${escapedName}</h1>`), `${page.name} header`)
    assert.equal((markup.match(/<nav>/g) ?? []).length, 1)
    for (const name of names) assert.ok(markup.includes(`<span>${name.replaceAll('&', '&amp;')}</span>`), `${name} navigation exists in ${page.name}`)
    assert.ok(markup.includes(`class="active"`), `${page.name} active navigation`)
    if (page.name !== 'Dashboard') assert.ok(markup.includes(`<h2>${escapedName}</h2>`), `${page.name} correct screen heading`)
    assert.ok(markup.includes('8 PENDING · NO SERVER'), 'native pending counts never labeled synced')
    assert.ok(markup.includes('Local operator') && !markup.includes('Prinzz'), 'no demo administrator in native shell')
    assert.ok(!markup.includes('storage unavailable') && !markup.includes('storage not implemented'), `${page.name} reads implemented storage`)
    if (page.name === 'Dashboard') {
      assert.ok(markup.includes('Total Members') && markup.includes('Income trend') && !markup.includes('Local storage'))
      assert.ok(!markup.includes('Auto-sync on reconnection') && markup.includes('last 28 days') && markup.includes('Payments + retail sales'))
      assert.ok(markup.includes('524.45'), 'today received amounts include native payments and sales')
    }
    if (page.name === 'Members') {
      for (const text of ['SQLite member','Historical plan','>Columns</button>','>Receive</button>','>Quick look</button>','More actions for SQLite member','Amount due','Expiry / remaining days','<b>29 days</b>']) assert.ok(markup.includes(text),text)
      for (const text of ['>Renew</button>','Membership dates/history','Delete permanently','<th scope="col">Gender</th>','<th scope="col">NFC card</th>']) assert.ok(!markup.includes(text),text+' hidden from compact rows')
      assert.equal((markup.match(/<th scope="col">/g)??[]).length,7,'compact default columns')
    }
    if (page.name === 'Payments') assert.ok(markup.includes('Recorded') && markup.includes('123.45') && markup.includes('Stored membership invoice') && markup.includes('New invoice') && markup.includes('Renew membership') && markup.includes('Reverse') && markup.includes('Receipt') && markup.includes('876.55'))
    if (page.name === 'Expenses') assert.ok(markup.includes('Stored electricity') && markup.includes('23.45') && markup.includes('Void / Reverse') && markup.includes('Effective expenses'))
    if (page.name === 'Sales & Inventory') assert.ok(markup.includes('Stored bottle') && markup.includes('Add product'))
    if (page.name === 'NFC Attendance') assert.ok(markup.includes('00:05') && markup.includes('SQLite member'))
    if (page.name === 'Reports') assert.equal((markup.match(/class="card report-card"/g)??[]).length,7,'all seven PDF reports are available')
    if (page.name === 'Reports') assert.ok([...markup.matchAll(/<button class="card report-card"([^>]*)>/g)].every(match=>match[1].includes('disabled')) && markup.includes('Loading report totals') && markup.includes('From date') && markup.includes('To date') && markup.includes('Asia/Colombo') && markup.includes('current stock'), 'report export waits for native totals and exposes date filters')
    if (page.name === 'Memberships') assert.ok(markup.includes('SQLite plan') && markup.includes('6,000.5') && markup.includes('Add plan'))
    console.log(`PASS rendered navigation route: ${page.name}`)
  }
  const {MemberColumnsDialog}=await server.ssrLoadModule('/src/components/MemberColumnsDialog.tsx')
  const {MemberQuickLook}=await server.ssrLoadModule('/src/components/MemberQuickLook.tsx')
  const {defaultMemberColumns}=await server.ssrLoadModule('/src/utils/memberTable.ts')
  const columnsDialog=renderToStaticMarkup(h(MemberColumnsDialog,{columns:defaultMemberColumns,desktop:true,onApply:unexpected,onClose:unexpected}))
  assert.ok(columnsDialog.includes('role="dialog"') && columnsDialog.includes('Choose member columns') && columnsDialog.includes('Apply columns') && columnsDialog.includes('Reset to default'))
  assert.equal((columnsDialog.match(/type="checkbox"/g)??[]).length,13)
  assert.equal((columnsDialog.match(/type="checkbox" disabled=""/g)??[]).length,2,'member and actions cannot be hidden')
  const look=renderToStaticMarkup(h(GymContext.Provider,{value},h(MemberQuickLook,{memberId:native.members[0].id,onClose:unexpected,onEdit:unexpected,onReceive:unexpected,onHistory:unexpected})))
  for(const text of ['Quick look — SQLite member','Overview','Memberships','Payments','Attendance','Joining date','Created date','NFC card','CARD-1','Available credit','123.45','Amount due','1,000','role="tabpanel"']) assert.ok(look.includes(text),text+' visible in quick look')
  assert.ok(look.includes('member-drawer') && look.includes('aria-modal="true"'))
  console.log('PASS compact member actions, column checkbox dialog and member quick-look drawer')
  const { ExistingMemberDialog } = await server.ssrLoadModule('/src/desktop/ExistingMemberDialog.tsx')
  const { MembershipDatesModal } = await server.ssrLoadModule('/src/desktop/MembershipDatesModal.tsx')
  const renderPaperForm = context => renderToStaticMarkup(h(GymContext.Provider, {value: context}, h(ExistingMemberDialog, {onClose: unexpected})))
  const lockedPaperForm = renderPaperForm(value)
  assert.ok(lockedPaperForm.includes('<fieldset class="foundation-fields" disabled="">') && lockedPaperForm.includes('An active Administrator must sign in'))
  const paper = {formatVersion:1,memberId:native.members[0].id,joinedOn:'2024-01-15',membershipPeriodId:native.periods[0].id,startsOn:'2026-10-01',endsOn:'2026-10-31',membershipFeeMinor:500050,membershipPaidMinor:300025,admissionFeeMinor:150000,admissionPaidMinor:150000,membershipDueMinor:200025,admissionDueMinor:0,openingDueMinor:200025,invoiceIds:[],reference:'Book 1, page 12',recordedOn:'2026-10-03'}
  const paperSnapshot = {...native,existingMembers:[paper],removalAuthorization:{allowed:true,userId:'verified-admin',user:'Administrator',reason:''}}
  const paperValue = {...value,desktop:{...value.desktop,snapshot:paperSnapshot},data:desktopData(paperSnapshot)}
  const paperForm = renderPaperForm(paperValue)
  for (const text of ['Original joining date','Membership package','Admission fee agreed','Admission already paid','Book page or receipt reference','Already-paid amounts are saved as paper history','Save existing member']) assert.ok(paperForm.includes(text))
  assert.ok(!paperForm.includes('<fieldset class="foundation-fields" disabled="">'), 'verified Administrator can use the paper form')
  const paperHistory = renderToStaticMarkup(h(GymContext.Provider,{value:paperValue},h(MembershipDatesModal,{member:desktopMembers(paperSnapshot)[0],onClose:unexpected})))
  for (const text of ['Paper records','Book 1, page 12','3,000.25','1,500','2,000.25','Current dues include later payments']) assert.ok(paperHistory.includes(text), text+' retained in visible paper history')
  console.log('PASS Administrator-only paper entry and retained original paid history')
  for (const tab of ['Gym profile', 'Users & roles', 'NFC reader', 'Receipt printing', 'Backup & restore', 'Server synchronization', 'Application updates']) {
    const markup = renderToStaticMarkup(h(GymContext.Provider, { value }, h(DesktopSettingsPanel, { tab })))
    assert.ok(!markup.includes('>Ready<') && !markup.includes('>Active<'), tab+' no fake capability labels')
    if (tab === 'Gym profile') {
      for (const field of ['Gym name','Location','Phone','Email','Default admission fee (LKR)','Stored gym','gym@example.test']) assert.ok(markup.includes(field), field+' from native profile')
      assert.ok(markup.includes('Save changes') && !markup.includes('disabled=""'))
    } else if (tab === 'Backup & restore') {
      assert.ok(markup.includes('type="file"') && markup.includes('.armstrong-backup.json') && !markup.includes('disabled=""'))
    } else if (tab === 'NFC reader') assert.ok(markup.includes('Checking for smart-card readers') && markup.includes('Test card ID') && markup.includes('Test reader'))
    else if (tab === 'Users & roles') assert.ok(markup.includes('Authentication is not configured') && markup.includes('Use test records only'))
    else if (tab === 'Server synchronization') assert.ok(markup.includes('Prepare this computer') && markup.includes('Sync unavailable'))
    else if (tab === 'Application updates') assert.ok(markup.includes('signed Windows updates') && markup.includes('gym records stay in their separate local database') && markup.includes('Check for updates'))
    else assert.ok(markup.includes('Unverified') || markup.includes('No authenticated backend'), tab+' accurately reports its capability')
  }
  console.log('PASS all seven desktop settings panels')
  const staffSnapshot = {...native, trainers: [{id:'staff-1',version:1,name:'Salary recipient',phone:'0771234567',nic:'123456789V',salaryMinor:5000000,trainingFeeMinor:150000,active:true,assignedMembers:0,unpaidTrainingMinor:0}]}
  const staffMarkup = renderToStaticMarkup(h(GymContext.Provider,{value:{...value,desktop:{...value.desktop,snapshot:staffSnapshot}}},h(PageContent,{page:'Staff',navigate:unexpected})))
  assert.ok(staffMarkup.includes('Salary recipient') && staffMarkup.includes('Pay salary'))
  assert.ok(staffMarkup.includes('Delete permanently'))
  console.log('PASS staff salary shortcut')
  const staffAttendance = [
    {id:'out',staffId:'staff-1',name:'Salary recipient',source:'NFC',type:'Check-out',businessOn:native.today,occurredAt:native.today+'T01:00:00Z'},
    {id:'in',staffId:'staff-1',name:'Salary recipient',source:'NFC',type:'Check-in',businessOn:native.today,occurredAt:native.today+'T00:30:00Z'},
    {id:'repeat',staffId:'staff-1',name:'Salary recipient',source:'NFC',type:'Check-in',businessOn:native.today,occurredAt:native.today+'T01:30:00Z'},
    {id:'yesterday',staffId:'staff-2',name:'Earlier attendee',source:'Manual',type:'Check-in',businessOn:'1900-01-01',occurredAt:'1900-01-01T00:00:00Z'},
  ]
  const staffDashboard = renderToStaticMarkup(h(GymContext.Provider,{value:{...value,desktop:{...value.desktop,snapshot:{...staffSnapshot,staffAttendance}}}},h(PageContent,{page:'Dashboard',navigate:unexpected})))
  assert.ok(staffDashboard.includes('Staff attendance') && staffDashboard.includes('1 staff today') && staffDashboard.includes('Staff <b>1</b>') && !staffDashboard.includes('Earlier attendee'))
  assert.ok(staffDashboard.indexOf('07:00') < staffDashboard.indexOf('06:30'), 'recent staff events are newest first')
  const { Topbar } = await server.ssrLoadModule('/src/layout/Topbar.tsx')
  for (const syncing of [false,true]) {
    for (const online of [false,true]) {
      const bar = renderToStaticMarkup(h(GymContext.Provider,{value:{...value,online,syncing,desktop:{...value.desktop,authStatus:{configured:true,authenticated:true}}}},h(Topbar,{title:'Dashboard',onSelect:unexpected,onLogout:unexpected})))
      assert.ok(bar.includes(online?'>ONLINE<':'>OFFLINE<') && !bar.includes('SYNCING'), 'background activity does not replace connectivity status')
    }
  }
  console.log('PASS dashboard staff totals/recent attendance and stable Online/Offline indicator')

  const memberCases = {...native, members: [0,1,2,3].map(index=>({...native.members[0],id:`member-${index}`})), periods: [
    {...native.periods[0], memberId:'member-0', startsOn:'2026-10-01', endsOn:native.today, status:'Expiring'},
    {...native.periods[0], memberId:'member-1', startsOn:'2026-09-01', endsOn:'2026-09-30', status:'Expired'},
    {...native.periods[0], memberId:'member-2', startsOn:'2026-11-01', endsOn:'2026-11-30', status:'Scheduled'},
  ]}
  const membersMarkup = renderToStaticMarkup(h(GymContext.Provider,{value:{...value,data:desktopData(memberCases),desktop:{...value.desktop,snapshot:memberCases}}},h(PageContent,{page:'Members',navigate:unexpected})))
  for (const text of ['<b>1 day</b>','Expires today','<b>0 days</b>','<b>30 days</b>','Starts 01 Nov 2026','No membership','<b>—</b>']) assert.ok(membersMarkup.includes(text),text)
  console.log('PASS remaining membership days, expiry day, scheduled and unassigned members')
  const businessValue = {...value,desktop:{...value.desktop,snapshot:{...native,businessSync:{available:true,pending:1,acknowledged:9,conflicts:[{id:'batch-1',reason:'Server refused the transaction: business_revision_conflict. Local history is retained.'}],lastError:'Unconfirmed changes are retained.',lastSuccessOn:null}}}}
  const businessMarkup = renderToStaticMarkup(h(GymContext.Provider,{value:businessValue},h(DesktopSettingsPanel,{tab:'Server synchronization'})))
  for (const text of ['Confirmed transactions','Transactions to review','Local history is retained','Review retained transaction','Sync gym records now']) assert.ok(businessMarkup.includes(text),text)
  assert.ok(!businessMarkup.includes('Other modules are saved locally') && !businessMarkup.includes('Last server confirmation:'))
  console.log('PASS all-module sync status and retained conflict display')
  const retryValue = {...businessValue,desktop:{...businessValue.desktop,snapshot:{...businessValue.desktop.snapshot,businessSync:{available:true,pending:1,acknowledged:9,conflicts:[],lastError:'The sync server took too long to respond (timeout). Unconfirmed changes are retained.',retryOn:new Date(Date.now()+60000).toISOString()}}}}
  const retryMarkup = renderToStaticMarkup(h(GymContext.Provider,{value:retryValue},h(DesktopSettingsPanel,{tab:'Server synchronization'})))
  for (const text of ['timeout','Next automatic retry:','You can retry now.','Retry sync now']) assert.ok(retryMarkup.includes(text),text)
  assert.ok(/<button class="primary">Retry sync now<\/button>/.test(retryMarkup),'temporary failures allow manual retry')
  retryValue.desktop.snapshot.businessSync.serverRetryOn = new Date(Date.now()+120000).toISOString()
  const waitingMarkup = renderToStaticMarkup(h(GymContext.Provider,{value:retryValue},h(DesktopSettingsPanel,{tab:'Server synchronization'})))
  assert.ok(waitingMarkup.includes('The server asked us to wait') && /<button class="primary" disabled="">Waiting for server…<\/button>/.test(waitingMarkup),'server-requested waits remain visible and enforced')
  console.log('PASS temporary sync failure, automatic retry time and server-requested wait')
  const retainedPreview = {batchId:'retained',fingerprint:'native-fingerprint',reason:'business_revision_conflict',changes:[{table:'gym_settings',id:'1',action:'Add',name:'Armstrong Fitness'},{table:'audit',id:'audit-1',action:'Add'}]}
  const recoveryDialog = renderToStaticMarkup(h(BusinessRetryDialog,{preview:{...retainedPreview,initialProfileRecovery:{allowed:true}},busy:false,error:'',onClose:unexpected,onRetry:unexpected,onRecover:unexpected}))
  assert.ok(recoveryDialog.includes('retains the original transaction and audit entries') && recoveryDialog.includes('type="checkbox"'))
  assert.ok(/<button class="primary" disabled="">Recover using server profile<\/button>/.test(recoveryDialog),'recovery requires explicit confirmation')
  const deniedDialog = renderToStaticMarkup(h(BusinessRetryDialog,{preview:{...retainedPreview,initialProfileRecovery:{allowed:false,reason:'This computer has retained payment records; separate reconciliation is required.'}},busy:false,error:'',onClose:unexpected,onRetry:unexpected,onRecover:unexpected}))
  assert.ok(deniedDialog.includes('retained payment records') && !deniedDialog.includes('Recover using server profile') && !deniedDialog.includes('type="checkbox"'),'financial changes cannot offer initial profile recovery')
  console.log('PASS guarded retained-profile recovery and financial refusal dialog')
  const restoredMarkup = renderToStaticMarkup(h(GymContext.Provider,{value:{...value,desktop:{...value.desktop,snapshot:{...native,restoreRequiresReconciliation:true}}}},h(DesktopSettingsPanel,{tab:'Server synchronization'})))
  assert.ok(/<button class="secondary" disabled="">Prepare this computer<\/button>/.test(restoredMarkup),'restored database cannot prepare a substitute credential')
  const conflictValue = { ...value, desktop: { ...value.desktop, snapshot: { ...native, memberSync: {available:false,reason:'Enrollment required',cursor:1,acknowledged:2,conflicts:[{id:'conflict-1',memberId:'sqlite-member',operationId:'op-1',reason:'Remote change overlaps pending local member edits',remote:{name:'Server & member',nfcId:'CARD-2',archivedAt:'2026-10-03T10:00:00Z'},createdAt:'2026-10-03T10:00:00Z'}]} } } }
  const conflictMarkup = renderToStaticMarkup(h(GymContext.Provider, { value: conflictValue }, h(DesktopSettingsPanel, {tab:'Server synchronization'})))
  for (const text of ['SQLite member / CARD-1','Server &amp; member / CARD-2','Archived','Local member records and history have been retained','An enrolled Administrator can review','Confirmed member operations','Sync unavailable']) assert.ok(conflictMarkup.includes(text), text)
  assert.ok(conflictMarkup.includes('disabled=""'), 'unconnected member sync remains disabled')
  const failedSyncValue = { ...conflictValue, desktop: { ...conflictValue.desktop, snapshot: { ...conflictValue.desktop.snapshot, memberSync: { ...conflictValue.desktop.snapshot.memberSync, lastError:'Server request failed; local operations are retained',retryOn:'2026-10-04T01:00:00Z',lastSuccessOn:null } } } }
  const failedSyncMarkup = renderToStaticMarkup(h(GymContext.Provider,{value:failedSyncValue},h(DesktopSettingsPanel,{tab:'Server synchronization'})))
  assert.ok(failedSyncMarkup.includes('Server request failed; local operations are retained') && failedSyncMarkup.includes('Sync unavailable') && failedSyncMarkup.includes('disabled=""'),'retained retry failure does not enable live sync')
  const allowedConflictValue = {...conflictValue,desktop:{...conflictValue.desktop,snapshot:{...conflictValue.desktop.snapshot,memberSync:{...conflictValue.desktop.snapshot.memberSync,reviewAuthorization:{allowed:true,reason:''},resolved:2,superseded:3}}}}
  const allowedConflictMarkup = renderToStaticMarkup(h(GymContext.Provider,{value:allowedConflictValue},h(DesktopSettingsPanel,{tab:'Server synchronization'})))
  assert.ok(/<button class="secondary">Review conflict<\/button>/.test(allowedConflictMarkup),'enrolled Administrator can request a native review')
  assert.ok(allowedConflictMarkup.includes('discarded or superseded edits') && allowedConflictMarkup.includes('separate from confirmed server operations'))
  const { MemberConflictDialog } = await server.ssrLoadModule('/src/desktop/MemberConflictDialog.tsx')
  const review = {conflictId:'conflict-1',memberId:'sqlite-member',fingerprint:'test-native-review',local:{name:'Current local',phone:'0771234567',email:'',nfcId:'CARD-1',joinedOn:'2026-10-01',archivedAt:null,version:3},remote:{name:'Recorded server',phone:'0777654321',email:'server@example.test',nfcId:'CARD-2',joinedOn:'2026-10-01',archivedAt:null,revision:5},conflicts:[{id:'conflict-1',reason:'Revision changed'}],operations:[{id:'op-1',action:'update'}],useServer:{allowed:true,reason:''},keepLocal:{allowed:true,reason:''}}
  const reviewMarkup = renderToStaticMarkup(h(GymContext.Provider,{value:allowedConflictValue},h(MemberConflictDialog,{preview:review,onClose:unexpected})))
  for(const text of ['Current local version 3','Recorded server revision 5','Current local','Recorded server','does not contact the server','Discard the reviewed pending member edits','queue a fresh retry','Review reason','I confirm the reviewed member conflict choice','Confirm member review']) assert.ok(reviewMarkup.includes(text),text)
  const blockedReview = {...review,useServer:{allowed:false,reason:'Retry the unconfirmed request'},keepLocal:{allowed:false,reason:'Retry the unconfirmed request'}}
  const blockedMarkup = renderToStaticMarkup(h(GymContext.Provider,{value:allowedConflictValue},h(MemberConflictDialog,{preview:blockedReview,onClose:unexpected})))
  assert.ok(blockedMarkup.includes('Retry the unconfirmed request') && /<button class="primary" disabled="">Confirm member review<\/button>/.test(blockedMarkup))
  console.log('PASS member conflict comparison, Administrator gate and blocked review without enabling sync')
  const failedValue = { ...value, desktop: { ...value.desktop, snapshot: null, error: 'SQLite storage failure' } }
  const failedMarkup = renderToStaticMarkup(h(GymContext.Provider, { value: failedValue }, h(App)))
  assert.ok(failedMarkup.includes('SQLite storage failure') && failedMarkup.includes('No demo records will be substituted'))
  assert.ok(!failedMarkup.includes('SQLite member') && !failedMarkup.includes('Register new member'))
  const loadingMarkup = renderToStaticMarkup(h(DesktopGymProvider, null, h(App)))
  assert.ok(loadingMarkup.includes('Checking your session') && loadingMarkup.includes('session-startup') && !loadingMarkup.includes('class="app"'))
  for (const authStatus of [null, undefined]) {
    // Even a populated snapshot must never reveal the shell before access is known.
    const pendingValue = {...value,desktop:{...value.desktop,authStatus}}
    const pendingMarkup = renderToStaticMarkup(h(GymContext.Provider,{value:pendingValue},h(App)))
    assert.ok(pendingMarkup.includes('Checking your session') && pendingMarkup.includes('role="status"'))
    for (const text of ['class="app"','<nav>','Dashboard','SQLite member','Total Members','local test build']) assert.ok(!pendingMarkup.includes(text),text+' hidden during session check')
    const startupFailure = renderToStaticMarkup(h(GymContext.Provider,{value:{...pendingValue,desktop:{...pendingValue.desktop,error:'Session check failed'}}},h(App)))
    assert.ok(startupFailure.includes('Session check failed') && startupFailure.includes('Try again') && startupFailure.includes('role="alert"'))
    assert.ok(!startupFailure.includes('class="app"') && !startupFailure.includes('SQLite member'))
  }
  globalThis.window = { __TAURI_INTERNALS__: {} }
  assert.equal(isDesktop(), true, 'Tauri cannot silently fall back to demo if the global invoke bridge is unavailable')
  console.log('PASS desktop loading/error states and fail-closed runtime detection')
  const lockedAuth = {requiresLogin:true,configured:true,authenticated:false,canWrite:false,userName:null,role:null,expiresAt:null,reason:'Approved Administrator sign-in required'}
  const lockedValue = {...value,desktop:{...value.desktop,snapshot:null,authStatus:lockedAuth,login:unexpected,logout:unexpected}}
  const nativeLogin = renderToStaticMarkup(h(GymContext.Provider,{value:lockedValue},h(App)))
  assert.ok(nativeLogin.includes('login-page') && nativeLogin.includes('Account email') && nativeLogin.includes('Internet access is required') && nativeLogin.includes('Computer registration'))
  assert.ok(!nativeLogin.includes('SQLite member') && !nativeLogin.includes('OFFLINE-READY ACCESS') && !nativeLogin.includes('class="app"'))
  assert.ok(!nativeLogin.includes('Continue offline'), 'fresh computers cannot invent offline authorization')
  const offlineLogin = renderToStaticMarkup(h(GymContext.Provider,{value:{...lockedValue,desktop:{...lockedValue.desktop,authStatus:{...lockedAuth,offlineUntil:'2026-10-12T10:00:00Z'}}}},h(App)))
  assert.ok(offlineLogin.includes('Continue offline') && offlineLogin.includes('OS account') && !offlineLogin.includes('SQLite member'))
  const configuredMissing = renderToStaticMarkup(h(GymContext.Provider,{value:{...lockedValue,desktop:{...lockedValue.desktop,authStatus:{...lockedAuth,configured:false}}}},h(App)))
  assert.ok(/class="login-submit" disabled=""/.test(configuredMissing),'missing native configuration cannot submit a demo login')
  const signedIn = renderToStaticMarkup(h(GymContext.Provider,{value:{...value,desktop:{...value.desktop,authStatus:{...lockedAuth,authenticated:true,canWrite:true,userName:'Verified Administrator',role:'Administrator',expiresAt:'2026-10-04T12:00:00Z'}}}},h(App)))
  assert.ok(signedIn.includes('Administrator · Sign out') && signedIn.includes('class="app"') && signedIn.includes('Total Members') && !signedIn.includes('Signed in as') && !signedIn.includes('Administrator access') && !signedIn.includes('local test build'))
  console.log('PASS native sign-in gate, missing configuration and verified user shell')
  const standard = {...value,desktop:{...value.desktop,authStatus:{...lockedAuth,authenticated:true,canWrite:true,userName:'Approved account',role:'Reception',expiresAt:'2026-10-04T12:00:00Z'}}}
  const renderStandard = component => renderToStaticMarkup(h(GymContext.Provider,{value:standard},component))
  const standardApp = renderStandard(h(App))
  assert.ok(standardApp.includes('Standard user · Sign out') && standardApp.includes('Total Members') && standardApp.includes('Attendance trend'))
  for (const text of ['Today’s Income','Income trend','Payments + retail sales','income-total','income-chart','Rs.','<span>Reports</span>','<span>Expenses</span>','<span>Staff</span>','<span>Sales &amp; Inventory</span>','New sale']) assert.ok(!standardApp.includes(text), 'Standard dashboard excludes '+text)
  for (const page of ['Reports','Expenses','Sales & Inventory','Staff','Memberships']) {
    const html=renderStandard(h(PageContent,{page,navigate:unexpected}))
    assert.ok(html.includes('Total Members') && !html.includes('income-total') && !html.includes('Today’s Income'), 'Direct navigation is restricted: '+page)
  }
  const standardPayments=renderStandard(h(PageContent,{page:'Payments',navigate:unexpected}))
  for (const text of ['Receive payment','Renew membership','Receipt','123.45','Stored membership invoice']) assert.ok(standardPayments.includes(text), 'Standard transaction access: '+text)
  for (const text of ['Training invoice','New invoice','>Reverse</button>']) assert.ok(!standardPayments.includes(text),'Standard payment controls exclude '+text)
  const standardMembers=renderStandard(h(PageContent,{page:'Members',navigate:unexpected}))
  assert.ok(standardMembers.includes('Add member') && standardMembers.includes('>Receive</button>'))
  const standardSettings=renderStandard(h(PageContent,{page:'Settings',navigate:unexpected}))
  for (const text of ['Gym profile','Users &amp; roles','Backup &amp; restore']) assert.ok(!standardSettings.includes(text),'Restricted setting '+text)
  const directPrivateSetting=renderStandard(h(DesktopSettingsPanel,{tab:'Backup & restore'}))
  assert.ok(directPrivateSetting.includes('requires Administrator access') && !directPrivateSetting.includes('Export backup'))
  console.log('PASS Standard user dashboard, direct-route and settings restrictions; member/payment/renewal/receipt access')



  const { ReceiptView } = await server.ssrLoadModule('/src/desktop/ReceiptView.tsx')
  const savedReceipt = { number:'AF-R-stable',currentStatus:'Reversed',reversalReceiptNumber:'AF-R-reversal',snapshot:{
    formatVersion:1,number:'AF-R-stable',payment:{...native.payments[0],memberName:'<script>untrusted</script>'},
    gym:{name:'Historical gym',location:'Matale',phone:'0661234567',email:'old@example.lk'},
    allocations:[{invoiceNumber:'AF-I-stable',description:'Saved plan',amountMinor:1200,outstandingMinor:8800,released:0}],
    unallocatedAtIssueMinor:11145,originalReceiptNumber:null,reason:null,issuedAt:'2026-10-03T01:00:00Z',legacy:true
  }}
  const preview = renderToStaticMarkup(h(ReceiptView,{document:savedReceipt}))
  for (const text of ['AF-R-stable','AF-R-reversal','REVERSED','Legacy received-amount record','Historical gym','Saved plan','12','88','111.45','Cash','local-operator','Asia/Colombo']) assert.ok(preview.includes(text),text+' saved receipt content')
  assert.ok(preview.includes('&lt;script&gt;') && !preview.includes('<script>'), 'receipt content is escaped')
  assert.ok(!preview.includes('Stored gym') && !preview.includes('SQLite member'), 'reprint reads historical snapshot rather than live profile/member')
  const reversalPreview = renderToStaticMarkup(h(ReceiptView,{document:{...savedReceipt,currentStatus:'Reversal',snapshot:{...savedReceipt.snapshot,legacy:false,payment:{...savedReceipt.snapshot.payment,reversesId:'original'},reason:'Wrong received amount',originalReceiptNumber:'AF-R-original',allocations:[{...savedReceipt.snapshot.allocations[0],released:1}]}}}))
  assert.ok(reversalPreview.includes('Payment reversal') && reversalPreview.includes('Released:') && reversalPreview.includes('AF-R-original') && reversalPreview.includes('Wrong received amount') && reversalPreview.includes('does not confirm a bank or card refund'))
  console.log('PASS saved receipt preview, legacy/reversed/reversal labels, historical fields and escaping')
  const reversalSnapshot = {...native,payments:[...native.payments,{...native.payments[0],id:'reversal',netAmountMinor:-12345,status:'Reversal',reversesId:'payment-1'}]}
  const reversedDashboard = renderToStaticMarkup(h(GymContext.Provider,{value:{...value,desktop:{...value.desktop,snapshot:reversalSnapshot},data:desktopData(reversalSnapshot)}},h(PageContent,{page:'Dashboard',navigate:unexpected})))
  assert.ok(reversedDashboard.includes('Rs. 401'), 'dashboard subtracts reversal rather than doubling received cash')
  console.log('PASS dashboard cash effect of payment reversal')


  const { MemberRemovalDialog } = await server.ssrLoadModule('/src/desktop/MemberRemovalDialog.tsx')
  const { ExpenseVoidDialog } = await server.ssrLoadModule('/src/desktop/ExpenseVoidDialog.tsx')
  const { StaffRemovalDialog } = await server.ssrLoadModule('/src/desktop/StaffRemovalDialog.tsx')
  const member=desktopMembers(native,true)[0]
  {
    const markup=renderToStaticMarkup(h(GymContext.Provider,{value},h(MemberRemovalDialog,{member:{...member,canDelete:true},onClose:unexpected})))
    assert.ok(markup.includes('Confirmation') && markup.includes('type="checkbox"') && markup.includes('required=""'))
    assert.ok(markup.includes('authenticated Administrator') && markup.includes('disabled=""'),'deletion locked without authentication')
    assert.ok(markup.includes('Past payments, receipts, attendance and memberships remain') && !markup.includes('archive'))
  }
  const voidMarkup=renderToStaticMarkup(h(GymContext.Provider,{value},h(ExpenseVoidDialog,{expense:desktopData(native).expenses[0],onClose:unexpected})))
  assert.ok(voidMarkup.includes('Required void reason') && voidMarkup.includes('maxLength="254"') && voidMarkup.includes('type="checkbox"') && voidMarkup.includes('authenticated Administrator') && voidMarkup.includes('disabled=""'))
  const authorizedValue={...value,desktop:{...value.desktop,snapshot:{...native,removalAuthorization:{allowed:true,userId:'verified',user:'Verified administrator',reason:''}}}}
  {
    const markup = renderToStaticMarkup(h(GymContext.Provider, {value: authorizedValue}, h(MemberRemovalDialog, {member, onClose: unexpected})))
    assert.ok(markup.includes('class="confirmation-choice"') && /<button class="primary" disabled="">/.test(markup), 'Authorized removal still waits for explicit checkbox confirmation')
  }
  const staffRemoval = renderToStaticMarkup(h(GymContext.Provider, {value: authorizedValue}, h(StaffRemovalDialog, {staff:{id:'staff-1',name:'Saved trainer',version:1,assignedMembers:2},onClose:unexpected})))
  assert.ok(staffRemoval.includes('class="confirmation-choice"') && staffRemoval.includes('Salary payments, training invoices, attendance and unpaid earnings remain') && staffRemoval.includes('2 current member assignment(s)') && /<button class="primary" disabled="">Confirm permanent deletion/.test(staffRemoval))
  const authorizedVoid=renderToStaticMarkup(h(GymContext.Provider,{value:authorizedValue},h(ExpenseVoidDialog,{expense:desktopData(native).expenses[0],onClose:unexpected})))
  assert.ok(!authorizedVoid.includes('disabled=""'), 'verified administrator can confirm after filling reason/confirmation')
  const voidSnapshot={...native,expenses:[{...native.expenses[0],status:'Voided',effectiveAmountMinor:0,voidReason:'Duplicate electricity entry',voidedBy:'Verified administrator',voidedAt:'2026-10-03T02:00:00Z'}]}
  const voidValue={...value,desktop:{...value.desktop,snapshot:voidSnapshot},data:desktopData(voidSnapshot)}
  const historyMarkup=renderToStaticMarkup(h(GymContext.Provider,{value:voidValue},h(PageContent,{page:'Expenses',navigate:unexpected})))
  assert.ok(historyMarkup.includes('Stored electricity') && historyMarkup.includes('23.45') && historyMarkup.includes('Voided') && historyMarkup.includes('Duplicate electricity entry') && historyMarkup.includes('Verified administrator') && !historyMarkup.includes('Void / Reverse'), 'voided expense stays visible and cannot be voided twice')
  const expenseReport=renderToStaticMarkup(h(GymContext.Provider,{value:voidValue},h(PageContent,{page:'Reports',navigate:unexpected})))
  assert.ok(expenseReport.includes('Expense totals exclude voided records') && expenseReport.includes('Loading report totals'), 'report does not display UI-calculated cash totals before native summary arrives')
  console.log('PASS removal confirmations, unauthenticated lock, void history and native report loading')

  // The real browser provider still renders seeded demo screens and its existing login.
  globalThis.localStorage = { getItem: () => null, setItem: unexpected }
  globalThis.sessionStorage = { getItem: () => null, setItem: unexpected }
  const { GymProvider } = await server.ssrLoadModule('/src/context/BrowserGymProvider.tsx')
  const loginMarkup = renderToStaticMarkup(h(GymProvider, null, h(App)))
  assert.ok(loginMarkup.includes('login-page'), 'browser keeps demo login')
  globalThis.sessionStorage = { getItem: () => 'true', setItem: unexpected }
  const browserMarkup = renderToStaticMarkup(h(GymProvider, null, h(App)))
  assert.ok(browserMarkup.includes('Prinzz') && !browserMarkup.includes('Desktop SQLite'), 'demo remains separate')
  for (const name of names) {
    const markup = renderToStaticMarkup(h(GymProvider, null, h(PageContent, { page: name, navigate: unexpected })))
    if (name === 'Staff') assert.ok(markup.includes('Open the installed desktop application to manage staff.'), 'browser does not invent staff records')
    else assert.ok(markup.length > 300, `${name} browser demo screen renders`)
  }
  console.log('PASS separate browser demo login, provider and all ten routes')
} finally {
  await server.close()
}
