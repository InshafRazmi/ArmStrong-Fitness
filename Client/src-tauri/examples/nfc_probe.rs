// Read-only hardware probe: no login, database access, or card writes.
fn main() {
    let monitor = armstrong_core::NfcReaderMonitor::start();
    let mut previous = String::new();
    for _ in 0..120 {
        std::thread::sleep(std::time::Duration::from_millis(250));
        let text = serde_json::to_string(&monitor.snapshot().expect("NFC status")).unwrap();
        if text != previous {
            println!("{text}");
            previous = text;
        }
    }
}
