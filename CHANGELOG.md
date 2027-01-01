# Changelog

All notable changes to Haultick are documented in this file.

## [1.2.1] - 2027-01-01

- Fix mixed RTL/LTR alignment in the Settings language selector so all languages align consistently with the active UI direction.
- Isolate mixed-script language names so parentheses and punctuation render cleanly in both RTL and LTR modes.

## [1.2.0] - 2027-01-01

- Add several products to one sale and set unit prices or item totals independently.
- Enter one sale total to split it by quantity and preview each item's share and profit.
- Enter fees once. Haultick distributes them by price, or by quantity for a free sale.
- Select a sale number in the Sales Log to see all its items together.
- Match items by Sale ID in CSV and Excel exports. Edit, return or refund individual items.

## [1.1.0] - 2026-12-28

- Choose the batch you sold from to see the actual cost and profit.
- Choose from 20 languages in Settings.
- Switch between Overview, Sales and Inventory in Management.
- Filter orders by fulfillment and payment, browse products by category and find overdue shipments.
- Give products a preset icon or a local image. Icons travel with JSON backups.
- Enter prices with up to three decimals. Purchase and per-unit sale calculations round after multiplication.
- Fix tracking searches, movement date searches and the compact sales count.

## [1.0.5] - 2026-12-22

- Compare profit, fees and refunds by day, month or year while keeping balances current.
- Find individual incoming shipments and separate variants by label or SKU.
- Review refunds, fee credits and damaged returns against the original sale before saving.

## [1.0.4] - 2026-12-20

- Try a sample shop without saving, then explore stock alerts and see how profit and cash differ.
- Edit an item or a specific purchase separately and undo the last change from Quick Actions.
- Preview local recovery history and keep business snapshots through theme and layout changes.

## [1.0.3] - 2026-12-19

- Reserve incoming units and record payment separately from fulfillment.
- Review moving-average costs and verify backups before restoring.
- Keep unsaved drafts and find shipments by copied tracking number.

## [1.0.2] - 2026-12-18

- Preview changes before downloading.
- Read highlights offline after installing.
- Open full release notes from Settings.

## [1.0.1] - 2026-12-18

- Detect seven carriers offline for orders marked On the Way.
- Change the carrier or copy the tracking number.
- Open the tracking page in your browser, with 17TRACK as a fallback.

## [1.0.0] - 2026-12-18

### Added
- **Initial Haultick v1.0.0 release:** Fresh **Haultick** brand identity, original geometric vector mark and multi-size Windows/macOS icons, and cohesive Light/Dark Indigo + Emerald design system.
- **"On the Way" / In-Transit Stock:** Mark purchase and restock batches as `In Stock` or `On the Way` with optional `Expected Date` and copyable `Tracking / Note`.
  - Exact integer minor-unit accounting: `Total Spent` and `Net Cash` (net of fees) include paid incoming batches, `Qty Left` counts delivered stock, and `Stock Value Left + In-Transit Value + COGS === Total Spent` reconciles to the exact minor unit.
  - One-click **Delivered** action on single-shipment item rows and individual batch rows inside the Item Detail Drawer, with `Ctrl+Z` Undo support.
  - `On the Way` filter chip and tracking-note search in `Management → Items & Costs` and `Ctrl+K` Quick Actions.
  - `.csv` (UTF-8 BOM with formula-injection protection) and `.xlsx` exports include `Delivery Status`, `Expected Date`, `Delivered Date`, and `Tracking / Note`.
- **Top 30 Global Currencies:** Searchable currency combobox in Settings (`Display currency (symbol only — no FX conversion)`) supporting the top 30 ISO 4217 currencies with fixed `×100` minor-unit precision across all currencies (including `JPY`, `KRW`, `CLP`) and `dir="ltr"` numeric isolation for mixed Hebrew/English UI.
- **GitHub Releases Auto-Updater:** Built-in `electron-updater` integration in **Settings → About & updates** with manual **Check for Updates**, optional opt-in launch checks, download progress bar, safe user-triggered **Restart & Install** (with `before-quit` save flush), and clean portable-mode guard linking to GitHub Releases.
- **Windows NSIS Installer + Portable builds:** Per-user `Haultick-Setup-1.0.0.exe` (`deleteAppDataOnUninstall: false`), `.blockmap`, `latest.yml`, `Haultick-Portable-1.0.0.exe`, and `SHA256SUMS.txt`.
- **Security & reliability hardening:** Strict production CSP (`default-src 'none'`, `script-src 'self'`, `connect-src 'none'`), `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, strict GitHub origin allowlist for external links, `setPermissionCheckHandler`, Windows `EPERM`/`EBUSY` atomic-write retry, resilient snapshot recovery, and safe one-time copy-only migration for upgrading local legacy `Stackwell` saves.
