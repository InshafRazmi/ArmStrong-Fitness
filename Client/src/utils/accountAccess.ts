import type { DesktopAuthStatus } from '../desktop/api'
import type { Page } from '../types/domain'

export function administratorAccess(auth?: DesktopAuthStatus | null): boolean {
  return !auth?.requiresLogin || (auth.authenticated && auth.role === 'Administrator')
}

export function pageAllowed(page: Page, auth?: DesktopAuthStatus | null, mode?: string): boolean {
  if(mode==='web'&&!['Dashboard','Members','NFC Attendance','Payments'].includes(page))return false
  return administratorAccess(auth) || ['Dashboard', 'Members', 'NFC Attendance', 'Payments', 'Settings'].includes(page)
}

export function settingAllowed(tab: string, auth?: DesktopAuthStatus | null): boolean {
  return administratorAccess(auth) || ['NFC reader', 'Receipt printing', 'Server synchronization', 'Application updates'].includes(tab)
}
