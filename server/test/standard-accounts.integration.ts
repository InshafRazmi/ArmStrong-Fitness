// Real isolated PostgreSQL/Fastify, MOCK Auth. Every DDL, Auth fixture and
// business write rolls back. Never falls back to production configuration.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import pg from 'pg';
import {supabaseTestConfig,safeFailure} from './support/supabase-config.ts';
import {databaseOptions} from '../src/database.ts';
import {createApp} from '../src/app.ts';
import {GymService} from '../src/business-service.ts';
import {ApiError} from '../src/protocol.ts';
import {parseBatch,stateFrom,applyChanges,byTable} from '../src/business-protocol.ts';
import {registerStandardAccount} from '../src/registration.ts';

test('REAL Postgres / MOCK Auth: sole owner, approved Standard login, native financial operations, denials and rollback',async()=>{
  const config=supabaseTestConfig();
  assert.equal(process.env.TEST_SUPABASE_PROJECT_REF,'srwjyvimdktrvzpdxvpd');
  assert.ok(process.env.ARMSTRONG_STANDARD_FIXTURE_PATH);
  const native=JSON.parse(await readFile(process.env.ARMSTRONG_STANDARD_FIXTURE_PATH,'utf8')).batches.map(parseBatch);
  const first=native.findIndex((b:any)=>b.changes.some((c:any)=>c.table==='members'));
  const subject=native[first].actorSubject!, device=native[first].deviceId;
  const baseline=stateFrom([]);for(const b of native.slice(0,first))applyChanges(baseline,b.changes);
  const db=new pg.Client(databaseOptions(config.databaseUrl));let app:ReturnType<typeof createApp>|undefined;
  let stage='connect to isolated project';
  try {
    await db.connect();await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(714339804)');
    await db.query(await readFile(new URL('../supabase/migrations/20261016100913_restricted_application_accounts.sql',import.meta.url),'utf8'));
    await db.query(await readFile(new URL('../supabase/migrations/20261016150103_approved_accounts_new_computers.sql',import.meta.url),'utf8'));
    const previousOwner=(await db.query("SELECT id FROM auth.users WHERE lower(email)='armstrong@gmail.com'")).rows;
    const owner=previousOwner[0]?.id || randomUUID(), gym=randomUUID(), stranger=randomUUID();
    assert.equal((await db.query('SELECT count(*)::int AS n FROM armstrong.staff WHERE user_id=$1',[owner])).rows[0].n,0,'Dedicated owner fixture must have no permanent registrations');
    if(!previousOwner.length)await db.query("INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES($1,'armstrong@gmail.com',now(),'{}')",[owner]);
    const standardEmail=`standard-${subject}@example.invalid`;
    await db.query("INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES($1,$2,now(),'{\"role\":\"Administrator\"}'),($3,$4,now(),'{}')",[subject,standardEmail,stranger,`unapproved-${stranger}@example.invalid`]);
    await db.query("INSERT INTO armstrong.gyms(id,name) VALUES($1,'Synthetic restricted-account gym')",[gym]);
    await db.query("INSERT INTO armstrong.staff(gym_id,user_id,display_name,role) VALUES($1,$2,'Owner','Administrator')",[gym,owner]);
    const wrapper={query:async(sql:string,args?:unknown[])=>db.query(sql==='BEGIN' || sql.startsWith('BEGIN ISOLATION')?'SAVEPOINT account_call':sql==='COMMIT'?'RELEASE SAVEPOINT account_call':sql==='ROLLBACK'?'ROLLBACK TO SAVEPOINT account_call':sql,args)};
    stage='account approval and immutable role';
    assert.equal((await registerStandardAccount(wrapper,owner,{gymId:gym,email:standardEmail,name:'Standard acceptance'},true)).role,'Reception');
    assert.deepEqual((await db.query('SELECT role FROM armstrong.account_access($1,$2)',[gym,owner])).rows,[{role:'Administrator'}]);
    assert.deepEqual((await db.query('SELECT role FROM armstrong.account_access($1,$2)',[gym,subject])).rows,[{role:'Reception'}]);
    // Even an unintended stored Administrator flag and forged user metadata do
    // not elevate any other email. Restore the normal registration afterward.
    await db.query("UPDATE armstrong.staff SET role='Administrator' WHERE gym_id=$1 AND user_id=$2",[gym,subject]);
    assert.equal((await db.query('SELECT role FROM armstrong.account_access($1,$2)',[gym,subject])).rows[0].role,'Reception');
    await db.query("UPDATE armstrong.staff SET role='Reception' WHERE gym_id=$1 AND user_id=$2",[gym,subject]);
    const secret='a'.repeat(64),hash=createHash('sha256').update(secret).digest('hex');
    const pool={connect:async()=>({...wrapper,release:()=>{}})};
    app=createApp(new GymService(pool,true),async header=>{
      if(header==='Bearer standard-test-token')return subject;
      if(header==='Bearer stranger-test-token')return stranger;
      if(header==='Bearer owner-test-token')return owner;
      throw new ApiError(401,'authentication_required');
    });
    const enroll=(id:string,token='standard-test-token',proof=secret)=>app!.inject({method:'POST',url:'/v1/enrollment',headers:{authorization:`Bearer ${token}`},payload:{protocolVersion:1,deviceId:id,deviceSecret:proof}});
    // Enrollment SQL needs a savepoint because a refused private function aborts
    // the enclosing transaction; the HTTP service itself intentionally has none.
    const enrollmentPool={connect:async()=>({query:async(sql:string,args?:unknown[])=>{
      if(!sql.startsWith('SELECT armstrong.enroll_desktop'))return wrapper.query(sql,args);
      await db.query('SAVEPOINT enrollment_call');
      try{const r=await db.query(sql,args);await db.query('RELEASE SAVEPOINT enrollment_call');return r;}
      catch(error){await db.query('ROLLBACK TO SAVEPOINT enrollment_call');await db.query('RELEASE SAVEPOINT enrollment_call');throw error;}
    },release:()=>{}})};
    await app.close();app=createApp(new GymService(enrollmentPool,true),async header=>{
      if(header==='Bearer standard-test-token')return subject;
      if(header==='Bearer stranger-test-token')return stranger;
      if(header==='Bearer owner-test-token')return owner;
      throw new ApiError(401,'authentication_required');
    });
    stage='real enrollment';
    const freshStandard=await enroll(device);
    assert.equal(freshStandard.statusCode,200,'An approved Standard account enrolls a fresh workstation without an Administrator sign-in');
    assert.equal(freshStandard.json().staff.role,'Reception');
    assert.equal(freshStandard.json().device.canWrite,true);
    const freshOwner=await enroll(randomUUID(),'owner-test-token');
    assert.equal(freshOwner.statusCode,200,'The approved Administrator also enrolls a fresh workstation');
    assert.equal(freshOwner.json().staff.role,'Administrator');
    const enrolled=await enroll(device);assert.equal(enrolled.statusCode,200,enrolled.body);assert.equal(enrolled.json().staff.role,'Reception');assert.equal(enrolled.json().device.canWrite,true);
    assert.equal((await enroll(randomUUID(),'stranger-test-token')).statusCode,403);
    assert.equal((await enroll(device,'standard-test-token','b'.repeat(64))).statusCode,403);
    const readOnly=randomUUID(),revoked=randomUUID();
    await db.query('INSERT INTO armstrong.devices(gym_id,id,secret_sha256,active,can_write) VALUES($1,$2,$4,true,false),($1,$3,$4,false,true)',[gym,readOnly,revoked,hash]);
    assert.equal((await enroll(readOnly)).json().device.canWrite,false);
    assert.equal((await enroll(revoked)).statusCode,403);
    stage='Administrator baseline and native Standard transactions';
    const signIn=structuredClone(native.slice(0,first).find((batch:any)=>batch.changes.some((change:any)=>change.table==='users')));
    assert.ok(signIn,'The first real Standard sign-in has an identity-reference batch');
    for(const change of signIn.changes) {
      baseline.get(change.table)!.delete(change.id);
      if(change.table==='users')change.after.email=standardEmail;
    }
    for(const [table,rows]of baseline)for(const [id,row]of rows){
      await db.query('INSERT INTO armstrong.business_records(gym_id,table_name,record_id,data) VALUES($1,$2,$3,$4)',[gym,table,id,JSON.stringify(row)]);
    }
    for(const [table,rows]of baseline)for(const [id,row]of rows)for(const ref of byTable.get(table)!.references)if(row[ref.column]!==null){
      await db.query('INSERT INTO armstrong.business_references(gym_id,table_name,record_id,column_name,target_table,target_id) VALUES($1,$2,$3,$4,$5,$6)',[gym,table,id,ref.column,ref.table,String(row[ref.column])]);
    }
    const headers={authorization:'Bearer standard-test-token','x-gym-id':gym,'x-device-id':device,'x-device-secret':secret};
    const push=(batch:any,h=headers)=>app!.inject({method:'POST',url:'/v2/business/push',headers:h,payload:batch});
    for(const batch of [signIn,...native.slice(first)]){
      const saved=await push(batch);assert.equal(saved.statusCode,200,saved.body);
      assert.deepEqual((await push(batch)).json(),saved.json(),'Exact retry reuses its committed receipt');
    }
    const count=()=>db.query('SELECT count(*)::int AS n FROM armstrong.business_operations WHERE gym_id=$1',[gym]);
    const before=(await count()).rows[0].n;
    const forgedIdentity=structuredClone(signIn);forgedIdentity.operationId=randomUUID();forgedIdentity.changes.find((change:any)=>change.table==='users').after.email='armstrong@gmail.com';
    assert.equal((await push(forgedIdentity)).statusCode,403,'A Standard identity reference cannot impersonate the owner email');
    const blocked=structuredClone(native.find((b:any)=>b.changes.some((c:any)=>c.table==='expenses')));
    blocked.operationId=randomUUID();blocked.actorSubject=subject;
    assert.equal((await push(blocked)).statusCode,403);
    const wrongActor=structuredClone(native[first]);wrongActor.actorSubject=owner;wrongActor.operationId=randomUUID();
    assert.equal((await push(wrongActor)).statusCode,403);
    const readOnlyAttempt={...native[first],operationId:randomUUID(),deviceId:readOnly};
    assert.equal((await push(readOnlyAttempt,{...headers,'x-device-id':readOnly})).statusCode,403);
    assert.equal((await count()).rows[0].n,before,'Denied writes add no operation');
    assert.equal((await db.query("SELECT count(*)::int AS n FROM armstrong.business_records WHERE gym_id=$1 AND table_name='payments'",[gym])).rows[0].n,2);
    const otherGym=randomUUID();
    await db.query("INSERT INTO armstrong.gyms(id,name) VALUES($1,'Unrelated fixture gym')",[otherGym]);
    await db.query("INSERT INTO armstrong.staff(gym_id,user_id,display_name,role) VALUES($1,$2,'Unrelated administrator','Administrator')",[otherGym,stranger]);
    assert.equal((await db.query('SELECT role FROM armstrong.account_access($1,$2)',[otherGym,stranger])).rows[0].role,'Administrator','Unrelated gym policies remain unchanged');
    stage='private function grants';
    assert.equal((await db.query("SELECT has_table_privilege('authenticated','armstrong.application_account_policies','SELECT') AS allowed")).rows[0].allowed,false);
    assert.equal((await db.query("SELECT has_function_privilege('anon','armstrong.account_access(uuid,uuid)','EXECUTE') AS allowed")).rows[0].allowed,false);
    assert.equal((await db.query("SELECT has_function_privilege('authenticated','armstrong.approve_standard_account(uuid,uuid,text,text)','EXECUTE') AS allowed")).rows[0].allowed,false);
  }catch(error){if(error instanceof assert.AssertionError)throw error;throw safeFailure(error,stage);}
  finally{if(app)await app.close();await db.query('ROLLBACK').catch(()=>{});await db.end();}
});
