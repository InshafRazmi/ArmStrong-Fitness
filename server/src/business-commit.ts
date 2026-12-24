import { ApiError } from './protocol.ts';
import { applyChanges, byTable, digest, stateFrom } from './business-protocol.ts';
import type { Batch } from './business-protocol.ts';
import type { Scope } from './service.ts';
import { authorizeStandardBatch, authorizeStandardShape } from './account-access.ts';

// Caller holds the gym lock and has verified the current account/device policy.
// Both native sync and web commands publish the exact same atomic journal.
export async function commitBusiness(db: any, scope: Scope, role: string, gymId: string, accountEmail: string, batch: Batch) {
  if (role === 'Reception') authorizeStandardShape(batch);
  else if (role !== 'Administrator') throw new ApiError(403, 'staff_not_authorized');
  const saved = await db.query('SELECT receipt,request=$3::jsonb AND device_id=$4 AND actor_user_id=$5 AS matches FROM armstrong.business_operations WHERE gym_id=$1 AND id=$2', [gymId,batch.operationId,JSON.stringify(batch),scope.deviceId,scope.userId]);
  if (saved.rowCount) {
    if (!saved.rows[0].matches) throw new ApiError(409,'operation_id_reused');
    return saved.rows[0].receipt;
  }
  const legacy = await db.query("SELECT EXISTS(SELECT 1 FROM armstrong.members WHERE gym_id=$1) AND NOT EXISTS(SELECT 1 FROM armstrong.business_records WHERE gym_id=$1 AND table_name='members') AS unresolved",[gymId]);
  if (legacy.rows[0]?.unresolved) throw new ApiError(409,'legacy_member_reconciliation_required');
  const proposed = stateFrom((await db.query('SELECT table_name,record_id,data FROM armstrong.business_records WHERE gym_id=$1',[gymId])).rows);
  if (role === 'Reception') authorizeStandardBatch(batch,proposed,scope.userId,accountEmail);
  applyChanges(proposed,batch.changes);
  const order = (c: Batch['changes'][number]) => ['nfc_cards','staff_nfc_cards'].includes(c.table) && c.before !== null && c.after.revoked_at !== null ? 0 : ['member_deletions','staff_deletions'].includes(c.table) ? 2 : 1;
  for (const c of [...batch.changes].sort((a,b)=>order(a)-order(b))) {
    await db.query('INSERT INTO armstrong.business_records(gym_id,table_name,record_id,data) VALUES($1,$2,$3,$4) ON CONFLICT(gym_id,table_name,record_id) DO UPDATE SET data=EXCLUDED.data WHERE armstrong.business_records.data<>EXCLUDED.data',[gymId,c.table,c.id,JSON.stringify(c.after)]);
  }
  for (const c of batch.changes) for (const ref of byTable.get(c.table)!.references) if (c.after[ref.column] !== null) {
    await db.query('INSERT INTO armstrong.business_references(gym_id,table_name,record_id,column_name,target_table,target_id) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(gym_id,table_name,record_id,column_name) DO UPDATE SET target_id=EXCLUDED.target_id',[gymId,c.table,c.id,ref.column,ref.table,String(c.after[ref.column])]);
  }
  const sequence = Number((await db.query('UPDATE armstrong.gyms SET business_sequence=business_sequence+1 WHERE id=$1 RETURNING business_sequence',[gymId])).rows[0].business_sequence);
  const receipt = {protocolVersion:2,operationId:batch.operationId,deviceId:batch.deviceId,gymId,actorSubject:scope.userId,sequence,requestSha256:digest(batch)};
  await db.query('INSERT INTO armstrong.business_operations(gym_id,id,device_id,actor_user_id,request,receipt) VALUES($1,$2,$3,$4,$5,$6)',[gymId,batch.operationId,scope.deviceId,scope.userId,JSON.stringify(batch),JSON.stringify(receipt)]);
  await db.query('INSERT INTO armstrong.business_changes(gym_id,sequence,operation_id) VALUES($1,$2,$3)',[gymId,sequence,batch.operationId]);
  return receipt;
}
