// Real SQLite enrollment + MOCK Auth/enrollment HTTP. No live credentials/TLS.
use super::super::member_http::ExchangeError;
use super::*;
use std::collections::VecDeque;

struct Mock {
    replies: VecDeque<std::result::Result<Response, ExchangeError>>,
    requests: Vec<Request>,
}
impl HttpsExchange for Mock {
    fn send(&mut self, request: Request) -> std::result::Result<Response, ExchangeError> {
        self.requests.push(request);
        self.replies.pop_front().expect("Unexpected HTTP request")
    }
}
fn reply(payload: Value) -> Response {
    Response {
        status: 200,
        content_type: Some("application/json".into()),
        retry_after: None,
        body: serde_json::to_vec(&payload).unwrap(),
    }
}
struct Fixture {
    path: std::path::PathBuf,
    store: Store,
    config: AuthConfig,
    device: String,
    subject: String,
    gym: String,
}
impl Fixture {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!("armstrong-auth-{}.sqlite3", id()));
        let store = Store::open(&path).unwrap();
        let device = store
            .conn
            .query_row(
                "SELECT value FROM metadata WHERE key='device_id'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        Self {
            path,
            store,
            device,
            subject: id(),
            gym: id(),
            config: AuthConfig::new(
                "https://auth.example",
                "sb_publishable_mock",
                "https://api.example",
            )
            .unwrap(),
        }
    }
    fn responses(&self) -> Vec<Value> {
        vec![
            json!({"access_token":"mock-access-token","refresh_token":"unused-refresh-token","token_type":"bearer","expires_in":3600,"expires_at":Utc::now().timestamp()+3600,"user":{"id":self.subject,"email":"armstrong@gmail.com","user_metadata":{"role":"Administrator","gymId":"forged"}}}),
            json!({"id":self.subject,"email":"armstrong@gmail.com","user_metadata":{"role":"Administrator"}}),
            json!({"protocolVersion":1,"accountPolicyVersion":1,"gym":{"id":self.gym,"name":"Test gym"},"staff":{"id":self.subject,"name":"Test administrator","role":"Administrator"},"device":{"id":self.device,"canWrite":true}}),
        ]
    }
    fn mock(&self) -> Mock {
        Mock {
            replies: self
                .responses()
                .into_iter()
                .map(|payload| Ok(reply(payload)))
                .collect(),
            requests: vec![],
        }
    }
    fn login(&self, mock: &mut Mock) -> Result<VerifiedEnrollment> {
        login(
            mock,
            &self.config,
            &self.device,
            "a".repeat(64),
            "armstrong@gmail.com",
            "private-test-password",
        )
    }
    fn count(&self, table: &str) -> i64 {
        self.store
            .conn
            .query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))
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
        let _ = std::fs::remove_dir_all(self.path.with_extension("backups"));
    }
}

#[test]
fn renewal_rotates_private_tokens_and_reverifies_online_identity_and_device_scope() {
    let f = Fixture::new();
    let mut first = f.mock();
    let verified = f.login(&mut first).unwrap();
    let mut state = verified.renewal().unwrap();
    for (previous, next) in [
        ("unused-refresh-token", "rotated-private-token-1"),
        ("rotated-private-token-1", "rotated-private-token-2"),
    ] {
        let mut responses = f.responses();
        responses[0]["refresh_token"] = json!(next);
        responses[2]["device"]["canWrite"] = json!(false);
        let mut mock = Mock {
            replies: responses.into_iter().map(|v| Ok(reply(v))).collect(),
            requests: vec![],
        };
        let verified = renew(&mut mock, &f.config, &state)
            .unwrap_or_else(|_| panic!("Valid mocked renewal refused"));
        assert!(!verified.can_write);
        assert_eq!(mock.requests.len(), 3);
        assert_eq!(
            mock.requests[0].url,
            "https://auth.example/auth/v1/token?grant_type=refresh_token"
        );
        assert_eq!(
            serde_json::from_slice::<Value>(mock.requests[0].body.as_ref().unwrap()).unwrap(),
            json!({"refresh_token":previous})
        );
        assert!(mock.requests[1].url.ends_with("/auth/v1/user"));
        assert!(mock.requests[2].url.ends_with("/v1/enrollment"));
        for request in &mock.requests {
            assert!(!request.url.contains(previous));
        }
        state = verified.renewal().unwrap();
    }
    assert_eq!(f.count("users"), 0);
    assert_eq!(f.count("audit"), 0);
}

#[test]
fn renewal_reset_directives_require_password_sign_in_without_creating_a_new_device() {
    let f = Fixture::new();
    let state = f.login(&mut f.mock()).unwrap().renewal().unwrap();
    for status in [200, 403] {
        let mut responses = f.responses();
        let details = json!({"resetId":id(),"gymId":f.gym,"deviceId":f.device});
        responses[2] = if status == 200 {
            json!({"productionProfileResetRequired":details})
        } else {
            json!({"error":"production_profile_reset_required","details":details})
        };
        let mut replies: VecDeque<_> = responses.into_iter().map(|body| Ok(reply(body))).collect();
        replies[2].as_mut().unwrap().status = status;
        let mut mock = Mock {
            replies,
            requests: vec![],
        };
        assert!(matches!(
            renew(&mut mock, &f.config, &state),
            Err(RefreshFailure::Refused)
        ));
        assert_eq!(mock.requests.len(), 3);
        assert_eq!(f.count("users"), 0);
        assert_eq!(f.count("audit"), 0);
    }
}

#[test]
fn renewal_refuses_account_substitution_and_foreign_gyms_without_local_grants() {
    let f = Fixture::new();
    let state = f.login(&mut f.mock()).unwrap().renewal().unwrap();
    for (stage, field, value, requests) in [
        (0, "subject", json!(id()), 1),
        (1, "subject", json!(id()), 2),
        (2, "gym", json!(id()), 3),
    ] {
        let mut responses = f.responses();
        match field {
            "subject" if stage == 0 => responses[stage]["user"]["id"] = value,
            "subject" => responses[stage]["id"] = value,
            "role" => responses[stage]["staff"]["role"] = value,
            _ => responses[stage]["gym"]["id"] = value,
        }
        let mut mock = Mock {
            replies: responses.into_iter().map(|v| Ok(reply(v))).collect(),
            requests: vec![],
        };
        assert!(renew(&mut mock, &f.config, &state).is_err());
        assert_eq!(mock.requests.len(), requests);
        assert_eq!(f.count("users"), 0);
        assert!(f.store.removal_session.is_none());
    }
}

#[test]
fn renewal_distinguishes_remote_refusal_from_outages_and_never_extends_unverified_access() {
    let f = Fixture::new();
    let state = f.login(&mut f.mock()).unwrap().renewal().unwrap();
    let expiry = state.expires_at;
    for status in [400, 401, 403, 429, 503] {
        let mut response = reply(json!({"message":"private provider payload"}));
        response.status = status;
        let mut mock = Mock {
            replies: [Ok(response)].into(),
            requests: vec![],
        };
        let result = renew(&mut mock, &f.config, &state);
        assert!(matches!(
            (&result, status),
            (Err(RefreshFailure::Refused), 400 | 401 | 403)
                | (Err(RefreshFailure::Unavailable), 429 | 503)
        ));
        assert_eq!(state.expires_at, expiry);
        assert_eq!(mock.requests.len(), 1);
        assert!(f.store.removal_session.is_none());
    }
    let mut mock = Mock {
        replies: [Err(ExchangeError::Unavailable)].into(),
        requests: vec![],
    };
    assert!(matches!(
        renew(&mut mock, &f.config, &state),
        Err(RefreshFailure::Unavailable)
    ));
}

#[test]
fn native_auth_mock_checks_online_identity_then_enrolls_persisted_device_without_role_claims() {
    let mut f = Fixture::new();
    let mut mock = f.mock();
    let result = f.login(&mut mock).ok().unwrap();
    assert_eq!(mock.requests.len(), 3);
    assert_eq!(
        mock.requests[0].url,
        "https://auth.example/auth/v1/token?grant_type=password"
    );
    assert_eq!(mock.requests[0].method, "POST");
    assert_eq!(mock.requests[1].url, "https://auth.example/auth/v1/user");
    assert_eq!(mock.requests[1].method, "GET");
    assert!(mock.requests[1].body.is_none());
    assert_eq!(mock.requests[2].url, "https://api.example/v1/enrollment");
    let enrollment: Value =
        serde_json::from_slice(mock.requests[2].body.as_ref().unwrap()).unwrap();
    assert_eq!(
        enrollment,
        json!({"protocolVersion":1,"deviceId":f.device,"deviceSecret":"a".repeat(64)})
    );
    assert!(mock.requests[2]
        .headers
        .iter()
        .all(|(key, _)| *key != "apikey"));
    assert!(mock
        .requests
        .iter()
        .all(|request| !request.url.contains("private-test-password")
            && !request.url.contains("mock-access-token")
            && !request.url.contains(&"a".repeat(64))));
    f.store.enroll_native(&result).unwrap();
    assert_eq!(f.count("users"), 1);
    assert_eq!(f.count("user_roles"), 1);
    assert!(
        f.store.snapshot().unwrap()["removalAuthorization"]["allowed"]
            .as_bool()
            .unwrap()
    );
    let saved = f.store.snapshot().unwrap();
    assert_eq!(saved["memberSync"]["scope"]["gymId"], f.gym);
    assert_eq!(saved["memberSync"]["scope"]["deviceId"], f.device);
    assert_eq!(saved["memberSync"]["available"], false);
    let backup = f.store.backup_envelope().unwrap();
    for secret in [
        "private-test-password",
        "mock-access-token",
        "unused-refresh-token",
        &"a".repeat(64),
    ] {
        assert!(!saved.to_string().contains(secret));
        assert!(!String::from_utf8_lossy(&backup.data).contains(secret));
    }
    // A valid prior login is not a persistent offline grant.
    let reopened = Store::open(&f.path).unwrap();
    assert_eq!(
        reopened.snapshot().unwrap()["removalAuthorization"]["allowed"],
        false
    );
}

#[test]
fn native_auth_mock_subject_mismatch_stops_before_enrollment_and_never_changes_sqlite() {
    let f = Fixture::new();
    let mut values = f.responses();
    values[1]["id"] = json!(id());
    let mut mock = Mock {
        replies: values.into_iter().map(|v| Ok(reply(v))).collect(),
        requests: vec![],
    };
    assert!(f.login(&mut mock).is_err());
    assert_eq!(mock.requests.len(), 2);
    assert_eq!(f.count("users"), 0);
    assert_eq!(f.count("roles"), 0);
    assert_eq!(
        f.store.snapshot().unwrap()["memberSync"]["scope"],
        Value::Null
    );
}

#[test]
fn native_auth_mock_refuses_unknown_enrollment_fields_roles_devices_and_subjects() {
    let f = Fixture::new();
    for change in [
        json!({"staff":{"id":id(),"name":"Forged","role":"Administrator"}}),
        json!({"staff":{"id":f.subject,"name":"Forged","role":"Owner"}}),
        json!({"device":{"id":id(),"canWrite":true}}),
        json!({"device":{"id":f.device,"canWrite":"true"}}),
        json!({"protocolVersion":2}),
        json!({"role":"Administrator"}),
        json!({"gym":{"id":"forged","name":"Test gym"}}),
        json!({"gym":{"id":f.gym,"name":""}}),
    ] {
        let mut values = f.responses();
        for (key, value) in change.as_object().unwrap() {
            values[2][key] = value.clone();
        }
        let mut mock = Mock {
            replies: values.into_iter().map(|v| Ok(reply(v))).collect(),
            requests: vec![],
        };
        assert!(f.login(&mut mock).is_err());
        assert_eq!(f.count("users"), 0);
        assert!(f.store.removal_session.is_none());
    }
}

#[test]
fn native_auth_mock_bad_token_expiry_email_and_credentials_fail_before_identity_io() {
    let f = Fixture::new();
    for change in [
        json!({"access_token":"token\r\nforged"}),
        json!({"token_type":"service_role"}),
        json!({"expires_in":0}),
        json!({"expires_in":86401}),
        json!({"expires_at":Utc::now().timestamp()-1}),
        json!({"expires_at":i64::MAX}),
        json!({"user":{"id":f.subject,"email":"other@example.test"}}),
    ] {
        let mut values = f.responses();
        for (key, value) in change.as_object().unwrap() {
            values[0][key] = value.clone();
        }
        let mut mock = Mock {
            replies: values.into_iter().map(|v| Ok(reply(v))).collect(),
            requests: vec![],
        };
        assert!(f.login(&mut mock).is_err());
        assert_eq!(mock.requests.len(), 1);
    }
    for (device, secret, email, password) in [
        (
            "forged".into(),
            "a".repeat(64),
            "armstrong@gmail.com",
            "password",
        ),
        (
            f.device.clone(),
            "a".repeat(63),
            "armstrong@gmail.com",
            "password",
        ),
        (f.device.clone(), "a".repeat(64), "armstrong@gmail.com", ""),
        (f.device.clone(), "a".repeat(64), "", "password"),
    ] {
        let mut mock = Mock {
            replies: VecDeque::new(),
            requests: vec![],
        };
        assert!(login(&mut mock, &f.config, &device, secret, email, password).is_err());
        assert!(mock.requests.is_empty());
    }
}

#[test]
fn native_auth_mock_provider_errors_redirects_and_malformed_replies_are_redacted() {
    let f = Fixture::new();
    for stage in 0..3 {
        for status in [400, 401, 403, 422, 429, 500, 503, 302, 307] {
            let mut mock = f.mock();
            mock.replies[stage] = Ok(Response {
                status,
                content_type: Some("text/html".into()),
                retry_after: None,
                body: b"private-provider-password-token".to_vec(),
            });
            let error = f.login(&mut mock).err().unwrap();
            assert!(!error.contains("private-provider"));
            if matches!(status, 400 | 401 | 403 | 422) {
                assert!(error.starts_with(
                    [
                        "Account sign-in was refused",
                        "Online account verification was refused",
                        "Account sign-in succeeded, but computer enrollment was refused",
                    ][stage]
                ));
            }
            assert_eq!(mock.requests.len(), stage + 1);
        }
        for body in [b"{".to_vec(), vec![b' '; RESPONSE_LIMIT + 1]] {
            let mut mock = f.mock();
            mock.replies[stage] = Ok(Response {
                status: 200,
                content_type: Some("application/json".into()),
                retry_after: None,
                body,
            });
            assert!(f.login(&mut mock).is_err());
        }
        let mut mock = f.mock();
        mock.replies[stage] = Err(ExchangeError::Unavailable);
        assert!(f.login(&mut mock).is_err());
    }
    assert_eq!(f.count("audit"), 0);
}

#[test]
fn native_auth_connection_errors_identify_stage_and_cause_without_credentials_or_grants() {
    let f = Fixture::new();
    for stage in 0..3 {
        for (cause, expected) in [
            (ExchangeError::Unavailable, "connection failed"),
            (
                ExchangeError::ClientUnavailable,
                "HTTPS client could not start",
            ),
            (
                ExchangeError::ClientUnsupported,
                "HTTPS client is incompatible",
            ),
            (ExchangeError::Dns, "DNS"),
            (ExchangeError::Connection, "refused or blocked"),
            (ExchangeError::Timeout, "timed out"),
            (ExchangeError::Tls, "TLS verification or handshake failed"),
            (
                ExchangeError::InvalidResponse,
                "invalid or oversized response",
            ),
        ] {
            let mut mock = f.mock();
            mock.replies[stage] = Err(cause);
            let error = f.login(&mut mock).err().unwrap();
            assert!(error.contains(expected));
            assert!(error.starts_with(
                [
                    "Cannot connect to account sign-in.",
                    "Cannot connect to account verification.",
                    "Account verified, but cannot connect to computer enrollment.",
                ][stage]
            ));
            for private in [
                "private-test-password",
                "mock-access-token",
                "unused-refresh-token",
                "armstrong@gmail.com",
                f.device.as_str(),
                f.subject.as_str(),
                f.gym.as_str(),
            ] {
                assert!(!error.contains(private));
            }
            assert_eq!(mock.requests.len(), stage + 1);
        }
    }
    assert_eq!(f.count("users"), 0);
    assert_eq!(f.count("audit"), 0);
}

#[test]
fn native_auth_mock_refusal_codes_are_scoped_redacted_and_never_grant_local_access() {
    let f = Fixture::new();
    for (stage, field, code, expected) in [
        (
            0,
            "error_code",
            "invalid_credentials",
            "Incorrect gym account email or password",
        ),
        (
            0,
            "code",
            "email_not_confirmed",
            "Confirm your gym account email",
        ),
        (
            0,
            "error_code",
            "user_banned",
            "This gym account is disabled",
        ),
        (
            1,
            "error_code",
            "invalid_credentials",
            "Online account verification was refused",
        ),
        (
            2,
            "error",
            "device_not_authorized",
            "this computer was not approved",
        ),
        (
            2,
            "error",
            "registration_not_authorized",
            "automatic computer enrollment was refused",
        ),
        (
            2,
            "error",
            "staff_not_authorized",
            "this account is not approved for the gym",
        ),
        (
            2,
            "error",
            "invalid_session",
            "Computer enrollment could not verify your account session",
        ),
        (2, "error", "invalid_request", "compatible versions"),
        (
            2,
            "error_code",
            "invalid_credentials",
            "computer enrollment was refused",
        ),
        (
            0,
            "error_code",
            "private-provider-password-token",
            "Account sign-in was refused",
        ),
    ] {
        let mut payload = json!({"message":"private-provider-password-token","access_token":"private-provider-password-token"});
        payload[field] = json!(code);
        let mut response = reply(payload);
        response.status = 403;
        let mut mock = f.mock();
        mock.replies[stage] = Ok(response);
        let error = f.login(&mut mock).err().unwrap();
        assert!(
            error.contains(expected),
            "Unexpected refusal message: {error}"
        );
        assert!(!error.contains("private-provider"));
        assert_eq!(mock.requests.len(), stage + 1);
        assert_eq!(f.count("users"), 0);
        assert_eq!(f.count("user_roles"), 0);
        assert_eq!(f.count("audit"), 0);
        assert!(f.store.removal_session.is_none());
        assert_eq!(
            f.store.snapshot().unwrap()["memberSync"]["scope"],
            Value::Null
        );
    }
    let mut mock = f.mock();
    let mut response = reply(json!({"error_code":"invalid_credentials"}));
    response.body.extend(vec![b' '; RESPONSE_LIMIT]);
    response.status = 400;
    mock.replies[0] = Ok(response);
    assert!(f
        .login(&mut mock)
        .err()
        .unwrap()
        .starts_with("Account sign-in was refused"));
    assert_eq!(mock.requests.len(), 1);
}

#[test]
fn native_auth_config_refuses_privileged_keys_insecure_or_noncanonical_origins() {
    let anon = format!(
        "header.{}.signature",
        URL_SAFE_NO_PAD.encode(br#"{"role":"anon"}"#)
    );
    let service = format!(
        "header.{}.signature",
        URL_SAFE_NO_PAD.encode(br#"{"role":"service_role"}"#)
    );
    assert!(AuthConfig::new("https://auth.example", &anon, "https://api.example").is_ok());
    for key in [
        "sb_secret_private",
        "sb_publishable_",
        "anything",
        "sb_publishable_mock\r\nheader",
        &service,
    ] {
        assert!(AuthConfig::new("https://auth.example", key, "https://api.example").is_err());
    }
    for value in [
        "http://auth.example",
        "https://auth.example/path",
        "https://auth.example?key=secret",
        "https://user:password@auth.example",
        "https://AUTH.example",
        "https://auth.example/",
        "https://auth.example:443",
        " https://auth.example",
    ] {
        assert!(AuthConfig::new(value, "sb_publishable_mock", "https://api.example").is_err());
        assert!(AuthConfig::new("https://auth.example", "sb_publishable_mock", value).is_err());
    }
    assert!(AuthConfig::new(
        "https://auth.example",
        "sb_publishable_mock",
        "https://auth.example"
    )
    .is_err());
}

#[test]
fn native_auth_mock_retry_preserves_identity_id_and_server_role_demotion_relocks_removal() {
    let mut f = Fixture::new();
    let mut mock = f.mock();
    let verified = f.login(&mut mock).ok().unwrap();
    f.store.enroll_native(&verified).unwrap();
    f.store.enroll_native(&verified).unwrap();
    assert_eq!(f.count("users"), 1);
    let version: i64 = f
        .store
        .conn
        .query_row("SELECT version FROM users", [], |r| r.get(0))
        .unwrap();
    assert_eq!(version, 1);
    let mut values = f.responses();
    values[2]["staff"]["role"] = json!("Reception");
    let mut mock = Mock {
        replies: values.into_iter().map(|v| Ok(reply(v))).collect(),
        requests: vec![],
    };
    let reception = f.login(&mut mock).ok().unwrap();
    f.store.enroll_native(&reception).unwrap();
    assert_eq!(f.count("user_roles"), 1);
    assert_eq!(
        f.store.snapshot().unwrap()["removalAuthorization"]["allowed"],
        false
    );
    let admin_count: i64 = f.store.conn.query_row("SELECT count(*) FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE r.name='Administrator'", [], |r| r.get(0)).unwrap();
    assert_eq!(admin_count, 0);
}

#[test]
fn native_auth_mock_readonly_device_locks_removal_logout_and_expiry_do_not_erase_history() {
    let mut f = Fixture::new();
    let mut values = f.responses();
    values[2]["device"]["canWrite"] = json!(false);
    let mut mock = Mock {
        replies: values.into_iter().map(|v| Ok(reply(v))).collect(),
        requests: vec![],
    };
    let readonly = f.login(&mut mock).ok().unwrap();
    f.store.enroll_native(&readonly).unwrap();
    assert_eq!(
        f.store.snapshot().unwrap()["removalAuthorization"]["allowed"],
        false
    );
    let mut mock = f.mock();
    let mut verified = f.login(&mut mock).ok().unwrap();
    f.store.enroll_native(&verified).unwrap();
    assert_eq!(
        f.store.snapshot().unwrap()["removalAuthorization"]["allowed"],
        true
    );
    f.store.lock_native_session();
    assert_eq!(
        f.store.snapshot().unwrap()["removalAuthorization"]["allowed"],
        false
    );
    verified.expires_at = Utc::now() - chrono::Duration::seconds(1);
    assert!(f.store.enroll_native(&verified).is_err());
    assert_eq!(f.count("users"), 1);
    assert_eq!(f.count("audit"), 2);
}

#[test]
fn native_auth_mock_scope_failure_and_sql_failure_roll_back_roles_binding_and_session() {
    for mismatch in [true, false] {
        let mut f = Fixture::new();
        let mut mock = f.mock();
        let verified = f.login(&mut mock).ok().unwrap();
        if mismatch {
            let scope = SyncScope::new("https://other.example", &f.gym, &f.device).unwrap();
            f.store
                .conn
                .execute(
                    "INSERT INTO metadata VALUES('member_sync_scope',?1)",
                    [serde_json::to_string(&scope).unwrap()],
                )
                .unwrap();
        } else {
            f.store.conn.execute_batch("CREATE TRIGGER fail_login BEFORE INSERT ON audit BEGIN SELECT RAISE(ABORT,'Injected audit failure'); END;").unwrap();
        }
        assert!(f.store.enroll_native(&verified).is_err());
        assert_eq!(f.count("users"), 0);
        assert_eq!(f.count("roles"), 0);
        assert_eq!(f.count("user_roles"), 0);
        assert!(f.store.removal_session.is_none());
        if !mismatch {
            assert_eq!(
                f.store.snapshot().unwrap()["memberSync"]["scope"],
                Value::Null
            );
        }
    }
}

#[test]
fn native_auth_mock_rejects_restored_or_changed_device_without_creating_identity() {
    for restored in [true, false] {
        let mut f = Fixture::new();
        let mut mock = f.mock();
        let verified = f.login(&mut mock).ok().unwrap();
        if restored {
            f.store
                .conn
                .execute(
                    "INSERT INTO metadata VALUES('restore_requires_reconciliation','1')",
                    [],
                )
                .unwrap();
        } else {
            f.store
                .conn
                .execute("UPDATE metadata SET value=?1 WHERE key='device_id'", [id()])
                .unwrap();
        }
        assert!(f.store.enroll_native(&verified).is_err());
        assert_eq!(f.count("users"), 0);
        assert!(f.store.removal_session.is_none());
    }
}

#[test]
fn native_auth_mock_existing_actor_ids_are_preserved_and_email_collisions_refuse_remapping() {
    let mut f = Fixture::new();
    f.store
        .conn
        .execute(
            "INSERT INTO users VALUES('historic-actor',?1,'old@example.test','Historic actor',0,1)",
            [&f.subject],
        )
        .unwrap();
    let mut mock = f.mock();
    let verified = f.login(&mut mock).ok().unwrap();
    f.store.enroll_native(&verified).unwrap();
    assert_eq!(f.count("users"), 1);
    assert_eq!(
        f.store.removal_session.as_ref().unwrap().user_id,
        "historic-actor"
    );
    f.store
        .conn
        .execute("UPDATE users SET email='old@example.test'", [])
        .unwrap();
    f.store
        .conn
        .execute(
            "INSERT INTO users VALUES(?1,?1,'armstrong@gmail.com','Other account',1,1)",
            [id()],
        )
        .unwrap();
    let audit = f.count("audit");
    assert!(f.store.enroll_native(&verified).is_err());
    assert!(f.store.removal_session.is_none());
    assert_eq!(f.count("users"), 2);
    assert_eq!(f.count("audit"), audit);
}

#[test]
fn native_auth_mock_readonly_device_cannot_upload_or_acknowledge_pending_members() {
    let mut f = Fixture::new();
    let mut values = f.responses();
    values[2]["device"]["canWrite"] = json!(false);
    let mut mock = Mock {
        replies: values.into_iter().map(|v| Ok(reply(v))).collect(),
        requests: vec![],
    };
    let verified = f.login(&mut mock).ok().unwrap();
    f.store.enroll_native(&verified).unwrap();
    f.store
        .save_member(MemberInput {
            id: None,
            version: None,
            name: "Pending member".into(),
            phone: "0771234567".into(),
            email: "".into(),
            nfc_id: "".into(),
        })
        .unwrap();
    let pending = f.store.snapshot().unwrap()["pending"].clone();
    let mut transport = verified
        .member_transport(Mock {
            replies: VecDeque::new(),
            requests: vec![],
        })
        .unwrap();
    assert!(f
        .store
        .run_member_sync(
            &mut transport,
            Utc::now(),
            crate::member_worker::Limits::default()
        )
        .is_err());
    assert_eq!(f.store.snapshot().unwrap()["pending"], pending);
    assert_eq!(f.store.snapshot().unwrap()["memberSync"]["acknowledged"], 0);
    assert!(f.store.removal_session.is_some());
}

#[test]
fn renewal_accepts_server_demotion_without_retaining_administrator_access() {
    let f = Fixture::new();
    let state = f.login(&mut f.mock()).unwrap().renewal().unwrap();
    let mut responses = f.responses();
    responses[2]["staff"]["role"] = json!("Reception");
    let mut mock = Mock {
        replies: responses.into_iter().map(|v| Ok(reply(v))).collect(),
        requests: vec![],
    };
    let verified = renew(&mut mock, &f.config, &state)
        .unwrap_or_else(|_| panic!("verified role demotion must renew"));
    assert!(!verified.is_administrator());
}
#[test]
fn only_verified_owner_email_can_receive_administrator_role() {
    let f = Fixture::new();
    let mut responses = f.responses();
    responses[0]["user"]["email"] = json!("another@example.test");
    responses[1]["email"] = json!("another@example.test");
    let mut mock = Mock {
        replies: responses.into_iter().map(|v| Ok(reply(v))).collect(),
        requests: vec![],
    };
    let verified = login(
        &mut mock,
        &f.config,
        &f.device,
        "a".repeat(64),
        "another@example.test",
        "secret-password",
    )
    .unwrap();
    assert!(
        !verified.is_administrator(),
        "a mismatched server role cannot make another email Administrator"
    );
}

#[test]
fn standard_login_requires_a_server_that_enforces_the_account_policy() {
    let f = Fixture::new();
    let mut responses = f.responses();
    responses[2]["staff"]["role"] = json!("Reception");
    responses[2]
        .as_object_mut()
        .unwrap()
        .remove("accountPolicyVersion");
    let mut mock = Mock {
        replies: responses.into_iter().map(|v| Ok(reply(v))).collect(),
        requests: vec![],
    };
    assert!(f
        .login(&mut mock)
        .err()
        .unwrap()
        .contains("updated Armstrong server"));
    assert_eq!(f.count("users"), 0);
}
