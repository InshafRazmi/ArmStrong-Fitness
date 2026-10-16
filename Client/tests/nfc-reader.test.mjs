import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } })
try {
  const { watchNfcReader, createNfcReaderHub } = await server.ssrLoadModule('/src/desktop/nfc-reader.ts')
  const { nfcReaderSnapshot } = await server.ssrLoadModule('/src/desktop/api.ts')
  const scan = { name: 'ACS ACR122U', cardPresent: true, uid: '0012ABEF', presentationId: 'native-presentation-1', error: null }
  let snapshot = { state: 'connected', message: 'Connected', readers: [scan] }
  let tick, first, loads = 0, canAccept = true
  const captured = [], reported = []
  const timers = { setTimeout: cb => { first = cb; return 1 }, clearTimeout: () => {}, setInterval: (cb, delay) => { assert.equal(delay,500); tick=cb; return 2 }, clearInterval: () => {} }
  const flush = () => new Promise(resolve => setImmediate(resolve))
  const stop = watchNfcReader(async () => { loads++; return snapshot }, value => reported.push(value), async value => {
    if (!canAccept) return false
    captured.push(value); return true
  }, timers)
  first(); await flush(); tick(); await flush()
  assert.deepEqual(captured, [{ uid: scan.uid, requestId: scan.presentationId, reader: scan.name }], 'held card saves once with native replay identity')
  snapshot = {...snapshot,readers:[{...scan,presentationId:'native-presentation-2'}]}
  canAccept = false; tick(); await flush()
  assert.equal(captured.length,1,'busy saves defer the next physical card')
  canAccept = true; tick(); await flush()
  assert.equal(captured.length,2,'next card is delivered after the save slot opens')
  assert.equal(captured[1].requestId,'native-presentation-2')
  snapshot = {...snapshot,readers:[{...scan,cardPresent:false,uid:null,presentationId:null}]}
  tick(); await flush(); assert.equal(captured.length,2,'card removal never records attendance')
  snapshot = {...snapshot,readers:[]}; tick(); await flush()
  snapshot = {...snapshot,readers:[{...scan,presentationId:'native-presentation-3'}]}; tick(); await flush()
  assert.equal(captured.length,3,'reconnected reader recovers')
  stop(); const count = loads; tick(); await flush(); assert.equal(loads,count,'cleanup stops polling')

  let resolveLoad, late = 0
  const stopPending = watchNfcReader(() => new Promise(resolve => { resolveLoad=resolve }), () => late++, () => {late++;return true}, timers)
  first(); stopPending(); resolveLoad(snapshot); await flush()
  assert.equal(late,0,'late hardware response after closing form cannot capture or save')

  const fast = []
  snapshot = {state:'connected',message:'Connected',readers:[],scanCursor:1,recentScans:[{reader:scan.name,uid:'EARLIER-SETTINGS-CARD',presentationId:'earlier',sequence:1}]}
  const stopFast = watchNfcReader(async () => snapshot, () => {}, value => {fast.push(value);return true},timers)
  first(); await flush()
  assert.equal(fast.length,0,'a newly opened attendance page cannot save an earlier Settings test')
  snapshot = {...snapshot,scanCursor:3,recentScans:[...snapshot.recentScans,
    {reader:scan.name,uid:scan.uid,presentationId:'fast-tap-1',sequence:2},
    {reader:scan.name,uid:'NEXT',presentationId:'fast-tap-2',sequence:3}]}
  tick(); await flush(); tick(); await flush()
  assert.deepEqual(fast.map(value => value.requestId),['fast-tap-1','fast-tap-2'],'quick taps removed before the next poll are saved in order, once')
  stopFast()

  let starts = 0, stops = 0, hubLoads = 0, saving = false
  const hubTimers = {...timers, setInterval: (callback, delay) => { starts++; return timers.setInterval(callback, delay) }, clearInterval: () => { stops++ }}
  const attendance = [], captures = [], statuses = []
  snapshot = {state:'connected',message:'Connected',readers:[scan],scanCursor:1,recentScans:[{reader:scan.name,uid:scan.uid,presentationId:scan.presentationId,sequence:1}]}
  const hub = createNfcReaderHub(async () => { hubLoads++; return snapshot }, hubTimers)
  const unsubscribeAttendance = hub.subscribe(value => statuses.push(value), async value => {
    if (saving) return false
    attendance.push(value); return true
  }, 'attendance')
  let stopPage = hub.subscribe(() => {}, undefined, 'observe')
  first(); await flush()
  assert.equal(attendance.length, 0, 'a held pre-login card never creates attendance')
  assert.equal(starts, 1, 'attendance and page status share one hardware poller')
  function tap(presentationId, uid = scan.uid) {
    const sequence = snapshot.scanCursor + 1
    snapshot = {...snapshot,scanCursor:sequence,readers:[{...scan,uid,presentationId}],recentScans:[...snapshot.recentScans,{reader:scan.name,uid,presentationId,sequence}]}
  }
  tap('dashboard-tap'); tick(); await flush()
  assert.deepEqual(attendance.map(row => row.requestId), ['dashboard-tap'])
  stopPage(); stopPage = hub.subscribe(() => {}, undefined, 'observe')
  tick(); await flush()
  assert.equal(attendance.length, 1, 'navigation while holding a card cannot toggle attendance')
  assert.equal(starts, 1, 'page navigation does not restart the shared cursor')
  const stopCapture = hub.subscribe(() => {}, value => { captures.push(value); return true }, 'capture')
  tap('member-link-tap'); tick(); await flush()
  assert.deepEqual(captures.map(row => row.requestId), ['member-link-tap'])
  assert.equal(attendance.length, 1, 'linking a member or staff card does not record attendance')
  stopCapture(); tick(); await flush()
  assert.equal(attendance.length, 1, 'closing capture with its card held never replays it as attendance')
  const stopTest = hub.subscribe(() => {}, value => { captures.push(value); return true }, 'capture')
  tap('settings-test-tap'); tick(); await flush(); stopTest()
  tick(); await flush()
  assert.equal(attendance.length, 1, 'reader testing consumes its tap without attendance after navigation')
  const stopBusyCapture = hub.subscribe(() => {}, () => false, 'capture')
  tap('closed-busy-capture'); tick(); await flush(); stopBusyCapture()
  tick(); await flush()
  assert.equal(attendance.length, 1, 'a pending capture is discarded when its form closes, never reassigned to attendance')
  saving = true; tap('busy-attendance'); tick(); await flush()
  assert.equal(attendance.length, 1)
  saving = false; tick(); await flush(); tick(); await flush()
  assert.deepEqual(attendance.map(row => row.requestId), ['dashboard-tap','busy-attendance'], 'busy attendance is delivered once with its original native request ID')
  unsubscribeAttendance(); stopPage()
  const stoppedLoads = hubLoads; tick(); await flush()
  assert.equal(hubLoads, stoppedLoads, 'logout removes the last subscription and stops hardware delivery')
  assert.equal(stops, 1)
  assert.ok(statuses.length > 1)

  globalThis.window = {__TAURI__:{core:{invoke:async (command,args) => { assert.equal(command,'nfc_reader_snapshot'); assert.equal(args,undefined); return snapshot }}}}
  assert.deepEqual(await nfcReaderSnapshot(),snapshot,'native read-only command is used')
  delete globalThis.window
  console.log('PASS NFC native command, held-card suppression, quick-tap delivery, screen activation, scan identity, busy deferral, reconnect and cleanup')
  console.log('PASS shared NFC attendance on any page, capture/test priority, navigation, pre-login suppression, busy capture cancellation and logout cleanup')
} finally { await server.close() }
