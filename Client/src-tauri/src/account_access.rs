use super::*;

pub const ADMINISTRATOR_EMAIL: &str = "armstrong@gmail.com";
const ADMINISTRATOR_REQUIRED: &str = "This action requires the Administrator account";

// Closed list: new IPC commands require Administrator access until reviewed.
const STANDARD_COMMANDS: &[&str] = &[
    "foundation_snapshot",
    "synchronize_members",
    "member_table_preferences",
    "save_member_table_preferences",
    "register_member",
    "register_member_with_trainer",
    "save_member",
    "save_member_with_trainer",
    "record_attendance",
    "record_staff_attendance",
    "record_nfc_attendance",
    "receive_payment",
    "receive_combined_payment",
    "allocate_payment",
    "renew_membership",
    "renew_membership_checkout",
    "payment_receipt",
];

impl Store {
    pub(super) fn native_role(&self) -> Result<&'static str> {
        let session = self
            .removal_session
            .as_ref()
            .ok_or("Verified account sign-in is required")?;
        super::removal::current_session(&self.conn, session)?;
        let account: Option<(String, String)> = self.conn.query_row(
            "SELECT u.email,r.name FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE u.id=?1 AND u.active=1 AND r.name IN ('Administrator','Reception') ORDER BY r.name LIMIT 1",
            [&session.user_id], |r| Ok((r.get(0)?, r.get(1)?)),
        ).optional().map_err(db_error)?;
        let (email, role) = account.ok_or("An active approved application account is required")?;
        Ok(
            if role == "Administrator" && email.eq_ignore_ascii_case(ADMINISTRATOR_EMAIL) {
                "Administrator"
            } else {
                "Reception"
            },
        )
    }

    pub(super) fn check_standard_renewal_dates(&self, input: &RenewalInput) -> Result<()> {
        if self.removal_session.is_some() && self.native_role()? == "Reception" {
            let months: i64 = self
                .conn
                .query_row(
                    "SELECT duration_months FROM plans WHERE id=?1 AND active=1",
                    [&input.plan_id],
                    |r| r.get(0),
                )
                .map_err(db_error)?;
            if super::registration::package_end(&input.starts_on, months)? != input.ends_on {
                return Err("Standard users renew for the selected plan duration; ask the Administrator to change membership dates".into());
            }
        }
        Ok(())
    }

    // Native sync retains complete history. IPC exposes only the role projection.
    pub fn account_snapshot(&self) -> Result<Value> {
        let authenticated: bool = self.conn.query_row("SELECT EXISTS(SELECT 1 FROM metadata WHERE key IN ('native_auth_required','member_sync_scope'))", [], |r| r.get(0)).map_err(db_error)?;
        let role = if authenticated {
            Some(self.native_role()?)
        } else {
            None
        };
        let mut snapshot = self.snapshot()?;
        if role == Some("Reception") {
            // Future snapshot fields are private until explicitly reviewed.
            const FIELDS: &[&str] = &[
                "members",
                "plans",
                "periods",
                "pending",
                "auditCount",
                "today",
                "profile",
                "attendance",
                "staffAttendance",
                "invoices",
                "payments",
                "allocations",
                "financialAccounts",
                "existingMembers",
                "trainers",
                "memberTrainers",
                "trainingCharges",
                "users",
                "audit",
                "businessSync",
                "memberSync",
                "restoreRequiresReconciliation",
                "removalAuthorization",
            ];
            if let Some(fields) = snapshot.as_object_mut() {
                fields.retain(|key, _| FIELDS.contains(&key.as_str()));
            }
            if let Some(profile) = snapshot["profile"].as_object_mut() {
                profile.retain(|key, _| {
                    [
                        "version",
                        "name",
                        "location",
                        "phone",
                        "email",
                        "admissionMinor",
                        "admissionVersion",
                    ]
                    .contains(&key.as_str())
                });
            }
            snapshot["removalAuthorization"] = json!({"allowed":false,"userId":null,"user":null,"reason":"This action requires the Administrator account"});
            if let Some(members) = snapshot["members"].as_array_mut() {
                for member in members {
                    member["canDelete"] = json!(false);
                }
            }
            for key in [
                "expenses",
                "products",
                "sales",
                "staffPayouts",
                "staffTrainingAllocations",
            ] {
                snapshot[key] = json!([]);
            }
            if let Some(trainers) = snapshot["trainers"].as_array_mut() {
                for trainer in trainers {
                    if let Some(fields) = trainer.as_object_mut() {
                        fields.retain(|key, _| {
                            [
                                "id",
                                "version",
                                "name",
                                "phone",
                                "trainingFeeMinor",
                                "active",
                                "assignedMembers",
                                "nfcId",
                                "deletedAt",
                            ]
                            .contains(&key.as_str())
                        });
                    }
                    trainer["salaryMinor"] = Value::Null;
                    trainer["unpaidTrainingMinor"] = Value::Null;
                    trainer["nic"] = Value::Null;
                }
            }
            if let Some(audit) = snapshot["audit"].as_array_mut() {
                audit.retain(|row| {
                    ["member", "member_profile", "existing_member"]
                        .contains(&row["entity"].as_str().unwrap_or(""))
                });
            }
            let user = self
                .removal_session
                .as_ref()
                .map(|session| session.user_id.as_str());
            if let Some(users) = snapshot["users"].as_array_mut() {
                users.retain(|row| row["id"].as_str() == user);
            }
            // Retained-operation payloads may include old private financial rows.
            for key in ["memberSync", "businessSync"] {
                if let Some(sync) = snapshot[key].as_object_mut() {
                    sync.insert("conflicts".into(), json!([]));
                }
            }
        }
        Ok(snapshot)
    }
}

impl DesktopAuth {
    pub fn authorize_command(&self, store: &mut Store, write: bool, command: &str) -> Result<()> {
        self.authorize(store, write)?;
        if self.account_requires_login(store)? && store.native_role()? != "Administrator" {
            if !STANDARD_COMMANDS.contains(&command) {
                return Err(ADMINISTRATOR_REQUIRED.into());
            }
            if write
                && ![
                    "member_table_preferences",
                    "save_member_table_preferences",
                    "foundation_snapshot",
                    "synchronize_members",
                ]
                .contains(&command)
            {
                let ready: bool=store.conn.query_row("SELECT EXISTS(SELECT 1 FROM metadata WHERE key='business_initial_download_complete') OR EXISTS(SELECT 1 FROM business_cursor WHERE sequence>0)", [], |r|r.get(0)).map_err(db_error)?;
                if !ready {
                    return Err("Finish the initial gym synchronization before saving changes with a Standard account".into());
                }
            }
        }
        Ok(())
    }
}

#[cfg(feature = "ui-smoke")]
impl Store {
    // Only the isolated smoke executable exposes this fixture. Packaged-auth
    // builds cannot enable ui-smoke, so no production login bypass is compiled.
    pub fn ui_smoke_standard_account(&mut self, enabled: bool) -> Result<()> {
        if !enabled {
            self.conn
                .execute("DELETE FROM metadata WHERE key='native_auth_required'", [])
                .map_err(db_error)?;
            self.lock_native_session();
            return Ok(());
        }
        let user = id();
        self.conn.execute("INSERT INTO users VALUES(?1,?1,'standard-acceptance@example.test','Standard acceptance',1,1)", [&user]).map_err(db_error)?;
        self.conn
            .execute(
                "INSERT INTO roles(id,name) VALUES(?1,'Reception') ON CONFLICT(name) DO NOTHING",
                [id()],
            )
            .map_err(db_error)?;
        self.conn
            .execute(
                "INSERT INTO user_roles SELECT ?1,id FROM roles WHERE name='Reception'",
                [&user],
            )
            .map_err(db_error)?;
        self.conn.execute("INSERT INTO metadata VALUES('native_auth_required','1') ON CONFLICT(key) DO NOTHING", []).map_err(db_error)?;
        self.conn.execute("INSERT INTO metadata VALUES('business_initial_download_complete','1') ON CONFLICT(key) DO NOTHING", []).map_err(db_error)?;
        let nonce = id();
        self.conn.execute("INSERT INTO metadata VALUES('native_session_nonce',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [&nonce]).map_err(db_error)?;
        self.removal_session = Some(super::removal::Session {
            user_id: user,
            expires_at: Utc::now() + chrono::Duration::hours(1),
            can_write: true,
            native_nonce: Some(nonce),
        });
        Ok(())
    }
}
