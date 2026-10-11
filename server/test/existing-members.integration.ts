// Real isolated Supabase Auth/Postgres. Every synthetic database write rolls back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import type { LightMyRequestResponse } from 'fastify';
import { databaseOptions } from '../src/database.ts';
import { GymService } from '../src/business-service.ts';
import { createApp } from '../src/app.ts';
import { createVerifier } from '../src/auth.ts';
import { applyChanges, digest, parseBatch, stateFrom, type Batch, type Row } from '../src/business-protocol.ts';
import { safeFailure, TestSetupError, supabaseTestConfig } from './support/supabase-config.ts';
import { signInTestAccount } from './support/live-auth.ts';

test('LIVE existing members: opening dues, genuine collection, exact retries, history download and role refusal', async () => {
  const config = supabaseTestConfig();
  const path = process.env.ARMSTRONG_EXISTING_MEMBER_FIXTURE_PATH;
  if (config.authUrl !== 'https://srwjyvimdktrvzpdxvpd.supabase.co' || !path) throw new TestSetupError('Use the existing isolated project and native paper-entry fixture');
  const identity = await signInTestAccount(config.authUrl, config.publishableKey, config.accounts[0]);
  const fixture = JSON.parse(await readFile(path, 'utf8')) as { requests: Batch[]; expected: { memberId: string; incomeMinor: number; outstandingMinor: number; paperEntries: number } };
  const originalActor = fixture.requests.find(request => request.actorSubject)?.actorSubject;
  assert.ok(originalActor);
  // Only synthetic fixture subjects are mapped to the verified isolated account.
  const requests = JSON.parse(JSON.stringify(fixture.requests).replaceAll(originalActor, identity.userId)) as Batch[];
  const db = new pg.Client(databaseOptions(config.databaseUrl));
  let app: ReturnType<typeof createApp> | undefined;
  let phase = 'database connection';
  try {
    await db.connect();
    await db.query('BEGIN');
    const gym = randomUUID(), device = requests[0].deviceId, reader = randomUUID(), secret = randomBytes(32).toString('hex');
    await db.query("INSERT INTO armstrong.gyms(id,name) VALUES($1,'Synthetic paper records')", [gym]);
    await db.query("INSERT INTO armstrong.staff(gym_id,user_id,display_name,role) VALUES($1,$2,'Synthetic Administrator','Administrator')", [gym, identity.userId]);
    await db.query('INSERT INTO armstrong.devices(gym_id,id,secret_sha256,can_write) VALUES($1,$2,$3,true),($1,$4,$3,false)', [gym, device, createHash('sha256').update(secret).digest('hex'), reader]);
    const pool = { connect: async () => ({
      query: async (sql: string, values?: unknown[]) => {
        if (sql === 'COMMIT') {
          await db.query('SET CONSTRAINTS ALL IMMEDIATE');
          await db.query('SET CONSTRAINTS ALL DEFERRED');
          return db.query('RELEASE SAVEPOINT paper_api');
        }
        return db.query(sql === 'BEGIN' ? 'SAVEPOINT paper_api' : sql === 'ROLLBACK' ? 'ROLLBACK TO SAVEPOINT paper_api' : sql, values);
      }, release: () => {},
    }) };
    app = createApp(new GymService(pool), createVerifier(config.authUrl, config.publishableKey));
    const headers = { authorization: `Bearer ${identity.accessToken}`, 'x-gym-id': gym, 'x-device-id': device, 'x-device-secret': secret };
    phase = 'native transactions and duplicate delivery';
    for (const [index, request] of requests.entries()) {
      const reply: LightMyRequestResponse = await app.inject({ method: 'POST', url: '/v2/business/push', headers, payload: request });
      assert.equal(reply.statusCode, 200, `Native transaction ${index + 1}: ${reply.body}`);
      assert.equal(reply.json().requestSha256, digest(request));
      assert.deepEqual((await app.inject({ method: 'POST', url: '/v2/business/push', headers, payload: request })).json(), reply.json());
    }
    const records = (await db.query<{ table_name: string; record_id: string; data: Row }>('SELECT table_name,record_id,data FROM armstrong.business_records WHERE gym_id=$1', [gym])).rows;
    const saved = stateFrom(records);
    assert.equal(saved.get('members')!.size, 2);
    assert.equal(saved.get('payments')!.size, 1, 'only the actual later collection creates cash');
    assert.equal(saved.get('payment_receipts')!.size, 1);
    assert.equal(saved.get('training_charges')!.size, 0);
    const entries = [...saved.get('audit')!.values()].filter(row => row.entity === 'existing_member');
    assert.equal(entries.length, fixture.expected.paperEntries);
    const paper = JSON.parse(String(entries.find(row => row.entity_id === fixture.expected.memberId)!.after_json));
    assert.equal(paper.membershipPaidMinor, 300025);
    assert.equal(paper.admissionPaidMinor, 150000);
    assert.equal(paper.reference, 'Book 1, page 12');
    assert.equal(saved.get('members')!.get(fixture.expected.memberId)!.joined_on, '2024-01-15');
    const total = (table: string) => [...saved.get(table)!.values()].reduce((sum, row) => sum + Number(row.amount_minor), 0);
    assert.equal(total('payments'), fixture.expected.incomeMinor);
    assert.equal(total('invoices') - total('payment_allocations'), fixture.expected.outstandingMinor);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM armstrong.business_operations WHERE gym_id=$1', [gym])).rows[0].n, requests.length);
    phase = 'older-client duplicate membership invoice';
    const originalInvoice = [...saved.get('invoices')!.values()][0];
    const duplicateId = randomUUID();
    const duplicate = { ...requests.at(-1)!, operationId: randomUUID(), operationIds: [], changes: [
      { table: 'invoices', id: duplicateId, before: null, after: { ...originalInvoice, id: duplicateId, membership_period_id: paper.membershipPeriodId, amount_minor: paper.membershipFeeMinor } },
      { table: 'invoice_details', id: duplicateId, before: null, after: { ...saved.get('invoice_details')!.get(String(originalInvoice.id))!, invoice_id: duplicateId, number: `AF-I-${duplicateId}` } },
    ] };
    const denied = await app.inject({ method: 'POST', url: '/v2/business/push', headers, payload: duplicate });
    assert.equal(denied.statusCode, 409);
    assert.equal(denied.json().error, 'paper_membership_already_carried_forward');
    assert.deepEqual((await db.query<{ table_name: string; record_id: string; data: Row }>('SELECT table_name,record_id,data FROM armstrong.business_records WHERE gym_id=$1', [gym])).rows, records, 'refused invoice rolls back all saved records');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM armstrong.business_operations WHERE gym_id=$1', [gym])).rows[0].n, requests.length);
    phase = 'download from a second computer';
    const downloaded = stateFrom([]);
    let cursor = 0;
    for (let pageIndex = 0; pageIndex <= requests.length; pageIndex++) {
      const reply: LightMyRequestResponse = await app.inject({ url: `/v2/business/changes?after=${cursor}`, headers: { ...headers, 'x-device-id': reader } });
      assert.equal(reply.statusCode, 200);
      const page = reply.json();
      for (const entry of page.changes) applyChanges(downloaded, parseBatch(entry.request).changes);
      cursor = page.nextCursor;
      if (!page.hasMore) break;
    }
    for (const [table, rows] of saved) assert.deepEqual(downloaded.get(table), rows, `${table} downloads exactly`);
    phase = 'Administrator and gym authorization';
    await db.query("UPDATE armstrong.staff SET role='Reception' WHERE gym_id=$1 AND user_id=$2", [gym, identity.userId]);
    assert.equal((await app.inject({ method: 'POST', url: '/v2/business/push', headers, payload: requests.at(-1) })).statusCode, 403, 'demotion refuses even an exact retry');
    await db.query("UPDATE armstrong.staff SET role='Administrator' WHERE gym_id=$1 AND user_id=$2", [gym, identity.userId]);
    assert.equal((await app.inject({ method: 'POST', url: '/v2/business/push', headers: { ...headers, 'x-gym-id': randomUUID() }, payload: requests.at(-1) })).statusCode, 403);
  } catch (error) {
    if (error instanceof assert.AssertionError) throw error;
    throw safeFailure(error, `Existing-member integration at ${phase}`);
  } finally {
    if (app) await app.close();
    await db.query('ROLLBACK').catch(() => {});
    await db.end();
  }
});
