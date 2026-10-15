use super::*;
use base64::Engine;
use std::{fs, io::Write, path::PathBuf};

const MAX_PDF_BYTES: usize = 64 * 1024 * 1024;
// The desktop command supplies only the path selected by the native Save As dialog.
// No filesystem path or overwrite permission is accepted from the webview.
pub fn decode_report_pdf(encoded: &str) -> Result<Vec<u8>> {
    if encoded.len() > MAX_PDF_BYTES * 4 / 3 + 4 {
        return Err("This PDF is too large to export. Select a shorter report period.".into());
    }
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|_| "Invalid report PDF")?;
    if !bytes.starts_with(b"%PDF-")
        || !bytes[bytes.len().saturating_sub(1024)..]
            .windows(5)
            .any(|w| w == b"%%EOF")
    {
        return Err("Invalid report PDF".into());
    }
    Ok(bytes)
}
pub fn report_filename(value: &str) -> Result<String> {
    if value.is_empty()
        || value.len() > 160
        || !value.ends_with(".pdf")
        || !value
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c))
    {
        return Err("Use a valid PDF report filename".into());
    }
    Ok(value.to_string())
}
impl Store {
    pub fn save_report_pdf_at(&self, path: &Path, bytes: &[u8]) -> Result<Value> {
        if !path.is_absolute()
            || !path
                .extension()
                .is_some_and(|e| e.eq_ignore_ascii_case("pdf"))
        {
            return Err("Choose an absolute filename ending in .pdf".into());
        }
        let parent = path.parent().ok_or("Choose a report folder")?;
        let parent =
            fs::canonicalize(parent).map_err(|_| "The chosen report folder is unavailable")?;
        let target = parent.join(path.file_name().ok_or("Choose a PDF filename")?);
        if fs::symlink_metadata(&target).is_ok_and(|m| m.file_type().is_symlink() || !m.is_file()) {
            return Err("Choose a regular PDF file, not a link or directory".into());
        }
        if fs::canonicalize(&self.path).ok() == fs::canonicalize(&target).ok() && target.exists() {
            return Err("Reports cannot replace the application database".into());
        }
        if bytes.len() > MAX_PDF_BYTES || !bytes.starts_with(b"%PDF-") {
            return Err("Invalid report PDF".into());
        }
        let temporary = parent.join(format!(".armstrong-report-{}.tmp", id()));
        struct Cleanup(PathBuf);
        impl Drop for Cleanup {
            fn drop(&mut self) {
                let _ = fs::remove_file(&self.0);
            }
        }
        let cleanup = Cleanup(temporary.clone());
        let mut options = fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options
            .open(&temporary)
            .map_err(|e| format!("Could not create the PDF: {e}"))?;
        file.write_all(bytes)
            .and_then(|_| file.sync_all())
            .map_err(|e| format!("Could not save the PDF: {e}"))?;
        drop(file);
        replace_pdf(&temporary, &target)?;
        drop(cleanup);
        Ok(json!({"path":target}))
    }
}
#[cfg(not(windows))]
fn replace_pdf(from: &Path, to: &Path) -> Result<()> {
    fs::rename(from, to).map_err(|e| format!("Could not save the PDF: {e}"))
}
#[cfg(windows)]
fn replace_pdf(from: &Path, to: &Path) -> Result<()> {
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "kernel32")]
    extern "system" {
        fn MoveFileExW(from: *const u16, to: *const u16, flags: u32) -> i32;
    }
    let from: Vec<u16> = from.as_os_str().encode_wide().chain(Some(0)).collect();
    let to: Vec<u16> = to.as_os_str().encode_wide().chain(Some(0)).collect();
    if unsafe { MoveFileExW(from.as_ptr(), to.as_ptr(), 0x1 | 0x8) } == 0 {
        return Err(format!(
            "Could not save the PDF: {}",
            std::io::Error::last_os_error()
        ));
    }
    Ok(())
}
