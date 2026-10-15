import { useState } from 'react'
import { money, displayDate } from '../utils/format'
import { incomeDays, type IncomeSource } from '../utils/reception'

export function IncomeTrend({ snapshot, today }: { snapshot: IncomeSource; today: string }) {
  const [range,setRange] = useState(30)
  const [selected,setSelected] = useState<number | null>(null)
  const days = incomeDays(snapshot,today,range)
  const total = days.reduce((sum,day)=>sum+day.amountMinor,0)
  const maximum = Math.max(1,...days.map(d=>d.amountMinor))
  const minimum = Math.min(0,...days.map(d=>d.amountMinor))
  const y = (amount: number) => 120 - (amount-minimum)/(maximum-minimum)*104
  const x = (index: number) => 12 + index/(days.length-1)*276
  const current = selected === null ? days[days.length-1] : days[selected]
  const line = days.map((day,i)=>`${x(i)},${y(day.amountMinor)}`).join(' ')
  return <section className="card income-card"><div className="card-head"><div><h2>Income trend</h2><p>Payments + retail sales · LKR</p></div><select aria-label="Income graph period" value={range} onChange={e=>{setRange(Number(e.target.value));setSelected(null)}}><option value={7}>7 days</option><option value={30}>30 days</option></select></div>
    <strong className="income-total">{money(total/100)}</strong><p className="income-period">Received over {range} days</p>
    <svg className="income-chart" viewBox="0 0 300 142" role="img" aria-label={`Daily income for the last ${range} days`}>
      <defs><linearGradient id="income-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f5a800" stopOpacity=".22"/><stop offset="100%" stopColor="#f5a800" stopOpacity="0"/></linearGradient></defs>
      {[16,68,120].map(pos=><line key={pos} x1={12} y1={pos} x2={288} y2={pos} stroke="#303233" strokeDasharray="3 4"/>)}
      <line x1={12} y1={y(0)} x2={288} y2={y(0)} stroke="#5b5546"/>
      <polygon points={`12,${y(0)} ${line} 288,${y(0)}`} fill="url(#income-fill)"/>
      <polyline points={line} fill="none" stroke="#ffb82d" strokeWidth="2.5" strokeLinejoin="round"/>
      {days.map((day,i)=><g key={day.date}><circle className="income-point-target" tabIndex={0} role="button" aria-label={`${displayDate(day.date)}: ${money(day.amountMinor/100)}`} cx={x(i)} cy={y(day.amountMinor)} r={7} fill="transparent" onMouseEnter={()=>setSelected(i)} onFocus={()=>setSelected(i)} onClick={()=>setSelected(i)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(i)}}}><title>{`${displayDate(day.date)}: ${money(day.amountMinor/100)}`}</title></circle>{selected===i && <circle cx={x(i)} cy={y(day.amountMinor)} r={3.5} fill="#ffb82d" pointerEvents="none"/>}</g>)}
    </svg><div className="axis"><span>{displayDate(days[0].date)}</span><span>{displayDate(today)}</span></div>
    <div className="income-day" aria-live="polite"><span>{displayDate(current.date)}</span><b>{money(current.amountMinor/100)}</b></div>
  </section>
}
