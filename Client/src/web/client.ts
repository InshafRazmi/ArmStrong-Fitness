import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { decodeWebSnapshot } from './adapter'
import type { WebSettings } from './protocol'

const messages:Record<string,string>={
  staff_not_authorized:'This account is not approved for gym access. Contact the Administrator.',
  website_access_denied:'Website access has been revoked. Contact the Administrator.',
  administrator_web_login_required:'Website saving is unavailable. Sign in again to initialize access.',
  member_changed:'This member changed since the form opened. Close it, refresh and try again.',
  membership_changed:'Membership history changed. Close this form and choose the renewal again.',
  plan_changed:'The selected plan changed. Close this form, refresh and select it again.',
  trainer_changed:'The selected trainer changed. Refresh and select the trainer again.',
  admission_changed:'The admission fee changed. Close the form and reopen it before saving.',
  card_already_assigned:'This card is already assigned to another member or staff profile.',
  card_not_linked:'This card is not linked to an active member or staff profile.',
  member_inactive:'This member is inactive. Refresh the member list.',
  staff_inactive:'This staff profile is inactive.',
  membership_overlap:'These membership dates overlap an existing membership.',
  allocation_changed:'Available credit or invoice balances changed. Refresh before allocating.',
  invoice_changed:'The selected invoices changed. Reopen the payment form.',
  operation_id_reused:'This request ID was already used for different details. Close and reopen the form.',
  business_constraint_conflict:'These details conflict with an existing record. Refresh and check the form.',
  invalid_session:'Your session expired. Sign in again.',authentication_required:'Sign in to continue.',
  web_origin_not_allowed:'This website address is not enabled on the API. Ask the Administrator to configure its allowed origin.',
  web_command_not_allowed:'This action is unavailable on the website.',
  gender_required:'Select Male or Female.',invalid_amount:'Enter a valid amount.',invalid_fields:'Check the form details and try again.',invalid_date:'Choose a valid date.',
}
export class WebApiError extends Error {status:number;constructor(status:number,code:string){super(messages[code]??(status===404?'The live API needs the website update before this site can connect.':status>=500?'The gym service is temporarily unavailable. Try again.':'The request was refused. Refresh and check your access.'));this.status=status}}
export class WebClient {
  auth:SupabaseClient
  settings:WebSettings
  constructor(settings:WebSettings){
    this.settings=settings
    this.auth=createClient(settings.authOrigin,settings.publishableKey,{auth:{storage:window.sessionStorage,storageKey:'armstrong-web-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}})
  }
  async request(path:string,payload?:unknown) {
    const {data,error}=await this.auth.auth.getSession()
    if(error||!data.session)throw new WebApiError(401,'authentication_required')
    let response:Response
    try{response=await fetch(new URL('/v3/web/'+path,this.settings.apiOrigin),{method:payload===undefined?'GET':'POST',headers:{Authorization:`Bearer ${data.session.access_token}`,...(payload===undefined?{}:{'Content-Type':'application/json'})},...(payload===undefined?{}:{body:JSON.stringify(payload)}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20_000)})}
    catch{throw new Error('Could not reach the gym service. Check your connection. If saving, retry the same form to check the original request.')}
    let value:any
    try{value=await response.json()}catch{throw new WebApiError(response.status,'invalid_response')}
    if(!response.ok)throw new WebApiError(response.status,String(value?.error))
    return value as unknown
  }
  async snapshot(enable=false){return decodeWebSnapshot(await this.request(enable?'session':'snapshot',enable?{}:undefined))}
  async command(requestId:string,command:string,payload:unknown){return await this.request('commands',{requestId,command,payload}) as {id?:string;paymentId?:string;receiptNumber?:string;duplicate?:boolean;entity?:'Staff'|'Member'}}
}
