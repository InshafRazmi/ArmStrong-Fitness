import { useState } from 'react'
import { Modal } from './ui/Modal'
import { availableMemberColumns, defaultMemberColumns, type MemberColumnKey } from '../utils/memberTable'

export function MemberColumnsDialog({ columns, desktop, onApply, onClose }: {
  columns: MemberColumnKey[]; desktop: boolean; onApply: (columns: MemberColumnKey[]) => Promise<void>; onClose: () => void
}) {
  const choices = availableMemberColumns(desktop)
  const [selected, setSelected] = useState(columns)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try { await onApply(choices.filter(column => selected.includes(column.key)).map(column => column.key)); onClose() }
    catch (error) { setError(error instanceof Error ? error.message : String(error)) }
    finally { setBusy(false) }
  }
  return <Modal title="Choose member columns" onClose={() => { if (!busy) onClose() }}>
    <p className="form-note">Select the details to show in the member table. Member and Actions always stay visible.{desktop && ' Your selection is remembered on this computer.'}</p>
    <form onSubmit={event => void save(event)}>
      <fieldset className="member-column-options" disabled={busy}>
        <legend className="sr-only">Visible columns</legend>
        {choices.map(column => <label key={column.key}><input type="checkbox" checked={selected.includes(column.key)} disabled={'required' in column && column.required} onChange={event => setSelected(current => event.target.checked ? [...current, column.key] : current.filter(key => key !== column.key))}/><span>{column.label}{'required' in column && column.required && <small>Always visible</small>}</span></label>)}
      </fieldset>
      {error && <p role="alert" className="login-error">{error}</p>}
      <div className="member-column-footer"><button type="button" className="link" disabled={busy} onClick={() => setSelected(defaultMemberColumns.filter(key => choices.some(column => column.key === key)))}>Reset to default</button><div><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Apply columns'}</button></div></div>
    </form>
  </Modal>
}
