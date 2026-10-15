import { useEffect, useId, useRef, type ReactNode } from 'react'
export function Modal({title,onClose,children,drawer=false}:{title:string;onClose:()=>void;children:ReactNode;drawer?:boolean}){
  const panel=useRef<HTMLElement>(null), close=useRef(onClose), titleId=useId()
  close.current=onClose
  useEffect(()=>{
    const previous=document.activeElement as HTMLElement | null
    panel.current?.focus()
    const keyboard=(event:KeyboardEvent)=>{
      if([...document.querySelectorAll('[role="dialog"]')].at(-1)!==panel.current)return
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close.current()}
      if(event.key==='Tab'){
        const items=[...(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]')??[])].filter(element=>element.getClientRects().length>0)
        const first=items[0],last=items.at(-1)
        if(!first){event.preventDefault();panel.current?.focus()}
        else if(event.shiftKey && (document.activeElement===first || document.activeElement===panel.current)){event.preventDefault();last?.focus()}
        else if(!event.shiftKey && (document.activeElement===last || document.activeElement===panel.current)){event.preventDefault();first.focus()}
      }
    }
    document.addEventListener('keydown',keyboard)
    return ()=>{document.removeEventListener('keydown',keyboard);if(previous?.isConnected)previous.focus()}
  },[])
  return <div className={`modal-backdrop${drawer?' member-drawer-backdrop':''}`} onMouseDown={onClose}><section ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={`member-modal form-modal${drawer?' member-drawer':''}`} onMouseDown={e=>e.stopPropagation()}><button className="modal-close" aria-label="Close dialog" onClick={onClose}>×</button><h2 id={titleId}>{title}</h2>{children}</section></div>
}
export function PageHeader({title,subtitle,action,onAction,disabled}:{title:string;subtitle:string;action?:string;onAction?:()=>void;disabled?:boolean}){return <div className="page-header"><div><h2>{title}</h2><p>{subtitle}</p></div>{action&&<button className="primary" disabled={disabled} onClick={onAction}>{action}</button>}</div>}
