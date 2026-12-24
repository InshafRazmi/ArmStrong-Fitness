import { ServerConfigurationError } from './configuration-error.ts';
export async function verifyWebReadiness(db:{query(sql:string,args?:unknown[]):Promise<any>}) {
  const rows=(await db.query(`SELECT c.relname,c.relrowsecurity,
    has_table_privilege(current_user,c.oid,'SELECT') AS can_read,
    has_table_privilege(current_user,c.oid,'UPDATE') AS can_update,
    has_table_privilege(current_user,c.oid,'DELETE') AS can_delete
    FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='armstrong' AND c.relname IN ('web_writers','web_operations')`)).rows;
  const functions=(await db.query(`SELECT has_function_privilege(current_user,'armstrong.web_writer(uuid,uuid,boolean)','EXECUTE')
    AND NOT has_function_privilege('anon','armstrong.web_writer(uuid,uuid,boolean)','EXECUTE')
    AND NOT has_function_privilege('authenticated','armstrong.web_writer(uuid,uuid,boolean)','EXECUTE')
    AND has_table_privilege(current_user,'armstrong.web_operations','INSERT') AS ready`)).rows[0];
  if(rows.length!==2||rows.some((r:any)=>!r.relrowsecurity||!r.can_read||r.can_update||r.can_delete)||functions?.ready!==true)throw new ServerConfigurationError('Apply website migration and restricted runtime grants before enabling WEB_ALLOWED_ORIGINS');
}
