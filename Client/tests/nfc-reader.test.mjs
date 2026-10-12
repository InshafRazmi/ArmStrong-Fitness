import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } })
try {
  const { watchNfcReader } = await server.ssrLoadModule('/src/desktop/nfc-reader.ts')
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

  globalThis.window = {__TAURI__:{core:{invoke:async (command,args) => { assert.equal(command,'nfc_reader_snapshot'); assert.equal(args,undefined); return snapshot }}}}
  assert.deepEqual(await nfcReaderSnapshot(),snapshot,'native read-only command is used')
  delete globalThis.window
  console.log('PASS NFC native command, held-card suppression, quick-tap delivery, screen activation, scan identity, busy deferral, reconnect and cleanup')
} finally { await server.close() }
