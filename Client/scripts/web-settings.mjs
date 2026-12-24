import { readFileSync } from 'node:fs'
export function webSettings(env=process.env) {
  const fallback=JSON.parse(readFileSync(new URL('../desktop-auth.production.json',import.meta.url),'utf8'))
  const value={authOrigin:env.VITE_SUPABASE_URL||fallback.authOrigin,apiOrigin:env.VITE_ARMSTRONG_API_ORIGIN||fallback.apiOrigin,publishableKey:env.VITE_SUPABASE_PUBLISHABLE_KEY||fallback.publishableKey}
  for(const origin of [value.authOrigin,value.apiOrigin]){
    let url;try{url=new URL(origin)}catch{throw new Error('Configure the public website Auth and API HTTPS origins.')}
    if(url.protocol!=='https:'||url.origin!==origin||url.username||url.password)throw new Error('Website public origins must be canonical HTTPS URLs.')
  }
  const key=value.publishableKey
  let publicKey=typeof key==='string'&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)
  if(!publicKey&&typeof key==='string')try{const parts=key.split('.');publicKey=parts.length===3&&parts.every(p=>/^[A-Za-z0-9_-]+$/.test(p))&&JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8')).role==='anon'}catch{}
  if(!publicKey||key.length>8192||value.authOrigin===value.apiOrigin)throw new Error('Website settings require a public Auth key and separate API/Auth origins; private credentials are refused.')
  return value
}
