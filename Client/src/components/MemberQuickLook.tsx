import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { Modal } from './ui/Modal'
import { useGym } from '../context/GymContext'
import { desktopMembers } from '../desktop/adapter'
import { ReceiptView } from '../desktop/ReceiptView'
import type { ReceiptDocument } from '../desktop/api'
import type { Member } from '../types/domain'
import { colomboToday, membershipDaysRemaining } from '../utils/membership'
import { memberCreationDates } from '../utils/reception'
import { displayDate, money } from '../utils/format'

const tabs = ['Overview','Memberships','Payments','Attendance'] as const
type Tab = typeof tabs[number]
export function MemberQuickLook({ memberId, onClose, onEdit, onReceive, onHistory }: {
  memberId: string; onClose: () => void; onEdit: (member: Member) => void; onReceive: (id: string) => void; onHistory: (member: Member) => void
}) {
  const { desktop, data } = useGym()
  const snapshot = desktop?.snapshot
  const member = (snapshot ? desktopMembers(snapshot,true) : data.members).find(member => member.id === memberId)
  const [tab, setTab] = useState<Tab>('Overview')
  const [receipt, setReceipt] = useState<ReceiptDocument | null>(null)
  const [receiptOpen, setReceiptOpen] = useState(false)
  const [receiptBusy, setReceiptBusy] = useState(false)
  const [receiptError, setReceiptError] = useState('')
  const [receiptId, setReceiptId] = useState('')
  const tabId = useId()
  async function viewReceipt(id: string) {
    setReceiptId(id); setReceipt(null); setReceiptError(''); setReceiptOpen(true); setReceiptBusy(true)
    try { setReceipt(await desktop!.paymentReceipt(id)) }
    catch(error) { setReceiptError(error instanceof Error ? error.message : String(error)) }
    finally { setReceiptBusy(false) }
  }
  if (!member) return <Modal title="Member unavailable" onClose={onClose}><p>This member is no longer in the current records. Refresh the list to continue.</p></Modal>
  const today = snapshot?.today ?? colomboToday()
  const remaining = member.active === false ? null : membershipDaysRemaining(member.expiry,today,member.membershipStartsOn)
  const account = snapshot?.financialAccounts.find(account => account.memberId === memberId)
  const created = snapshot ? memberCreationDates(snapshot).get(memberId) : undefined
  const periods = snapshot?.periods.filter(period => period.memberId === memberId).sort((a,b) => b.startsOn.localeCompare(a.startsOn) || a.id.localeCompare(b.id)) ?? []
  const invoices = snapshot?.invoices.filter(invoice => invoice.memberId === memberId) ?? []
  const payments = snapshot?.payments.filter(payment => payment.memberId === memberId) ?? []
  const attendance = (snapshot?.attendance ?? data.attendance).filter(event => event.memberId === memberId)
  const paper = snapshot?.existingMembers?.find(record => record.memberId === memberId)
  const field = (label:string, value:string | undefined) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>
  return <>
    <Modal title={`Quick look — ${member.name}`} drawer onClose={onClose}>
      <div className="member-detail-identity"><span className="avatar">{member.initials}</span><div><strong>{member.name}</strong><small>{member.id}</small></div><span className={member.status === 'Active' ? 'tag green' : member.status === 'Expired' || member.status === 'Archived' ? 'tag red' : 'tag amber'}>{member.status}</span></div>
      <div className="member-detail-summary"><div><small>Membership</small><b>{member.plan}</b></div><div><small>Last valid day</small><b>{member.expiry ? displayDate(member.expiry) : '—'}</b><small>{remaining === null ? 'No current membership' : `${remaining} day${remaining === 1 ? '' : 's'} remaining`}</small></div>{snapshot && <><div><small>Amount due</small><b>{money((account?.outstandingMinor ?? 0)/100)}</b></div><div><small>Available credit</small><b>{money((account?.creditMinor ?? 0)/100)}</b></div></>}</div>
      <div className="member-detail-actions"><button className="primary compact" disabled={!desktop || member.active === false} onClick={() => onReceive(memberId)}>Receive / renew</button><button className="secondary compact" disabled={member.active === false} onClick={() => onEdit(member)}>Edit member</button></div>
      <div className="member-detail-tabs" role="tablist" aria-label="Member details">{tabs.map(name => <button key={name} type="button" role="tab" id={`${tabId}-${name}`} aria-controls={`${tabId}-panel`} aria-selected={tab === name} onClick={() => setTab(name)}>{name}</button>)}</div>
      <div role="tabpanel" id={`${tabId}-panel`} aria-labelledby={`${tabId}-${tab}`} className="member-detail-panel">
        {tab === 'Overview' && <>
          <dl className="member-detail-fields">
            {field('Full name',member.name)}{field('Phone',member.phone)}{field('Email',member.email)}{field('Gender',member.gender ?? 'Unspecified')}{field('Joining date',member.joinedAt ? displayDate(member.joinedAt) : undefined)}{field('Created date',created ? displayDate(colomboToday(new Date(created))) : undefined)}{field('NFC card',member.nfcId || 'Not linked')}{field('Trainer',member.trainerName ?? 'None')}{member.archivedAt && field('Archived on',displayDate(colomboToday(new Date(member.archivedAt))))}
          </dl>
          {paper && <section className="member-detail-section"><h3>Original opening records</h3><p className="form-note">{paper.reference || 'Existing member entry'} · Recorded {displayDate(paper.recordedOn)}</p><div className="table-card"><table><thead><tr><th>Fee</th><th>Agreed</th><th>Previously paid</th><th>Opening due</th></tr></thead><tbody><tr><td>Membership</td><td>{money(paper.membershipFeeMinor/100)}</td><td>{money(paper.membershipPaidMinor/100)}</td><td>{money(paper.membershipDueMinor/100)}</td></tr><tr><td>Admission</td><td>{money(paper.admissionFeeMinor/100)}</td><td>{money(paper.admissionPaidMinor/100)}</td><td>{money(paper.admissionDueMinor/100)}</td></tr></tbody></table></div><p className="form-note">Original paid amounts are historical records. Current balances above include later invoices and payments.</p></section>}
        </>}
        {tab === 'Memberships' && <>
          <div className="member-detail-section-head"><h3>Membership history</h3>{desktop && <button className="secondary compact" onClick={() => onHistory(member)}>Membership dates/history</button>}</div>
          {periods.length ? <div className="table-card"><table><thead><tr><th>Plan</th><th>Start</th><th>Last valid day</th><th>Agreed fee</th><th>Status today</th></tr></thead><tbody>{periods.map(period => <tr key={period.id}><td>{period.planName}</td><td>{displayDate(period.startsOn)}</td><td>{displayDate(period.endsOn)}</td><td>{money(period.priceMinor/100)}</td><td>{period.status}</td></tr>)}</tbody></table></div> : <p className="foundation-empty">{desktop ? 'No membership periods recorded.' : `${member.plan}${member.expiry ? ' · expires ' + displayDate(member.expiry) : ''}`}</p>}
          <p className="form-note">Agreed fees describe each membership period. Collected amounts and current balances appear under Payments.</p>
        </>}
        {tab === 'Payments' && <>
          {snapshot ? <>
            <h3>Invoices</h3><div className="table-card"><table><thead><tr><th>Invoice / description</th><th>Issued</th><th>Amount</th><th>Paid</th><th>Outstanding</th><th>Status</th></tr></thead><tbody>{invoices.map(invoice => <tr key={invoice.id}><td>{invoice.number}<small className="foundation-id">{invoice.description}</small></td><td>{displayDate(invoice.issuedOn)}</td><td>{money(invoice.amountMinor/100)}</td><td>{money(invoice.paidMinor/100)}</td><td>{money(invoice.outstandingMinor/100)}</td><td>{invoice.status}</td></tr>)}</tbody></table>{!invoices.length && <p className="foundation-empty">No invoices recorded.</p>}</div>
            <h3>Payments and receipts</h3><div className="table-card"><table><thead><tr><th>Receipt / date</th><th>Method</th><th>Cash effect</th><th>Allocated</th><th>Credit</th><th>Status</th><th></th></tr></thead><tbody>{payments.map(payment => <tr key={payment.id}><td>{payment.receiptNumber}<small className="foundation-id">{displayDate(payment.businessOn)}</small></td><td>{payment.method}</td><td>{money(payment.netAmountMinor/100)}</td><td>{money(payment.allocatedMinor/100)}</td><td>{money(payment.unallocatedMinor/100)}</td><td>{payment.status}{payment.reversalReason && <small className="foundation-id">{payment.reversalReason}</small>}</td><td><button className="link" disabled={receiptBusy} onClick={() => void viewReceipt(payment.id)}>View receipt</button></td></tr>)}</tbody></table>{!payments.length && <p className="foundation-empty">No payments recorded.</p>}</div>
          </> : <p className="form-note">Open the desktop application for saved invoices, balances and receipts.</p>}
        </>}
        {tab === 'Attendance' && <><h3>Attendance history · {attendance.length}</h3><div className="table-card"><table><thead><tr><th>Date</th><th>Time</th><th>Event</th><th>Source</th><th>Status</th></tr></thead><tbody>{attendance.map(event => <tr key={event.id}><td>{displayDate('businessOn' in event ? event.businessOn : event.date)}</td><td>{'occurredAt' in event ? new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Colombo',hour:'2-digit',minute:'2-digit'}).format(new Date(event.occurredAt)) : event.time}</td><td>{event.type}</td><td>{event.source}</td><td>{event.voidsId ? 'Correction' : attendance.some(other => other.voidsId === event.id) ? 'Corrected' : 'Recorded'}</td></tr>)}</tbody></table>{!attendance.length && <p className="foundation-empty">No attendance recorded.</p>}</div></>}
      </div>
    </Modal>
    {receiptOpen && <Modal title="Saved receipt preview" onClose={() => { if (!receiptBusy) setReceiptOpen(false) }}>
      {receiptBusy && <p role="status">Reading saved receipt…</p>}{receiptError && <div role="alert" className="login-error">{receiptError}<button className="link" onClick={() => void viewReceipt(receiptId)}>Retry receipt</button></div>}
      {receipt && <><button className="primary" onClick={() => { try { window.print() } catch(error) { setReceiptError(String(error)) } }}>Print / system preview</button><ReceiptView document={receipt}/>{createPortal(<div className="finance-print-only"><ReceiptView document={receipt}/></div>,document.body)}</>}
    </Modal>}
  </>
}
