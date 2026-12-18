# Haultick

Desktop app for keeping track of what you buy, orders still on the way, and your actual profit after fees. All data stays on your PC with no account or cloud sync. Built with Electron, React, TypeScript, Vite, and Tailwind CSS.

<!--
Screenshots (optional): add your own captures at these paths and uncomment below:
![Haultick Dashboard (Light)](docs/screenshots/dashboard-light.png)
![Haultick Management (Dark)](docs/screenshots/management-dark.png)
-->

## Features

- Two main views: `Dashboard` for totals, charts, and stock alerts, and `Management` for a split view of your items and sales log (plus a `Settings` panel).
- Integer math instead of floats: prices, shipping, fees, COGS, stock value, and profit are stored as whole numbers (x100) with `BigInt` rounding, so `Stock Value Left + In-Transit Value + COGS` always matches `Total Spent` without rounding drift.
- "On the Way" batches: mark purchases or restocks as still shipping, with an optional ETA and tracking note. They count toward `Total Spent` and `Net Cash`, stay out of sellable `Qty Left` until delivered, and show up separately under `In-Transit Value`. You can mark them delivered in one click (and undo with `Ctrl+Z`).
- 30 display currencies: searchable picker in Settings covering the top 30 ISO 4217 currencies (USD, EUR, GBP, JPY, ILS, and 25 others). It changes the symbol only (no exchange-rate conversion) and keeps 2 decimal places across all currencies.
- Keyboard shortcuts: `Ctrl+I` / `Alt+N` to add stock, `Ctrl+J` / `Alt+S` to log a sale (total or per-unit, bundles, and past-deal presets), `/` to search, `Ctrl+K` for quick actions, and `Ctrl+Z` to undo.
- Hebrew + English support: mixed RTL/LTR text works with `dir="auto"` while numbers stay `dir="ltr"`. Includes light, dark, and system themes, CSV export (UTF-8 BOM, Excel formula-injection safe), and `.xlsx` export.
- Local backups: atomic file saves with retries, 20 rolling backup snapshots, automatic backups before schema upgrades, and manual JSON export/import.

## Privacy

Everything is stored on your computer. There are no accounts, no cloud sync, no analytics, and no tracking (see [PRIVACY.md](PRIVACY.md)). If you check for updates, the app only pulls public release info from GitHub Releases and never sends your inventory data.

## Installer vs. Portable (Windows x64)

- `Haultick-Setup-1.0.0.exe` (recommended): Installs per-user with no admin prompt. Adds Start Menu and Desktop shortcuts and supports in-app updates.
- `Haultick-Portable-1.0.0.exe`: Standalone exe that runs without installing from any folder or USB drive.

Both versions use the same save folder (`%AppData%\Haultick` on Windows, `~/Library/Application Support/Haultick` on macOS), so switching between them keeps your data. Fresh installs with no existing save file start completely blank.

> Note: Builds are unsigned right now, so Windows SmartScreen may show a "Windows protected your PC" warning the first time you run them. Click **More info > Run anyway**. You can verify the files using `SHA256SUMS.txt` on the release page.

## How Updates Work

- **Installed build (`Haultick-Setup-*.exe`):** Open **Settings > About & updates** and click **Check for Updates** (or turn on automatic checks on launch). When a new version is out on [GitHub Releases](https://github.com/Dav1d17/Haultick/releases), you can download it inside the app and click **Restart & Install** whenever you're ready. It won't force-restart on its own, and pending saves are flushed before it closes.
- **Portable build (`Haultick-Portable-*.exe`):** In-app updates are turned off in portable mode. Grab the latest `Haultick-Portable-x.y.z.exe` from [GitHub Releases](https://github.com/Dav1d17/Haultick/releases).

## Local Development & Building

Requires Node.js 22+ (or 24) and pnpm 10+.

```bash
# Install dependencies
pnpm install

# Typecheck and run unit tests
pnpm typecheck
pnpm test

# Build renderer, Electron main/preload, and icons
pnpm build

# Package Windows installer, portable exe, blockmap, latest.yml, and SHA256SUMS.txt into dist/
pnpm dist:win

# Package portable exe only
pnpm portable
```

## License

Released under the [MIT License](LICENSE).
