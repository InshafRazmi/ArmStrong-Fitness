import { useEffect, useRef, useState } from 'react'
import { isDesktop, nfcReaderSnapshot, type NfcReaderSnapshot } from './api'
import { createNfcReaderHub, type NfcScan, type NfcReaderRole } from './nfc-reader'
import { errorText } from './DesktopGymProvider'

const reader = createNfcReaderHub(async () => {
  try { return await nfcReaderSnapshot() }
  catch (error) { return { state: 'unavailable', message: errorText(error), readers: [] } }
})

export function useNfcReader(enabled: boolean, onCard?: (scan: NfcScan) => Promise<boolean> | boolean, role: NfcReaderRole = onCard ? 'capture' : 'observe') {
  const [snapshot, setSnapshot] = useState<NfcReaderSnapshot | null>(null)
  const callback = useRef(onCard)
  callback.current = onCard
  useEffect(() => {
    if (!enabled) return
    try { if(!isDesktop())return } catch { return }
    return reader.subscribe(setSnapshot, scan => callback.current?.(scan) ?? true, role)
  }, [enabled, role])
  return enabled ? snapshot : null
}
