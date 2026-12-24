// Dedicated test project only. Real PostgreSQL/Fastify; mocked verified Auth.
// Auth fixtures, schema changes and all gym/financial rows roll back together.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID,createHash } from 'node:crypto';
import { readFile,writeFile } from 'node:fs/promises';
import pg from 'pg';
import type { LightMyRequestResponse } from 'fastify';
import { supabaseTestConfig,safeFailure } from './support/supabase-config.ts';
import { databaseOptions } from '../src/database.ts';
import { WebService } from '../src/web-service.ts';
import { GymService } from '../src/business-service.ts';
import { createApp } from '../src/app.ts';
import { ApiError } from '../src/protocol.ts';
import { stateFrom,applyChanges,parseBatch,digest } from '../src/business-protocol.ts';
import { businessDate,packageEnd } from '../src/web-commands.ts';

test('REAL PostgreSQL / MOCK Auth: website accounts, role projection, exact retries, server transactions and native download',async()=>{
  const c=supabaseTestConfig();
  assert.equal(process.env.TEST_SUPABASE_PROJECT_REF,'srwjyvimdktrvzpdxvpd');
  const db=new pg.Client(databaseOptions(c.databaseUrl));let app:ReturnType<typeof createApp>|undefined,stage='isolated connection';
  try {
    await db.connect();await db.query('BEGIN');await db.query('SELECT pg_advisory_xact_lock(714339804)');
    if(!(await db.query("SELECT to_regclass('armstrong.application_account_policies') IS NOT NULL AS present")).rows[0].present)await db.query(await readFile(new URL('../supabase/migrations/20261016100913_restricted_application_accounts.sql',import.meta.url),'utf8'));
    await db.query(await readFile(new URL('../supabase/migrations/20261016142736_hosted_web_access.sql',import.meta.url),'utf8'));
    const previous=(await db.query("SELECT id FROM auth.users WHERE lower(email)='armstrong@gmail.com'")).rows[0];
    const owner=previous?.id??randomUUID(),staff=randomUUID(),stranger=randomUUID(),gym=randomUUID(),plan=randomUUID(),trainer=randomUUID(),device=randomUUID();
    if(!previous)await db.query("INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,'armstrong@gmail.com',now())",[owner]);
    await db.query("INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES($1,$2,now(),'{\"role\":\"Administrator\"}'),($3,$4,now(),'{}')",[staff,`web-${staff}@example.invalid`,stranger,`web-${stranger}@example.invalid`]);
    await db.query("INSERT INTO armstrong.gyms(id,name) VALUES($1,'Synthetic web gym')",[gym]);
    await db.query("INSERT INTO armstrong.staff(gym_id,user_id,display_name,role) VALUES($1,$2,'Web owner','Administrator'),($1,$3,'Web staff','Reception')",[gym,owner,staff]);
    await db.query("INSERT INTO armstrong.application_account_policies(gym_id,administrator_user_id,administrator_email) VALUES($1,$2,'armstrong@gmail.com')",[gym,owner]);
    const today=businessDate(new Date()),stamp=new Date().toISOString();
    const baseline=[
      {table_name:'plans',record_id:plan,data:{id:plan,name:'Monthly web fixture',duration_months:1,price_minor:600050,active:1,version:1}},
      {table_name:'gym_settings',record_id:'1',data:{id:1,name:'Synthetic web gym',location:'Matale',phone:'',email:'',version:1}},
      {table_name:'admission_settings',record_id:'1',data:{id:1,amount_minor:50000,version:1}},
      {table_name:'trainers',record_id:trainer,data:{id:trainer,name:'Synthetic trainer',phone:'0771111111',nic:'900000001V',salary_minor:3000000,training_fee_minor:100025,active:1,version:1}},
      {table_name:'staff_nfc_cards',record_id:randomUUID(),data:{id:'',trainer_id:trainer,uid:'WEB-STAFF-CARD',assigned_at:stamp,revoked_at:null}},
      {table_name:'expenses',record_id:randomUUID(),data:{id:'',title:'Private payroll sentinel',category:'Salary',amount_minor:85000,method:'Bank',business_on:today,created_at:stamp,actor:'Owner',reverses_id:null}},
    ];
    for(const r of baseline){if(r.data.id==='')r.data.id=r.record_id;await db.query('INSERT INTO armstrong.business_records(gym_id,table_name,record_id,data) VALUES($1,$2,$3,$4)',[gym,r.table_name,r.record_id,JSON.stringify(r.data)]);}
    const before=stateFrom(baseline as any);
    const pool={connect:async()=>({query:(sql:string,args?:unknown[])=>db.query(sql==='BEGIN'?'SAVEPOINT web_api_call':sql==='COMMIT'?'RELEASE SAVEPOINT web_api_call':sql==='ROLLBACK'?'ROLLBACK TO SAVEPOINT web_api_call':sql,args),release:()=>{}})};
    const token=(id:string)=>[Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url'),Buffer.from(JSON.stringify({sub:id,exp:Math.floor(Date.now()/1000)+3600,aud:'authenticated',role:'authenticated'})).toString('base64url'),'isolated-test-signature'].join('.');
    const browserTokens={owner:token(owner),staff:token(staff)};
    const verify=async(header:unknown)=>{if(header==='Bearer web-owner'||header===`Bearer ${browserTokens.owner}`)return owner;if(header==='Bearer web-staff'||header===`Bearer ${browserTokens.staff}`)return staff;if(header==='Bearer web-stranger')return stranger;throw new ApiError(401,'authentication_required');};
    let tick=0;
    app=createApp(new GymService(pool),verify,{service:new WebService(pool,()=>new Date(Date.parse(today+'T06:00:00Z')+tick++*100)),origins:['https://synthetic-web.vercel.app','http://127.0.0.1:4175']});
    const browserPath=process.env.ARMSTRONG_WEB_BROWSER_FIXTURE;
    if(browserPath) {
      if(!browserPath.startsWith('/tmp/'))throw new Error('Use a temporary browser-fixture path');
      let finish:()=>void=()=>{};
      const completed=new Promise<void>(resolve=>{finish=resolve});
      app.post('/__browser_done',async()=>{finish();return {ok:true}});
      app.post('/__browser_revoke',async()=>{await db.query('UPDATE armstrong.staff SET active=false WHERE gym_id=$1 AND user_id=$2',[gym,staff]);return {ok:true}});
      const address=await app.listen({host:'127.0.0.1',port:0});
      await writeFile(browserPath,JSON.stringify({address,today,plan,trainer,owner,staff,browserTokens,staffEmail:`web-${staff}@example.invalid`}),{mode:0o600});
      console.log('READY isolated website browser fixture; real PostgreSQL, mocked Auth, automatic rollback.');
      let timeout:ReturnType<typeof setTimeout>|undefined;
      try{await Promise.race([completed,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('Browser fixture timeout')),300_000)})])}finally{clearTimeout(timeout)}
      return;
    }
    const headers=(who='owner')=>({authorization:`Bearer web-${who}`,origin:'https://synthetic-web.vercel.app'});
    const call=(command:string,payload:unknown,who='staff',id=randomUUID())=>app!.inject({method:'POST',url:'/v3/web/commands',headers:headers(who),payload:{requestId:id,command,payload:typeof payload==='function'?payload(id):payload}});
    stage='CORS and authenticated role derivation';
    assert.equal((await app.inject({method:'OPTIONS',url:'/v3/web/commands',headers:{origin:'https://synthetic-web.vercel.app','access-control-request-headers':'authorization,content-type'}})).statusCode,204);
    assert.equal((await app.inject({url:'/v3/web/snapshot',headers:{...headers(),origin:'https://unrelated.vercel.app'}})).statusCode,403);
    assert.equal((await app.inject({url:'/v3/web/snapshot'})).statusCode,401);
    assert.equal((await app.inject({url:'/v3/web/snapshot',headers:headers('stranger')})).statusCode,403);
    const initial=await app.inject({method:'POST',url:'/v3/web/session',headers:headers('staff'),payload:{}});
    assert.equal(initial.statusCode,200,initial.body);assert.equal(initial.json().account.canWrite,true,'Standard first sign-in initializes web access without prior Administrator login');
    assert.equal((await app.inject({method:'POST',url:'/v3/web/session',headers:headers(),payload:{}})).json().account.canWrite,true);
    assert.equal((await app.inject({url:'/v3/web/snapshot',headers:headers('staff')})).json().account.canWrite,true);
    stage='server-generated registration and exact replay';
    const registration=(id:string)=>({gender:'Female',trainerId:trainer,trainerVersion:1,member:{requestId:id,name:'Synthetic live member',phone:'0771234567',email:'',nfcId:'WEB-MEMBER-CARD',planId:plan,planVersion:1,startsOn:today,expectedAdmissionMinor:50000}});
    const request=randomUUID(),first=await call('register_member',registration,'staff',request);
    assert.equal(first.statusCode,200,first.body);const memberId=first.json().id;
    assert.deepEqual((await call('register_member',registration,'staff',request)).json(),first.json());
    assert.equal((await call('register_member',(id:string)=>({...registration(id),member:{...registration(id).member,name:'Different request'}}),'staff',request)).statusCode,409);
    const snapshot=(await app.inject({url:'/v3/web/snapshot',headers:headers('staff')})).json();
    assert.equal(snapshot.account.role,'Reception','Editable Auth metadata never elevates the account');
    assert.ok(!JSON.stringify(snapshot).includes('salary_minor')&&!JSON.stringify(snapshot).includes('900000001V')&&!JSON.stringify(snapshot).includes('Private payroll sentinel'));
    assert.ok(!snapshot.records.some((r:any)=>['expenses','products','sales','staff_payouts','users'].includes(r.table)));
    const invoices=snapshot.records.filter((r:any)=>r.table==='invoices');
    assert.equal(invoices.reduce((n:number,r:any)=>n+r.data.amount_minor,0),750075);
    assert.equal(snapshot.records.find((r:any)=>r.table==='membership_periods').data.ends_on,packageEnd(today,1));
    stage='partial collection, saved receipt and stale edit';
    const paid=await call('receive_payment',(id:string)=>({payment:{requestId:id,memberId,amountMinor:800000,method:'Cash',invoiceId:null},invoiceIds:invoices.map((i:any)=>i.id)}));
    assert.equal(paid.statusCode,200,paid.body);
    const receipt=JSON.parse((await db.query("SELECT data->>'snapshot_json' AS value FROM armstrong.business_records WHERE gym_id=$1 AND table_name='payment_receipts' AND record_id=$2",[gym,paid.json().id])).rows[0].value);
    assert.equal(receipt.unallocatedAtIssueMinor,49925);assert.equal(receipt.payment.amountMinor,800000);
    const edit={member:{id:memberId,version:1,name:'Updated web member',phone:'0779999999',email:'',nfcId:'WEB-MEMBER-CARD'},gender:'Female',genderVersion:1,trainerId:trainer,trainerVersion:1,assignmentVersion:1};
    assert.equal((await call('update_member',edit)).statusCode,200);
    assert.equal((await call('update_member',edit)).statusCode,409);
    stage='attendance and command refusal';
    assert.equal((await call('record_attendance',(id:string)=>({requestId:id,memberOrCard:memberId,source:'Manual'}))).statusCode,200);
    const tap=await call('record_attendance',(id:string)=>({requestId:id,memberOrCard:'WEB-MEMBER-CARD',source:'NFC'}));assert.equal(tap.statusCode,200,tap.body);
    assert.equal((await call('record_attendance',(id:string)=>({requestId:id,memberOrCard:'WEB-MEMBER-CARD',source:'NFC'}))).json().duplicate,true);
    assert.equal((await call('record_staff_attendance',(id:string)=>({requestId:id,staffOrCard:trainer,source:'Manual'}))).statusCode,200);
    const count=()=>db.query('SELECT count(*)::int AS n FROM armstrong.web_operations WHERE gym_id=$1',[gym]);
    const saved=(await count()).rows[0].n;
    assert.equal((await call('reverse_payment',{})).statusCode,403);assert.equal((await count()).rows[0].n,saved);
    stage='normal native protocol download sees every website transaction';
    const secret='d'.repeat(64);await db.query('INSERT INTO armstrong.devices(gym_id,id,secret_sha256,can_write) VALUES($1,$2,$3,false)',[gym,device,createHash('sha256').update(secret).digest('hex')]);
    let cursor=0,downloaded=0;
    for(;;){const page:LightMyRequestResponse=await app.inject({url:`/v2/business/changes?after=${cursor}`,headers:{authorization:'Bearer web-owner','x-gym-id':gym,'x-device-id':device,'x-device-secret':secret}});assert.equal(page.statusCode,200,page.body);for(const entry of page.json().changes){const batch=parseBatch(entry.request);assert.equal(entry.receipt.requestSha256,digest(batch));applyChanges(before,batch.changes);downloaded++;}cursor=page.json().nextCursor;if(!page.json().hasMore)break;}
    assert.ok(downloaded>=6);assert.equal(before.get('members')!.get(memberId)!.name,'Updated web member');
    stage='revocation rechecked even on exact retries';
    const writer=(await db.query('SELECT device_id FROM armstrong.web_writers WHERE gym_id=$1',[gym])).rows[0].device_id;
    await db.query('UPDATE armstrong.devices SET active=false WHERE gym_id=$1 AND id=$2',[gym,writer]);
    assert.equal((await call('register_member',registration,'staff',request)).statusCode,403);
    assert.equal((await app.inject({method:'POST',url:'/v3/web/session',headers:headers('staff'),payload:{}})).statusCode,403,'Fresh sign-in does not reactivate revoked website access');
    await db.query('UPDATE armstrong.staff SET active=false WHERE gym_id=$1 AND user_id=$2',[gym,staff]);
    assert.equal((await app.inject({url:'/v3/web/snapshot',headers:headers('staff')})).statusCode,403);
    assert.equal((await db.query("SELECT has_function_privilege('anon','armstrong.web_writer(uuid,uuid,boolean)','EXECUTE') AS allowed")).rows[0].allowed,false);
    assert.equal((await db.query("SELECT has_table_privilege('authenticated','armstrong.web_operations','SELECT') AS allowed")).rows[0].allowed,false);
  } catch(error){if(error instanceof assert.AssertionError)throw error;throw safeFailure(error,stage)}
  finally{if(app)await app.close();await db.query('ROLLBACK').catch(()=>{});await db.end()}
});
