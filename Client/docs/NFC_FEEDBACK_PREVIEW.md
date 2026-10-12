# Local NFC animation and sound preview

From `Client/`, run:

```sh
npm run feedback:preview
```

Open <http://127.0.0.1:4174/feedback.html>. No credentials are required.
Click **Test member check-in**, **Test member check-out**, **Test staff check-in**
or **Test staff check-out**. Each button replays the desktop app's green
confirmation/check animation and two-note chime using their shared source.
The page waits for audio to unlock on the first click. It reports unavailable
sound and respects the system's reduced motion setting.

This is a visual/audio test page. It does not read or save gym records, simulate
synchronization, contact the API or require a card reader. Turn up the device
volume and allow browser sound. The page serves only on localhost; stop it with
Ctrl+C. Its entry point is excluded from normal browser/desktop builds, and the
packaged frontend check rejects preview UI in production bundles.

Browser preview does not confirm sound output from a physical NFC scan in the
Windows webview. Use the installed desktop for that separate acceptance check.
