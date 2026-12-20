# Privacy Policy

**Haultick is 100% local-first.**

- **No cloud storage:** All inventory items, purchase batches, sales records, and preferences are stored exclusively on your device in your local application data folder (`%AppData%\Haultick` on Windows or `~/Library/Application Support/Haultick` on macOS).
- **No accounts or telemetry:** Haultick does not require registration or include analytics, crash-reporting SDKs, or advertising. It never uploads your inventory, prices, sales, or notes.
- **Package tracking:** Haultick identifies carriers locally, without sending package data or checking shipment status in the background. Only when you click **Track Package** does it open an HTTPS link in your default browser. The browser shares the tracking number with the selected carrier or 17TRACK. Keep other details in Notes.
- **Optional update checks & external links:** By default, Haultick makes zero network requests on startup. If you click **Check for Updates** (or opt in to automatic update checks in **Settings → About & updates**), the installed app performs a read-only HTTPS request to GitHub Releases (`https://github.com/Dav1d17/Haultick`) to check for newer versions—no personal or inventory data is sent. Clicking Changelog, Releases, or Report a Bug opens the corresponding GitHub page in your default browser.
- **Safe diagnostics:** The optional **Copy Debug Info** button in Settings copies only non-sensitive metadata (app version, OS/architecture, schema version, and record counts)—never item names, notes, tracking numbers, or monetary amounts—and only to your local clipboard when you click it.
- **Sample inventory and recovery:** Haultick keeps sample inventory in memory until exit. Recovery history reads snapshots on this device. It does not upload backups or confirm that a manual copy is on a different device. Wiping includes the local snapshots and named checkpoints. Copies you exported or moved elsewhere remain under your control.
- **Full data control:** You can export your data anytime as JSON, CSV, or Excel (`.xlsx`), open the local data folder directly, or permanently wipe local data from Settings.
