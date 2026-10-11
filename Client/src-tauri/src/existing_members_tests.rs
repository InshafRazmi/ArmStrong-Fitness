use super::*;

struct Fixture {
    store: Store,
    path: std::path::PathBuf,
    subject: String,
}
impl Fixture {
    fn new() -> Self {
        let path =
            std::env::temp_dir().join(format!("armstrong-existing-members-{}.sqlite3", id()));
        let subject = id();
        let store = Store::open(&path).unwrap();
        store
            .conn
            .execute(
                "INSERT INTO users VALUES(?1,?1,'fixture@example.invalid','Administrator',1,1)",
                [&subject],
            )
            .unwrap();
        store
            .conn
            .execute("INSERT INTO roles VALUES('admin','Administrator')", [])
            .unwrap();
        store
            .conn
            .execute("INSERT INTO user_roles VALUES(?1,'admin')", [&subject])
            .unwrap();
        store
            .conn
            .execute(
                "INSERT INTO metadata VALUES('native_session_nonce','fixture')",
                [],
            )
            .unwrap();
        let device: String = store
            .conn
            .query_row(
                "SELECT value FROM metadata WHERE key='device_id'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        let mut f = Self {
            store,
            path,
            subject,
        };
        f.authenticate();
        f.store
            .bind_member_scope(
                member_worker::SyncScope::new("https://gym.example", &id(), &device).unwrap(),
            )
            .unwrap();
        f.store
            .save_plan(PlanInput {
                id: None,
                version: None,
                name: "Monthly".into(),
                duration_months: 1,
                price_minor: 600000,
                active: true,
            })
            .unwrap();
        f.store
            .save_profile(ProfileInput {
                version: 1,
                name: "Synthetic gym".into(),
                location: "Matale".into(),
                phone: "".into(),
                email: "".into(),
                admission_minor: Some(250000),
                admission_version: None,
            })
            .unwrap();
        f
    }
    fn authenticate(&mut self) {
        self.store
            .conn
            .execute("DELETE FROM temp.native_actor", [])
            .unwrap();
        self.store
            .conn
            .execute(
                "INSERT INTO temp.native_actor VALUES(?1,?2)",
                params![self.subject, format!("Administrator ({})", self.subject)],
            )
            .unwrap();
        self.store.removal_session = Some(removal::Session {
            user_id: self.subject.clone(),
            expires_at: Utc::now() + chrono::Duration::hours(1),
            can_write: true,
            native_nonce: Some("fixture".into()),
        });
    }
    fn input(&self) -> ExistingMemberInput {
        let plan = &self.store.snapshot().unwrap()["plans"][0];
        ExistingMemberInput {
            request_id: id(),
            name: "Paper member".into(),
            gender: "Female".into(),
            phone: "0771234567".into(),
            email: "".into(),
            nfc_id: " old-card ".into(),
            joined_on: "2024-01-15".into(),
            plan_id: Some(plan["id"].as_str().unwrap().into()),
            plan_version: Some(1),
            starts_on: Some("2026-10-01".into()),
            ends_on: Some("2026-10-31".into()),
            membership_fee_minor: 500050,
            membership_paid_minor: 300025,
            admission_fee_minor: 150000,
            admission_paid_minor: 150000,
            reference: "Book 1, page 12".into(),
        }
    }
    fn scalar(&self, sql: &str) -> i64 {
        self.store.conn.query_row(sql, [], |r| r.get(0)).unwrap()
    }
    fn income(&self) -> i64 {
        self.store
            .report_summary(ReportRange {
                from_on: None,
                to_on: None,
            })
            .unwrap()["incomeMinor"]
            .as_i64()
            .unwrap()
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        drop(std::mem::replace(
            &mut self.store.conn,
            Connection::open_in_memory().unwrap(),
        ));
        let _ = std::fs::remove_file(&self.path);
        let _ = std::fs::remove_file(format!("{}-wal", self.path.display()));
        let _ = std::fs::remove_file(format!("{}-shm", self.path.display()));
    }
}

#[test]
fn paid_paper_members_keep_original_dates_and_prices_without_any_debt_cash_or_receipt() {
    let mut f = Fixture::new();
    let mut input = f.input();
    input.membership_paid_minor = input.membership_fee_minor;
    let result = f.store.register_existing_member(input.clone()).unwrap();
    let snapshot = f.store.snapshot().unwrap();
    assert_eq!(snapshot["members"][0]["joinedOn"], input.joined_on);
    assert_eq!(snapshot["members"][0]["gender"], "Female");
    assert_eq!(snapshot["members"][0]["nfcId"], "OLD-CARD");
    assert_eq!(
        snapshot["periods"][0]["startsOn"].as_str(),
        input.starts_on.as_deref()
    );
    assert_eq!(
        snapshot["periods"][0]["endsOn"].as_str(),
        input.ends_on.as_deref()
    );
    assert_eq!(
        snapshot["periods"][0]["priceMinor"],
        input.membership_fee_minor
    );
    assert_eq!(
        snapshot["existingMembers"][0]["membershipPaidMinor"],
        input.membership_paid_minor
    );
    assert_eq!(
        snapshot["existingMembers"][0]["admissionPaidMinor"],
        input.admission_paid_minor
    );
    assert_eq!(snapshot["existingMembers"][0]["reference"], input.reference);
    assert_eq!(result["openingDueMinor"], 0);
    assert_eq!(snapshot["financialAccounts"][0]["outstandingMinor"], 0);
    for table in [
        "invoices",
        "payments",
        "payment_allocations",
        "payment_receipts",
        "training_charges",
    ] {
        assert_eq!(
            f.scalar(&format!("SELECT COUNT(*) FROM {table}")),
            0,
            "no invented {table}"
        );
    }
    assert_eq!(snapshot["profile"]["admissionMinor"], 250000);
    assert_eq!(f.income(), 0);
    assert_eq!(f.store.register_existing_member(input).unwrap(), result);
    assert_eq!(f.store.snapshot().unwrap(), snapshot);
}

#[test]
fn opening_balances_are_only_remaining_dues_and_real_collections_reduce_them_and_count_once() {
    let mut f = Fixture::new();
    let mut input = f.input();
    input.admission_paid_minor = 100000;
    let result = f.store.register_existing_member(input).unwrap();
    let snapshot = f.store.snapshot().unwrap();
    assert_eq!(result["openingDueMinor"], 250025);
    assert_eq!(snapshot["financialAccounts"][0]["outstandingMinor"], 250025);
    let mut amounts: Vec<_> = snapshot["invoices"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["amountMinor"].as_i64().unwrap())
        .collect();
    amounts.sort();
    assert_eq!(amounts, vec![50000, 200025]);
    assert!(snapshot["invoices"]
        .as_array()
        .unwrap()
        .iter()
        .all(|i| i["membershipPeriodId"].is_null()
            && i["description"]
                .as_str()
                .unwrap()
                .starts_with("Opening balance")));
    assert_eq!(f.income(), 0);
    let payment = CombinedPaymentInput {
        payment: ReceivePaymentInput {
            request_id: id(),
            member_id: result["id"].as_str().unwrap().into(),
            invoice_id: None,
            amount_minor: 100025,
            method: "Cash".into(),
        },
        invoice_ids: snapshot["invoices"]
            .as_array()
            .unwrap()
            .iter()
            .map(|i| i["id"].as_str().unwrap().into())
            .collect(),
    };
    let paid = f.store.receive_combined_payment(payment.clone()).unwrap();
    assert_eq!(f.store.receive_combined_payment(payment).unwrap(), paid);
    let snapshot = f.store.snapshot().unwrap();
    assert_eq!(snapshot["financialAccounts"][0]["outstandingMinor"], 150000);
    assert_eq!(snapshot["existingMembers"][0]["openingDueMinor"], 250025);
    assert_eq!(snapshot["payments"].as_array().unwrap().len(), 1);
    assert_eq!(f.scalar("SELECT count(*) FROM payment_receipts"), 1);
    assert_eq!(f.income(), 100025);
    assert_eq!(
        f.store
            .report_summary(ReportRange {
                from_on: Some("2024-01-01".into()),
                to_on: Some("2024-12-31".into())
            })
            .unwrap()["incomeMinor"],
        0
    );
    let period_invoice = InvoiceInput {
        request_id: id(),
        member_id: result["id"].as_str().unwrap().into(),
        membership_period_id: Some(result["membershipPeriodId"].as_str().unwrap().into()),
        description: "Accidental second invoice".into(),
        amount_minor: 500050,
    };
    assert!(f
        .store
        .create_invoice(period_invoice)
        .unwrap_err()
        .contains("already carried forward"));
    assert_eq!(f.store.snapshot().unwrap(), snapshot);
}

#[test]
fn invalid_dates_amounts_scope_and_stale_packages_leave_no_partial_record() {
    let mut f = Fixture::new();
    let input = f.input();
    let before = f.store.snapshot().unwrap();
    let mut cases = vec![];
    for value in [-1, 100_000_000_001, i64::MAX] {
        let mut i = input.clone();
        i.admission_fee_minor = value;
        cases.push(i);
    }
    let mut i = input.clone();
    i.membership_paid_minor = i.membership_fee_minor + 1;
    cases.push(i);
    let mut i = input.clone();
    i.admission_paid_minor = i.admission_fee_minor + 1;
    cases.push(i);
    let mut i = input.clone();
    i.joined_on = "2200-01-01".into();
    cases.push(i);
    let mut i = input.clone();
    i.joined_on = "2024-02-30".into();
    cases.push(i);
    let mut i = input.clone();
    i.starts_on = Some("2023-01-01".into());
    cases.push(i);
    let mut i = input.clone();
    i.ends_on = Some("2026-09-30".into());
    cases.push(i);
    let mut i = input.clone();
    i.plan_version = Some(2);
    cases.push(i);
    let mut i = input.clone();
    i.plan_id = Some(id());
    cases.push(i);
    let mut i = input.clone();
    i.ends_on = None;
    cases.push(i);
    let mut i = input.clone();
    i.plan_id = None;
    cases.push(i);
    let mut i = input.clone();
    i.gender = "caller role".into();
    cases.push(i);
    let mut i = input.clone();
    i.name.clear();
    cases.push(i);
    let mut i = input.clone();
    i.nfc_id = "HAS SPACE".into();
    cases.push(i);
    let mut i = input.clone();
    i.reference = "bad\nreference".into();
    cases.push(i);
    let mut i = input.clone();
    i.request_id = "invalid".into();
    cases.push(i);
    for invalid in cases {
        assert!(f.store.register_existing_member(invalid).is_err());
        assert_eq!(f.store.snapshot().unwrap(), before);
    }
    for field in ["actor", "role", "id", "openingDueMinor", "canWrite"] {
        let mut value = serde_json::to_value(&input).unwrap();
        value[field] = json!("caller supplied");
        assert!(serde_json::from_value::<ExistingMemberInput>(value).is_err());
    }
}

#[test]
fn administrator_identity_role_expiry_write_permission_and_nonce_are_enforced_before_replay() {
    let mut f = Fixture::new();
    let input = f.input();
    f.store.register_existing_member(input.clone()).unwrap();
    let before = f.store.snapshot().unwrap();
    let session = f.store.removal_session.clone();
    f.store.removal_session = None;
    assert!(f.store.register_existing_member(input.clone()).is_err());
    f.store.removal_session = session;
    f.store.removal_session.as_mut().unwrap().can_write = false;
    assert!(f.store.register_existing_member(input.clone()).is_err());
    f.authenticate();
    f.store.removal_session.as_mut().unwrap().expires_at =
        Utc::now() - chrono::Duration::seconds(1);
    assert!(f.store.register_existing_member(input.clone()).is_err());
    f.authenticate();
    f.store.removal_session.as_mut().unwrap().native_nonce = Some("wrong nonce".into());
    assert!(f.store.register_existing_member(input.clone()).is_err());
    f.authenticate();
    f.store.conn.execute("DELETE FROM user_roles", []).unwrap();
    assert!(f.store.register_existing_member(input.clone()).is_err());
    f.store
        .conn
        .execute("INSERT INTO user_roles VALUES(?1,'admin')", [&f.subject])
        .unwrap();
    f.store
        .conn
        .execute("UPDATE users SET active=0", [])
        .unwrap();
    assert!(f.store.register_existing_member(input.clone()).is_err());
    f.store
        .conn
        .execute("UPDATE users SET active=1", [])
        .unwrap();
    assert_eq!(f.store.snapshot().unwrap(), before);
}

#[test]
fn restart_retry_changed_requests_and_duplicate_paper_records_do_not_double_charge() {
    let mut f = Fixture::new();
    let input = f.input();
    let result = f.store.register_existing_member(input.clone()).unwrap();
    f.store = Store::open(&f.path).unwrap();
    assert!(f.store.register_existing_member(input.clone()).is_err());
    f.authenticate();
    let before = f.store.snapshot().unwrap();
    assert_eq!(
        f.store.register_existing_member(input.clone()).unwrap(),
        result
    );
    assert_eq!(f.store.snapshot().unwrap(), before);
    let mut changed = input.clone();
    changed.membership_paid_minor += 1;
    assert!(f
        .store
        .register_existing_member(changed)
        .unwrap_err()
        .contains("different request"));
    let mut duplicate = input.clone();
    duplicate.request_id = id();
    duplicate.nfc_id.clear();
    duplicate.name = " paper MEMBER ".into();
    assert!(f
        .store
        .register_existing_member(duplicate)
        .unwrap_err()
        .contains("already saved"));
    let mut duplicate_card = input;
    duplicate_card.request_id = id();
    duplicate_card.name = "Other person".into();
    assert!(f
        .store
        .register_existing_member(duplicate_card)
        .unwrap_err()
        .contains("already assigned"));
    assert_eq!(f.store.snapshot().unwrap(), before);
}

#[test]
fn late_invoice_audit_sync_and_receipt_failures_roll_back_original_dates_and_balances_together() {
    for trigger in [
        "CREATE TRIGGER injected_failure BEFORE INSERT ON invoices BEGIN SELECT RAISE(ABORT,'injected'); END;",
        "CREATE TRIGGER injected_failure BEFORE INSERT ON audit WHEN NEW.entity='existing_member' BEGIN SELECT RAISE(ABORT,'injected'); END;",
        "CREATE TRIGGER injected_failure BEFORE INSERT ON business_batches BEGIN SELECT RAISE(ABORT,'injected'); END;",
        "CREATE TRIGGER injected_failure BEFORE INSERT ON local_operations BEGIN SELECT RAISE(ABORT,'injected'); END;",
    ] {
        let mut f = Fixture::new(); let input = f.input(); let before = f.store.snapshot().unwrap();
        f.store.conn.execute_batch(trigger).unwrap();
        assert!(f.store.register_existing_member(input.clone()).is_err());
        assert_eq!(f.store.snapshot().unwrap(), before);
        for table in ["members", "nfc_cards", "member_profiles", "membership_periods", "invoices", "invoice_details", "local_operations", "business_dirty"] {
            assert_eq!(f.scalar(&format!("SELECT count(*) FROM {table}")), 0, "{table} must roll back");
        }
        f.store.conn.execute_batch("DROP TRIGGER injected_failure").unwrap();
        f.store.register_existing_member(input).unwrap();
    }
}

#[test]
fn completely_unpaid_paper_fees_create_two_opening_dues_without_past_cash() {
    let mut f = Fixture::new();
    let mut input = f.input();
    input.membership_paid_minor = 0;
    input.admission_paid_minor = 0;
    let result = f.store.register_existing_member(input.clone()).unwrap();
    let snapshot = f.store.snapshot().unwrap();
    assert_eq!(result["openingDueMinor"], 650050);
    assert_eq!(snapshot["invoices"].as_array().unwrap().len(), 2);
    assert_eq!(snapshot["financialAccounts"][0]["outstandingMinor"], 650050);
    assert_eq!(snapshot["existingMembers"][0]["membershipPaidMinor"], 0);
    assert_eq!(snapshot["existingMembers"][0]["admissionPaidMinor"], 0);
    assert_eq!(f.income(), 0);
    assert_eq!(f.scalar("SELECT count(*) FROM payments"), 0);
    assert_eq!(f.scalar("SELECT count(*) FROM payment_receipts"), 0);
    let period = result["membershipPeriodId"].as_str().unwrap();
    assert!(f
        .store
        .create_invoice(InvoiceInput {
            request_id: id(),
            member_id: result["id"].as_str().unwrap().into(),
            membership_period_id: Some(period.into()),
            description: "Second full fee".into(),
            amount_minor: input.membership_fee_minor,
        })
        .unwrap_err()
        .contains("already carried forward"));
    assert_eq!(f.store.snapshot().unwrap(), snapshot);
}

#[test]
fn details_only_can_carry_admission_dues_without_current_admission_settings_or_membership() {
    let mut f = Fixture::new();
    let mut input = f.input();
    input.plan_id = None;
    input.plan_version = None;
    input.starts_on = None;
    input.ends_on = None;
    input.membership_fee_minor = 0;
    input.membership_paid_minor = 0;
    input.admission_paid_minor = 0;
    let result = f.store.register_existing_member(input).unwrap();
    assert_eq!(result["openingDueMinor"], 150000);
    assert_eq!(result["membershipPeriodId"], Value::Null);
    assert_eq!(f.scalar("SELECT COUNT(*) FROM membership_periods"), 0);
    assert_eq!(f.scalar("SELECT COUNT(*) FROM invoices"), 1);
    assert_eq!(f.income(), 0);
}

#[test]
fn opening_dues_and_paid_history_survive_real_backup_and_restore_without_creating_cash() {
    let mut f = Fixture::new();
    let input = f.input();
    f.store.register_existing_member(input).unwrap();
    let before = f.store.snapshot().unwrap();
    let backup = f.store.export_backup().unwrap();
    let path = std::path::PathBuf::from(backup["path"].as_str().unwrap());
    let envelope: BackupEnvelope = serde_json::from_slice(&std::fs::read(&path).unwrap()).unwrap();
    let preview = f.store.preview_restore(envelope).unwrap();
    let result = f
        .store
        .restore_backup(preview["token"].as_str().unwrap().to_owned())
        .unwrap();
    let after = f.store.snapshot().unwrap();
    for field in [
        "members",
        "periods",
        "existingMembers",
        "financialAccounts",
        "invoices",
        "payments",
    ] {
        assert_eq!(after[field], before[field], "{field} retains paper entry");
    }
    assert_eq!(f.income(), 0);
    assert!(after["restoreRequiresReconciliation"].as_bool().unwrap());
    let _ = std::fs::remove_file(path);
    let _ = std::fs::remove_file(result["recoveryPath"].as_str().unwrap());
}

#[test]
fn native_paper_entries_generate_complete_atomic_schema_12_server_contract_fixture() {
    let mut f = Fixture::new();
    let input = f.input();
    let result = f.store.register_existing_member(input).unwrap();
    let paper_batch: String = f
        .store
        .conn
        .query_row(
            "SELECT request_json FROM business_batches ORDER BY ordinal DESC LIMIT 1",
            [],
            |r| r.get(0),
        )
        .unwrap();
    let paper: Value = serde_json::from_str(&paper_batch).unwrap();
    for table in [
        "members",
        "nfc_cards",
        "member_profiles",
        "membership_periods",
        "invoices",
        "invoice_details",
        "audit",
    ] {
        assert!(
            paper["changes"]
                .as_array()
                .unwrap()
                .iter()
                .any(|change| change["table"] == table),
            "{table} belongs to the same frozen entry"
        );
    }
    let snapshot = f.store.snapshot().unwrap();
    f.store
        .receive_combined_payment(CombinedPaymentInput {
            payment: ReceivePaymentInput {
                request_id: id(),
                member_id: result["id"].as_str().unwrap().into(),
                amount_minor: 100025,
                method: "Cash".into(),
                invoice_id: None,
            },
            invoice_ids: snapshot["invoices"]
                .as_array()
                .unwrap()
                .iter()
                .map(|i| i["id"].as_str().unwrap().into())
                .collect(),
        })
        .unwrap();
    let mut paid = f.input();
    paid.name = "Fully paid person".into();
    paid.phone = "0777654321".into();
    paid.nfc_id = "PAID-CARD".into();
    paid.membership_paid_minor = paid.membership_fee_minor;
    f.store.register_existing_member(paid).unwrap();
    let requests = rows(
        &f.store.conn,
        "SELECT request_json FROM business_batches ORDER BY ordinal",
    )
    .unwrap();
    if let Ok(path) = std::env::var("ARMSTRONG_EXISTING_MEMBER_FIXTURE_PATH") {
        std::fs::write(path, serde_json::to_vec_pretty(&json!({"requests":requests,"expected":{"memberId":result["id"],"incomeMinor":100025,"outstandingMinor":100000,"paperEntries":2}})).unwrap()).unwrap();
    }
}
