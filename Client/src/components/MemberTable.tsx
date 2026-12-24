import type { ReactNode } from 'react'
import type { Snapshot } from '../desktop/api'
import type { Member } from '../types/domain'
import { availableMemberColumns, type MemberColumnKey } from '../utils/memberTable'
import { colomboToday, membershipDaysRemaining } from '../utils/membership'
import { memberCreationDates } from '../utils/reception'
import { displayDate, money } from '../utils/format'
import { MemberActionsMenu } from './MemberActionsMenu'

export function MemberTable({ rows, columns, snapshot, today, empty, onReceive, onQuickLook, onEdit, onHistory, onDelete, allowRemoval = true }: {
  rows: Member[]; columns: MemberColumnKey[]; snapshot?: Snapshot; today: string; empty: string;
  onReceive: (id:string) => void; onQuickLook: (id:string) => void; onEdit: (member:Member) => void; onHistory: (member:Member) => void; onDelete: (member:Member) => void
  allowRemoval?: boolean
}) {
  const visible = availableMemberColumns(!!snapshot).filter(column => columns.includes(column.key))
  const dates = snapshot ? memberCreationDates(snapshot) : new Map<string,string>()
  const accounts = new Map(snapshot?.financialAccounts.map(account => [account.memberId,account]) ?? [])
  function content(key: MemberColumnKey, member: Member): ReactNode {
    const account=accounts.get(member.id)
    if(key==='member')return <div className="person"><span className="avatar tiny">{member.initials}</span><span><button className="member-name-button" onClick={() => onQuickLook(member.id)}>{member.name}</button><small title={member.id}>{member.id.length>16 ? member.id.slice(0,8)+'…' : member.id}</small></span></div>
    if(key==='phone')return member.phone || '—'
    if(key==='createdAt')return <span title={dates.get(member.id) ?? 'Original creation date unavailable'}>{dates.has(member.id) ? displayDate(colomboToday(new Date(dates.get(member.id)!))) : '—'}</span>
    if(key==='joinedOn')return member.joinedAt ? displayDate(member.joinedAt) : '—'
    if(key==='gender')return member.gender ?? 'Unspecified'
    if(key==='nfc')return member.nfcId || 'Not linked'
    if(key==='plan')return member.plan
    if(key==='trainer')return member.trainerName ?? 'None'
    if(key==='status')return <span className={member.status === 'Active' ? 'tag green' : member.status === 'Expired' || member.status === 'Archived' ? 'tag red' : 'tag amber'}>{member.status}</span>
    if(key==='due')return <span className={(account?.outstandingMinor ?? 0)>0 ? 'tag amber' : 'tag green'}>{money((account?.outstandingMinor ?? 0)/100)}</span>
    if(key==='credit')return money((account?.creditMinor ?? 0)/100)
    if(key==='expiry') {
      const days=member.active === false ? null : membershipDaysRemaining(member.expiry,today,member.membershipStartsOn)
      return <><span>{member.expiry ? displayDate(member.expiry) : '—'}</span><div className={`membership-days ${days === null ? 'unassigned' : days === 0 ? 'expired' : member.status === 'Scheduled' ? 'scheduled' : days <= 8 ? 'expiring' : ''}`}><b>{days === null ? '—' : `${days} day${days === 1 ? '' : 's'}`}</b>{member.status === 'Scheduled' && member.membershipStartsOn ? <small>Starts {displayDate(member.membershipStartsOn)}</small> : days === 1 && member.expiry === today ? <small>Expires today</small> : null}</div></>
    }
    return <div className="member-actions">
      <button className="primary compact" aria-label="Receive payment" title="Receive payment or renew membership" disabled={!snapshot || member.active === false} onClick={() => onReceive(member.id)}>Receive</button>
      <button className="secondary compact" aria-label={`Quick look for ${member.name}`} onClick={() => onQuickLook(member.id)}>Quick look</button>
      <MemberActionsMenu name={member.name} archived={member.active === false} onEdit={() => onEdit(member)} onHistory={snapshot ? () => onHistory(member) : undefined} onDelete={snapshot && allowRemoval ? () => onDelete(member) : undefined}/>
    </div>
  }
  return <div className="card table-card members-table"><table><thead><tr>{visible.map(column => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead><tbody>{rows.map(member => <tr key={member.id}>{visible.map(column => <td key={column.key} data-column={column.key} data-label={column.label}>{content(column.key,member)}</td>)}</tr>)}</tbody></table>{!rows.length && <p className="foundation-empty">{empty}</p>}</div>
}
