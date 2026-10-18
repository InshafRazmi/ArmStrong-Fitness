use super::*;

fn edit_card(store: &mut Store, member_id: &str, card: &str) {
    let snapshot = store.snapshot().unwrap();
    let saved = snapshot["members"]
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["id"] == member_id)
        .unwrap();
    store
        .save_member_with_trainer(StaffMemberInput {
            member: MemberInput {
                id: Some(member_id.into()),
                version: saved["version"].as_i64(),
                name: saved["name"].as_str().unwrap().into(),
                phone: saved["phone"].as_str().unwrap().into(),
                email: "".into(),
                nfc_id: card.into(),
            },
            gender: None,
            gender_version: None,
            trainer_id: None,
            trainer_version: None,
            assignment_version: None,
        })
        .unwrap();
}

fn tap(store: &mut Store, card: &str) -> Value {
    store
        .record_nfc_attendance(AttendanceInput {
            request_id: id(),
            member_or_card: card.into(),
            source: "NFC".into(),
        })
        .unwrap()
}

#[test]
fn clearing_saved_member_card_allows_reassignment_after_restart() {
    let mut f = Fixture::new();
    f.store.save_member(member("REUSE-CARD")).unwrap();
    let original = first_id(&f.store, "members");
    tap(&mut f.store, "REUSE-CARD");
    let attendance = f.store.snapshot().unwrap()["attendance"].clone();
    edit_card(&mut f.store, &original, "   ");
    drop(std::mem::replace(
        &mut f.store.conn,
        Connection::open_in_memory().unwrap(),
    ));
    f.store = Store::open(&f.path).unwrap();
    let mut replacement = member("");
    replacement.name = "New card owner".into();
    f.store.save_member(replacement).unwrap();
    let next = f.store.snapshot().unwrap()["members"]
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["name"] == "New card owner")
        .unwrap()["id"]
        .as_str()
        .unwrap()
        .to_owned();
    edit_card(&mut f.store, &next, " reuse-card ");
    assert_eq!(tap(&mut f.store, "REUSE-CARD")["name"], "New card owner");
    assert_eq!(f.store.snapshot().unwrap()["attendance"][1], attendance[0]);
    assert!(f
        .store
        .save_member(member("reuse-card"))
        .unwrap_err()
        .contains("already assigned"));
    integrity(&f.store.conn).unwrap();
}

#[test]
fn deleted_member_card_reuse_preserves_history_retry_and_backup() {
    let mut f = Fixture::new();
    removal_admin(&mut f.store);
    f.store.save_member(member("REUSE-CARD")).unwrap();
    let original = first_id(&f.store, "members");
    let invoice = finance_invoice(&mut f.store, &original, 1000);
    finance_receive(&mut f.store, &original, 1000, Some(&invoice));
    let old_tap = tap(&mut f.store, "REUSE-CARD");
    let history = f.store.snapshot().unwrap();
    let deletion = removal_member_input(&f.store);
    let receipt = f.store.delete_member(deletion.clone()).unwrap();
    let mut replacement = member("reuse-card");
    replacement.name = "Replacement member".into();
    f.store.save_member(replacement).unwrap();
    let next = first_id(&f.store, "members");
    assert_ne!(next, original);
    assert_eq!(f.store.delete_member(deletion.clone()).unwrap(), receipt);
    let next_tap = tap(&mut f.store, "REUSE-CARD");
    assert_eq!(next_tap["name"], "Replacement member");
    assert_ne!(next_tap["id"], old_tap["id"]);
    let saved = f.store.snapshot().unwrap();
    for key in ["payments", "invoices", "allocations", "periods"] {
        assert_eq!(saved[key], history[key], "Old {key} changed");
    }
    assert_eq!(saved["attendance"][1], history["attendance"][0]);
    assert_eq!(saved["attendance"][0]["memberId"], next);
    assert_eq!(
        f.store
            .conn
            .query_row("SELECT nfc_id FROM members WHERE id=?1", [&original], |r| r
                .get::<_, String>(0))
            .unwrap(),
        "REUSE-CARD"
    );
    assert!(f
        .store
        .conn
        .execute(
            "UPDATE members SET name='Changed',version=version+1 WHERE id=?1",
            [&original]
        )
        .is_err());
    assert!(f.store.conn.execute("INSERT INTO members(id,name,phone,email,nfc_id,joined_on,version) VALUES(?1,'Duplicate','0771234567','','reuse-card','2026-10-18',1)", [id()]).is_err());
    assert!(f.store.save_member(member("REUSE-CARD")).is_err());
    let backup = f.store.backup_envelope().unwrap();
    let preview = f.store.preview_restore(backup).unwrap();
    f.store
        .restore_backup(preview["token"].as_str().unwrap().into())
        .unwrap();
    assert_eq!(
        f.store.snapshot().unwrap()["attendance"],
        saved["attendance"]
    );
    let reopened = Store::open(&f.path).unwrap();
    assert_eq!(reopened.snapshot().unwrap()["members"], saved["members"]);
    integrity(&reopened.conn).unwrap();
    if let Ok(path) = std::env::var("ARMSTRONG_MEMBER_CARD_REUSE_FIXTURE_PATH") {
        let requests = operations::rows(
            &f.store.conn,
            "SELECT json(request_json) FROM business_batches ORDER BY ordinal",
        )
        .unwrap();
        std::fs::write(path, serde_json::to_vec(&requests).unwrap()).unwrap();
    }
}

#[test]
fn archived_member_card_stays_reserved_until_permanent_deletion() {
    let mut f = Fixture::new();
    removal_admin(&mut f.store);
    f.store.save_member(member("RESERVED-CARD")).unwrap();
    f.store
        .archive_member(removal_member_input(&f.store))
        .unwrap();
    assert!(f
        .store
        .save_member(member("reserved-card"))
        .unwrap_err()
        .contains("already assigned"));
    f.store
        .delete_member(removal_member_input(&f.store))
        .unwrap();
    f.store.save_member(member("reserved-card")).unwrap();
    integrity(&f.store.conn).unwrap();
}

fn stored_rows(conn: &Connection) -> std::collections::BTreeMap<String, Vec<Value>> {
    let names = conn.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").unwrap()
        .query_map([], |r| r.get::<_, String>(0)).unwrap().collect::<std::result::Result<Vec<_>, _>>().unwrap();
    names
        .into_iter()
        .map(|name| {
            let columns = conn
                .prepare(&format!("PRAGMA table_info({name})"))
                .unwrap()
                .query_map([], |r| r.get::<_, String>(1))
                .unwrap()
                .collect::<std::result::Result<Vec<_>, _>>()
                .unwrap();
            let rows = operations::rows(
                conn,
                &format!(
                    "SELECT json_array({}) FROM {name} ORDER BY rowid",
                    columns.join(",")
                ),
            )
            .unwrap();
            (name, rows)
        })
        .collect()
}

#[test]
fn schema_twelve_upgrade_releases_old_deletions_without_changing_rows_or_frozen_requests() {
    use sha2::{Digest, Sha256};
    let path = std::env::temp_dir().join(format!("armstrong-member-card-upgrade-{}.sqlite3", id()));
    let conn = Connection::open(&path).unwrap();
    for migration in [
        include_str!("../migrations/001_foundation.sql"),
        include_str!("../migrations/002_local_operations.sql"),
        include_str!("../migrations/003_finance.sql"),
        include_str!("../migrations/004_removal.sql"),
        include_str!("../migrations/005_member_sync.sql"),
        include_str!("../migrations/006_member_conflicts.sql"),
        include_str!("../migrations/007_business_sync.sql"),
        include_str!("../migrations/008_staff_training.sql"),
        include_str!("../migrations/009_attendance_profiles.sql"),
        include_str!("../migrations/010_staff_removal.sql"),
        include_str!("../migrations/011_admission.sql"),
        include_str!("../migrations/012_staff_nic_reuse.sql"),
    ] {
        conn.execute_batch(migration).unwrap();
    }
    conn.execute("INSERT INTO metadata VALUES('device_id',?1)", [id()])
        .unwrap();
    conn.execute_batch("PRAGMA foreign_keys=ON; CREATE TEMP TABLE native_actor(user_id TEXT NOT NULL,label TEXT NOT NULL)").unwrap();
    let mut f = Fixture {
        path: path.clone(),
        store: Store {
            conn,
            path,
            restore_candidate: None,
            removal_session: None,
        },
    };
    removal_admin(&mut f.store);
    f.store.save_member(member("OLD-DELETED-CARD")).unwrap();
    tap(&mut f.store, "OLD-DELETED-CARD");
    f.store
        .delete_member(removal_member_input(&f.store))
        .unwrap();
    assert!(f.store.save_member(member("OLD-DELETED-CARD")).is_err());
    // Recreate an envelope produced by the old schema-12 release.
    let data = std::fs::read(&f.path).unwrap();
    let backup = BackupEnvelope {
        format: "armstrong-sqlite-backup".into(),
        format_version: 1,
        schema_version: 12,
        created_at: Utc::now().to_rfc3339(),
        sha256: format!("{:x}", Sha256::digest(&data)),
        data,
    };
    let rows = stored_rows(&f.store.conn);
    drop(std::mem::replace(
        &mut f.store.conn,
        Connection::open_in_memory().unwrap(),
    ));
    f.store = Store::open(&f.path).unwrap();
    assert_eq!(stored_rows(&f.store.conn), rows);
    let reopened = Store::open(&f.path).unwrap();
    assert_eq!(stored_rows(&reopened.conn), rows);
    assert_eq!(
        reopened
            .conn
            .pragma_query_value(None, "foreign_keys", |r| r.get::<_, i64>(0))
            .unwrap(),
        1
    );
    drop(reopened);
    let preview = f.store.preview_restore(backup).unwrap();
    f.store
        .restore_backup(preview["token"].as_str().unwrap().into())
        .unwrap();
    let restored = stored_rows(&f.store.conn);
    // Restore appends its own audit/sync operation and reconciliation marker.
    // Every original record and frozen request must still be present verbatim.
    for (table, saved) in rows {
        for row in saved {
            assert!(
                restored[&table].contains(&row),
                "Restore changed an old {table} row"
            );
        }
    }
    f.store.save_member(member(" old-deleted-card ")).unwrap();
    assert!(f
        .store
        .save_member(member("OLD-DELETED-CARD"))
        .unwrap_err()
        .contains("already assigned"));
    integrity(&f.store.conn).unwrap();
}
