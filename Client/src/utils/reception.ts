import type { Member } from '../types/domain'
import type { NativePayment, NativeSale, Snapshot } from '../desktop/api'
import { membershipEndDate } from './membership'

export type SortDirection = 'asc' | 'desc'
export function compareValues(a: string | number | undefined, b: string | number | undefined, direction: SortDirection) {
  // Missing original creation dates remain last in either direction.
  if (a === undefined || a === '') return b === undefined || b === '' ? 0 : 1
  if (b === undefined || b === '') return -1
  const result = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })
  return direction === 'asc' ? result : -result
}
export function renewalDefaults(snapshot: Snapshot, memberId: string, selectedPlanId?: string) {
  const latest = snapshot.periods.filter(p => p.memberId === memberId).sort((a,b) => b.endsOn.localeCompare(a.endsOn) || b.id.localeCompare(a.id))[0]
  const available = snapshot.plans.filter(p => p.active && p.priceMinor > 0)
  const plan = available.find(p => p.id === (selectedPlanId ?? latest?.planId)) ?? available[0]
  let startsOn = snapshot.today
  if (latest && latest.endsOn >= startsOn) {
    const next = new Date(latest.endsOn + 'T12:00:00Z')
    next.setUTCDate(next.getUTCDate() + 1)
    startsOn = next.toISOString().slice(0,10)
  }
  return { planId: plan?.id ?? '', startsOn, endsOn: plan ? membershipEndDate(startsOn, plan.durationMonths) : '', amount: plan ? (plan.priceMinor / 100).toFixed(2) : '' }
}
export function memberCreationDates(snapshot: Snapshot): Map<string, string> {
  const dates = new Map<string,string>()
  for (const row of snapshot.audit) {
    if (row.entity !== 'member' || row.action !== 'create member') continue
    const old = dates.get(row.entityId)
    if (!old || row.timestamp < old) dates.set(row.entityId, row.timestamp)
  }
  return dates
}
export type MemberFilters = { query: string; status: string; plan: string; balance: string; sort: string; direction: SortDirection }
export function filterMembers(members: Member[], snapshot: Snapshot | undefined, filters: MemberFilters) {
  const created = snapshot ? memberCreationDates(snapshot) : new Map<string,string>()
  const accounts = new Map(snapshot?.financialAccounts.map(a => [a.memberId,a]) ?? [])
  const query = filters.query.trim().toLocaleLowerCase()
  return members.filter(m => {
    const account = accounts.get(m.id)
    return (m.name + ' ' + m.id + ' ' + m.phone + ' ' + m.plan).toLocaleLowerCase().includes(query)
      && (!filters.status || m.status === filters.status) && (!filters.plan || m.plan === filters.plan)
      && (!filters.balance || (filters.balance === 'due' ? (account?.outstandingMinor ?? 0) > 0 : filters.balance === 'credit' ? (account?.creditMinor ?? 0) > 0 : (account?.outstandingMinor ?? 0) === 0))
  }).sort((a,b) => {
    const value = (m: Member) => filters.sort === 'createdAt' ? created.get(m.id) : filters.sort === 'expiry' ? m.expiry : filters.sort === 'amount' ? accounts.get(m.id)?.outstandingMinor ?? 0 : m.name
    return compareValues(value(a), value(b), filters.direction) || a.id.localeCompare(b.id)
  })
}
export interface IncomeSource { payments: readonly Pick<NativePayment, 'businessOn' | 'netAmountMinor'>[]; sales: readonly Pick<NativeSale, 'businessOn' | 'totalMinor'>[] }
export function incomeDays(snapshot: IncomeSource, today: string, count: number) {
  const totals = new Map<string,number>()
  for (const payment of snapshot.payments) totals.set(payment.businessOn, (totals.get(payment.businessOn) ?? 0) + payment.netAmountMinor)
  for (const sale of snapshot.sales) totals.set(sale.businessOn, (totals.get(sale.businessOn) ?? 0) + sale.totalMinor)
  return Array.from({length:count}, (_,i) => {
    const day = new Date(today + 'T12:00:00Z')
    day.setUTCDate(day.getUTCDate() - count + 1 + i)
    const date = day.toISOString().slice(0,10)
    return { date, amountMinor: totals.get(date) ?? 0 }
  })
}
