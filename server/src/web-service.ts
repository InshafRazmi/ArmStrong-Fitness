import { ApiError, uuid } from './protocol.ts';
import type { Pool } from './service.ts';
import { byTable, stateFrom } from './business-protocol.ts';
import { commitBusiness } from './business-commit.ts';
import { businessDate, buildWebCommand, webCommand } from './web-commands.ts';

const standardTables=['members','member_profiles','plans','gym_settings','admission_settings','membership_periods','attendance','staff_attendance','invoices','invoice_details','payments','payment_allocations','allocation_reversals','payment_reversal_details','payment_receipts','member_trainers','training_charges','trainers','staff_nfc_cards','staff_deletions','audit'];
export class WebService {
  constructor(privatePool:Pool,clock:()=>Date=()=>new Date()) {this.pool=privatePool;this.clock=clock;}
  pool:Pool;
  clock:()=>Date;
  async transaction(userId:string,write:boolean,run:(db:any,account:any)=>Promise<unknown>) {
    uuid(userId);
    const db=await this.pool.connect();
    try {
      await db.query('BEGIN');
      // Derive one approved gym from verified identity, never a browser gym ID,
      // editable JWT role claim, desktop proof or account email assertion.
      const matches=await db.query('SELECT s.gym_id,s.display_name,g.name,a.role,a.email FROM armstrong.staff s JOIN armstrong.gyms g ON g.id=s.gym_id CROSS JOIN LATERAL armstrong.account_access(s.gym_id,$1) a WHERE s.user_id=$1 AND s.active LIMIT 2',[userId]);
      if(matches.rows.length!==1)throw new ApiError(403,'staff_not_authorized');
      const a=matches.rows[0];
      await db.query(`SELECT id FROM armstrong.gyms WHERE id=$1 FOR ${write?'UPDATE':'SHARE'}`,[a.gym_id]);
      // Permission updates acquire this same lock. Recheck after obtaining it.
      const current=await db.query('SELECT role,email FROM armstrong.account_access($1,$2)',[a.gym_id,userId]);
      if(current.rows.length!==1||!['Administrator','Reception'].includes(current.rows[0].role))throw new ApiError(403,'staff_not_authorized');
      const account={userId,userName:a.display_name,gymId:a.gym_id,gymName:a.name,...current.rows[0]};
      const result=await run(db,account);await db.query('COMMIT');return result;
    } catch(error) {await db.query('ROLLBACK');if((error as {code?:string}).code==='42501')throw new ApiError(403,'website_access_denied');throw error;}
    finally {db.release();}
  }
  async snapshot(userId:string,enable=false) {
    return this.transaction(userId,enable,async(db,a)=>{
      if(enable)await db.query('SELECT armstrong.web_writer($1,$2,true) AS id',[a.gymId,userId]);
      const canWrite=(await db.query('SELECT EXISTS(SELECT 1 FROM armstrong.web_writers w JOIN armstrong.devices d ON d.gym_id=w.gym_id AND d.id=w.device_id WHERE w.gym_id=$1 AND d.active) AS allowed',[a.gymId])).rows[0]?.allowed===true;
      const tables=a.role==='Administrator'?[...byTable.keys()]:standardTables;
      const source=await db.query('SELECT table_name,record_id,data FROM armstrong.business_records WHERE gym_id=$1 AND table_name=ANY($2::text[]) ORDER BY table_name,record_id LIMIT 50001',[a.gymId,tables]);
      if(source.rows.length>50000)throw new ApiError(503,'website_snapshot_too_large');
      const records=source.rows.flatMap((r:any)=>{
        if(a.role==='Reception') {
          if(r.table_name==='audit'&&!['member','member_profile','existing_member'].includes(r.data.entity))return [];
          if(r.table_name==='trainers')return [{table:r.table_name,id:r.record_id,data:Object.fromEntries(Object.entries(r.data).filter(([k])=>['id','name','phone','training_fee_minor','active','version'].includes(k)))}];
        }
        return [{table:r.table_name,id:r.record_id,data:r.data}];
      });
      const sequence=Number((await db.query('SELECT business_sequence FROM armstrong.gyms WHERE id=$1',[a.gymId])).rows[0].business_sequence);
      const now=this.clock();
      return {protocolVersion:1,account:{...a,canWrite},today:businessDate(now),fetchedAt:now.toISOString(),sequence,records};
    });
  }
  async command(userId:string,body:unknown) {
    const command=webCommand(body);
    try {
      return await this.transaction(userId,true,async(db,a)=>{
        const deviceId=(await db.query('SELECT armstrong.web_writer($1,$2,false) AS id',[a.gymId,userId])).rows[0]?.id;
        if(!deviceId)throw new ApiError(403,'administrator_web_login_required');
        const saved=await db.query('SELECT result,request=$3::jsonb AND actor_user_id=$4 AS matches FROM armstrong.web_operations WHERE gym_id=$1 AND id=$2',[a.gymId,command.requestId,JSON.stringify(command),userId]);
        if(saved.rowCount){if(!saved.rows[0].matches)throw new ApiError(409,'operation_id_reused');return saved.rows[0].result;}
        const state=stateFrom((await db.query('SELECT table_name,record_id,data FROM armstrong.business_records WHERE gym_id=$1',[a.gymId])).rows);
        const {batch,result}=buildWebCommand(state,{userId,name:a.userName,email:a.email,role:a.role,gymId:a.gymId,deviceId},command,this.clock());
        if(batch)await commitBusiness(db,{userId,gymId:a.gymId,deviceId,deviceSecret:''},a.role,a.gymId,a.email,batch);
        await db.query('INSERT INTO armstrong.web_operations(gym_id,id,actor_user_id,request,result) VALUES($1,$2,$3,$4,$5)',[a.gymId,command.requestId,userId,JSON.stringify(command),JSON.stringify(result)]);
        return result;
      });
    }catch(error){if(['23505','23503','23514'].includes((error as {code?:string}).code??''))throw new ApiError(409,'business_constraint_conflict');throw error;}
  }
}
