import type { NfcReader, NfcReaderSnapshot } from './api'
import { startPolling } from './polling'

export type NfcScan = { uid: string; requestId: string; reader: string }
export type NfcReaderRole = 'attendance' | 'capture' | 'observe'

// All screens share one delivery cursor. Card linking/testing owns a tap before
// attendance, and its consumed presentation cannot reappear after navigation.
export function createNfcReaderHub(load: () => Promise<NfcReaderSnapshot>, timers = globalThis) {
  type Subscriber = { role: NfcReaderRole; onSnapshot: (snapshot: NfcReaderSnapshot) => void; onCard?: (scan: NfcScan) => Promise<boolean> | boolean }
  const subscribers = new Set<Subscriber>()
  const pending = new Map<string, Subscriber>()
  let stop: (() => void) | undefined
  let latest: NfcReaderSnapshot | null = null
  return {
    subscribe(onSnapshot: Subscriber['onSnapshot'], onCard?: Subscriber['onCard'], role: NfcReaderRole = 'capture') {
      const subscriber = { role, onSnapshot, onCard }
      subscribers.add(subscriber)
      if (latest) onSnapshot(latest)
      stop ??= watchNfcReader(load, snapshot => {
        latest = snapshot
        for (const entry of subscribers) entry.onSnapshot(snapshot)
      }, async scan => {
        const entries = [...subscribers].reverse()
        const owner = pending.get(scan.requestId) ?? entries.find(entry => entry.role === 'capture' && entry.onCard)
          ?? entries.find(entry => entry.role === 'attendance' && entry.onCard)
        if (!owner) return true
        if (!subscribers.has(owner)) { pending.delete(scan.requestId); return true }
        pending.set(scan.requestId, owner)
        const accepted = await owner.onCard?.(scan) ?? true
        if (accepted) pending.delete(scan.requestId)
        return accepted
      }, timers)
      return () => {
        subscribers.delete(subscriber)
        if (!subscribers.size) { stop?.(); stop = undefined; latest = null; pending.clear() }
      }
    },
  }
}

export function watchNfcReader(load: () => Promise<NfcReaderSnapshot>,
  onSnapshot: (snapshot: NfcReaderSnapshot) => void,
  onCard: (scan: NfcScan) => Promise<boolean> | boolean,
  timers = globalThis) {
  let active = true
  const delivered = new Map<string, string>()
  let cursor: number | null = null
  const stop = startPolling(async () => {
    const snapshot = await load()
    if (!active) return
    onSnapshot(snapshot)
    // A new signed-in session starts at the current cursor, including held
    // cards. Taps made before login or in an earlier capture must not be replayed.
    if (cursor === null && snapshot.scanCursor !== undefined) {
      cursor = snapshot.scanCursor
      for (const reader of snapshot.readers) {
        if (reader.presentationId) delivered.set(reader.name, reader.presentationId)
      }
    }
    for (const scan of snapshot.recentScans ?? []) {
      if (!active) return
      if (scan.sequence <= (cursor ?? 0)) continue
      if (!await onCard({uid:scan.uid,requestId:scan.presentationId,reader:scan.reader})) return
      delivered.set(scan.reader,scan.presentationId)
      cursor = scan.sequence
    }
    for (const reader of snapshot.readers) {
      if (!active) return
      if (!reader.cardPresent || !reader.uid || !reader.presentationId || delivered.get(reader.name) === reader.presentationId) continue
      // Use the native presentation ID as the attendance request ID. Reopening
      // Attendance while a card is held replays the receipt instead of toggling.
      if (await onCard({ uid: reader.uid, requestId: reader.presentationId, reader: reader.name })) {
        delivered.set(reader.name, reader.presentationId)
      }
    }
    for (const name of delivered.keys()) {
      if (!snapshot.readers.some((reader: NfcReader) => reader.name === name)) delivered.delete(name)
    }
  }, 500, timers)
  return () => { active = false; stop() }
}
