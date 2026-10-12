import { useRef, useState } from 'react'
import { Modal } from '../components/ui/Modal'
import { useGym } from '../context/GymContext'
import { minorUnits } from './api'
import { errorText } from './DesktopGymProvider'
import { money } from '../utils/format'
import { useNfcReader } from './useNfcReader'

export function ExistingMemberDialog({ onClose }: { onClose: () => void }) {
  const { desktop } = useGym()
  const [snapshot] = useState(desktop!.snapshot!)
  const [requestId] = useState(() => crypto.randomUUID())
  const [form, setForm] = useState({ name: '', gender: '' as '' | 'Male' | 'Female', phone: '', email: '', nfcId: '',
    joinedOn: '', planId: '', planVersion: null as number | null, startsOn: '', endsOn: '',
    membershipFee: '0', membershipPaid: '0', admissionFee: '0', admissionPaid: '0', reference: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const allowed = Boolean(desktop!.snapshot!.removalAuthorization.allowed)
  const [scanning, setScanning] = useState(false)
  const cardInput = useRef<HTMLInputElement>(null)
  const reader = useNfcReader(scanning && allowed && !busy, scan => {
    setForm(current => ({...current,nfcId:scan.uid})); setScanning(false); return true
  })
  const plans = snapshot.plans.filter(plan => plan.active)
  const membershipDue = Number(form.membershipFee) - Number(form.membershipPaid)
  const admissionDue = Number(form.admissionFee) - Number(form.admissionPaid)
  const totalDue = membershipDue + admissionDue
  const invalidPaid = membershipDue < 0 || admissionDue < 0
  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (busy || !allowed) return
    setBusy(true); setError('')
    try {
      if (!form.gender) throw new Error('Choose Male or Female.')
      if (invalidPaid) throw new Error('Already paid cannot exceed the agreed fee.')
      await desktop!.registerExistingMember({ requestId, name: form.name, gender: form.gender, phone: form.phone,
        email: form.email, nfcId: form.nfcId, joinedOn: form.joinedOn,
        planId: form.planId || null, planVersion: form.planId ? form.planVersion : null,
        startsOn: form.planId ? form.startsOn : null, endsOn: form.planId ? form.endsOn : null,
        membershipFeeMinor: form.planId ? minorUnits(Number(form.membershipFee)) : 0,
        membershipPaidMinor: form.planId ? minorUnits(Number(form.membershipPaid)) : 0,
        admissionFeeMinor: minorUnits(Number(form.admissionFee)), admissionPaidMinor: minorUnits(Number(form.admissionPaid)),
        reference: form.reference })
      onClose()
    } catch (cause) { setError(errorText(cause)) }
    finally { setBusy(false) }
  }
  const amountField = (key: 'membershipFee' | 'membershipPaid' | 'admissionFee' | 'admissionPaid', label: string) =>
    <label><span>{label} (Rs.)</span><input type="number" required min="0" max="1000000000" step="0.01"
      value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })}/></label>
  return <Modal title="Add existing member" onClose={() => { if (!busy) onClose() }}>
    <p className="form-note">Copy the member's current membership and balances from your paper records.</p>
    <form className="modal-form" onSubmit={event => void save(event)}>
      <fieldset className="foundation-fields" disabled={busy || !allowed}>
        <label><span>Full name</span><input required maxLength={120} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })}/></label>
        <label><span>Gender</span><select required value={form.gender} onChange={event => setForm({ ...form, gender: event.target.value as typeof form.gender })}><option value="" disabled>Select gender</option><option>Male</option><option>Female</option></select></label>
        <label><span>Phone</span><input required maxLength={40} value={form.phone} onChange={event => setForm({ ...form, phone: event.target.value })}/></label>
        <label><span>Email (optional)</span><input type="email" maxLength={254} value={form.email} onChange={event => setForm({ ...form, email: event.target.value })}/></label>
        <label className="nfc-form-field"><span>NFC card ID (optional)</span><div className={`nfc-input-row${scanning ? ' scanning' : ''}`}><input ref={cardInput} maxLength={128} value={form.nfcId} onChange={event => setForm({ ...form, nfcId: event.target.value })} onKeyDown={event => { if (event.key === 'Enter' && scanning) { event.preventDefault(); setScanning(false) } }}/><button type="button" className="secondary scan-button" onClick={() => { setForm(current => ({...current,nfcId:''})); setScanning(value => !value); requestAnimationFrame(() => cardInput.current?.focus()) }}>{scanning ? 'Cancel scan' : 'Scan card'}</button></div>{scanning && <small className="scan-message">{reader?.message ?? 'Tap a card on the reader.'}{reader?.readers.find(device => device.error)?.error}</small>}</label>
        <label><span>Original joining date</span><input required type="date" min="1900-01-01" max={snapshot.today} value={form.joinedOn} onChange={event => setForm({ ...form, joinedOn: event.target.value })}/></label>
        <label><span>Membership package</span><select value={form.planId} onChange={event => {
          const plan = plans.find(item => item.id === event.target.value)
          setForm({ ...form, planId: plan?.id ?? '', planVersion: plan?.version ?? null,
            membershipFee: plan ? (plan.priceMinor / 100).toFixed(2) : '0', membershipPaid: '0' })
        }}><option value="">No membership — details only</option>{plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></label>
        {form.planId && <>
          <label><span>Original membership start</span><input required type="date" min={form.joinedOn || '1900-01-01'} max="2200-12-31" value={form.startsOn} onChange={event => setForm({ ...form, startsOn: event.target.value })}/></label>
          <label><span>Original expiry (last valid day)</span><input required type="date" min={form.startsOn || '1900-01-01'} max="2200-12-31" value={form.endsOn} onChange={event => setForm({ ...form, endsOn: event.target.value })}/></label>
          {amountField('membershipFee', 'Membership fee agreed')}
          {amountField('membershipPaid', 'Membership already paid')}
        </>}
        {amountField('admissionFee', 'Admission fee agreed')}
        {amountField('admissionPaid', 'Admission already paid')}
        <label><span>Book page or receipt reference (optional)</span><input maxLength={254} value={form.reference} onChange={event => setForm({ ...form, reference: event.target.value })}/></label>
        <p className="form-note">Already-paid amounts are saved as paper history. Receive any new payment after saving this member.</p>
        <p className="form-note">Due to pay: <b>{Number.isFinite(totalDue) && !invalidPaid ? money(totalDue) : 'Check fee and paid amounts'}</b></p>
        <button type="submit" className="primary" disabled={invalidPaid}>{busy ? 'Saving…' : 'Save existing member'}</button>
      </fieldset>
      {!allowed && <p className="form-note">An active Administrator must sign in to enter existing members.</p>}
      {error && <div role="alert" className="login-error">{error}</div>}
    </form>
  </Modal>
}
