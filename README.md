<h1 align="center">
  <img src="docs/images/haultick.png" width="100%" alt="Haultick — Inventory and profit for resellers">
</h1>

<p align="center">
  <a href="#showcase">Showcase</a> &nbsp; · &nbsp;
  <a href="#features">Features</a> &nbsp; · &nbsp;
  <a href="#windows">Windows</a> &nbsp; · &nbsp;
  <a href="https://github.com/Dav1d17/Haultick/releases">Releases</a> &nbsp; · &nbsp;
  <a href="#development">Development</a>
</p>

**Haultick** is a desktop app for resellers. Track what you paid, what’s still on the way, and how much you earned after fees. Your inventory stays on your computer. No account or cloud sync required.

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

- **Purchases and restocks.** Record unit costs, shipping, and extra expenses by batch. Set a low-stock alert for each item and add an expected date or tracking note to incoming orders.
- **Package tracking.** Enter a tracking number in **Tracking / Note**. Haultick suggests a carrier offline. Change it in the batch form, copy the number, or click **Track Package** to open the carrier’s site in your browser. Unrecognized numbers use 17TRACK.
- **Sales and margins.** Enter a bundle total or a per-unit price, reuse a past deal, and see the break-even amount before saving. Filter sales by channel or date.
- **Reports.** Compare spending, revenue, and profit by category. Select a category to see its items, or switch years to compare monthly performance.
- **Display options.** Choose light, dark, or system mode. Mix Hebrew and English in item names and notes. Pick from 30 display currencies, all shown with two decimal places. Changing the symbol doesn't convert prices.
- **Exports and backups.** Export a UTF-8 CSV with formula-injection protection or a multi-sheet Excel workbook. Save and restore a full JSON backup. Haultick saves files atomically with retries, keeps 20 rolling snapshots, and creates a backup before upgrading the data format.

<details>
<summary><strong>How costs and profit are calculated</strong></summary>

Haultick stores money as whole numbers in hundredths of a currency unit. It uses cumulative `BigInt` rounding to allocate costs across sales, so selling the last unit accounts for any rounding remainder.

- **Total spent** = stock value left + in-transit value + cost of goods sold (COGS)
- **Profit so far** = sales revenue − selling fees − COGS
- **Net cash** = sales revenue − selling fees − total spent

A paid shipment reduces net cash immediately. Its units become available when you mark it delivered.

</details>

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

## Windows

Choose a Windows x64 build from [GitHub Releases](https://github.com/Dav1d17/Haultick/releases).

- `Haultick-Setup-*.exe` (recommended): Installs per-user with no admin prompt. Adds Start Menu and Desktop shortcuts and supports in-app updates.
- `Haultick-Portable-*.exe`: Standalone exe that runs without installing from any folder or USB drive.

Both versions use the same save folder (`%AppData%\Haultick` on Windows, `~/Library/Application Support/Haultick` on macOS), so switching between them keeps your data. Fresh installs with no existing save file start completely blank.

> Note: Builds are unsigned right now, so Windows SmartScreen may show a "Windows protected your PC" warning the first time you run them. Click **More info > Run anyway**. You can verify the files using `SHA256SUMS.txt` on the release page.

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

# Package Windows installer, portable exe, blockmap, latest.yml, and SHA256SUMS.txt into dist/
pnpm dist:win

# Package portable exe only
pnpm portable
```

## License

All rights reserved. Free to download and use official releases from this repository, but copying, modifying, or redistributing the source code or builds is not permitted without permission. See [LICENSE](LICENSE).
