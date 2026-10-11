use super::operations::{money, receipt, replay, rows};
use super::*;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExistingMemberInput {
    pub request_id: String,
    pub name: String,
    pub gender: String,
    pub phone: String,
    pub email: String,
    pub nfc_id: String,
    pub joined_on: String,
    pub plan_id: Option<String>,
    pub plan_version: Option<i64>,
    pub starts_on: Option<String>,
    pub ends_on: Option<String>,
    pub membership_fee_minor: i64,
    pub membership_paid_minor: i64,
    pub admission_fee_minor: i64,
    pub admission_paid_minor: i64,
    pub reference: String,
}

pub(super) fn append_snapshot(conn: &Connection, result: &mut Value) -> Result<()> {
    result["existingMembers"] = json!(rows(conn,
        "SELECT after_json FROM audit WHERE entity='existing_member' AND action='create existing_member' ORDER BY created_at,id")?);
    Ok(())
}

pub(super) fn is_existing_period(conn: &Connection, period: &str) -> Result<bool> {
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM audit WHERE entity='existing_member' AND action='create existing_member' AND json_extract(after_json,'$.membershipPeriodId')=?1)",
        [period], |row| row.get(0),
    ).map_err(db_error)
}

impl Store {
    pub fn register_existing_member(&mut self, input: ExistingMemberInput) -> Result<Value> {
        let session = self.removal_session.clone();
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(db_error)?;
        // Importing a paper balance requires the current native Administrator,
        // even if the caller bypasses the interface or replays an old request.
        removal::authorized(&tx, session.as_ref()).map_err(|reason| {
            format!("Existing member entry requires an active Administrator: {reason}")
        })?;
        if let Some(result) = replay(&tx, "register_existing_member", &input.request_id, &input)? {
            return Ok(result);
        }
        let joined = date(&input.joined_on)?;
        if input.joined_on > business_date(Utc::now()) {
            return Err("An existing member's joining date cannot be in the future".into());
        }
        for amount in [
            input.membership_fee_minor,
            input.membership_paid_minor,
            input.admission_fee_minor,
            input.admission_paid_minor,
        ] {
            money(amount, false)?;
        }
        if input.membership_paid_minor > input.membership_fee_minor
            || input.admission_paid_minor > input.admission_fee_minor
        {
            return Err("Already paid cannot exceed the agreed fee. Enter any remaining dues separately from credits.".into());
        }
        let reference = input.reference.trim();
        if reference.chars().count() > 254 || reference.chars().any(char::is_control) {
            return Err(
                "Paper-book reference must be at most 254 characters without control characters"
                    .into(),
            );
        }
        let package = match &input.plan_id {
            Some(plan) => {
                let version = input
                    .plan_version
                    .ok_or("Select a membership package again")?;
                let start = input
                    .starts_on
                    .as_deref()
                    .ok_or("Enter the original membership start date")?;
                let end = input
                    .ends_on
                    .as_deref()
                    .ok_or("Enter the original membership expiry date")?;
                let start_date = date(start)?;
                if start_date < joined || date(end)? < start_date {
                    return Err("Membership dates must start on or after joining and end on or after their start".into());
                }
                let name: Option<String> = tx
                    .query_row(
                        "SELECT name FROM plans WHERE id=?1 AND version=?2 AND active=1",
                        params![plan, version],
                        |r| r.get(0),
                    )
                    .optional()
                    .map_err(db_error)?;
                Some((
                    plan,
                    name.ok_or(
                        "Membership package changed or is inactive. Refresh and select it again.",
                    )?,
                    start,
                    end,
                ))
            }
            None => {
                if input.plan_version.is_some()
                    || input.starts_on.is_some()
                    || input.ends_on.is_some()
                    || input.membership_fee_minor != 0
                    || input.membership_paid_minor != 0
                {
                    return Err(
                        "Select a membership package before entering its dates or fees".into(),
                    );
                }
                None
            }
        };
        let duplicate: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM members WHERE name=trim(?1) COLLATE NOCASE AND phone=trim(?2) AND NOT EXISTS(SELECT 1 FROM member_deletions d WHERE d.id=members.id))",
            params![input.name, input.phone], |r| r.get(0),
        ).map_err(db_error)?;
        if duplicate {
            return Err("A member with this name and phone is already saved. Review that member before entering the paper record again.".into());
        }
        let member = save_member_on_date(
            &tx,
            MemberInput {
                id: None,
                version: None,
                name: input.name.clone(),
                phone: input.phone.clone(),
                email: input.email.clone(),
                nfc_id: input.nfc_id.clone(),
            },
            Some(&input.joined_on),
        )?;
        if !matches!(input.gender.as_str(), "Male" | "Female") {
            return Err("Choose Male or Female".into());
        }
        attendance_profiles::save_gender(&tx, &member, Some(&input.gender), None)?;
        let mut period_id = None;
        if let Some((plan, name, start, end)) = package {
            let period = id();
            let now = Utc::now().to_rfc3339();
            tx.execute(
                "INSERT INTO membership_periods VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
                params![
                    period,
                    member,
                    plan,
                    name,
                    input.membership_fee_minor,
                    start,
                    end,
                    now
                ],
            )
            .map_err(db_error)?;
            record_uncaptured(
                &tx,
                "membership_period",
                &period,
                None,
                None,
                json!({"id":period,"memberId":member,"planId":plan,"planName":name,"priceMinor":input.membership_fee_minor,"startsOn":start,"endsOn":end,"createdAt":now}),
            )?;
            period_id = Some(period);
        }
        let mut invoices = Vec::new();
        for (description, amount) in [
            (
                "Opening balance — membership from paper records",
                input.membership_fee_minor - input.membership_paid_minor,
            ),
            (
                "Opening balance — admission from paper records",
                input.admission_fee_minor - input.admission_paid_minor,
            ),
        ] {
            if amount == 0 {
                continue;
            }
            let invoice = finance::insert_invoice(
                &tx,
                &InvoiceInput {
                    request_id: input.request_id.clone(),
                    member_id: member.clone(),
                    membership_period_id: None,
                    description: description.into(),
                    amount_minor: amount,
                },
            )?;
            let invoice_id = invoice["id"]
                .as_str()
                .ok_or("Missing opening invoice ID")?
                .to_owned();
            record_uncaptured(&tx, "invoice", &invoice_id, None, None, invoice)?;
            invoices.push(invoice_id);
        }
        let membership_due = input.membership_fee_minor - input.membership_paid_minor;
        let admission_due = input.admission_fee_minor - input.admission_paid_minor;
        record_uncaptured(
            &tx,
            "existing_member",
            &member,
            None,
            None,
            json!({
                "formatVersion":1,"id":member,"memberId":member,"joinedOn":input.joined_on,
                "membershipPeriodId":period_id,"startsOn":input.starts_on,"endsOn":input.ends_on,
                "membershipFeeMinor":input.membership_fee_minor,"membershipPaidMinor":input.membership_paid_minor,
                "admissionFeeMinor":input.admission_fee_minor,"admissionPaidMinor":input.admission_paid_minor,
                "membershipDueMinor":membership_due,"admissionDueMinor":admission_due,
                "openingDueMinor":membership_due + admission_due,"invoiceIds":invoices,
                "reference":reference,"recordedOn":business_date(Utc::now()),
            }),
        )?;
        business_sync::capture(&tx)?;
        let result = json!({"id":member,"membershipPeriodId":period_id,"openingDueMinor":membership_due + admission_due});
        receipt(
            &tx,
            "register_existing_member",
            &input.request_id,
            &input,
            &result,
        )?;
        // Recheck expiry/role under the same write transaction before committing
        // every identity, balance, audit, operation and frozen sync row together.
        removal::authorized(&tx, session.as_ref())?;
        tx.commit().map_err(db_error)?;
        Ok(result)
    }
}

#[cfg(test)]
#[path = "existing_members_tests.rs"]
mod tests;
