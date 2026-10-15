import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export function MemberActionsMenu({ name, archived, onEdit, onHistory, onDelete }: {
  name: string; archived: boolean; onEdit: () => void; onHistory?: () => void; onDelete?: () => void
}) {
  const [position, setPosition] = useState<{top:number;left:number} | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const id = useId()
  useEffect(() => {
    if (!position) return
    const buttons = () => [...(menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
    buttons()[0]?.focus()
    const close = () => { setPosition(null); trigger.current?.focus() }
    const pointer = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setPosition(null) }
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); close() }
      if (['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
        event.preventDefault()
        const items = buttons(), index = items.indexOf(document.activeElement as HTMLButtonElement)
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
        items[next]?.focus()
      }
      if (event.key === 'Tab') setPosition(null)
    }
    document.addEventListener('pointerdown',pointer); document.addEventListener('keydown',keyboard)
    window.addEventListener('resize',close); window.addEventListener('scroll',close,true)
    return () => { document.removeEventListener('pointerdown',pointer); document.removeEventListener('keydown',keyboard); window.removeEventListener('resize',close); window.removeEventListener('scroll',close,true) }
  }, [position])
  function choose(action: () => void) { setPosition(null); trigger.current?.focus(); action() }
  return <>
    <button className="secondary compact member-more-button" ref={trigger} aria-label={`More actions for ${name}`} title="More actions" aria-haspopup="menu" aria-expanded={!!position} aria-controls={position ? id : undefined} onClick={() => {
      if (position) { setPosition(null); return }
      const box=trigger.current!.getBoundingClientRect()
      setPosition({left:Math.max(8,Math.min(box.right-212,window.innerWidth-220)),top:box.bottom+160>window.innerHeight ? Math.max(8,box.top-150) : box.bottom+6})
    }}>⋮</button>
    {position && createPortal(<div className="member-more-menu" ref={menu} id={id} role="menu" aria-label={`Actions for ${name}`} style={position}>
      <button role="menuitem" disabled={archived} onClick={() => choose(onEdit)}>Edit member</button>
      {onHistory && <button role="menuitem" onClick={() => choose(onHistory)}>{archived ? 'Membership history' : 'Membership dates/history'}</button>}
      {onDelete && <button className="danger-action" role="menuitem" onClick={() => choose(onDelete)}>Delete permanently</button>}
    </div>,document.body)}
  </>
}
