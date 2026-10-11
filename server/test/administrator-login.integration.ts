// Real disposable Auth/Postgres and Fastify. Synthetic rows always roll back.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import pg from 'pg';
import {databaseOptions} from '../src/database.ts';
import {GymService} from '../src/business-service.ts';
import {createApp} from '../src/app.ts';
import {createVerifier} from '../src/auth.ts';
import {supabaseTestConfig,safeFailure} from './support/supabase-config.ts';
import {signInTestAccount} from './support/live-auth.ts';

test('LIVE Administrator login approves revoked computers but keeps production reset identities blocked',async()=>{
  const config=supabaseTestConfig();
  const identity=await signInTestAccount(config.authUrl,config.publishableKey,config.accounts[0]);
  const reception=await signInTestAccount(config.authUrl,config.publishableKey,config.accounts[1]);
  const db=new pg.Client(databaseOptions(config.databaseUrl));let app:ReturnType<typeof createApp>|undefined;
  try {
    await db.connect();await db.query('BEGIN');
    assert.equal((await db.query("SELECT to_regclass('armstrong.production_reset_devices') IS NOT NULL AS ready")).rows[0].ready,true,'Apply migration 11 first');
    const gym=randomUUID(),device=randomUUID(),old=randomUUID(),reset=randomUUID(),secret='a'.repeat(64),hash=createHash('sha256').update(secret).digest('hex');
    await db.query("INSERT INTO armstrong.gyms(id,name) VALUES($1,'Synthetic login gym')",[gym]);
    await db.query("INSERT INTO armstrong.staff(gym_id,user_id,display_name,role) VALUES($1,$2,'Admin','Administrator'),($1,$3,'Reception','Reception')",[gym,identity.userId,reception.userId]);
    await db.query('INSERT INTO armstrong.devices(gym_id,id,secret_sha256,active,can_write) VALUES($1,$2,$4,false,false),($1,$3,$4,false,false)',[gym,device,old,hash]);
    await db.query('INSERT INTO armstrong.production_reset_devices(gym_id,device_id,reset_id) VALUES($1,$2,$3)',[gym,old,reset]);
    const pool={connect:async()=>({query:async(sql:string,values?:unknown[])=>{
      if(sql.startsWith('SELECT armstrong.enroll_desktop(')) {
        await db.query('SAVEPOINT enrollment_call');
        try {const result=await db.query(sql,values);await db.query('RELEASE SAVEPOINT enrollment_call');return result;}
        catch(error){await db.query('ROLLBACK TO SAVEPOINT enrollment_call');await db.query('RELEASE SAVEPOINT enrollment_call');throw error;}
      }
      if(sql==='COMMIT')return db.query('RELEASE SAVEPOINT login_api');
      return db.query(sql==='BEGIN'?'SAVEPOINT login_api':sql==='ROLLBACK'?'ROLLBACK TO SAVEPOINT login_api':sql,values);
    },release:()=>{}})};
    app=createApp(new GymService(pool,true),createVerifier(config.authUrl,config.publishableKey));
    const enroll=(id:string,proof=secret,token=identity.accessToken)=>app!.inject({method:'POST',url:'/v1/enrollment',headers:{authorization:`Bearer ${token}`},payload:{protocolVersion:1,deviceId:id,deviceSecret:proof}});
    assert.equal((await enroll(old,secret,reception.accessToken)).statusCode,403);
    assert.equal((await enroll(old,'b'.repeat(64))).statusCode,403);
    assert.equal((await enroll(device)).statusCode,200);
    assert.deepEqual((await db.query('SELECT active,can_write,secret_sha256 FROM armstrong.devices WHERE gym_id=$1 AND id=$2',[gym,device])).rows[0],{active:true,can_write:true,secret_sha256:hash});
    const directive=await enroll(old);assert.equal(directive.statusCode,403);
    assert.deepEqual(directive.json(),{error:'production_profile_reset_required',details:{resetId:reset,gymId:gym,deviceId:old}});
    assert.equal((await db.query('SELECT active FROM armstrong.devices WHERE gym_id=$1 AND id=$2',[gym,old])).rows[0].active,false);
    const fresh=randomUUID();assert.equal((await enroll(fresh)).statusCode,200);
    const headers={authorization:`Bearer ${identity.accessToken}`,'x-gym-id':gym,'x-device-id':old,'x-device-secret':secret};
    assert.equal((await app.inject({url:'/v2/business/changes?after=0',headers})).statusCode,403);
    assert.equal((await app.inject({url:'/v2/business/changes?after=0',headers:{...headers,'x-device-id':fresh}})).statusCode,200);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM armstrong.business_records WHERE gym_id=$1',[gym])).rows[0].n,0);
  }catch(error){if(error instanceof assert.AssertionError)throw error;throw safeFailure(error,'Administrator login integration');}
  finally {if(app)await app.close();await db.query('ROLLBACK').catch(()=>{});await db.end();}
});
