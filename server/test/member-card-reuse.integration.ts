// Dedicated disposable project, real PostgreSQL commit path, synthetic verified
// scope. This checks storage/sync; it does not exercise real Supabase Auth.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { databaseOptions } from '../src/database.ts';
import { GymService } from '../src/business-service.ts';
import { digest, parseBatch } from '../src/business-protocol.ts';
import { safeFailure, supabaseTestConfig } from './support/supabase-config.ts';

test('real PostgreSQL accepts native member card reuse, exact retries and retained history', async () => {
  const config = supabaseTestConfig();
  assert.equal(process.env.TEST_SUPABASE_PROJECT_REF, 'srwjyvimdktrvzpdxvpd');
  assert.ok(process.env.ARMSTRONG_MEMBER_CARD_REUSE_FIXTURE_PATH, 'Generate the native card reuse fixture first');
  const batches = JSON.parse(await readFile(process.env.ARMSTRONG_MEMBER_CARD_REUSE_FIXTURE_PATH, 'utf8')).map(parseBatch);
  const db = new pg.Client(databaseOptions(config.databaseUrl));
  let stage = 'connection';
  try {
    await db.connect();
    await db.query('BEGIN');
    const gym = randomUUID(), actor = randomUUID(), device = batches[0].deviceId, secret = 'e'.repeat(64);
    await db.query("INSERT INTO armstrong.gyms(id,name) VALUES($1,'Synthetic member card reuse')", [gym]);
    await db.query("INSERT INTO armstrong.staff(gym_id,user_id,display_name,role) VALUES($1,$2,'Synthetic administrator','Administrator')", [gym, actor]);
    await db.query('INSERT INTO armstrong.devices(gym_id,id,secret_sha256,can_write) VALUES($1,$2,$3,true)', [gym, device, createHash('sha256').update(secret).digest('hex')]);
    const scope = { gymId: gym, userId: actor, deviceId: device, deviceSecret: secret };
    // Bypass only Auth/account discovery; exercise this release's complete
    // business service, SQL validation, immutable journal and receipt path.
    class FixtureService extends GymService {
      protected override async transaction(_scope: any, _write: boolean, run: (db: any, role: string, gymId: string, email: string) => Promise<unknown>) {
        return run(db, 'Administrator', gym, 'synthetic@example.invalid');
      }
    }
    const service = new FixtureService({ connect: async () => { throw new Error('Unexpected separate connection'); } });
    stage = 'native batches and idempotent retries';
    for (const batch of batches) {
      const receipt = await service.pushBusiness(scope, batch) as {requestSha256: string};
      assert.equal(receipt.requestSha256, digest(batch));
      assert.deepEqual(await service.pushBusiness(scope, batch), receipt);
      await db.query('SET CONSTRAINTS ALL IMMEDIATE');
      await db.query('SET CONSTRAINTS ALL DEFERRED');
    }
    stage = 'retained ownership and active-card constraints';
    const records = (await db.query('SELECT table_name,record_id,data FROM armstrong.business_records WHERE gym_id=$1', [gym])).rows;
    const removed = records.find(r => r.table_name === 'member_deletions').record_id;
    const members = records.filter(r => r.table_name === 'members');
    assert.equal(members.length, 2);
    assert.ok(members.every(r => r.data.nfc_id === 'REUSE-CARD'));
    const cards = records.filter(r => r.table_name === 'nfc_cards');
    const active = cards.find(r => r.data.revoked_at === null)!.data;
    assert.equal(cards.length, 2);
    assert.notEqual(active.member_id, removed);
    assert.ok(cards.find(r => r.data.member_id === removed)!.data.revoked_at);
    const events = records.filter(r => r.table_name === 'attendance');
    assert.equal(events.length, 2);
    assert.deepEqual(new Set(events.map(r => r.data.member_id)), new Set(members.map(r => r.record_id)));
    assert.ok(records.filter(r => ['payments', 'invoices'].includes(r.table_name)).every(r => r.data.member_id === removed));
    await db.query('SAVEPOINT duplicate_card');
    const duplicate = { ...active, id: randomUUID(), member_id: removed };
    await assert.rejects(db.query("INSERT INTO armstrong.business_records VALUES($1,'nfc_cards',$2,$3)", [gym, duplicate.id, JSON.stringify(duplicate)]), { code: '23505' });
    await db.query('ROLLBACK TO SAVEPOINT duplicate_card');
    stage = 'journal readback';
    const journal = await db.query('SELECT request,receipt FROM armstrong.business_operations WHERE gym_id=$1 ORDER BY (receipt->>\'sequence\')::bigint', [gym]);
    assert.equal(journal.rowCount, batches.length);
    for (let i = 0; i < batches.length; i++) assert.deepEqual(journal.rows[i].request, batches[i]);
  } catch (error) {
    if (error instanceof assert.AssertionError) throw error;
    throw safeFailure(error, `Member card reuse at ${stage}`);
  } finally {
    await db.query('ROLLBACK').catch(() => {});
    await db.end();
  }
});
