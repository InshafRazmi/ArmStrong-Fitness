import { useRef, useState } from 'react'
import { useNfcReader } from './useNfcReader'

export function NfcReaderPanel() {
  const [testing, setTesting] = useState(false)
  const [uid, setUid] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const snapshot = useNfcReader(true, scan => {
    if (!testing) return true
    setUid(scan.uid)
    setTesting(false)
    return true
  }, testing ? 'capture' : 'observe')
  return <>
    <p>ACR122U and other compatible smart-card readers are detected automatically. Keyboard readers can type into the card field.</p>
    <p role="status">{snapshot?.message ?? 'Checking for smart-card readers…'}</p>
    {snapshot?.readers.map(reader => <div className="setting-line" key={reader.name}>
      <div><b>{reader.name}</b><small>{reader.error ?? (reader.cardPresent ? 'Card present' : 'Waiting for a card')}</small></div>
      <span>{reader.error ? 'Check reader' : 'Connected'}</span>
    </div>)}
    <form onSubmit={event => { event.preventDefault(); if (uid.trim()) setTesting(false) }}>
      <label><span>Test card ID</span><input ref={input} aria-label="Reader test card ID" maxLength={128} value={uid} readOnly={!testing}
        placeholder={testing ? 'Tap a card or scan with a keyboard reader' : 'Card ID appears after a test scan'}
        onChange={event => setUid(event.target.value)}/></label>
      <button type="button" className="primary" onClick={() => { setUid(''); setTesting(value => !value); requestAnimationFrame(() => input.current?.focus()) }}>{testing ? 'Cancel test' : 'Test reader'}</button>
    </form>
    {testing && <p role="status">Waiting for a card. This test does not record attendance.</p>}
    {!testing && uid && <p role="status">Card captured: <b>{uid}</b>. No attendance recorded.</p>}
  </>
}
