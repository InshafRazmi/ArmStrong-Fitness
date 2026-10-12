//! Minimal WinSCard/pcsc-lite binding. Their ABIs differ: Linux uses C long
//! DWORDs and 33 ATR bytes; Windows uses 32-bit DWORDs and 36 ATR bytes.
use super::{pcsc_error, uid_response, CardTracker, NfcReader};
use std::{ffi::c_void, ptr};

#[cfg(windows)]
type Dword = u32;
#[cfg(windows)]
type Long = i32;
#[cfg(windows)]
type Handle = usize;
#[cfg(windows)]
type NativeChar = u16;
#[cfg(windows)]
const ATR_LENGTH: usize = 36;
#[cfg(target_os = "linux")]
type Dword = std::ffi::c_ulong;
#[cfg(target_os = "linux")]
type Long = std::ffi::c_long;
#[cfg(target_os = "linux")]
type Handle = std::ffi::c_long;
#[cfg(target_os = "linux")]
type NativeChar = u8;
#[cfg(target_os = "linux")]
const ATR_LENGTH: usize = 33;

#[repr(C)]
struct ReaderState {
    reader: *const NativeChar,
    user_data: *mut c_void,
    current_state: Dword,
    event_state: Dword,
    atr_len: Dword,
    atr: [u8; ATR_LENGTH],
}
#[repr(C)]
struct IoRequest {
    protocol: Dword,
    length: Dword,
}
type Establish =
    unsafe extern "system" fn(Dword, *const c_void, *const c_void, *mut Handle) -> Long;
type Release = unsafe extern "system" fn(Handle) -> Long;
type List =
    unsafe extern "system" fn(Handle, *const NativeChar, *mut NativeChar, *mut Dword) -> Long;
type Status = unsafe extern "system" fn(Handle, Dword, *mut ReaderState, Dword) -> Long;
type Connect = unsafe extern "system" fn(
    Handle,
    *const NativeChar,
    Dword,
    Dword,
    *mut Handle,
    *mut Dword,
) -> Long;
type Disconnect = unsafe extern "system" fn(Handle, Dword) -> Long;
type Transmit = unsafe extern "system" fn(
    Handle,
    *const IoRequest,
    *const u8,
    Dword,
    *mut IoRequest,
    *mut u8,
    *mut Dword,
) -> Long;

struct Api {
    #[cfg(target_os = "linux")]
    _library: libloading::Library,
    establish: Establish,
    release: Release,
    list: List,
    status: Status,
    connect: Connect,
    disconnect: Disconnect,
    transmit: Transmit,
}

#[cfg(windows)]
#[link(name = "winscard")]
extern "system" {
    fn SCardEstablishContext(
        scope: Dword,
        reserved1: *const c_void,
        reserved2: *const c_void,
        context: *mut Handle,
    ) -> Long;
    fn SCardReleaseContext(context: Handle) -> Long;
    fn SCardListReadersW(
        context: Handle,
        groups: *const NativeChar,
        readers: *mut NativeChar,
        length: *mut Dword,
    ) -> Long;
    fn SCardGetStatusChangeW(
        context: Handle,
        timeout: Dword,
        states: *mut ReaderState,
        count: Dword,
    ) -> Long;
    fn SCardConnectW(
        context: Handle,
        reader: *const NativeChar,
        mode: Dword,
        protocols: Dword,
        card: *mut Handle,
        protocol: *mut Dword,
    ) -> Long;
    fn SCardDisconnect(card: Handle, disposition: Dword) -> Long;
    fn SCardTransmit(
        card: Handle,
        send_pci: *const IoRequest,
        send: *const u8,
        send_len: Dword,
        recv_pci: *mut IoRequest,
        recv: *mut u8,
        recv_len: *mut Dword,
    ) -> Long;
}

impl Api {
    #[cfg(windows)]
    fn load() -> Result<Self, String> {
        Ok(Self {
            establish: SCardEstablishContext,
            release: SCardReleaseContext,
            list: SCardListReadersW,
            status: SCardGetStatusChangeW,
            connect: SCardConnectW,
            disconnect: SCardDisconnect,
            transmit: SCardTransmit,
        })
    }
    #[cfg(target_os = "linux")]
    fn load() -> Result<Self, String> {
        // Only the installed system PC/SC library is loaded. It is kept alive
        // for all function pointers and released after the context's Drop.
        unsafe {
            let library = libloading::Library::new("libpcsclite.so.1").map_err(|_| {
                "Install pcsclite and the CCID driver, then start pcscd.socket.".to_string()
            })?;
            let missing =
                |_| "The installed PC/SC library is incompatible. Reinstall pcsclite.".to_string();
            Ok(Self {
                establish: *library.get(b"SCardEstablishContext\0").map_err(missing)?,
                release: *library.get(b"SCardReleaseContext\0").map_err(missing)?,
                list: *library.get(b"SCardListReaders\0").map_err(missing)?,
                status: *library.get(b"SCardGetStatusChange\0").map_err(missing)?,
                connect: *library.get(b"SCardConnect\0").map_err(missing)?,
                disconnect: *library.get(b"SCardDisconnect\0").map_err(missing)?,
                transmit: *library.get(b"SCardTransmit\0").map_err(missing)?,
                _library: library,
            })
        }
    }
}

pub(super) struct Pcsc {
    api: Api,
    context: Handle,
}
impl Drop for Pcsc {
    fn drop(&mut self) {
        // The valid context was acquired from this API and is owned here.
        unsafe {
            (self.api.release)(self.context);
        }
    }
}
fn check(code: Long) -> Result<(), String> {
    if code == 0 {
        Ok(())
    } else {
        Err(pcsc_error(code as u32))
    }
}

impl Pcsc {
    pub(super) fn open() -> Result<Self, String> {
        let api = Api::load()?;
        let mut context = 0;
        // Output handle points to initialized native storage; reserved args null.
        check(unsafe { (api.establish)(2, ptr::null(), ptr::null(), &mut context) })?;
        Ok(Self { api, context })
    }

    fn readers(&self) -> Result<Vec<(String, Vec<NativeChar>)>, String> {
        let mut length = 0;
        // First call requests the size; the second supplies exactly that buffer.
        let code =
            unsafe { (self.api.list)(self.context, ptr::null(), ptr::null_mut(), &mut length) };
        if code as u32 == 0x8010002E {
            return Ok(Vec::new());
        }
        check(code)?;
        if !(2..=65_536).contains(&length) {
            return Err("Invalid PC/SC reader list.".into());
        }
        let mut buffer = vec![0; length as usize];
        check(unsafe {
            (self.api.list)(self.context, ptr::null(), buffer.as_mut_ptr(), &mut length)
        })?;
        if length as usize > buffer.len() {
            return Err("Invalid PC/SC reader list length.".into());
        }
        parse_readers(&buffer[..length as usize])
    }

    pub(super) fn poll(&self, cards: &mut CardTracker) -> Result<Vec<NfcReader>, String> {
        let names = self.readers()?;
        cards
            .0
            .retain(|name, _| names.iter().any(|entry| &entry.0 == name));
        let mut output = Vec::new();
        for (name, native) in names {
            let mut state = ReaderState {
                reader: native.as_ptr(),
                user_data: ptr::null_mut(),
                current_state: 0,
                event_state: 0,
                atr_len: 0,
                atr: [0; ATR_LENGTH],
            };
            // Timeout zero returns immediately. The name and state remain alive
            // for the call; every field follows the platform's native ABI.
            check(unsafe { (self.api.status)(self.context, 0, &mut state, 1) })?;
            let available = state.event_state & (0x0004 | 0x0008) == 0;
            let present = available && state.event_state & 0x0020 != 0;
            let atr_len = usize::try_from(state.atr_len).unwrap_or(usize::MAX);
            if atr_len > state.atr.len() {
                return Err("Invalid PC/SC card status.".into());
            }
            // The upper 16 bits count insertions/removals on supported drivers,
            // catching removal and same-card reinsertion between polls.
            let mut stamp = ((state.event_state >> 16) as u16).to_le_bytes().to_vec();
            stamp.extend_from_slice(&state.atr[..atr_len]);
            let mut card = cards.observe(&name, present, stamp, || self.uid(&native));
            if !available {
                card.error = Some("Reader unavailable. Reconnect it.".into());
            }
            output.push(card);
        }
        Ok(output)
    }

    fn uid(&self, reader: &[NativeChar]) -> Result<String, String> {
        let mut handle = 0;
        let mut protocol = 0;
        // Shared access and negotiated T=0/T=1. This never writes card memory.
        check(unsafe {
            (self.api.connect)(
                self.context,
                reader.as_ptr(),
                2,
                3,
                &mut handle,
                &mut protocol,
            )
        })?;
        struct Card<'a>(&'a Api, Handle);
        impl Drop for Card<'_> {
            fn drop(&mut self) {
                // Leave the card powered/unchanged, even if transmit fails.
                unsafe {
                    (self.0.disconnect)(self.1, 0);
                }
            }
        }
        let card = Card(&self.api, handle);
        let pci = IoRequest {
            protocol,
            length: std::mem::size_of::<IoRequest>() as Dword,
        };
        // ACS ACR122U API section 4.1: GET DATA, full UID, no card mutation.
        let command = [0xFF, 0xCA, 0x00, 0x00, 0x00];
        let mut response = [0u8; 258];
        let mut length = response.len() as Dword;
        check(unsafe {
            (self.api.transmit)(
                card.1,
                &pci,
                command.as_ptr(),
                command.len() as Dword,
                ptr::null_mut(),
                response.as_mut_ptr(),
                &mut length,
            )
        })?;
        if length as usize > response.len() {
            return Err("Invalid PC/SC response length.".into());
        }
        uid_response(&response[..length as usize])
    }
}

fn parse_readers(buffer: &[NativeChar]) -> Result<Vec<(String, Vec<NativeChar>)>, String> {
    if !buffer.ends_with(&[0, 0]) {
        return Err("Incomplete PC/SC reader list.".into());
    }
    let mut readers = Vec::new();
    for part in buffer
        .split(|unit| *unit == 0)
        .take_while(|part| !part.is_empty())
    {
        if readers.len() >= 32 {
            return Err("Too many PC/SC readers connected.".into());
        }
        #[cfg(windows)]
        let name = String::from_utf16(part).map_err(|_| "Invalid reader name.".to_string())?;
        #[cfg(target_os = "linux")]
        let name =
            String::from_utf8(part.to_vec()).map_err(|_| "Invalid reader name.".to_string())?;
        let mut native = part.to_vec();
        native.push(0);
        readers.push((name, native));
    }
    Ok(readers)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reader_names_are_bounded_and_terminated() {
        let names: Vec<NativeChar> = "ACS ACR122U\0Second reader\0\0"
            .bytes()
            .map(|byte| byte as NativeChar)
            .collect();
        let parsed = parse_readers(&names).unwrap();
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].0, "ACS ACR122U");
        assert_eq!(parsed[1].1.last(), Some(&0));
        assert!(parse_readers(&names[..names.len() - 1]).is_err());
        assert!(parse_readers(&[]).is_err());
    }
    #[test]
    fn platform_layout_matches_the_native_headers() {
        #[cfg(windows)]
        {
            assert_eq!(std::mem::size_of::<IoRequest>(), 8);
            assert_eq!(std::mem::size_of::<ReaderState>(), 64);
        }
        #[cfg(all(target_os = "linux", target_pointer_width = "64"))]
        {
            assert_eq!(std::mem::size_of::<IoRequest>(), 16);
            assert_eq!(std::mem::size_of::<ReaderState>(), 80);
        }
    }
}
