import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useGym } from '../context/GymContext'
import { NfcSuccessNotice } from '../components/NfcSuccessNotice'
import { createNfcChime, nfcSuccess, type NfcSuccess } from '../utils/nfcFeedback'
import { errorText } from './DesktopGymProvider'
import type { NfcAttendanceOutcome, NfcReaderSnapshot } from './api'
import { useNfcReader } from './useNfcReader'

interface NfcAttendance {
  enabled: boolean
  reader: NfcReaderSnapshot | null
  busy: boolean
  error: string
  lastOutcome: NfcAttendanceOutcome | null
  recordCard: (uid: string, requestId: string) => Promise<boolean>
}
const NfcAttendanceContext = createContext<NfcAttendance | null>(null)
export const useNfcAttendance = () => useContext(NfcAttendanceContext)

// Mounted once inside the signed-in app, so navigation never restarts scanning.
export function NfcAttendanceProvider({ children }: { children: ReactNode }) {
  const { desktop } = useGym()
  const enabled = Boolean(desktop?.snapshot && (!desktop.authStatus?.requiresLogin
    || desktop.authStatus.authenticated && desktop.authStatus.canWrite))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState<NfcSuccess | null>(null)
  const [lastOutcome, setLastOutcome] = useState<NfcAttendanceOutcome | null>(null)
  const saving = useRef(false)
  const generation = useRef(0)
  const shownEvents = useRef(new Set<string>())
  const chime = useRef<ReturnType<typeof createNfcChime> | null>(null)
  useEffect(() => {
    generation.current++
    if (!enabled) { setBusy(false); setSuccess(null); setError(''); setLastOutcome(null) }
    const prepare = () => {
      chime.current ??= createNfcChime()
      void chime.current.prepare()
    }
    if (enabled) {
      window.addEventListener('pointerdown', prepare, true)
      window.addEventListener('keydown', prepare, true)
    }
    return () => {
      generation.current++
      window.removeEventListener('pointerdown', prepare, true)
      window.removeEventListener('keydown', prepare, true)
    }
  }, [enabled])
  useEffect(() => () => chime.current?.dispose(), [])
  useEffect(() => {
    if (!success) return
    const timer = setTimeout(() => setSuccess(null), 1100)
    return () => clearTimeout(timer)
  }, [success])
  useEffect(() => {
    if (!error) return
    const timer = setTimeout(() => setError(''), 5000)
    return () => clearTimeout(timer)
  }, [error])
  async function recordCard(uid: string, requestId: string) {
    if (!enabled || !desktop || !uid.trim()) return true
    if (saving.current) return false
    saving.current = true
    const session = generation.current
    setBusy(true); setError(''); setSuccess(null)
    chime.current ??= createNfcChime()
    void chime.current.prepare()
    try {
      const result = await desktop.recordNfcAttendance({ requestId, memberOrCard: uid, source: 'NFC' })
      if (session !== generation.current) return true
      setLastOutcome(result)
      const saved = nfcSuccess(result)
      if (saved && !shownEvents.current.has(saved.id)) {
        shownEvents.current.add(saved.id)
        setSuccess(saved)
        chime.current.play()
      }
    } catch (error) {
      if (session === generation.current) setError(errorText(error))
      throw error
    } finally {
      saving.current = false
      if (session === generation.current) setBusy(false)
    }
    return true
  }
  const reader = useNfcReader(enabled, async scan => {
    try { return await recordCard(scan.uid, scan.requestId) }
    // Consume a refused physical presentation once. Typed scans still receive
    // the error and retain their card/request ID for an explicit retry.
    catch { return true }
  }, 'attendance')
  return <NfcAttendanceContext.Provider value={{ enabled, reader, busy, error, lastOutcome, recordCard }}>
    {children}
    {enabled && (success || error) && <div className="global-nfc-feedback">
      {success && <NfcSuccessNotice success={success}/>}
      {error && <div className="login-error" role="alert">NFC attendance: {error}</div>}
    </div>}
  </NfcAttendanceContext.Provider>
}
