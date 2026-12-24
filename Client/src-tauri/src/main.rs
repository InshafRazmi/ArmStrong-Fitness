#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#[cfg(all(feature = "packaged-auth", feature = "ui-smoke"))]
compile_error!("Installer builds must not include UI smoke commands");
#[cfg(all(windows, not(debug_assertions), not(feature = "packaged-auth")))]
compile_error!("Windows release builds require the packaged-auth feature");
use armstrong_core::{
    AllocationInput, AttendanceInput, BackupEnvelope, BusinessRetryInput, CombinedPaymentInput,
    ExistingMemberInput, ExpenseInput, ExpenseVoidInput, InvoiceInput, MemberConflictInput,
    MemberInput, MemberRemovalInput, PaymentInput, PeriodInput, PlanInput, ProductInput,
    ProfileInput, ReceivePaymentInput, RegisterMemberInput, RenewalCheckoutInput, RenewalInput,
    ReportRange, ReversalInput, SaleInput, StaffAttendanceInput, StaffMemberInput,
    StaffPayoutInput, StaffRegisterInput, StaffRemovalInput, StockInput, Store, TrainerInput,
    TrainingChargeInput,
};
use std::sync::{Arc, Mutex, MutexGuard};
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;

struct Database(Mutex<Store>, Arc<armstrong_core::DesktopAuth>);
#[tauri::command]
fn member_table_preferences(
    db: State<Database>,
) -> Result<armstrong_core::MemberTablePreferences, String> {
    db.access(false, "member_table_preferences")?
        .member_table_preferences()
}
#[tauri::command]
fn save_member_table_preferences(
    db: State<Database>,
    preferences: armstrong_core::MemberTablePreferences,
) -> Result<armstrong_core::MemberTablePreferences, String> {
    db.access(false, "save_member_table_preferences")?
        .save_member_table_preferences(preferences)
}
#[tauri::command]
fn nfc_reader_snapshot(
    reader: State<armstrong_core::NfcReaderMonitor>,
) -> Result<armstrong_core::NfcReaderSnapshot, String> {
    reader.snapshot()
}
impl Database {
    fn access(&self, write: bool, command: &str) -> Result<MutexGuard<'_, Store>, String> {
        let mut store = self.0.lock().map_err(|_| "Database unavailable")?;
        self.1.authorize_command(&mut store, write, command)?;
        Ok(store)
    }
}
#[tauri::command]
fn desktop_auth_status(db: State<Database>) -> Result<armstrong_core::DesktopAuthStatus, String> {
    let store = db.0.lock().map_err(|_| "Database unavailable")?;
    db.1.status(&store)
}
#[tauri::command]
fn desktop_logout(db: State<Database>) -> Result<(), String> {
    let mut store = db.0.lock().map_err(|_| "Database unavailable")?;
    db.1.logout(&mut store)
}
#[tauri::command]
fn desktop_unlock_offline(
    db: State<Database>,
) -> Result<armstrong_core::DesktopAuthStatus, String> {
    let mut store = db.0.lock().map_err(|_| "Database unavailable")?;
    db.1.unlock_offline(&mut store)
}
#[tauri::command]
async fn desktop_login(
    db: State<'_, Database>,
    email: String,
    password: String,
) -> Result<armstrong_core::DesktopAuthStatus, String> {
    let (path, epoch) = {
        let mut store = db.0.lock().map_err(|_| "Database unavailable")?;
        let epoch = db.1.begin(&mut store)?;
        (store.database_path(), epoch)
    };
    let auth = db.1.clone();
    let pending = tauri::async_runtime::spawn_blocking(move || {
        auth.authenticate(&path, epoch, &email, &password)
    })
    .await
    .map_err(|_| "Native sign-in unavailable; values withheld".to_string())??;
    let mut store = db.0.lock().map_err(|_| "Database unavailable")?;
    db.1.finish(&mut store, pending)
}
#[tauri::command]
async fn desktop_renew_session(
    db: State<'_, Database>,
) -> Result<armstrong_core::DesktopAuthStatus, String> {
    let job = {
        let store = db.0.lock().map_err(|_| "Database unavailable")?;
        match db.1.prepare_session_renewal(&store)? {
            Some(job) => job,
            None => return db.1.status(&store),
        }
    };
    let auth = db.1.clone();
    let result = tauri::async_runtime::spawn_blocking(move || auth.run_session_renewal(job))
        .await
        .map_err(|_| "Native session renewal unavailable; values withheld".to_string())??;
    let mut store = db.0.lock().map_err(|_| "Database unavailable")?;
    db.1.finish_session_renewal(&mut store, result)
}
#[tauri::command]
async fn prepare_native_device(
    db: State<'_, Database>,
) -> Result<armstrong_core::DeviceApproval, String> {
    let path =
        db.0.lock()
            .map_err(|_| "Database unavailable")?
            .database_path();
    tauri::async_runtime::spawn_blocking(move || Store::open(&path)?.prepare_native_device())
        .await
        .map_err(|_| "Native device preparation unavailable; values withheld".to_string())?
}
#[tauri::command]
fn foundation_snapshot(db: State<Database>) -> Result<serde_json::Value, String> {
    let store = db.access(false, "foundation_snapshot")?;
    let mut snapshot = store.account_snapshot()?;
    db.1.member_sync_status(&store, &mut snapshot);
    Ok(snapshot)
}
#[tauri::command]
async fn synchronize_members(
    db: State<'_, Database>,
    retry_now: Option<bool>,
) -> Result<armstrong_core::MemberSyncOutcome, String> {
    let job = {
        let store = db.access(false, "synchronize_members")?;
        db.1.prepare_member_sync_with_retry(&store, retry_now.unwrap_or(false))?
    };
    let auth = db.1.clone();
    let outcome = tauri::async_runtime::spawn_blocking(move || auth.run_member_sync(job))
        .await
        .map_err(|_| "Native member synchronization unavailable; values withheld".to_string())??;
    let mut store = db.0.lock().map_err(|_| "Database unavailable")?;
    db.1.finish_member_sync(&mut store, outcome)
}
#[tauri::command]
fn preview_business_retry(
    db: State<Database>,
    batch_id: String,
) -> Result<serde_json::Value, String> {
    let store = db.access(false, "preview_business_retry")?;
    db.1.prepare_member_sync(&store)?;
    store.preview_business_retry(&batch_id)
}
#[tauri::command]
fn retry_business_transaction(
    db: State<Database>,
    input: BusinessRetryInput,
) -> Result<serde_json::Value, String> {
    let mut store = db.access(true, "retry_business_transaction")?;
    db.1.prepare_member_sync(&store)?;
    store.retry_business_transaction(input)
}
#[tauri::command]
async fn recover_initial_gym_profile(
    db: State<'_, Database>,
    input: armstrong_core::InitialProfileRecoveryInput,
) -> Result<serde_json::Value, String> {
    let job = {
        let mut store = db.access(true, "recover_initial_gym_profile")?;
        db.1.prepare_initial_profile_recovery(&mut store, input)?
    };
    let auth = db.1.clone();
    let outcome =
        tauri::async_runtime::spawn_blocking(move || auth.run_initial_profile_recovery(job))
            .await
            .map_err(|_| {
                "Native profile recovery unavailable; saved records remain retained".to_string()
            })??;
    let mut store = db.access(true, "recover_initial_gym_profile")?;
    db.1.finish_initial_profile_recovery(&mut store, outcome)
}
#[tauri::command]
fn save_plan(db: State<Database>, input: PlanInput) -> Result<(), String> {
    db.access(true, "save_plan")?.save_plan(input)
}
#[tauri::command]
fn save_member(db: State<Database>, input: MemberInput) -> Result<(), String> {
    db.access(true, "save_member")?.save_member(input)
}
#[tauri::command]
fn register_existing_member(
    db: State<Database>,
    input: ExistingMemberInput,
) -> Result<serde_json::Value, String> {
    db.access(true, "register_existing_member")?
        .register_existing_member(input)
}
#[tauri::command]
fn save_trainer(db: State<Database>, input: TrainerInput) -> Result<serde_json::Value, String> {
    db.access(true, "save_trainer")?.save_trainer(input)
}
#[tauri::command]
fn delete_staff(
    db: State<Database>,
    input: StaffRemovalInput,
) -> Result<serde_json::Value, String> {
    db.access(true, "delete_staff")?.delete_staff(input)
}
#[tauri::command]
fn register_member_with_trainer(
    db: State<Database>,
    input: StaffRegisterInput,
) -> Result<serde_json::Value, String> {
    db.access(true, "register_member_with_trainer")?
        .register_member_with_trainer(input)
}
#[tauri::command]
fn save_member_with_trainer(db: State<Database>, input: StaffMemberInput) -> Result<(), String> {
    db.access(true, "save_member_with_trainer")?
        .save_member_with_trainer(input)
}
#[tauri::command]
fn create_training_charge(
    db: State<Database>,
    input: TrainingChargeInput,
) -> Result<serde_json::Value, String> {
    db.access(true, "create_training_charge")?
        .create_training_charge(input)
}
#[tauri::command]
fn receive_combined_payment(
    db: State<Database>,
    input: CombinedPaymentInput,
) -> Result<serde_json::Value, String> {
    db.access(true, "receive_combined_payment")?
        .receive_combined_payment(input)
}
#[tauri::command]
fn pay_staff(db: State<Database>, input: StaffPayoutInput) -> Result<serde_json::Value, String> {
    db.access(true, "pay_staff")?.pay_staff(input)
}
#[tauri::command]
fn register_member(
    db: State<Database>,
    input: RegisterMemberInput,
) -> Result<serde_json::Value, String> {
    db.access(true, "register_member")?.register_member(input)
}
#[tauri::command]
fn add_membership_period(db: State<Database>, input: PeriodInput) -> Result<(), String> {
    db.access(true, "add_membership_period")?.add_period(input)
}
#[tauri::command]
fn save_gym_profile(db: State<Database>, input: ProfileInput) -> Result<serde_json::Value, String> {
    db.access(true, "save_gym_profile")?.save_profile(input)
}
#[tauri::command]
fn record_attendance(
    db: State<Database>,
    input: AttendanceInput,
) -> Result<serde_json::Value, String> {
    db.access(true, "record_attendance")?
        .record_attendance(input)
}
#[tauri::command]
fn record_payment(db: State<Database>, input: PaymentInput) -> Result<serde_json::Value, String> {
    db.access(true, "record_payment")?.record_payment(input)
}
#[tauri::command]
fn record_expense(db: State<Database>, input: ExpenseInput) -> Result<serde_json::Value, String> {
    db.access(true, "record_expense")?.record_expense(input)
}
#[tauri::command]
fn save_product(db: State<Database>, input: ProductInput) -> Result<serde_json::Value, String> {
    db.access(true, "save_product")?.save_product(input)
}
#[tauri::command]
fn adjust_stock(db: State<Database>, input: StockInput) -> Result<serde_json::Value, String> {
    db.access(true, "adjust_stock")?.adjust_stock(input)
}
#[tauri::command]
fn complete_sale(db: State<Database>, input: SaleInput) -> Result<serde_json::Value, String> {
    db.access(true, "complete_sale")?.complete_sale(input)
}
#[tauri::command]
fn preview_restore(
    db: State<Database>,
    input: BackupEnvelope,
) -> Result<serde_json::Value, String> {
    db.access(true, "preview_restore")?.preview_restore(input)
}
#[tauri::command]
fn export_backup(db: State<Database>) -> Result<serde_json::Value, String> {
    db.access(false, "export_backup")?.export_backup()
}
#[tauri::command]
fn restore_backup(db: State<Database>, token: String) -> Result<serde_json::Value, String> {
    db.access(true, "restore_backup")?.restore_backup(token)
}
#[tauri::command]
fn export_report(
    db: State<Database>,
    kind: String,
    range: Option<ReportRange>,
) -> Result<serde_json::Value, String> {
    db.access(false, "export_report")?
        .export_report_range(kind, range.unwrap_or_default())
}
#[tauri::command]
fn report_document(
    db: State<Database>,
    kind: String,
    range: ReportRange,
) -> Result<serde_json::Value, String> {
    db.access(false, "report_document")?
        .report_document(kind, range)
}
#[tauri::command]
async fn save_report_pdf(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    pdf_base64: String,
    suggested_name: String,
) -> Result<Option<serde_json::Value>, String> {
    {
        drop(db.access(false, "save_report_pdf")?);
    }
    let pdf = armstrong_core::decode_report_pdf(&pdf_base64)?;
    let filename = armstrong_core::report_filename(&suggested_name)?;
    let window = app
        .get_webview_window("main")
        .ok_or("Application window is unavailable")?;
    let path = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_parent(&window)
            .set_title("Save report as PDF")
            .set_file_name(filename)
            .add_filter("PDF report", &["pdf"])
            .blocking_save_file()
    })
    .await
    .map_err(|_| "The Save As dialog could not open")?;
    let Some(path) = path else { return Ok(None) };
    let path = path
        .into_path()
        .map_err(|_| "Choose a local folder for the PDF")?;
    // Recheck access after the user returns from the dialog; never hold the DB lock while choosing a file.
    db.access(false, "save_report_pdf")?
        .save_report_pdf_at(&path, &pdf)
        .map(Some)
}
#[tauri::command]
fn report_summary(db: State<Database>, range: ReportRange) -> Result<serde_json::Value, String> {
    db.access(false, "report_summary")?.report_summary(range)
}
#[tauri::command]
fn create_invoice(db: State<Database>, input: InvoiceInput) -> Result<serde_json::Value, String> {
    db.access(true, "create_invoice")?.create_invoice(input)
}
#[tauri::command]
fn allocate_payment(
    db: State<Database>,
    input: AllocationInput,
) -> Result<serde_json::Value, String> {
    db.access(true, "allocate_payment")?.allocate_payment(input)
}
#[tauri::command]
fn receive_payment(
    db: State<Database>,
    input: ReceivePaymentInput,
) -> Result<serde_json::Value, String> {
    db.access(true, "receive_payment")?.receive_payment(input)
}
#[tauri::command]
fn renew_membership_checkout(
    db: State<Database>,
    input: RenewalCheckoutInput,
) -> Result<serde_json::Value, String> {
    db.access(true, "renew_membership_checkout")?
        .renew_membership_checkout(input)
}
#[tauri::command]
fn renew_membership(db: State<Database>, input: RenewalInput) -> Result<serde_json::Value, String> {
    db.access(true, "renew_membership")?.renew_membership(input)
}
#[tauri::command]
fn reverse_payment(db: State<Database>, input: ReversalInput) -> Result<serde_json::Value, String> {
    db.access(true, "reverse_payment")?.reverse_payment(input)
}
#[tauri::command]
fn payment_receipt(db: State<Database>, payment_id: String) -> Result<serde_json::Value, String> {
    db.access(false, "payment_receipt")?
        .payment_receipt(payment_id)
}
#[tauri::command]
fn preview_member_conflict(
    db: State<Database>,
    conflict_id: String,
) -> Result<serde_json::Value, String> {
    db.access(true, "preview_member_conflict")?
        .preview_member_conflict(&conflict_id)
}
#[tauri::command]
fn resolve_member_conflict(
    db: State<Database>,
    input: MemberConflictInput,
) -> Result<serde_json::Value, String> {
    db.access(true, "resolve_member_conflict")?
        .resolve_member_conflict(input)
}
#[tauri::command]
fn archive_member(
    db: State<Database>,
    input: MemberRemovalInput,
) -> Result<serde_json::Value, String> {
    db.access(true, "archive_member")?.archive_member(input)
}
#[tauri::command]
fn delete_member(
    db: State<Database>,
    input: MemberRemovalInput,
) -> Result<serde_json::Value, String> {
    db.access(true, "delete_member")?.delete_member(input)
}
#[tauri::command]
fn record_staff_attendance(
    db: State<Database>,
    input: StaffAttendanceInput,
) -> Result<serde_json::Value, String> {
    db.access(true, "record_staff_attendance")?
        .record_staff_attendance(input)
}
#[tauri::command]
fn record_nfc_attendance(
    db: State<Database>,
    input: AttendanceInput,
) -> Result<serde_json::Value, String> {
    db.access(true, "record_nfc_attendance")?
        .record_nfc_attendance(input)
}
#[tauri::command]
fn void_expense(db: State<Database>, input: ExpenseVoidInput) -> Result<serde_json::Value, String> {
    db.access(true, "void_expense")?.void_expense(input)
}
#[cfg(feature = "ui-smoke")]
#[tauri::command]
fn smoke_standard_account(db: State<Database>, enabled: bool) -> Result<(), String> {
    let mut store = db.0.lock().map_err(|_| "Database unavailable")?;
    if serde_json::to_value(db.1.status(&store)?).map_err(|_| "Account fixture unavailable")?
        ["configured"]
        == true
    {
        return Err("Account fixture requires an unconfigured isolated smoke profile".into());
    }
    store.ui_smoke_standard_account(enabled)
}
#[cfg(feature = "ui-smoke")]
#[tauri::command]
fn smoke_progress(stage: String) {
    println!("ARMSTRONG_UI_SMOKE stage: {stage}");
}
#[cfg(feature = "ui-smoke")]
#[tauri::command]
fn smoke_finished(app: tauri::AppHandle, error: Option<String>) {
    if let Some(error) = error {
        eprintln!("ARMSTRONG_UI_SMOKE FAILED: {error}");
        app.exit(1);
    } else {
        println!("ARMSTRONG_UI_SMOKE PASSED");
        app.exit(0);
    }
}
fn main() {
    let builder = tauri::Builder::default();
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init());
    let builder = builder.setup(|app| {
        #[cfg(not(feature = "ui-smoke"))]
        let dir = app.path().app_data_dir()?;
        #[cfg(feature = "ui-smoke")]
        let dir = std::path::PathBuf::from(
            std::env::var("ARMSTRONG_SMOKE_DIR")
                .expect("UI smoke builds require an isolated ARMSTRONG_SMOKE_DIR"),
        );
        #[cfg(feature = "ui-smoke")]
        if std::env::var("ARMSTRONG_INTERACTIVE_PREVIEW").as_deref() == Ok("1")
            && !matches!(
                std::fs::read_to_string(dir.join(".armstrong-feature-preview")).as_deref(),
                Ok("isolated-sample-records-v1\n")
            )
        {
            return Err("Interactive preview requires a prepared isolated sample directory".into());
        }
        std::fs::create_dir_all(&dir)?;
        let mut store =
            Store::open(&dir.join("armstrong.sqlite3")).map_err(std::io::Error::other)?;
        #[cfg(all(feature = "packaged-auth", not(feature = "ui-smoke")))]
        let auth = Arc::new(armstrong_core::DesktopAuth::load_packaged(&dir));
        #[cfg(any(not(feature = "packaged-auth"), feature = "ui-smoke"))]
        let auth = Arc::new(armstrong_core::DesktopAuth::load(&dir));
        auth.initialize(&mut store).map_err(std::io::Error::other)?;
        #[cfg(feature = "ui-smoke")]
        if std::env::var("ARMSTRONG_INTERACTIVE_PREVIEW").as_deref() == Ok("1") {
            let window = app
                .get_webview_window("main")
                .ok_or("Preview window is unavailable")?;
            window.set_title("ArmStrong Fitness — Feature test UI (sample records)")?;
            window.show()?;
            window.set_focus()?;
        }
        app.manage(Database(Mutex::new(store), auth));
        app.manage(armstrong_core::NfcReaderMonitor::start());
        Ok(())
    });
    #[cfg(not(feature = "ui-smoke"))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        nfc_reader_snapshot,
        desktop_auth_status,
        desktop_login,
        desktop_renew_session,
        desktop_logout,
        desktop_unlock_offline,
        prepare_native_device,
        foundation_snapshot,
        synchronize_members,
        preview_business_retry,
        retry_business_transaction,
        recover_initial_gym_profile,
        save_plan,
        save_member,
        save_trainer,
        delete_staff,
        register_member_with_trainer,
        save_member_with_trainer,
        create_training_charge,
        receive_combined_payment,
        pay_staff,
        register_member,
        register_existing_member,
        add_membership_period,
        save_gym_profile,
        record_attendance,
        record_staff_attendance,
        record_nfc_attendance,
        record_payment,
        create_invoice,
        allocate_payment,
        receive_payment,
        renew_membership,
        renew_membership_checkout,
        reverse_payment,
        payment_receipt,
        record_expense,
        preview_member_conflict,
        resolve_member_conflict,
        archive_member,
        delete_member,
        void_expense,
        save_product,
        adjust_stock,
        complete_sale,
        export_backup,
        preview_restore,
        restore_backup,
        export_report,
        report_document,
        save_report_pdf,
        member_table_preferences,
        save_member_table_preferences,
        report_summary
    ]);
    #[cfg(feature = "ui-smoke")]
    let builder = builder
        .invoke_handler(tauri::generate_handler![
            nfc_reader_snapshot,
            desktop_auth_status,
            desktop_login,
            desktop_renew_session,
            desktop_logout,
            desktop_unlock_offline,
            prepare_native_device,
            foundation_snapshot,
            synchronize_members,
            preview_business_retry,
            retry_business_transaction,
            recover_initial_gym_profile,
            save_plan,
            save_member,
            save_trainer,
            delete_staff,
            register_member_with_trainer,
            save_member_with_trainer,
            create_training_charge,
            receive_combined_payment,
            pay_staff,
            register_member,
            register_existing_member,
            add_membership_period,
            save_gym_profile,
            record_attendance,
            record_staff_attendance,
            record_nfc_attendance,
            record_payment,
            create_invoice,
            allocate_payment,
            receive_payment,
            renew_membership,
            renew_membership_checkout,
            reverse_payment,
            payment_receipt,
            record_expense,
            preview_member_conflict,
            resolve_member_conflict,
            archive_member,
            delete_member,
            void_expense,
            save_product,
            adjust_stock,
            complete_sale,
            export_backup,
            preview_restore,
            restore_backup,
            export_report,
            report_document,
            save_report_pdf,
            member_table_preferences,
            save_member_table_preferences,
            report_summary,
            smoke_standard_account,
            smoke_finished,
            smoke_progress
        ])
        .on_page_load(|webview, payload| {
            if payload.event() == tauri::webview::PageLoadEvent::Finished {
                if std::env::var("ARMSTRONG_INTERACTIVE_PREVIEW").as_deref() == Ok("1") {
                    webview
                        .eval(include_str!("../../tests/desktop-preview.js"))
                        .expect("Could not start the interactive feature preview");
                } else {
                    webview
                        .eval(include_str!("../../tests/desktop-smoke.js"))
                        .expect("Could not start UI smoke test");
                }
            }
        });
    builder.run(tauri::generate_context!()).expect(
        "Armstrong could not open its database or desktop window. No recovery data was replaced.",
    );
}
