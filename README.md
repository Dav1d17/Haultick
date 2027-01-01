<h1 align="center">
  <img src="docs/images/haultick.png" width="100%" alt="Haultick — Inventory and profit for resellers">
</h1>

<p align="center">
  <a href="https://github.com/Dav1d17/Haultick/releases/download/v1.2.0/Haultick-Setup-1.2.0.exe">
    <img src="docs/images/download-windows.svg?v=1.2.0" width="212" height="52" alt="Download Haultick v1.2.0 for Windows (Setup EXE)">
  </a>
  &nbsp;&nbsp;
  <a href="#macos">
    <img src="docs/images/download-macos.svg?v=1.2.0" width="212" height="52" alt="Install Haultick v1.2.0 for macOS (universal)">
  </a>
</p>

<p align="center">
  <a href="#showcase">Showcase</a> &nbsp; · &nbsp;
  <a href="#features">Features</a> &nbsp; · &nbsp;
  <a href="#macos">macOS</a> &nbsp; · &nbsp;
  <a href="#windows">Windows</a> &nbsp; · &nbsp;
  <a href="https://github.com/Dav1d17/Haultick/releases">Releases</a> &nbsp; · &nbsp;
  <a href="#development">Development</a>
</p>

**Haultick** helps resellers track inventory, incoming orders, and profit after fees on Windows and macOS. Your inventory stays on your computer. No account or cloud sync required.

**[New in v1.2.0](https://github.com/Dav1d17/Haultick/releases/tag/v1.2.0)** · Sell several products in one sale. Set prices separately or enter one total and split it by quantity.

## Showcase

### See where your money went

Why is profit higher than net cash? In this sample shop, the **Dashboard** shows **$4,256.74** in profit. The shop has **$1,362** tied up in unsold stock and **$218** in transit, leaving **$2,676.74** in net cash.

![Light dashboard with monthly revenue and profit, category comparisons, top sellers, and stock alerts](docs/images/dashboard-light.png)

### Work through orders and sales side by side

In **Management**, search for an item or tracking note on the left while you check sales on the right. Drag the divider to give either list more room. Select **On the Way** to see which orders are due.

![Dark management view showing inventory, restocks, and a sales log with costs, fees, and profit per sale](docs/images/management-dark.png)

### From restock to resale

| Track an incoming order | Check a bundle deal |
| --- | --- |
| Only **2 canvas totes** are left. The next 8 are already paid for. Select **Mark Delivered** when they arrive to add them to available stock. | Two pairs of shoes sell for **$188**. After **$97** in stock costs and **$14.10** in fees, the sale earns **$76.90** at a **40.9%** margin. |
| ![Canvas Tote purchase batches with an expected delivery date, tracking note, and sales history](docs/images/item.png) | ![Record sale form showing the two-pair price, selling fees, break-even amount, and profit](docs/images/sale.png) |

*All four screenshots use fictional inventory and sales. A new installation starts empty.*

## Features

- **Management views.** Overview keeps inventory and sales side by side. Sales filters orders by readiness, outstanding payments and adjustments. Inventory filters products by category and stock status, and shows individual incoming or overdue shipments. Searches and filters stay in place when switching tabs. Press `/` to search.
- **Item icons.** Open **Add item** or **Edit item** and expand **Item icon**. Choose a preset or upload a PNG, JPEG or WebP up to 8 MB. Haultick keeps an 80 × 80 thumbnail in your local inventory and JSON backup.
- **Three-decimal prices.** Enter up to three decimal places. Two units at 26.285 total 52.57. Purchases keep the entered precision for unit cost and shipping. Sales, fees, refunds and other settled amounts are saved to the nearest cent.
- **Purchases and restocks.** Record unit costs, shipping, and extra expenses by batch. Set a low-stock alert for each item and add an expected date or tracking note to incoming orders.
- **Package tracking.** Enter a tracking number in **Tracking / Note**. Haultick suggests a carrier offline. Change it in the batch form, copy the number, or click **Track Package** to open the carrier’s site in your browser. Unrecognized numbers use 17TRACK.
- **Multi-item sales.** In **Record sale**, choose a product and select **+ Add item**. Use **By item** for separate unit prices or item totals. **Sale total** divides one amount by quantity. Fees are shared by price, or by quantity if the total is zero. Select the sale number in the log to show all linked items. Edits, duplicates, deletions and returns apply to the selected item.
- **Sales and margins.** Enter a bundle total or a per-unit price, reuse a past deal, and see the break-even amount before saving. Filter sales by channel or date.
- **Reports.** Compare spending, revenue, and profit by category. Select a category to see its items, or switch years to compare monthly performance.
- **Display options.** Choose light, dark, or system mode. Mix Hebrew and English in item names and notes. Pick from 30 display currencies, with totals shown to two decimal places. Changing the symbol doesn't convert prices.
- **Exports and backups.** Export a UTF-8 CSV with formula-injection protection or a multi-sheet Excel workbook. Save and restore a full JSON backup. Haultick saves files atomically with retries, keeps 20 rolling snapshots, and creates a backup before upgrading the data format.

<details>
<summary><strong>How costs and profit are calculated</strong></summary>

Haultick stores money as whole numbers in hundredths of a currency unit. It uses cumulative `BigInt` rounding to allocate costs across sales, so selling the last unit accounts for any rounding remainder.

- **Total spent** = stock value left + in-transit value + net cost of goods sold (COGS) + write-offs
- **Profit so far** = earned revenue after refunds − fees after credits − net COGS − write-offs
- **Net cash** = payments collected after repayments − fees paid after credits − total spent

A paid shipment reduces net cash immediately. Starting with v1.0.3, new inventories use moving-average costs. Existing inventories keep their lifetime average until you confirm the change.

#### Moving average and reservations

Under **Settings → Language**, choose from 20 interface languages. This preference stays on the device. Names, notes and the selected currency are preserved.

New inventories use format 4. An in-stock purchase enters the cost pool on its receipt date, or the purchase date for an immediate receipt. The moving average includes shipping and the remaining cost of stock on hand. Automatic sales take the oldest available units first and assign cost from that pool. Later receipts leave earlier profit alone. Backdated corrections that change an existing sale show their impact before saving. Reports use the fulfillment month. Sales Log date filters select orders by order date by default.

**Selling from a particular batch.** In Sales, choose a product and use **Sell from** to select a received batch. You can also open the product in Inventory and choose **Sell from this batch**. For an earlier ordinary sale, open it in Sales and change the selection. Each product in a sale can use its own batch. To sell the same product from two batches, record separate sales. Reserved units are unavailable, and preorders use automatic costing. Returned sellable units go back to their original batch at their recorded cost.

Selected units carry the batch cost including shipping and are excluded from the moving average from receipt. This can change earlier automatic sales for that product. Review the impact before saving.

On the same day, new events follow their saved sequence. Imported events without a sequence come first, with receipts before orders and ties by record ID. Review dates before conversion. For each reservation, Haultick proposes incoming batches by earliest expected date, then purchase date and ID. Receipts fill reservations in order. Use **Receive part** in item details for a partial shipment.

A two-unit order for $50 with one $10 unit delivered and one $30 unit incoming earns $25 on the first unit. If paid in full, the other $25 is an advance. Profit is $15 and cash is $10. Receiving the second unit holds it for the order. Open the order in **Sales Log** to record fulfillment. Final profit and cash are both $10.

- Choose paid or unpaid for split orders and preorders. Record full collection once. Fees move with payment. Revenue and selling fees count toward profit as units are fulfilled.
- If delivery fails, leave the order open or cancel the unfulfilled balance. Paid cancellation records the corresponding repayment and assumes those fees were credited. Use it only after both happen. Haultick never transfers money. Previously fulfilled units stay sold.
- **Copy** and both searches support formatted tracking IDs. Closing a changed form offers **Keep editing**. Use **Ctrl+Z** for the last saved change.

</details>

### Reseller tools

Choose **Today**, **This month**, **This year** or **All time** on Dashboard. Spending follows purchases. Earnings, fees and profit follow fulfillments and adjustments in the local calendar. **View movements** shows which lines counted. In Management, **Sale filters → Date basis** switches between order dates and dashboard movements. The year selector controls only the annual chart. Cash, stock and holds remain current. Excel and CSV include all records plus the selected dashboard period across all items. Management searches do not limit exports.

Use **On the Way** to review individual batches, earliest expected first. Undated shipments appear last. Select the row to edit that purchase, or receive all or part of it. Tracking detection happens locally.

To keep a different size or color separate, enter the same product name and choose **Create variant**. Give it a label or a unique SKU. Choose **Restock existing item** to add to the same stock and cost pool. SKU comparison ignores surrounding spaces and letter case. Leading zeros are preserved.

From a paid sale, select **More → Returns & refunds**. Finish or cancel open reservations first. Enter the amount actually repaid and any fee credit. The repayment and return share a date. The earliest fulfilled units come back first at their original assigned cost. A damaged return writes off that cost. A refund alone leaves stock unchanged. Review the effect and confirm. Haultick never transfers funds. Use **Correct latest adjustment** to replace that entry or Undo immediately after saving.

The first batch-specific sale, icon or purchase with a third decimal requires confirmation to move to format 6. This preserves the current costing method. Older apps cannot open format 6. The first variant, SKU or return on format 4 requires confirmation to move to at least format 5. Earlier versions cannot read format 5. The original file is checkpointed and verified before replacement. Legacy costing has a separate review. See the [reseller tools guide](docs/phase-c-review.md) for rollback and limitations.

### Everyday work

- From an empty Dashboard, **Try sample inventory** opens a temporary shop. **Exit sample** or close the app to discard all sample entries. The real inventory, its Undo and its backup reminders stay separate. **Restore backup** opens the same review as Settings.
- Dashboard totals cover all time. Open **Profit so far** or **Net cash** to see what counts. The year changes only Monthly Performance. Tab to the chart, then use arrow keys, Home or End. **Table** lists all twelve months.
- Choose the alert or incoming link for a filtered list. A product can have several incoming purchase batches. **Mark delivered** receives one batch. **Choose shipment** opens a choice when several are pending. Held units stay reserved. In compact windows, switch between Items & Costs and Sales Log above the list. Widen the window to return to the saved split.
- Open an item and choose **Edit item** for its name, category or alert. **Edit purchase** changes only that purchase. If a new name matches an item, choose whether to restock it or keep editing the name.
- Category suggestions are optional. Removing a suggestion leaves assignments intact. Settings previews renaming, merging and reassignment, including the effect on past reports. Blank categories appear as **Uncategorized**. A user category with the same label is marked as custom.
- In Sales Log, use **More** for Duplicate or Delete. Orders retain payment and fulfillment history. Correct the order or cancel its unfulfilled balance. Use **Ctrl+K** and search for Undo after the notification disappears. Undo lasts one change in the current session.

### Backups and changing cost policy

Existing inventories keep their original figures. **Review moving average** compares the two methods before enabling new sales. Check undated receipts, historical advance payments and orders that still need fulfillment. If a transaction has no matching purchase, correct the missing purchase or date first. Cancel to keep the current policy. Applying the change preserves the original records and creates a verified pre-migration file in **Settings → Open data folder → snapshots**. Older versions cannot read format 4.

Use **Export JSON** for a complete copy and **Verify backup** to check a file without replacing anything. Exports try compact JSON when needed. The limit is 25 MiB (26,214,400 UTF-8 bytes). For an older oversized file, keep the original and remove only JSON formatting whitespace from a copy with a trusted offline tool. Limit that attempt to 32 MiB, then verify the copy. If compact JSON still exceeds 25 MiB, keep the original and copy the whole data folder with Haultick closed. CSV and Excel cannot restore a profile.

To roll back, use immediate Undo or **Restore JSON** in this build and select the matching `pre-migration-v*` file before reopening an older build. Check the preview first. Restore replaces settings and records, clears Undo and saves the previous profile as `pre-restore-*`. Named checkpoints are separate from the 20 rotating snapshots and are removed by **Wipe all data**. Save a verified external copy before replacing records.

#### Recovery history

Open **Settings → Recovery history**. **Preview** reads a local copy without changing the inventory or backup reminder. **Restore** compares it with the open shop. Check the dates, counts, currency and cost policy before choosing **Replace inventory**. A damaged or incompatible copy cannot be selected for replacement. Keep a separate verified JSON copy on another device.

Haultick keeps 20 prior business states. Purchases, sales, product details, category suggestions, conversions and restores can rotate them. Theme, currency, layout, default alert, launch check and reminder changes still save without rotating history. Named checkpoints have separate limits of 50 before restores and 50 before migrations. Existing checkpoints are never automatically evicted. At the limit, verify and archive older named copies outside the app folder, close Haultick, and move those files out of **snapshots** before retrying. **Settings → Danger zone → Wipe all data** removes local records, settings, rolling snapshots, named checkpoints and damaged inventory copies. It cannot remove files you saved elsewhere.

### Keyboard shortcuts

| Action | Windows |
| --- | --- |
| Add stock | `Ctrl+I` or `Alt+N` |
| Record a sale | `Ctrl+J` or `Alt+S` |
| Search | `/` |
| Open quick actions | `Ctrl+K` |
| Undo the last change | `Ctrl+Z` |

## Privacy

Everything is stored on your computer. There are no accounts, no cloud sync, no analytics, and no tracking (see [PRIVACY.md](PRIVACY.md)). If you check for updates, the app only pulls public release info from GitHub Releases and never sends your inventory data.

## macOS

The macOS build is ad-hoc signed and has no Apple notarization, so macOS Gatekeeper blocks copies downloaded in a browser. **Install using Terminal** below to verify the download and install cleanly to `/Applications`. It includes Apple silicon and Intel builds and requires macOS 12 Monterey or later.

1. **Quit Haultick** if it is already open (and back up your inventory if updating).
2. **Open Terminal:** press **⌘ Space**, type `Terminal`, and press **Return**.
3. **Copy and paste this command**, then press **Return**:

```sh
(
  set -e
  dir=$(mktemp -d)
  trap 'hdiutil detach "$dir/mnt" -quiet 2>/dev/null || true; rm -rf "$dir"' EXIT
  curl -fL "https://github.com/Dav1d17/Haultick/releases/download/v1.2.0/Haultick-1.2.0-mac-universal.dmg" -o "$dir/Haultick-1.2.0-mac-universal.dmg"
  curl -fL "https://github.com/Dav1d17/Haultick/releases/download/v1.2.0/SHA256SUMS-mac.txt" -o "$dir/SHA256SUMS-mac.txt"
  (cd "$dir" && shasum -a 256 -c SHA256SUMS-mac.txt)
  hdiutil attach "$dir/Haultick-1.2.0-mac-universal.dmg" -mountpoint "$dir/mnt" -nobrowse -quiet
  rm -rf /Applications/Haultick.app
  ditto "$dir/mnt/Haultick.app" /Applications/Haultick.app
  hdiutil detach "$dir/mnt" -quiet
)
```

4. When it finishes, open **Haultick** from **Applications** (or press **⌘ Space** and search `Haultick`).

This command downloads the universal disk image to a temporary folder, checks its SHA-256 checksum, installs `Haultick.app` in `/Applications`, and deletes the temporary folder.

<details>
<summary><strong>Prefer to download the .dmg manually?</strong></summary>

**[Download the universal Mac DMG](https://github.com/Dav1d17/Haultick/releases/download/v1.2.0/Haultick-1.2.0-mac-universal.dmg)** · [SHA-256 checksum](https://github.com/Dav1d17/Haultick/releases/download/v1.2.0/SHA256SUMS-mac.txt)

1. Open the disk image and drag **Haultick** into **Applications**.
2. Eject the disk image and open **Haultick** from **Applications**.

If macOS shows **"Apple could not verify…"** when you open it:

1. Click **Done** (not **Move to Trash**).
2. Open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway** next to `Haultick`.

Or, after checking the SHA-256 checksum, remove the quarantine flag in Terminal:

```sh
xattr -dr com.apple.quarantine /Applications/Haultick.app
```

</details>

Use Command in place of Ctrl for the shortcuts above. Inventory stays in `~/Library/Application Support/Haultick`. To move from Windows, export a JSON backup and restore it on the Mac. For updates, back up your inventory, quit Haultick and run the Terminal install command again (or replace the app from Releases).

## Windows

Choose a Windows x64 download for [Haultick v1.2.0](https://github.com/Dav1d17/Haultick/releases/tag/v1.2.0).

- **[Windows installer](https://github.com/Dav1d17/Haultick/releases/download/v1.2.0/Haultick-Setup-1.2.0.exe)** (recommended) adds Start Menu and desktop shortcuts and supports in-app updates.
- **[Windows portable](https://github.com/Dav1d17/Haultick/releases/download/v1.2.0/Haultick-Portable-1.2.0.exe)** runs from a folder or USB drive without installation.

Both Windows versions use the same save folder (`%AppData%\Haultick`), so switching between them keeps your data. Fresh installs with no existing save file start completely blank.

> Note: Builds are unsigned right now, so Windows SmartScreen may show a "Windows protected your PC" warning the first time you run them. Click **More info > Run anyway**. You can verify the files using [SHA256SUMS.txt](https://github.com/Dav1d17/Haultick/releases/download/v1.2.0/SHA256SUMS.txt).

### Updates

**What’s new** shows up to three highlights for an available update. Choose **Full notes** to read that version’s GitHub release. After installation, the current version’s highlights are available offline in **Settings > About & updates**.

- **Installed build (`Haultick-Setup-*.exe`):** Open **Settings > About & updates** and click **Check for Updates** (or turn on automatic checks on launch). When a new version is out on [GitHub Releases](https://github.com/Dav1d17/Haultick/releases), you can download it inside the app and click **Restart & Install** whenever you're ready. It won't force-restart on its own, and pending saves are flushed before it closes.
- **Portable build (`Haultick-Portable-*.exe`):** In-app updates are turned off in portable mode. Grab the latest `Haultick-Portable-x.y.z.exe` from [GitHub Releases](https://github.com/Dav1d17/Haultick/releases).

## Development

Haultick uses Electron, React, TypeScript, Vite, and Tailwind CSS.

Use Node.js 22 or newer and pnpm 10 or newer.

```bash
# Install dependencies
pnpm install

# Typecheck and run unit tests
pnpm typecheck
pnpm test

# Build renderer, Electron main/preload, and icons
pnpm build

# On macOS, build a universal disk image in release/
pnpm dist:mac
pnpm smoke release/mac-universal/Haultick.app/Contents/MacOS/Haultick

# Package Windows installer, portable exe, blockmap, latest.yml, and SHA256SUMS.txt into dist/
pnpm dist:win

# Package portable exe only
pnpm portable
```

## License

All rights reserved. Free to download and use official releases from this repository, but copying, modifying, or redistributing the source code or builds is not permitted without permission. See [LICENSE](LICENSE).
