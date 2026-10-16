import { ApiError } from './protocol.ts';
import type { Batch, State, Row } from './business-protocol.ts';

export const ADMINISTRATOR_EMAIL = 'armstrong@gmail.com';
const denied = (): never => { throw new ApiError(403, 'administrator_required'); };
const allowedTables = new Set(['members','member_profiles','nfc_cards','membership_periods','invoices','invoice_details','payments','payment_receipts','payment_allocations','member_trainers','training_charges','attendance','staff_attendance','audit','users']);

export function authorizeStandardShape(batch: Batch) {
  for (const {table,before,after} of batch.changes) {
    if (!allowedTables.has(table) || (before && !['members','member_profiles','nfc_cards','member_trainers'].includes(table))) denied();
    if (table === 'members' && (after.archived_at !== null || after.archived_by_user_id !== null)) denied();
    if (table === 'payments' && after.reverses_id !== null) denied();
    if (table === 'attendance' && after.voids_id !== null) denied();
    if (table === 'audit') {
      const entity=String(after.entity);
      const mutable=['member','member_gender','member_trainer'].includes(entity);
      const created=['membership_period','membership_renewal','invoice','payment','allocation','personal_training','attendance','staff_attendance'].includes(entity);
      const allowed=(mutable && [ `create ${entity}`, `update ${entity}` ].includes(String(after.action)))
        || (created && after.action===`create ${entity}`)
        || (entity==='user' && after.action==='Verified staff sign-in');
      if (!allowed) denied();
    }
  }
}

// Review the actual row effects, never a command/role claim supplied by a client.
// Full financial, history, uniqueness and reference validation runs afterward.
export function authorizeStandardBatch(batch: Batch, current: State, subject: string, accountEmail?: string) {
  authorizeStandardShape(batch);
  const added = (table: string) => batch.changes.filter(c => c.table === table && c.before === null).map(c => c.after);
  const lookup = (table: string, id: unknown): Row | undefined => added(table).find(r => r.id === id) ?? current.get(table)?.get(String(id));
  const newMembers = new Set(added('members').map(r => r.id));
  const ownActor = (id: unknown) => id !== null && lookup('users', id)?.subject === subject;
  for (const change of batch.changes) {
    const { table, after } = change;
    if (table === 'users' && (after.subject !== subject || !accountEmail || String(after.email).toLowerCase() !== accountEmail)) denied();
    if (table === 'audit' && !ownActor(after.actor_user_id)) denied();
    if (table === 'members' && (after.archived_at !== null || after.archived_by_user_id !== null)) denied();
    if (table === 'membership_periods') {
      const plan = lookup('plans',after.plan_id);
      if (!plan) return denied();
      if (plan.active !== 1 || after.price_minor !== plan.price_minor || after.plan_name !== plan.name) denied();
      if (Number(plan.price_minor) > 0 && !added('invoices').some(invoice => invoice.membership_period_id === after.id)) denied();
      // Reception uses the exact package dates, with the final day inclusive.
      const start = new Date(String(after.starts_on)+'T12:00:00Z');
      const month = start.getUTCMonth()+Number(plan.duration_months);
      const anniversary = new Date(Date.UTC(start.getUTCFullYear(),month+1,0,12));
      anniversary.setUTCDate(Math.min(start.getUTCDate(),anniversary.getUTCDate()));
      if (anniversary.getUTCDate() === start.getUTCDate()) anniversary.setUTCDate(anniversary.getUTCDate()-1);
      if (anniversary.toISOString().slice(0,10) !== after.ends_on) denied();
    }
    if (table === 'payments' && after.reverses_id !== null) denied();
    if (table === 'training_charges' && !newMembers.has(after.member_id)) denied();
    if (table === 'invoices') {
      const period = added('membership_periods').find(row=>row.id === after.membership_period_id);
      const training = added('training_charges').find(r => r.invoice_id === after.id);
      const admission = current.get('admission_settings')?.get('1');
      const isAdmission = newMembers.has(after.member_id) && after.membership_period_id === null && !training
        && Number(admission?.amount_minor) > 0 && after.amount_minor === admission?.amount_minor;
      if (after.sale_id !== null || (!period && !training && !isAdmission)) denied();
      if (training) {
        const trainer = lookup('trainers',training.trainer_id);
        if (!trainer || trainer.active !== 1 || trainer.training_fee_minor !== after.amount_minor) denied();
      }
    }
  }
}
