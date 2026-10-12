import { useEffect, useRef, useState } from 'react'
import { nfcReaderSnapshot, type NfcReaderSnapshot } from './api'
import { watchNfcReader, type NfcScan } from './nfc-reader'
import { errorText } from './DesktopGymProvider'

export function useNfcReader(enabled: boolean, onCard?: (scan: NfcScan) => Promise<boolean> | boolean) {
  const [snapshot, setSnapshot] = useState<NfcReaderSnapshot | null>(null)
  const callback = useRef(onCard)
  callback.current = onCard
  useEffect(() => {
    if (!enabled) return
    return watchNfcReader(async () => {
      try { return await nfcReaderSnapshot() }
      catch (error) { return { state: 'unavailable', message: errorText(error), readers: [] } }
    }, setSnapshot, scan => callback.current?.(scan) ?? true)
  }, [enabled])
  return snapshot
}
