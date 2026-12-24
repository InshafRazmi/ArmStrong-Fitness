import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { GymContext, type DesktopData, type GymContextValue } from '../context/GymContext'
import type { DesktopAuthStatus, MemberTablePreferences, NfcAttendanceOutcome } from '../desktop/api'
import { desktopData, emptyDesktopData } from '../desktop/adapter'
import { defaultMemberColumns, validMemberColumns } from '../utils/memberTable'
import { startPolling } from '../desktop/polling'
import type { ToastMessage } from '../types/domain'
import type { WebSnapshot } from './protocol'
import { webReceipt, webSnapshot } from './adapter'
import { WebApiError, WebClient } from './client'

const locked:DesktopAuthStatus={requiresLogin:true,configured:true,authenticated:false,canWrite:false,userName:null,role:null,expiresAt:null,offline:false,reason:'Sign in with your approved gym account.'}
const unavailable=async():Promise<never>=>{throw new Error('This action is unavailable on the website.')}
const message=(error:unknown)=>error instanceof Error?error.message:String(error)

export function WebGymProvider({children}:{children:ReactNode}) {
  const [client]=useState(()=>{if(!__ARMSTRONG_WEB_SETTINGS__)throw new Error('Website public settings are missing.');return new WebClient(__ARMSTRONG_WEB_SETTINGS__)})
  const [wire,setWire]=useState<WebSnapshot|null>(null)
  const [status,setStatus]=useState<DesktopAuthStatus|null>(null)
  const [error,setError]=useState(''),[syncing,setSyncing]=useState(false),[online,setOnline]=useState(false)
  const [toasts,setToasts]=useState<ToastMessage[]>([])
  const generation=useRef(0),current=useRef<WebSnapshot|null>(null),authenticating=useRef(false)
  const uncertain=useRef(new Map<string,string>())
  const notify=useCallback((text:string,tone:ToastMessage['tone']='success')=>{const id=crypto.randomUUID();setToasts(old=>[...old,{id,message:text,tone}]);setTimeout(()=>setToasts(old=>old.filter(t=>t.id!==id)),5000)},[])
  const clear=useCallback((reason=locked.reason)=>{generation.current++;current.current=null;setWire(null);setStatus({...locked,reason});setOnline(false);uncertain.current.clear()},[])
  const refresh=useCallback(async(enable=false)=>{
    const request=++generation.current
    try {
      const session=await client.auth.auth.getSession()
      if(request!==generation.current)return null
      if(!session.data.session){clear();return null}
      const next=await client.snapshot(enable)
      if(request!==generation.current)return null
      if(next.account.userId!==session.data.session.user.id)throw new Error('The server returned a different account. Sign in again.')
      current.current=next;setWire(next);setOnline(true);setError('')
      setStatus({requiresLogin:true,configured:true,authenticated:true,canWrite:next.account.canWrite,userId:next.account.userId,userName:next.account.userName,role:next.account.role,expiresAt:new Date((session.data.session.expires_at??0)*1000).toISOString(),offline:false,reason:next.account.canWrite?'': 'Saving is unavailable. Refresh and check website access.'})
      return next
    }catch(error){if(request===generation.current){setOnline(false);setError(message(error));if(error instanceof WebApiError&&(error.status===401||error.status===403)){clear(message(error));void client.auth.auth.signOut({scope:'local'}).catch(()=>{})}else if(!current.current)setStatus({...locked,reason:message(error)})}throw error}
  },[client,clear])
  useEffect(()=>{
    let active=true
    void refresh(true).catch(()=>{})
    const {data:{subscription}}=client.auth.auth.onAuthStateChange((event,session)=>{
      if(!active)return
      if(!session){clear();return}
      if(!authenticating.current&&['TOKEN_REFRESHED','USER_UPDATED'].includes(event)){
        if(event==='USER_UPDATED')clear()
        setTimeout(()=>{if(active)void refresh().catch(()=>{})},0)
      }
    })
    return()=>{active=false;subscription.unsubscribe();generation.current++}
  },[client,refresh,clear])
  useEffect(()=>{
    if(!status?.authenticated)return
    const stop=startPolling(async()=>{if(!authenticating.current)await refresh()})
    const wake=()=>{void refresh().catch(()=>{})},off=()=>setOnline(false)
    window.addEventListener('online',wake);window.addEventListener('offline',off)
    return()=>{stop();window.removeEventListener('online',wake);window.removeEventListener('offline',off)}
  },[status?.authenticated,refresh])
  const columns=useCallback(async():Promise<MemberTablePreferences>=>{
    const key='armstrong-web-columns:'+current.current?.account.userId
    const stored=sessionStorage.getItem(key)
    if(!stored)return {version:1,columns:defaultMemberColumns}
    const value=JSON.parse(stored)
    if(value.version!==1||!validMemberColumns(value.columns))throw new Error('Choose your member columns again.')
    return value
  },[])
  const saveColumns=useCallback(async(value:MemberTablePreferences)=>{
    if(value.version!==1||!validMemberColumns(value.columns))throw new Error('Choose valid member columns.')
    sessionStorage.setItem('armstrong-web-columns:'+current.current?.account.userId,JSON.stringify(value));return value
  },[])
  async function commit(command:string,payload:unknown,requestId?:string) {
    if(!current.current?.account.canWrite)throw new Error('Saving is unavailable. Refresh and check your account access.')
    const actor=current.current.account.userId,key=JSON.stringify([command,payload])
    const id=requestId??uncertain.current.get(key)??crypto.randomUUID()
    uncertain.current.set(key,id)
    const result=await client.command(id,command,payload)
    if(current.current?.account.userId!==actor)throw new Error('The account changed while the request was running. Sign in and refresh to check the saved result.')
    uncertain.current.delete(key)
    notify(result.duplicate?'NFC already tapped':'Saved to the gym server.',result.duplicate?'info':'success')
    try{await refresh()}catch{notify('Saved, but the updated list could not load. Use Refresh; do not submit a new request.','info')}
    return result
  }
  const snapshot=useMemo(()=>wire?webSnapshot(wire):null,[wire])
  const desktop:DesktopData={
    authStatus:status,snapshot,error,refresh:async()=>{await refresh()},memberTablePreferences:columns,saveMemberTablePreferences:saveColumns,
    login:async(email,password)=>{
      authenticating.current=true;clear();setError('')
      try{const {error}=await client.auth.auth.signInWithPassword({email:email.trim(),password});if(error)throw new Error('Could not sign in. Check your email and password.');await refresh(true)}
      catch(error){clear(message(error));throw error}finally{authenticating.current=false}
    },
    logout:async()=>{clear();setError('');const {error}=await client.auth.auth.signOut({scope:'local'});if(error)notify('Signed out here. The remote sign-out request could not finish.','info')},unlockOffline:unavailable,
    paymentReceipt:async id=>{const latest=await refresh();if(!latest)throw new Error('Sign in to read receipts.');return webReceipt(latest,id)},
    receiveCombinedPayment:async input=>{await commit('receive_payment',input,input.payment.requestId)},
    receivePayment:async input=>{await commit('receive_payment',{payment:input,invoiceIds:input.invoiceId?[input.invoiceId]:[]},input.requestId)},
    allocatePayment:async input=>{await commit('allocate_payment',input,input.requestId)},
    renewMembershipCheckout:input=>commit('renew_membership',input,input.renewal.requestId),
    renewMembership:async input=>{await commit('renew_membership',{renewal:input,payment:null},input.requestId)},
    recordStaffAttendance:async input=>{await commit('record_staff_attendance',input,input.requestId)},
    recordNfcAttendance:async input=>{
      const staff=current.current?.records.some(r=>r.table==='staff_nfc_cards'&&r.data.uid===input.memberOrCard.trim().toUpperCase()&&r.data.revoked_at===null)
      const payload=staff?{requestId:input.requestId,staffOrCard:input.memberOrCard,source:input.source}:input
      return await commit(staff?'record_staff_attendance':'record_attendance',payload,input.requestId) as NfcAttendanceOutcome
    },
    registerExistingMember:unavailable,previewBusinessRetry:unavailable,retryBusinessTransaction:unavailable,recoverInitialGymProfile:unavailable,previewMemberConflict:unavailable,resolveMemberConflict:unavailable,deleteMember:unavailable,voidExpense:unavailable,createInvoice:unavailable,reversePayment:unavailable,saveTrainer:unavailable,deleteStaff:unavailable,createTrainingCharge:unavailable,payStaff:unavailable,savePlan:unavailable,addPeriod:unavailable,saveProfile:unavailable,saveProduct:unavailable,exportBackup:unavailable,previewRestore:unavailable,restoreBackup:unavailable,reportDocument:unavailable,saveReportPdf:unavailable,exportReport:unavailable,reportSummary:unavailable,
  }
  const value:GymContextValue={
    mode:'web',desktop,data:snapshot?desktopData(snapshot):emptyDesktopData(),online,syncing,toasts,notify,
    addMember:async m=>(await commit('register_member',{gender:m.gender??null,trainerId:m.trainerId??null,trainerVersion:m.trainerVersion??null,member:{requestId:m.requestId,name:m.name,phone:m.phone,email:m.email,nfcId:m.nfcId,planId:m.planId,planVersion:m.planVersion,startsOn:m.startsOn,expectedAdmissionMinor:m.expectedAdmissionMinor,admissionFeeMinor:m.admissionFeeMinor}},m.requestId)).id,
    updateMember:async m=>{await commit('update_member',{gender:m.gender??null,genderVersion:m.genderVersion??null,trainerId:m.trainerId??null,trainerVersion:m.trainerVersion??null,assignmentVersion:m.assignmentVersion??null,member:{id:m.id,version:m.version,name:m.name,phone:m.phone,email:m.email,nfcId:m.nfcId}})},
    recordAttendance:async(memberOrCard,source,requestId)=>{if(!requestId)throw new Error('Reopen the attendance form before saving.');await commit('record_attendance',{requestId,memberOrCard,source},requestId)},
    syncNow:async()=>{setSyncing(true);try{await refresh();notify('Live records refreshed.')}catch(error){notify(message(error),'error')}finally{setSyncing(false)}},
    updatePlan:unavailable,addPayment:unavailable,addExpense:unavailable,adjustStock:unavailable,completeSale:unavailable,restore:()=>{throw new Error('Browser demo backups cannot replace live gym data.')},
  }
  return <GymContext.Provider value={value}>{children}</GymContext.Provider>
}
