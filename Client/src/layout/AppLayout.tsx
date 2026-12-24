import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import type { Member, Page } from '../types/domain'
import { useGym } from '../context/GymContext'

export function AppLayout({page,setPage,onSelect,onLogout,children}:{page:Page;setPage:(p:Page)=>void;onSelect:(m:Member)=>void;onLogout:()=>void;children:ReactNode}) {
  const { mode }=useGym()
  const responsive = mode !== 'desktop' && (mode==='web' || page === 'Dashboard' || page === 'Members')
  const [navigationOpen, setNavigationOpen] = useState(false)
  const closeNavigation = useCallback(() => {
    setNavigationOpen(false)
    requestAnimationFrame(() => document.getElementById('workspace-navigation-toggle')?.focus())
  }, [])
  useEffect(() => {
    if (!responsive || !navigationOpen) return
    const frame = requestAnimationFrame(() => document.getElementById('workspace-navigation-close')?.focus())
    const keyboard = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); closeNavigation() } }
    const media = matchMedia('(max-width: 760px)')
    const resize = () => { if (!media.matches) setNavigationOpen(false) }
    document.addEventListener('keydown', keyboard)
    media.addEventListener('change', resize)
    return () => { cancelAnimationFrame(frame); document.removeEventListener('keydown', keyboard); media.removeEventListener('change', resize) }
  }, [responsive, navigationOpen, closeNavigation])
  return <div className={`app${responsive ? ' premium-workspace' : ''}${responsive && navigationOpen ? ' navigation-open' : ''}${mode==='web'?' web-runtime':''}`}>
    <Sidebar page={page} setPage={next => { setNavigationOpen(false); setPage(next) }} navigationOpen={responsive && navigationOpen} onCloseNavigation={responsive ? closeNavigation : undefined}/>
    {responsive && navigationOpen && <button className="workspace-navigation-backdrop" aria-label="Close navigation" onClick={closeNavigation}/>}
    <main className={page === 'Dashboard' ? 'dashboard-main' : undefined} inert={responsive && navigationOpen ? true : undefined}>
      <Topbar title={page} onSelect={onSelect} onLogout={onLogout} onToggleNavigation={responsive ? () => setNavigationOpen(open => !open) : undefined} navigationOpen={navigationOpen}/>
      <div className="content">{children}</div>
    </main>
  </div>
}
