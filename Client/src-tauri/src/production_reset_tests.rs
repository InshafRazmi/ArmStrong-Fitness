// Real SQLite, native login orchestration and OS vault mocks. Live SQL/Auth
// authorization is independently checked by the backend integration test.
use super::*;
use crate::member_http::{ExchangeError, HttpsExchange, Request, Response};
use crate::native_credentials::CredentialVault;
use sha2::Digest;
use std::collections::BTreeMap;

struct ResetExchange {
    step: usize,
    subject: String,
    gym: String,
    old_device: String,
    reset: String,
    role: &'static str,
    duration: i64,
    directive_status: u16,
    requests: Vec<Value>,
}
impl HttpsExchange for ResetExchange {
    fn send(&mut self, request: Request) -> std::result::Result<Response, ExchangeError> {
        let payload: Value = request
            .body
            .as_ref()
            .map(|b| serde_json::from_slice(b).unwrap())
            .unwrap_or(Value::Null);
        self.requests.push(payload.clone());
        self.step += 1;
        let body = match self.step {
            1 => {
                json!({"access_token":"private-reset-token","token_type":"bearer","expires_in":self.duration,"user":{"id":self.subject,"email":"armstrong@gmail.com"}})
            }
            2 => json!({"id":self.subject,"email":"armstrong@gmail.com"}),
            3 => {
                let details =
                    json!({"resetId":self.reset,"gymId":self.gym,"deviceId":self.old_device});
                if self.directive_status == 200 {
                    json!({"productionProfileResetRequired":details})
                } else {
                    json!({"error":"production_profile_reset_required","details":details})
                }
            }
            4 => {
                assert_ne!(payload["deviceId"], self.old_device);
                assert_ne!(payload["deviceSecret"], "a".repeat(64));
                json!({"protocolVersion":1,"gym":{"id":self.gym,"name":"Reset gym"},"staff":{"id":self.subject,"name":"Admin","role":self.role},"device":{"id":payload["deviceId"],"canWrite":true}})
            }
            _ => panic!("Unexpected reset request"),
        };
        Ok(Response {
            status: if self.step == 3 {
                self.directive_status
            } else {
                200
            },
            content_type: Some("application/json".into()),
            retry_after: None,
            body: serde_json::to_vec(&body).unwrap(),
        })
    }
}
#[derive(Default)]
struct DeviceVault {
    values: BTreeMap<String, String>,
    fail: bool,
    delay: bool,
}
impl CredentialVault for DeviceVault {
    fn read(&mut self, device: &str) -> Result<Option<String>> {
        Ok(self.values.get(device).cloned())
    }
    fn create(&mut self, device: &str, secret: &str) -> Result<()> {
        if self.fail {
            return Err("Synthetic locked vault".into());
        }
        if self.delay {
            std::thread::sleep(std::time::Duration::from_secs(11));
        }
        assert!(!self.values.contains_key(device));
        self.values.insert(device.into(), secret.into());
        Ok(())
    }
}
fn fixture() -> (Fixture, DesktopAuth, String, Value) {
    let mut f = Fixture::new();
    let auth = f.configured();
    auth.initialize(&mut f.store).unwrap();
    let epoch = auth.begin(&mut f.store).unwrap();
    let verified = f.verified(&auth, "Administrator");
    auth.finish_with_vault(
        &mut f.store,
        PendingDesktopLogin {
            epoch,
            verified,
            restore: None,
            production_reset: None,
        },
        &mut AccessVault::default(),
    )
    .unwrap();
    auth.authorize(&mut f.store, true).unwrap();
    f.store
        .save_member(MemberInput {
            id: None,
            version: None,
            name: "Old test member".into(),
            phone: "0771234567".into(),
            email: String::new(),
            nfc_id: String::new(),
        })
        .unwrap();
    let member = f.store.snapshot().unwrap()["members"][0]["id"]
        .as_str()
        .unwrap()
        .to_string();
    f.store
        .receive_payment(ReceivePaymentInput {
            request_id: id(),
            member_id: member,
            amount_minor: 150000,
            method: "Cash".into(),
            invoice_id: None,
        })
        .unwrap();
    let old = crate::member_worker::scope(&f.store.conn)
        .unwrap()
        .unwrap()
        .device_id;
    f.store
        .conn
        .execute(
            "INSERT INTO metadata VALUES('native_device_secret_sha256',?1)",
            [crate::native_credentials::digest(&"a".repeat(64))],
        )
        .unwrap();
    auth.begin(&mut f.store).unwrap();
    let snapshot = f.store.snapshot().unwrap();
    (f, auth, old, snapshot)
}
fn exchange(f: &Fixture, old: &str) -> ResetExchange {
    let scope = crate::member_worker::scope(&f.store.conn).unwrap().unwrap();
    let subject = f
        .store
        .conn
        .query_row("SELECT subject FROM users WHERE active=1", [], |r| r.get(0))
        .unwrap();
    ResetExchange {
        step: 0,
        subject,
        gym: scope.gym_id,
        old_device: old.into(),
        reset: id(),
        role: "Administrator",
        duration: 3600,
        directive_status: 403,
        requests: vec![],
    }
}
fn proof(
    auth: &DesktopAuth,
    old: &str,
    exchange: &mut ResetExchange,
) -> Result<VerifiedEnrollment> {
    crate::native_auth::login(
        exchange,
        auth.config.as_ref().unwrap(),
        old,
        "a".repeat(64),
        "armstrong@gmail.com",
        "private-reset-password",
    )
}
fn pending(f: &Fixture, auth: &DesktopAuth, old: &str, duration: i64) -> PendingDesktopLogin {
    let mut exchange = exchange(f, old);
    exchange.duration = duration;
    let verified = proof(auth, old, &mut exchange).unwrap();
    let production_reset = Some(f.store.prepare_production_reset(&verified).unwrap());
    PendingDesktopLogin {
        epoch: auth.epoch.load(Ordering::SeqCst),
        verified,
        restore: None,
        production_reset,
    }
}

#[test]
fn reset_preserves_validated_financial_backup_and_old_secret_then_starts_fresh_after_restart() {
    let (mut f, auth, old, before) = fixture();
    let login = pending(&f, &auth, &old, 3600);
    let new = login.verified.reset_device_credentials().0.to_string();
    let mut vault = DeviceVault::default();
    vault.values.insert(old.clone(), "a".repeat(64));
    let status = auth
        .finish_with_vaults(&mut f.store, login, &mut AccessVault::default(), &mut vault)
        .unwrap();
    assert!(status.authenticated && status.can_write);
    assert!(status.reason.contains("Previous local records"));
    let after = f.store.snapshot().unwrap();
    assert!(after["members"].as_array().unwrap().is_empty());
    assert!(after["payments"].as_array().unwrap().is_empty());
    assert_eq!(vault.values.get(&old).unwrap(), &"a".repeat(64));
    assert!(vault.values.contains_key(&new));
    assert_eq!(
        crate::member_worker::scope(&f.store.conn)
            .unwrap()
            .unwrap()
            .device_id,
        new
    );
    let backup: String = f
        .store
        .conn
        .query_row(
            "SELECT value FROM metadata WHERE key='production_reset_recovery_path'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    let envelope: BackupEnvelope =
        serde_json::from_slice(&std::fs::read(&backup).unwrap()).unwrap();
    assert_eq!(
        format!("{:x}", sha2::Sha256::digest(&envelope.data)),
        envelope.sha256
    );
    let copy = f.directory.join("retained.sqlite3");
    std::fs::write(&copy, &envelope.data).unwrap();
    let saved = Store::open(&copy).unwrap();
    assert_eq!(saved.snapshot().unwrap(), before);
    assert_eq!(
        crate::member_worker::scope(&saved.conn)
            .unwrap()
            .unwrap()
            .device_id,
        old
    );
    let encoded = serde_json::to_string(&envelope).unwrap();
    assert!(!encoded.contains("private-reset-token"));
    assert!(!encoded.contains("private-reset-password"));
    let restarted = Store::open(&f.store.path).unwrap();
    assert!(restarted.snapshot().unwrap()["members"]
        .as_array()
        .unwrap()
        .is_empty());
    assert_eq!(
        crate::member_worker::scope(&restarted.conn)
            .unwrap()
            .unwrap()
            .device_id,
        new
    );
    assert!(restarted.removal_session.is_none());
}

#[test]
fn cancelled_reset_and_storage_race_keep_finances_and_identity_without_new_credentials() {
    for cancelled in [true, false] {
        let (mut f, auth, old, before) = fixture();
        let login = pending(&f, &auth, &old, 3600);
        if cancelled {
            auth.begin(&mut f.store).unwrap();
        } else {
            f.store
                .conn
                .execute("INSERT INTO metadata VALUES('concurrent_change','1')", [])
                .unwrap();
        }
        let mut vault = DeviceVault::default();
        assert!(auth
            .finish_with_vaults(&mut f.store, login, &mut AccessVault::default(), &mut vault)
            .is_err());
        assert!(vault.values.is_empty());
        assert_eq!(f.store.snapshot().unwrap()["payments"], before["payments"]);
        assert_eq!(
            crate::member_worker::scope(&f.store.conn)
                .unwrap()
                .unwrap()
                .device_id,
            old
        );
        assert!(!auth.status(&f.store).unwrap().authenticated);
    }
}

#[test]
fn unavailable_credential_storage_and_expiry_during_replacement_roll_back_every_table() {
    for expire in [false, true] {
        let (mut f, auth, old, before) = fixture();
        let login = pending(&f, &auth, &old, if expire { 40 } else { 3600 });
        let mut vault = DeviceVault {
            fail: !expire,
            delay: expire,
            ..Default::default()
        };
        assert!(auth
            .finish_with_vaults(&mut f.store, login, &mut AccessVault::default(), &mut vault)
            .is_err());
        assert_eq!(f.store.snapshot().unwrap(), before);
        assert_eq!(
            crate::member_worker::scope(&f.store.conn)
                .unwrap()
                .unwrap()
                .device_id,
            old
        );
        assert!(!auth.status(&f.store).unwrap().authenticated);
    }
}

#[test]
fn reset_refuses_wrong_device_gym_role_status_and_missing_native_directive() {
    let (f, auth, old, _) = fixture();
    for invalid in ["device", "gym", "role", "status", "reset"] {
        let mut response = exchange(&f, &old);
        match invalid {
            "device" => response.old_device = id(),
            "gym" => response.gym = id(),
            "role" => response.role = "Reception",
            "status" => response.directive_status = 401,
            _ => response.reset = "invalid".into(),
        };
        if let Ok(verified) = proof(&auth, &old, &mut response) {
            assert!(f.store.prepare_production_reset(&verified).is_err());
        }
        assert!(f.store.removal_session.is_none());
    }
    assert!(f
        .store
        .prepare_production_reset(&f.recovery_verified(&auth, true))
        .is_err());
}

#[test]
fn deployed_protocol_one_directive_creates_the_same_verified_reset_job() {
    let (f, auth, old, _) = fixture();
    let mut response = exchange(&f, &old);
    response.directive_status = 200;
    let verified = proof(&auth, &old, &mut response).unwrap();
    assert!(f.store.prepare_production_reset(&verified).is_ok());
    assert_eq!(response.requests.len(), 4);
    assert!(f.store.removal_session.is_none());
}
