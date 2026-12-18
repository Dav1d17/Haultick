# Haultick

Desktop app for keeping track of what you buy, orders still on the way, and your actual profit after fees. All data stays on your PC with no account or cloud sync. Built with Electron, React, TypeScript, Vite, and Tailwind CSS.

<!--
Screenshots (optional): add your own captures at these paths and uncomment below:
![Haultick Dashboard (Light)](docs/screenshots/dashboard-light.png)
![Haultick Management (Dark)](docs/screenshots/management-dark.png)
-->

## Features

- **Focused two-view workspace:** `Dashboard` for live KPIs, category/monthly charts, and stock alerts; `Management` for resizable split-pane `Items & Costs` and `Sales Log`, plus a clean `Settings` drawer.
- **Exact integer minor-unit accounting:** Every price, shipping charge, sale fee, COGS, stock value, and profit figure is stored and computed in exact integer minor units (`×100`) with cumulative `BigInt` rounding—so `Stock Value Left + In-Transit Value + COGS === Total Spent` reconciles to the exact unit with zero floating-point drift.
- **"On the Way" / In-Transit Stock:** Mark any purchase or restock batch as **On the Way** with an optional expected arrival date and copyable tracking note. Paid incoming hauls count toward `Total Spent` and `Net Cash`, stay out of sellable `Qty Left` until arrival, and reconcile separately as `In-Transit Value`. Mark shipments delivered in one click with instant `Ctrl+Z` Undo.
- **Top 30 global display currencies:** Searchable currency selector in Settings supporting the top 30 global ISO 4217 currencies (including `USD`, `EUR`, `GBP`, `JPY`, `ILS`, and 25 more — display symbol only with no FX conversion and fixed 2-decimal precision across all currencies).
- **Fast reseller entry & shortcuts:** `Ctrl+I` / `Alt+N` to add stock, `Ctrl+J` / `Alt+S` to record a sale (Total or Per-unit mode with exact bundle preservation and past-deal chips), `/` to search, `Ctrl+K` for Quick Actions, and `Ctrl+Z` to undo.
- **Bilingual & accessible:** Full mixed Hebrew/English (`dir="auto"` text + `dir="ltr"` numeric isolation), Light/Dark/System themes, UTF-8 BOM CSV (with Excel formula-injection protection), and styled multi-sheet Excel (`.xlsx`) exports.
- **Safe local storage:** Atomic writes with retry resilience, 20 auto-rotated rolling backup snapshots, automatic pre-migration backups on schema upgrades, and JSON backup/restore.

## Privacy

Haultick is **100% local-first — no cloud storage, no accounts, no analytics, and no tracking**. Your inventory lives exclusively on your machine (see [PRIVACY.md](PRIVACY.md)). Optional in-app update checks only fetch public release metadata from GitHub Releases when you click **Check for Updates** (or opt in to launch checks) and never transmit inventory data.

## Installer vs. Portable (Windows x64)

- **`Haultick-Setup-1.0.0.exe` (Recommended):** Per-user Windows installer (no administrator / UAC prompt required). Creates Start Menu and Desktop shortcuts and supports seamless in-app auto-updates.
- **`Haultick-Portable-1.0.0.exe` (No-install):** Single standalone executable you can run from any folder or USB drive.

Both builds share the same local data folder (`%AppData%\Haultick` on Windows, `~/Library/Application Support/Haultick` on macOS), so switching between portable and installed keeps your saved data intact. Brand-new installs with no existing save file start 100% blank.

> **Windows SmartScreen note:** Community releases are currently unsigned. On first launch, Windows SmartScreen may show a "Windows protected your PC" prompt—click **More info → Run anyway** (and you can verify the download against `SHA256SUMS.txt` on the release page).

## How Auto-Updates Work

- **Installed build (`Haultick-Setup-*.exe`):** Open **Settings → About & updates** and click **Check for Updates** (or optionally enable automatic read-only checks on launch). When a newer version is published on [GitHub Releases](https://github.com/Dav1d17/Haultick/releases), Haultick lets you download it with a live progress bar and click **Restart & Install** when ready. Haultick never force-restarts while you are working, flushes all pending saves before quitting, and keeps all local inventory and snapshots untouched.
- **Portable build (`Haultick-Portable-*.exe`):** In-app auto-updates are disabled in portable mode; download the newer `Haultick-Portable-x.y.z.exe` directly from [GitHub Releases](https://github.com/Dav1d17/Haultick/releases).

## Local Development & Building

Requirements: Node.js 22+ (or 24) and pnpm 10+.

```bash
# Install dependencies
pnpm install

# Typecheck & run unit tests
pnpm typecheck
pnpm test

# Build renderer + Electron main/preload + icons
pnpm build

# Package Windows NSIS installer, Portable .exe, blockmap, latest.yml & SHA256SUMS.txt into dist/
pnpm dist:win

# Package Portable .exe only
pnpm portable
```

## License

> **Note for repository owner:** Confirm and add a `LICENSE` file (for example, MIT) in the repository root before publishing `v1.0.0`.
