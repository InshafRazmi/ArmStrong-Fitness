# ACR122U reader setup

The connected reader is **ACS ACR122U**, USB `072f:2200`. It communicates through
PC/SC rather than typing like a keyboard. The published 0.1.12 app has only the
keyboard input path; the reader fix must be included in a new desktop build.

The updated app detects compatible PC/SC readers, shows their actual names and
connection errors under **Settings → NFC reader**, and offers a read-only test.
Tap a card after selecting **Test reader**; its uppercase hexadecimal UID
appears without recording attendance. Keyboard readers remain supported.

**NFC Attendance** records a physical tap through the existing authorized
member/staff attendance command. A held card has one request identity; removing
and presenting it again creates a new identity. Returning to the page while the
same card is held replays its saved receipt. Native bounce suppression remains
in effect. Link the physical UID to a member or staff profile before attendance.
Use **Scan card** in Members, Staff or Add existing member to capture it.
UID bytes retain their original order and leading zeroes. Existing hand-entered
IDs are never automatically converted or reassigned.

## Windows

1. Connect the reader directly to USB. In Device Manager, check **Smart card
   readers** for the ACR122U/ACS reader and resolve any driver error. Use Windows
   Update or the [manufacturer's reader drivers](https://www.acs.com.hk/en/products/3/acr122u-usb-nfc-reader/).
2. If Armstrong reports that the Smart Card service is stopped, open Services
   and start **Smart Card** (`SCardSvr`). Administrator PowerShell can also run
   `Start-Service SCardSvr`.
3. Open a desktop build containing the fix, then **Settings → NFC reader**.
   The reader name must appear as Connected. Select **Test reader** and tap a
   compatible NFC card. A successful USB enumeration alone does not prove a card
   can be read.
4. Link the captured card ID to the correct profile, then test attendance.

The application uses the built-in Windows `winscard.dll`; it does not require
Python, pcscd, libnfc, a Linux driver, or a keyboard-emulation helper on Windows.
The reader's Windows driver and Smart Card service still need to work on that
Windows computer. Linux setup does not configure them remotely.

## Arch Linux hardware check

```sh
sudo pacman -S --needed pcsclite ccid
sudo systemctl enable --now pcscd.socket
```

From `Client/`, the native read-only probe uses exactly the desktop's reader
implementation and prints changes for 30 seconds:

```sh
cargo run --manifest-path src-tauri/Cargo.toml --locked --example nfc_probe
```

Tap a card, leave it briefly, remove it, then tap again. The UID should match
on both taps; the presentation ID should change after removal, and remain stable
while held. This probe reads no gym database and records no attendance. Close
other NFC tools if the reader reports busy. A desktop sandbox can also block
the PC/SC socket; run the probe from a normal local terminal.

## Implementation references

- [ACS ACR122U API, section 4.1](https://downloads.acs.com.hk/drivers/en/API-ACR122U-2.03.pdf): read UID with `FF CA 00 00 00` and require response status `90 00`.
- [Windows reader/card access](https://learn.microsoft.com/en-us/windows/win32/secauthn/smart-card-and-reader-access-functions): native enumeration, status, connection and transmit.
- [pcsc-lite API](https://pcsclite.apdu.fr/api/group__API.html): Linux equivalents and platform differences.
