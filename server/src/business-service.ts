import { ApiError } from './protocol.ts';
import { MemberService } from './service.ts';
import type { Scope } from './service.ts';
import { parseBatch, REQUEST_LIMIT } from './business-protocol.ts';
import { commitBusiness } from './business-commit.ts';

export class GymService extends MemberService {
  protected override async beforeMemberWrite(db: any, gymId: string) {
    const gym = (await db.query('SELECT business_sequence FROM armstrong.gyms WHERE id=$1', [gymId])).rows[0];
    if (Number(gym.business_sequence) > 0) throw new ApiError(409, 'protocol_upgrade_required');
  }
  async pushBusiness(scope: Scope, body: unknown) {
    const batch = parseBatch(body);
    if (batch.deviceId !== scope.deviceId || (batch.actorSubject !== null && batch.actorSubject !== scope.userId)) throw new ApiError(403, 'business_actor_mismatch');
    try {
      return await this.transaction(scope, true, async (db, role, gymId, accountEmail) => {
        return commitBusiness(db, scope, role, gymId, accountEmail, batch);
      });
    } catch (error) {
      if (['23505', '23503', '23514'].includes((error as { code?: string }).code ?? '')) throw new ApiError(409, 'business_constraint_conflict');
      throw error;
    }
  }
  async pullBusiness(scope: Scope, after: number) {
    return this.transaction(scope, false, async (db, _role, gymId) => {
      const legacy = await db.query("SELECT EXISTS(SELECT 1 FROM armstrong.members WHERE gym_id=$1) AND NOT EXISTS(SELECT 1 FROM armstrong.business_records WHERE gym_id=$1 AND table_name='members') AS unresolved", [gymId]);
      if (legacy.rows[0]?.unresolved) throw new ApiError(409, 'legacy_member_reconciliation_required');
      const high = Number((await db.query('SELECT business_sequence FROM armstrong.gyms WHERE id=$1', [gymId])).rows[0].business_sequence);
      if (after > high) throw new ApiError(409, 'cursor_ahead_of_server');
      // One atomic group per bounded page; never split sale/payment effects.
      const result = await db.query('SELECT c.sequence,o.request,o.receipt FROM armstrong.business_changes c JOIN armstrong.business_operations o ON o.gym_id=c.gym_id AND o.id=c.operation_id WHERE c.gym_id=$1 AND c.sequence>$2 ORDER BY c.sequence LIMIT 2', [gymId, after]);
      const first = result.rows[0];
      const changes = first ? [{ sequence: Number(first.sequence), request: first.request, receipt: first.receipt }] : [];
      const reply = { protocolVersion: 2, gymId, after, nextCursor: first ? Number(first.sequence) : after, hasMore: result.rows.length > 1, changes };
      if (Buffer.byteLength(JSON.stringify(reply)) > REQUEST_LIMIT + 8192) throw new ApiError(503, 'business_page_too_large');
      return reply;
    });
  }
}
