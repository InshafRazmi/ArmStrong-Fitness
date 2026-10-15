export const memberColumns = [
  { key: 'member', label: 'Member', required: true },
  { key: 'phone', label: 'Phone' },
  { key: 'createdAt', label: 'Created date', desktopOnly: true },
  { key: 'joinedOn', label: 'Joining date' },
  { key: 'gender', label: 'Gender' },
  { key: 'nfc', label: 'NFC card' },
  { key: 'plan', label: 'Membership plan' },
  { key: 'expiry', label: 'Expiry / remaining days' },
  { key: 'status', label: 'Status' },
  { key: 'due', label: 'Amount due', desktopOnly: true },
  { key: 'credit', label: 'Available credit', desktopOnly: true },
  { key: 'trainer', label: 'Trainer' },
  { key: 'actions', label: 'Actions', required: true },
] as const
export type MemberColumnKey = typeof memberColumns[number]['key']
export const defaultMemberColumns: MemberColumnKey[] = ['member', 'phone', 'plan', 'expiry', 'status', 'due', 'actions']
export function availableMemberColumns(desktop: boolean) {
  return memberColumns.filter(column => desktop || !('desktopOnly' in column && column.desktopOnly))
}
export function validMemberColumns(value: unknown): value is MemberColumnKey[] {
  return Array.isArray(value) && value.length <= memberColumns.length && value.every(key => memberColumns.some(column => column.key === key))
    && new Set(value).size === value.length && value.includes('member') && value.includes('actions')
}
