import type { NfcReader, NfcReaderSnapshot } from './api'
import { startPolling } from './polling'

export type NfcScan = { uid: string; requestId: string; reader: string }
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
    // A newly opened screen starts at the current cursor. Earlier Settings or
    // registration scans cannot become attendance when navigating to this page.
    if (cursor === null && snapshot.scanCursor !== undefined) cursor = snapshot.scanCursor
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
