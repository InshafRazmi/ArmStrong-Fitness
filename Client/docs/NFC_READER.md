# ACR122U reader setup

The connected reader is **ACS ACR122U**, USB `072f:2200`. It communicates through
PC/SC rather than typing like a keyboard. Versions 0.1.13 and 0.1.14 include
native PC/SC reader support. Published and verified Windows version
[0.1.15](https://github.com/InshafRazmi/ArmStrong-Fitness/releases/tag/v0.1.15)
adds attendance on every page. Published 0.1.14 remains unchanged.

The updated app detects compatible PC/SC readers, shows their actual names and
connection errors under **Settings → NFC reader**, and offers a read-only test.
Tap a card after selecting **Test reader**; its uppercase hexadecimal UID
appears without recording attendance. Keyboard readers remain supported.

## Reusing a member's card

To release a card from a current member, clear the NFC card ID in **Edit member**
and click **Save member**. The same card can then be assigned to another member.
Permanently deleting a member also releases the card; archiving alone keeps it
reserved. Saved attendance, payments and the original card links stay attached
to the original member.

The member-card reuse correction upgrades native SQLite to schema 13. It also
releases cards reserved by earlier permanent deletions, without changing stored
profiles, history or pending sync requests. Deploy the matching server validation
and upgrade all desktops sharing the gym before reusing a deleted member's card.
Older desktops cannot open a schema-13 database. No PostgreSQL schema change is
required. The existing v0.1.19 installer predates this correction.
Published [Windows v0.1.20](https://github.com/InshafRazmi/ArmStrong-Fitness/releases/tag/v0.1.20)
includes the correction, and live API health confirms `memberCardReuseVersion: 1`.

## Attendance scanning

In the updated app, leave **Dashboard** or any other page open and tap the card.
The signed-in app records attendance through the existing authorized member/staff
command, updates the current records and shows the person's name and check-in/out
confirmation over the current page. Sound plays when the audio device/browser
permits it. Connection status is shown on **NFC Attendance** and under
**Settings → NFC reader**. PC/SC taps do not change the selected page or steal
focus from forms/search.

A held card has one request identity; removing and presenting it again creates a
new identity. Navigation does not replay held cards. After a saved NFC check-in
or check-out, further taps for that person within two minutes show **NFC already
tapped** without saving another attendance event. Ignored taps do not restart the
timer; the next tap is accepted at two minutes. The guard survives app restarts
and midnight, and each member/staff person has their own timer.
Link the physical UID to a member or staff profile before attendance.
Use **Scan card** in Members, Staff or Add existing member to capture it.
UID bytes retain their original order and leading zeroes. Existing hand-entered
IDs are never automatically converted or reassigned.

**Scan card** and **Test reader** take priority over attendance: their taps only
fill the card field. Closing the form or returning to Dashboard cannot turn that
same tap into attendance. Lift the card and tap again for attendance. Unknown
cards show an error without saving an attendance event. Attendance stops when
the account is locked, signed out or lacks write access; pre-login taps are not
replayed after sign-in. Keep the app running and signed in for normal scanning.

Keyboard/HID readers retain their existing card-field entry on **NFC Attendance**
and card capture forms. The attendance page also retains manual member/staff
selection and typed card IDs.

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
