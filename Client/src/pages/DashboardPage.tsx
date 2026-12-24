import { useState } from 'react'
import { administratorAccess, pageAllowed } from '../utils/accountAccess'
import { IncomeTrend } from '../components/IncomeTrend'
import { DesktopPaymentsPage } from '../desktop/DesktopPaymentsPage'
import { Icon } from '../components/ui/Icon'
import { useGym } from '../context/GymContext'
import { money } from '../utils/format'
import { colomboToday, membershipDaysRemaining } from '../utils/membership'
import type { Page } from '../types/domain'
import { attendanceTotals } from '../utils/attendance'

function Kpi({label,value,note,icon}:{label:string;value:string;note:string;icon:string}) {
  const {mode}=useGym()
  if(mode==='desktop') return <div className="card kpi"><div className="icon-box"><Icon name={icon}/></div><div><span>{label}</span><strong>{value}</strong><small>{note}</small></div></div>
  return <div className="card kpi"><div className="metric-topline"><span>{label}</span><span className="icon-box"><Icon name={icon} size={18}/></span></div><strong>{value}</strong><small>{note}</small></div>
}
export function DashboardPage({navigate}:{navigate:(p:Page)=>void}) {
  const {data,desktop,mode} = useGym()
  const financials = administratorAccess(desktop?.authStatus)
  const [renewFor,setRenewFor] = useState<string | null>(null)
  const [expiryView,setExpiryView] = useState('Expiring')
  const today = desktop?.snapshot?.today ?? colomboToday()
  const recentAttendance = data.attendance.filter(row => row.date === today && !row.voidsId).slice(0, 4)
  const memberCounts = attendanceTotals(data.attendance.map(row=>({...row,personId:row.memberId})),today)
  const staffRows = (desktop?.snapshot?.staffAttendance ?? []).filter(row => row.businessOn === today).sort((a,b) => b.occurredAt.localeCompare(a.occurredAt))
  const staffCount = attendanceTotals(staffRows.map(row=>({...row,personId:row.staffId,date:row.businessOn})),today).total
  const expiringMembers = data.members.filter(row => row.status === 'Expiring').sort((a, b) => a.expiry.localeCompare(b.expiry))
  const expiryRows = data.members.filter(m=>m.status===expiryView).sort((a,b)=>a.expiry.localeCompare(b.expiry)||a.name.localeCompare(b.name))
  const snapshot = desktop?.snapshot
  const todayIncomeMinor = snapshot
    ? snapshot.payments.filter(row=>row.businessOn===today).reduce((sum,row)=>sum+row.netAmountMinor,0)
      +snapshot.sales.filter(row=>row.businessOn===today).reduce((sum,row)=>sum+row.totalMinor,0)
    : Math.round(data.payments.filter(row=>row.date===today).reduce((sum,row)=>sum+row.amount,0)*100)
  const todayExpenseMinor = snapshot?.expenses.filter(row=>row.businessOn===today).reduce((sum,row)=>sum+row.effectiveAmountMinor,0) ?? 0
  const cashInHandMinor = snapshot
    ? snapshot.payments.filter(row=>row.method==='Cash').reduce((sum,row)=>sum+row.netAmountMinor,0)
      +snapshot.sales.filter(row=>row.method==='Cash').reduce((sum,row)=>sum+row.totalMinor,0)
      -snapshot.expenses.filter(row=>row.method==='Cash').reduce((sum,row)=>sum+row.effectiveAmountMinor,0)
    : 0
  const income = todayIncomeMinor / 100
  const days = Array.from({length:28},(_,index)=>{
    const day = new Date(today+'T12:00:00Z')
    day.setUTCDate(day.getUTCDate()-27+index)
    return day.toISOString().slice(0,10)
  })
  const counts = days.map(day=>attendanceTotals(data.attendance.map(row=>({...row,personId:row.memberId})),day).total)
  const bars = desktop ? counts.map(count=>count/Math.max(1,...counts)*116) : [28,41,31,46,52,64,43,68,74,55,70,82,63,88,94,72,84,100,76,91,106,88,79,98,112,92,116,83]
  return <div className={financials ? "dashboard-page" : "dashboard-page standard-dashboard"}>{desktop && renewFor && <DesktopPaymentsPage renewFor={renewFor} onClose={()=>setRenewFor(null)}/>}{mode!=='desktop' && <div className="workspace-heading"><div><span className="workspace-eyebrow">DAILY OVERVIEW</span><h2>Your gym, at a glance.</h2><p>Memberships, check-ins and the day ahead.</p></div><div className="workspace-date"><span className="workspace-date-dot"/><time dateTime={today}>{new Date(today+'T12:00:00Z').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Colombo'})}</time></div></div>}<div className="kpi-grid">
    <Kpi label="Total Members" value={String(data.members.length)} note={mode==='desktop'?'Stored locally':'Registered members'} icon="users"/>
    {mode==='desktop' ? <div className="card kpi attendance-kpi"><div className="icon-box"><Icon name="signal"/></div><div><span>Today’s Attendance</span><strong>{memberCounts.total}</strong><div className="kpi-attendance-counts"><span>Male <b>{memberCounts.male}</b></span><span>Female <b>{memberCounts.female}</b></span><span>Staff <b>{staffCount}</b></span></div>{memberCounts.unspecified > 0 && <small>Unspecified {memberCounts.unspecified}</small>}</div></div> : <div className="card kpi attendance-kpi"><div className="metric-topline"><span>Today’s Attendance</span><span className="icon-box"><Icon name="signal" size={18}/></span></div><strong>{memberCounts.total}</strong><div className="kpi-attendance-counts"><span>Male <b>{memberCounts.male}</b></span><span>Female <b>{memberCounts.female}</b></span><span>Staff <b>{staffCount}</b></span></div>{memberCounts.unspecified > 0 && <small>Unspecified {memberCounts.unspecified}</small>}</div>}
    <Kpi label="Expiring Soon" value={String(expiringMembers.length)} note={mode==='desktop'?'Action required':'Ready for follow-up'} icon="card"/>
    {financials && <>
      <Kpi label="Today’s Income" value={money(income)} note={desktop?'Payments + retail sales':'Payments recorded'} icon="money"/>
      <Kpi label="Today’s Profit" value={money((todayIncomeMinor-todayExpenseMinor)/100)} note="Income less recorded expenses" icon="chart"/>
      {snapshot && <Kpi label="Cash in Hand" value={money(cashInHandMinor/100)} note="Recorded cash flow" icon="money"/>}
    </>}
  </div><div className="dashboard-grid">
    <section className="card chart-card"><div className="card-head"><div><h2>Attendance trend</h2><p>Members per day · last 28 days</p></div></div><div className="bar-chart">{bars.map((height,index)=><i key={index} title={desktop?days[index]+': '+counts[index]+' members':undefined} style={{height:`${height / 116 * 100}%`}}/>)}</div><div className="axis">{desktop?<>{[0,7,14,21,27].map(index=><span key={index}>{days[index].slice(5)}</span>)}</>:<><span>Sep 1</span><span>Sep 8</span><span>Sep 15</span><span>Sep 22</span><span>Sep 30</span></>}</div></section>
    {financials && <IncomeTrend today={today} snapshot={desktop?.snapshot ?? {payments:data.payments.map(p=>({...p,businessOn:p.date,netAmountMinor:Math.round(p.amount*100)})),sales:data.sales.map(s=>({...s,businessOn:s.date,totalMinor:Math.round(s.total*100)}))}}/>}
    <section className="card list-card attendance-card"><div className="card-head"><div><h2>Member attendance</h2><p>{memberCounts.total} members today</p></div><button className="link" onClick={()=>navigate('NFC Attendance')}>View all</button></div><div className="attendance-counts"><span>Male <b>{memberCounts.male}</b></span><span>Female <b>{memberCounts.female}</b></span>{memberCounts.unspecified>0 && <span>Unspecified <b>{memberCounts.unspecified}</b></span>}</div>{recentAttendance.map(row=><div className="list-row" key={row.id}><div><b title={row.name}>{row.name}</b><small>{row.source} · {row.gender ?? 'Unspecified'}</small></div><time>{row.time}</time><span className={row.type==='Check-in'?'tag green':'tag red'}>{row.type}</span></div>)}{!recentAttendance.length && <p className="dashboard-empty">No attendance recorded yet.</p>}</section>
    <section className="card list-card staff-attendance-card"><div className="card-head"><div><h2>Staff attendance</h2><p>{staffCount} staff today</p></div><button className="link" onClick={()=>navigate('NFC Attendance')}>View all</button></div>{staffRows.slice(0,4).map(row=><div className="list-row" key={row.id}><div><b title={row.name}>{row.name}</b><small>{row.source}</small></div><time>{new Date(row.occurredAt).toLocaleTimeString('en-GB',{timeZone:'Asia/Colombo',hour:'2-digit',minute:'2-digit'})}</time><span className={row.type==='Check-in'?'tag green':'tag red'}>{row.type}</span></div>)}{!staffRows.length && <p className="dashboard-empty">No staff attendance recorded yet.</p>}</section>
    <section className="card quick-card"><div className="card-head"><div><h2>Quick actions</h2><p>Reception tasks</p></div></div><div className="quick-grid">{[['Members','plus','Add member'],['Payments','money','Receive payment'],['Sales & Inventory','bag','New sale'],['NFC Attendance','signal','Check-in']].filter(row=>pageAllowed(row[0] as Page,desktop?.authStatus,mode)).map(row=><button key={row[0]} onClick={()=>navigate(row[0] as Page)}><Icon name={row[1]}/><span>{row[2]}</span></button>)}</div></section>
    <section className="card list-card expiry-card"><div className="card-head"><div><h2>Memberships expiring</h2><p>{expiryRows.length} needing follow-up</p></div><button className="link" onClick={()=>navigate('Members')}>View all</button></div>
      <select className="expiry-view" aria-label="Membership follow-up view" value={expiryView} onChange={e=>setExpiryView(e.target.value)}><option value="Expiring">Expiring soon</option><option value="Expired">Already expired</option></select>
      <div className="expiry-scroll" tabIndex={0} role="region" aria-label={expiryView === 'Expired' ? 'All expired memberships' : 'All expiring memberships'}>{expiryRows.map(row=><div className="list-row" key={row.id}><span className="avatar tiny">{row.initials}</span><div><b title={row.name}>{row.name}</b><small title={row.plan}>{row.plan}</small></div><span className="days">{expiryView === 'Expired' ? 'Expired' : `${membershipDaysRemaining(row.expiry,today,row.membershipStartsOn) ?? 0} days left`}</span>{desktop && <button className="link" disabled={!desktop.snapshot!.plans.some(p=>p.active&&p.priceMinor>0)} onClick={()=>setRenewFor(row.id)} aria-label={`Renew membership for ${row.name}`}>Renew</button>}</div>)}{!expiryRows.length && <p className="dashboard-empty">{expiryView === 'Expired' ? 'No expired memberships.' : 'No memberships expiring soon.'}</p>}</div>
    </section>
  </div></div>
}
