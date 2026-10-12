import { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/ui/Icon'
import { NfcSuccessNotice } from '../components/NfcSuccessNotice'
import { createNfcChime, type NfcSuccess } from '../utils/nfcFeedback'

export function NfcFeedbackPreview() {
  const [success, setSuccess] = useState<NfcSuccess | null>(null)
  const [busy, setBusy] = useState(false)
  const [sound, setSound] = useState('Click a test button to play the animation and chime.')
  const [reducedMotion, setReducedMotion] = useState(false)
  const chime = useRef<ReturnType<typeof createNfcChime> | null>(null)
  const active = useRef(true)

  useEffect(() => {
    active.current = true
    return () => { active.current = false; chime.current?.dispose() }
  }, [])
  useEffect(() => {
    if (!success) return
    const timer = setTimeout(() => setSuccess(null), 1100)
    return () => clearTimeout(timer)
  }, [success])
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReducedMotion(preference.matches)
    update()
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])

  async function preview(entity: NfcSuccess['entity'], type: NfcSuccess['type']) {
    if (busy) return
    setBusy(true)
    chime.current ??= createNfcChime()
    // The first click must finish unlocking audio before scheduling the tones.
    const ready = await chime.current.prepare()
    if (!active.current) return
    setSuccess({ id: crypto.randomUUID(), name: `Preview ${entity}`, entity, type })
    const played = ready && chime.current.play()
    setSound(played ? `${entity} ${type.toLowerCase()} preview played. No attendance saved.`
      : 'Animation played. Sound is unavailable; check your browser sound permission and audio output.')
    setBusy(false)
  }

  return <main className="feedback-preview">
    <header>
      <span className="reader-eyebrow">ARMSTRONG FITNESS · LOCAL TEST</span>
      <h1>NFC feedback preview</h1>
      <p>Try the same confirmation animation and chime used by the desktop app.</p>
      <p className="feedback-test-note">No login needed. Test buttons do not save attendance or connect to the gym server.</p>
    </header>
    <div className="attendance-layout attendance-workspace">
      <section className="card scanner" aria-label="Confirmation preview">
        {success && <NfcSuccessNotice success={success} />}
        <span className="reader-eyebrow">NFC ATTENDANCE</span>
        <h2>Tap your card</h2>
        <p>One tap for members and staff</p>
        <div className="reader-stage" aria-hidden="true">
          <div className="reader-device">
            <div className="reader-chip" />
            <Icon name="signal" size={54} />
            <span>NFC</span>
            <small>ARMSTRONG FITNESS</small>
          </div>
        </div>
        <p className="reader-instruction">Use a test button to preview a successful scan.</p>
      </section>
      <section className="card feedback-controls">
        <h2>Test animation and sound</h2>
        <p>Each click replays the green confirmation and the two-note success chime.</p>
        <div className="feedback-buttons">
          {(['Member', 'Staff'] as const).flatMap(entity => (['Check-in', 'Check-out'] as const).map(type =>
            <button className="primary" key={`${entity}-${type}`} disabled={busy} onClick={() => void preview(entity, type)}>
              Test {entity.toLowerCase()} {type.toLowerCase()}
            </button>))}
        </div>
        <p className="feedback-sound-status" role="status">{sound}</p>
        {reducedMotion && <p>Your reduced motion setting is enabled, so the confirmation stays still.</p>}
        <p>Turn up your volume and allow sound for this page. You can replay any test as often as you like.</p>
      </section>
    </div>
  </main>
}
