use super::*;
use base64::Engine;

fn checkout(store: &Store, amount: Option<i64>, invoices: Vec<String>) -> RenewalCheckoutInput {
    RenewalCheckoutInput {
        renewal: finance_renewal(store),
        payment: amount.map(|amount_minor| RenewalPayment {
            amount_minor,
            method: "Cash".into(),
            invoice_ids: invoices,
        }),
    }
}
#[test]
fn renewal_checkout_partial_payment_and_exact_retry_survive_restart() {
    let mut f = Fixture::new();
    f.store.save_member(member("RENEW-A")).unwrap();
    f.store.save_plan(plan()).unwrap();
    let input = checkout(&f.store, Some(200025), vec![]);
    let batches: i64 = f
        .store
        .conn
        .query_row("SELECT count(*) FROM business_batches", [], |r| r.get(0))
        .unwrap();
    let result = f.store.renew_membership_checkout(input.clone()).unwrap();
    assert_eq!(
        f.store
            .conn
            .query_row("SELECT count(*) FROM business_batches", [], |r| r
                .get::<_, i64>(0))
            .unwrap(),
        batches + 1,
        "renewal and collection share one frozen sync batch"
    );
    let saved = f.store.snapshot().unwrap();
    assert_eq!(saved["invoices"][0]["amountMinor"], 600000);
    assert_eq!(saved["invoices"][0]["paidMinor"], 200025);
    assert_eq!(saved["invoices"][0]["outstandingMinor"], 399975);
    assert_eq!(saved["invoices"][0]["status"], "Partial");
    let payment = result["paymentId"].as_str().unwrap();
    let receipt = f.store.payment_receipt(payment.into()).unwrap();
    assert_eq!(receipt["snapshot"]["payment"]["amountMinor"], 200025);
    assert_eq!(
        receipt["snapshot"]["allocations"][0]["outstandingMinor"],
        399975
    );
    let mut reopened = Store::open(&f.path).unwrap();
    assert_eq!(
        reopened.renew_membership_checkout(input.clone()).unwrap(),
        result
    );
    assert_eq!(reopened.snapshot().unwrap(), saved);
    let mut changed = input;
    changed.payment.as_mut().unwrap().amount_minor += 1;
    assert!(reopened.renew_membership_checkout(changed).is_err());
    assert_eq!(reopened.snapshot().unwrap(), saved);
}
#[test]
fn renewal_checkout_pays_renewal_first_and_only_reviewed_previous_dues_then_credit() {
    let mut f = Fixture::new();
    f.store.save_member(member("RENEW-B")).unwrap();
    f.store.save_plan(plan()).unwrap();
    let m = first_id(&f.store, "members");
    let selected = finance_invoice(&mut f.store, &m, 100025);
    let unselected = finance_invoice(&mut f.store, &m, 50000);
    let input = checkout(&f.store, Some(750050), vec![selected.clone()]);
    let saved = f.store.renew_membership_checkout(input).unwrap();
    let snapshot = f.store.snapshot().unwrap();
    for i in snapshot["invoices"].as_array().unwrap() {
        assert_eq!(
            i["outstandingMinor"],
            if i["id"] == unselected { 50000 } else { 0 }
        );
    }
    assert_eq!(snapshot["financialAccounts"][0]["creditMinor"], 50025);
    let receipt = f
        .store
        .payment_receipt(saved["paymentId"].as_str().unwrap().into())
        .unwrap();
    assert_eq!(
        receipt["snapshot"]["allocations"].as_array().unwrap().len(),
        2
    );
    assert_eq!(receipt["snapshot"]["allocations"][0]["amountMinor"], 600000);
    assert_eq!(receipt["snapshot"]["allocations"][1]["amountMinor"], 100025);
}
#[test]
fn renewal_checkout_unpaid_creates_no_cash_and_keeps_old_dues() {
    let mut f = Fixture::new();
    f.store.save_member(member("RENEW-C")).unwrap();
    f.store.save_plan(plan()).unwrap();
    let m = first_id(&f.store, "members");
    finance_invoice(&mut f.store, &m, 12345);
    let result = f
        .store
        .renew_membership_checkout(checkout(&f.store, None, vec![]))
        .unwrap();
    let saved = f.store.snapshot().unwrap();
    assert!(result["paymentId"].is_null());
    assert!(saved["payments"].as_array().unwrap().is_empty());
    assert_eq!(saved["financialAccounts"][0]["outstandingMinor"], 612345);
    assert_eq!(
        f.store.report_summary(ReportRange::default()).unwrap()["incomeMinor"],
        0
    );
}
#[test]
fn renewal_checkout_rolls_back_all_records_receipts_queue_and_nonce_on_late_failure() {
    let mut f = Fixture::new();
    f.store.save_member(member("RENEW-D")).unwrap();
    f.store.save_plan(plan()).unwrap();
    let input = checkout(&f.store, Some(600000), vec![]);
    let before = f.store.snapshot().unwrap();
    let batches: i64 = f
        .store
        .conn
        .query_row("SELECT count(*) FROM business_batches", [], |r| r.get(0))
        .unwrap();
    f.store.conn.execute_batch("CREATE TRIGGER fail_checkout_receipt BEFORE INSERT ON payment_receipts BEGIN SELECT RAISE(ABORT,'injected late failure'); END;").unwrap();
    assert!(f.store.renew_membership_checkout(input.clone()).is_err());
    assert_eq!(f.store.snapshot().unwrap(), before);
    assert_eq!(
        f.store
            .conn
            .query_row("SELECT count(*) FROM business_batches", [], |r| r
                .get::<_, i64>(0))
            .unwrap(),
        batches
    );
    assert_eq!(
        f.store
            .conn
            .query_row(
                "SELECT count(*) FROM local_operations WHERE request_id=?1",
                [&input.renewal.request_id],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
        0
    );
    f.store
        .conn
        .execute_batch("DROP TRIGGER fail_checkout_receipt")
        .unwrap();
    f.store.renew_membership_checkout(input).unwrap();
}
#[test]
fn renewal_checkout_refuses_foreign_duplicate_stale_or_archived_inputs_without_changes() {
    let mut f = Fixture::new();
    f.store.save_member(member("RENEW-E")).unwrap();
    f.store.save_plan(plan()).unwrap();
    let input = checkout(&f.store, Some(600000), vec![]);
    f.store.save_member(member("RENEW-F")).unwrap();
    let other = f.store.snapshot().unwrap()["members"]
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["id"] != input.renewal.member_id)
        .unwrap()["id"]
        .as_str()
        .unwrap()
        .to_string();
    let foreign = finance_invoice(&mut f.store, &other, 10000);
    let before = f.store.snapshot().unwrap();
    let mut bad = input.clone();
    bad.payment.as_mut().unwrap().invoice_ids = vec![foreign.clone()];
    assert!(f.store.renew_membership_checkout(bad).is_err());
    let mut bad = input.clone();
    bad.payment.as_mut().unwrap().invoice_ids = vec![foreign.clone(), foreign];
    assert!(f.store.renew_membership_checkout(bad).is_err());
    let mut bad = input.clone();
    bad.renewal.plan_version += 1;
    assert!(f.store.renew_membership_checkout(bad).is_err());
    let mut bad = input.clone();
    bad.renewal.expected_last_period_id = Some(id());
    assert!(f.store.renew_membership_checkout(bad).is_err());
    let mut bad = input.clone();
    bad.payment.as_mut().unwrap().amount_minor = 0;
    assert!(f.store.renew_membership_checkout(bad).is_err());
    let mut bad = input.clone();
    bad.payment.as_mut().unwrap().method = "Other".into();
    assert!(f.store.renew_membership_checkout(bad).is_err());
    assert_eq!(f.store.snapshot().unwrap(), before);
    removal_admin(&mut f.store);
    f.store
        .archive_member(MemberRemovalInput {
            request_id: id(),
            member_id: input.renewal.member_id.clone(),
            version: 1,
        })
        .unwrap();
    let archived = f.store.snapshot().unwrap();
    assert!(f.store.renew_membership_checkout(input).is_err());
    assert_eq!(f.store.snapshot().unwrap(), archived);
}
#[test]
fn pdf_report_documents_keep_filters_totals_and_history_without_mutation() {
    let mut f = Fixture::new();
    f.store.save_member(member("PDF-A")).unwrap();
    let m = first_id(&f.store, "members");
    finance_receive(&mut f.store, &m, 12345, None);
    let before = f.store.snapshot().unwrap();
    let range = ReportRange {
        from_on: Some(business_date(Utc::now())),
        to_on: Some(business_date(Utc::now())),
    };
    for kind in [
        "Attendance report",
        "Membership report",
        "Income report",
        "Inventory report",
        "Expense report",
        "Audit report",
    ] {
        let document = f.store.report_document(kind.into(), range.clone()).unwrap();
        assert_eq!(document["kind"], kind);
        assert_eq!(
            document["summary"],
            f.store.report_summary(range.clone()).unwrap()
        );
        assert_eq!(document["summary"]["incomeMinor"], 12345);
        assert_eq!(document["snapshot"]["payments"][0]["amountMinor"], 12345);
    }
    assert!(f
        .store
        .report_document("Unknown".into(), ReportRange::default())
        .is_err());
    assert_eq!(f.store.snapshot().unwrap(), before);
}
#[test]
fn pdf_save_validates_payload_and_destination_preserves_database_and_atomically_replaces_reports() {
    let f = Fixture::new();
    let pdf = b"%PDF-1.3\nTest document\n%%EOF\n";
    let encoded = base64::engine::general_purpose::STANDARD.encode(pdf);
    assert_eq!(decode_report_pdf(&encoded).unwrap(), pdf);
    assert!(decode_report_pdf("").is_err());
    assert!(decode_report_pdf("invalid").is_err());
    assert!(
        decode_report_pdf(&base64::engine::general_purpose::STANDARD.encode(b"%PDF-no end"))
            .is_err()
    );
    assert!(report_filename("../report.pdf").is_err());
    assert!(report_filename("report.csv").is_err());
    assert_eq!(
        report_filename("ArmStrong-Income-All-dates.pdf").unwrap(),
        "ArmStrong-Income-All-dates.pdf"
    );
    let path = f.path.with_extension("report.pdf");
    let before = f.store.snapshot().unwrap();
    assert!(f.store.save_report_pdf_at(&f.path, pdf).is_err());
    assert!(f
        .store
        .save_report_pdf_at(Path::new("relative.pdf"), pdf)
        .is_err());
    f.store.save_report_pdf_at(&path, pdf).unwrap();
    assert_eq!(std::fs::read(&path).unwrap(), pdf);
    let replacement = b"%PDF-1.3\nReplacement\n%%EOF\n";
    f.store.save_report_pdf_at(&path, replacement).unwrap();
    assert_eq!(std::fs::read(&path).unwrap(), replacement);
    assert!(f.store.save_report_pdf_at(&path, b"Not a PDF").is_err());
    assert_eq!(std::fs::read(&path).unwrap(), replacement);
    assert_eq!(f.store.snapshot().unwrap(), before);
    std::fs::remove_file(path).unwrap();
}
