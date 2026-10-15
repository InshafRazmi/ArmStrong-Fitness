import type { NfcReaderSnapshot } from '../../desktop/api'

export function NfcConnectionStatus({ reader }: { reader: NfcReaderSnapshot | null }) {
  const checking = !reader || reader.state === 'checking'
  const connected = reader?.state === 'connected' && reader.readers.length > 0
  return <div role="status" className={`nfc-connection ${checking ? 'checking' : connected ? 'connected' : 'disconnected'}`}><span aria-hidden="true" className="nfc-connection-dot"/>{checking ? 'Checking connection…' : connected ? 'Connected' : 'No connection'}</div>
}
