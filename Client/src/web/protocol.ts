export type WebRow = Record<string,string|number|null>
export interface WebSnapshot {
  protocolVersion: 1
  account: {userId:string;userName:string;email:string;role:'Administrator'|'Reception';gymId:string;gymName:string;canWrite:boolean}
  today:string
  fetchedAt:string
  sequence:number
  records:{table:string;id:string;data:WebRow}[]
}
export interface WebSettings {authOrigin:string;apiOrigin:string;publishableKey:string}
