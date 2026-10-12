//! Read-only PC/SC discovery and UID capture. Attendance still uses authorized
//! SQLite commands; neither discovery nor this worker changes gym/card data.
use serde::Serialize;
use std::{
    collections::{BTreeMap, VecDeque},
    sync::{Arc, Mutex},
    time::Duration,
};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NfcReader {
    pub name: String,
    pub card_present: bool,
    pub uid: Option<String>,
    pub presentation_id: Option<String>,
    pub error: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NfcReaderSnapshot {
    pub state: String,
    pub message: String,
    pub readers: Vec<NfcReader>,
    pub scan_cursor: u64,
    pub recent_scans: Vec<NfcPresentation>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NfcPresentation {
    pub reader: String,
    pub uid: String,
    pub presentation_id: String,
    pub sequence: u64,
}

#[derive(Default)]
struct Presentations {
    cursor: u64,
    seen: BTreeMap<String, String>,
    recent: VecDeque<NfcPresentation>,
}
impl Presentations {
    fn observe(&mut self, readers: &[NfcReader]) {
        self.seen
            .retain(|name, _| readers.iter().any(|reader| &reader.name == name));
        for reader in readers {
            let (Some(uid), Some(presentation)) = (&reader.uid, &reader.presentation_id) else {
                continue;
            };
            if self.seen.get(&reader.name) == Some(presentation) {
                continue;
            }
            self.cursor += 1;
            self.seen.insert(reader.name.clone(), presentation.clone());
            self.recent.push_back(NfcPresentation {
                reader: reader.name.clone(),
                uid: uid.clone(),
                presentation_id: presentation.clone(),
                sequence: self.cursor,
            });
            if self.recent.len() > 64 {
                self.recent.pop_front();
            }
        }
    }
}

impl NfcReaderSnapshot {
    fn unavailable(message: String) -> Self {
        Self {
            state: "unavailable".into(),
            message,
            readers: Vec::new(),
            scan_cursor: 0,
            recent_scans: Vec::new(),
        }
    }
}

pub struct NfcReaderMonitor(Arc<Mutex<NfcReaderSnapshot>>);
impl NfcReaderMonitor {
    pub fn start() -> Self {
        let snapshot = Arc::new(Mutex::new(NfcReaderSnapshot {
            state: "checking".into(),
            message: "Checking for smart-card readers…".into(),
            readers: Vec::new(),
            scan_cursor: 0,
            recent_scans: Vec::new(),
        }));
        let weak = Arc::downgrade(&snapshot);
        let result = std::thread::Builder::new().name("armstrong-nfc".into()).spawn(move || {
            let mut device = None;
            let mut cards = CardTracker::default();
            let mut presentations = Presentations::default();
            loop {
                if weak.strong_count() == 0 { break; }
                let result = (|| {
                    if device.is_none() { device = Some(pcsc::Pcsc::open()?); }
                    device.as_mut().expect("PC/SC initialized").poll(&mut cards)
                })();
                let mut update = match result {
                    Ok(readers) => NfcReaderSnapshot {
                        state: if readers.is_empty() { "no_readers" } else { "connected" }.into(),
                        message: if readers.is_empty() {
                            "No PC/SC reader detected. Connect the reader and check its CCID driver. Keyboard readers can still use the card field.".into()
                        } else { "Smart-card reader connected. Tap a card.".into() },
                        readers,
                        scan_cursor: 0,
                        recent_scans: Vec::new(),
                    },
                    Err(error) => {
                        device = None;
                        cards = CardTracker::default();
                        NfcReaderSnapshot::unavailable(error)
                    }
                };
                presentations.observe(&update.readers);
                update.scan_cursor = presentations.cursor;
                update.recent_scans = presentations.recent.iter().cloned().collect();
                let Some(shared) = weak.upgrade() else { break; };
                if let Ok(mut value) = shared.lock() { *value = update; }
                drop(shared);
                std::thread::sleep(Duration::from_millis(250));
            }
        });
        if result.is_err() {
            if let Ok(mut value) = snapshot.lock() {
                *value = NfcReaderSnapshot::unavailable(
                    "Could not start NFC detection. Restart the app.".into(),
                );
            }
        }
        Self(snapshot)
    }

    pub fn snapshot(&self) -> Result<NfcReaderSnapshot, String> {
        self.0
            .lock()
            .map(|value| value.clone())
            .map_err(|_| "NFC detection unavailable. Restart the app.".into())
    }
}

#[derive(Default)]
struct CardTracker(BTreeMap<String, (Vec<u8>, NfcReader)>);
impl CardTracker {
    fn observe(
        &mut self,
        name: &str,
        present: bool,
        stamp: Vec<u8>,
        read: impl FnOnce() -> Result<String, String>,
    ) -> NfcReader {
        let cached = self.0.entry(name.into()).or_insert_with(|| {
            (
                Vec::new(),
                NfcReader {
                    name: name.into(),
                    card_present: false,
                    uid: None,
                    presentation_id: None,
                    error: None,
                },
            )
        });
        if !present || !cached.1.card_present || cached.0 != stamp {
            cached.1.uid = None;
            cached.1.presentation_id = None;
            cached.1.error = None;
        }
        cached.0 = stamp;
        cached.1.card_present = present;
        if present && cached.1.uid.is_none() {
            match read() {
                Ok(uid) => {
                    cached.1.uid = Some(uid);
                    cached.1.presentation_id = Some(uuid::Uuid::new_v4().to_string());
                    cached.1.error = None;
                }
                Err(error) => cached.1.error = Some(error),
            }
        }
        cached.1.clone()
    }
}

fn uid_response(response: &[u8]) -> Result<String, String> {
    if response.len() < 2 || response.len() > 34 {
        return Err("The reader returned an invalid card UID.".into());
    }
    let (uid, status) = response.split_at(response.len() - 2);
    if status != [0x90, 0x00] {
        return Err(format!(
            "This card or reader does not support NFC UID reading (status {:02X}{:02X}).",
            status[0], status[1]
        ));
    }
    if uid.is_empty() {
        return Err("The reader returned an empty card UID.".into());
    }
    // Preserve the reader's byte order, including leading zeroes. Never convert
    // to decimal or reverse it: previously linked IDs must remain unambiguous.
    Ok(uid.iter().map(|byte| format!("{byte:02X}")).collect())
}

fn pcsc_error(code: u32) -> String {
    let detail = match code {
        0x8010001D | 0x8010001E => {
            if cfg!(windows) {
                "Windows Smart Card service is stopped. Start Smart Card (SCardSvr) and reconnect the reader."
            } else {
                "Smart-card service is stopped. Install the CCID driver and start pcscd.socket."
            }
        }
        0x8010000B => {
            "The reader is busy in another application. Close that application and tap again."
        }
        0x8010000C | 0x80100069 => "The card was removed. Tap it again.",
        0x80100017 => "The reader was disconnected. Reconnect it.",
        0x80100065..=0x80100067 => {
            "The reader cannot read this card. Remove it and try a compatible NFC card."
        }
        _ => "Smart-card communication failed. Reconnect the reader and check its driver.",
    };
    format!("{detail} (PC/SC {code:08X})")
}

#[cfg(any(windows, target_os = "linux"))]
#[path = "native_nfc_pcsc.rs"]
mod pcsc;

#[cfg(not(any(windows, target_os = "linux")))]
mod pcsc {
    use super::*;
    pub struct Pcsc;
    impl Pcsc {
        pub fn open() -> Result<Self, String> {
            Err("Native smart-card detection is supported on Windows and Linux.".into())
        }
        pub fn poll(&mut self, _: &mut CardTracker) -> Result<Vec<NfcReader>, String> {
            Ok(Vec::new())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn captured_taps_survive_removal_and_the_buffer_is_bounded() {
        let mut cards = CardTracker::default();
        let mut queue = Presentations::default();
        let first = cards.observe("reader", true, vec![0], || Ok("0012ABEF".into()));
        queue.observe(std::slice::from_ref(&first));
        queue.observe(std::slice::from_ref(&first));
        assert_eq!(queue.cursor, 1);
        let empty = cards.observe("reader", false, vec![0], || panic!("No card"));
        queue.observe(&[empty]);
        assert_eq!(queue.recent[0].uid, "0012ABEF");
        assert_eq!(
            queue.recent[0].presentation_id,
            first.presentation_id.unwrap()
        );
        for number in 1..70 {
            let next = cards.observe("reader", true, vec![number], || Ok("NEXT".into()));
            queue.observe(&[next]);
        }
        assert_eq!(queue.cursor, 70);
        assert_eq!(queue.recent.len(), 64);
        assert_eq!(queue.recent.back().unwrap().sequence, 70);
    }
    #[test]
    fn uid_preserves_order_and_leading_zeroes_and_refuses_failed_apdus() {
        assert_eq!(
            uid_response(&[0, 0x12, 0xAB, 0xEF, 0x90, 0]).unwrap(),
            "0012ABEF"
        );
        for invalid in [&[][..], &[0x90, 0], &[1, 2, 0x63, 0], &[0; 35]] {
            assert!(uid_response(invalid).is_err());
        }
        assert!(uid_response(&[0x6A, 0x81])
            .unwrap_err()
            .contains("does not support"));
    }
    #[test]
    fn held_card_has_one_id_and_removal_rearms_same_card() {
        let mut tracker = CardTracker::default();
        let first = tracker.observe("reader", true, vec![0], || Ok("0012ABEF".into()));
        let held = tracker.observe("reader", true, vec![0], || {
            panic!("Held card must not be reread")
        });
        assert_eq!(first.presentation_id, held.presentation_id);
        let empty = tracker.observe("reader", false, vec![0], || panic!("No card"));
        assert!(empty.uid.is_none() && empty.presentation_id.is_none());
        let again = tracker.observe("reader", true, vec![0], || Ok("0012ABEF".into()));
        assert_ne!(first.presentation_id, again.presentation_id);
    }
    #[test]
    fn insertion_counter_catches_fast_retap_and_reader_errors_recover() {
        let mut tracker = CardTracker::default();
        let failed = tracker.observe("reader", true, vec![1], || Err("Busy".into()));
        assert!(failed.uid.is_none() && failed.presentation_id.is_none());
        let first = tracker.observe("reader", true, vec![1], || Ok("CARD".into()));
        assert!(first.error.is_none());
        let next = tracker.observe("reader", true, vec![2], || Ok("CARD".into()));
        assert_ne!(first.presentation_id, next.presentation_id);
        let other = tracker.observe("other reader", true, vec![2], || Ok("CARD".into()));
        assert_ne!(next.presentation_id, other.presentation_id);
    }
}
