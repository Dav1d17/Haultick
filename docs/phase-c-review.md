# Phase C · owner review — 22 December 2026

Base `68da6b0` (1.0.4, Phase B, matched fetched main). Local branch `feat/phase-c-reseller-tools`. It ships in **1.0.5** with format 5 for variants, SKUs and returns. All examples and walkthroughs used synthetic shops. No seller sessions.

## Five-minute walkthrough

1. Run `pnpm build` and `node scripts/phaseC.mjs --local` for an automated walkthrough. For hands-on review use a fresh directory with PowerShell. Run `$shop = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid())` then `pnpm exec electron "--user-data-dir=$shop" .`. Confirm it opens blank. Use fictional stock only.
2. Add a $10 boot. Enter the same name again, choose Create variant, label it 41, set SKU 001B and cost $30. Cancel the format review, check the draft, then confirm. Search for 001B and check its independent stock. Try a padded lowercase duplicate.
3. Add two incoming batches with tracking 0012 3456 7890. Date just one. Search 001234567890 and open On the Way. Receive part of the first batch, then Undo. Select the row to check the exact purchase.
4. Sell the original boot for $25 with $2 fees. Choose More → Returns & refunds. Refund $25 for one sellable unit. Review the $13 profit becoming a $2 loss. Correct the last adjustment to damaged and verify a $12 loss and $10 written off. Undo the correction.
5. Choose Today, check View movements and Sales Log → Sale filters → Date basis. Export Excel, CSV and JSON. Verify JSON from Settings. Preview recovery history, then cancel before replacing.

## Evidence and coverage

| Area | Implementation and checks | Result |
| --- | --- | --- |
| Periods | [Reporting](../src/reporting.ts), [Dashboard](../src/Dashboard.tsx), [Management](../src/Management.tsx), [ledger fixtures](../tests/phaseC.test.ts) and [walkthrough](../scripts/phaseC.mjs) | Pass. Local ISO calendar, all-time default, movement drill-down, category and rankings. Annual chart independent. Cash and inventory stay current. Empty or negative period revenue shows no margin. No separate cash-flow card. |
| Incoming | [Management](../src/Management.tsx), [tracking](../src/tracking.ts), [Phase B](../scripts/phaseB.mjs) and Phase C walkthroughs | Pass. Stable batch order, normalized shared IDs, direct purchase, partial and final receipts, chooser, Undo. Sales search matches orders by item. Use inventory for batches with no sales. |
| Identity | [Forms](../src/Forms.tsx), [model](../src/model.ts) and Phase C fixtures | Pass. Separate item IDs. No implicit pooling or family relationship. Same-name labels compare case-insensitively. SKU-only variants supported. |
| Returns | [Replay](../src/ledger.ts), [return editor](../src/ReturnForm.tsx), [impact](../src/Review.tsx), [store](../desktop/store.ts) and Phase C fixtures | Pass for paid, completed or partially cancelled orders with fulfilled units. Earliest eligible fulfillment first, cumulative cents within each line. Same-day repayment only. No unpaid returns, deferred settlement or returns while holds remain. Latest adjustment can be corrected in place. Older states are in recovery history. |
| Storage | [Session](../src/session.ts), [backup tests](../tests/backup.test.ts), [session tests](../tests/session.test.ts), Phase C tests | Pass. Verified checkpoint, simulated primary rename failure, stale revision, duplicate Save, Undo, restore while saving, linked deletion, rollback, restart. Unknown-version fixture moved from 5 to 6 because 5 is now supported. |
| Reports | [Export](../desktop/export.ts), [IPC](../desktop/main.ts), [Settings](../src/Settings.tsx), Phase C desktop read-back | Pass for dashboard period across all items, date basis, currency, current net cash, full records, adjustment IDs, reasons and numeric reversals. Management search, channel and category filters are not exported. CSV appends labeled sections with different column layouts. JSON always contains the whole shop. |
| Phase B | [Smoke](../scripts/smoke.mjs), [reliability](../scripts/reliability.mjs), [usability](../scripts/phaseB.mjs) | Pass. First item, sample, cancel and dirty drafts, reservation and receipt, purchase editing, category reassignment, split panes, shortcuts, chart navigation, backup preview, restore, release bulletin, theme and long bilingual text. Recovery history locator now matches the exact control because 1.0.4 notes also contain that phrase. |
| Privacy and access | Playwright intercepted browser and clipboard actions and checked temporary user-data paths. Theme contrast and overflow assertions passed at the tested sizes. | No unexpected renderer web requests observed in monitored flows. No system-wide network trace, physical display test, live midnight/resume soak, screen reader session or real user study. |

### Reconciliation examples

- January purchases $10 delivered and $30 incoming, $50 paid for two. First fulfillment earns $25 with $10 COGS, $15 profit, $25 advance, $30 in transit, $10 net cash and zero available. Receipt moves one to held stock. February fulfillment earns $25 with $30 COGS and a $5 loss. Cash stays $10. All-time profit $10, or a $15 loss with a $25 bundle.
- A $25 sale at $10 cost with $2 fees earns $13. Refunding $5 alone leaves $8 profit, $10 COGS and $20 refundable. A full sellable return with fee recovery leaves zero profit. Retaining the fee gives a $2 loss. A damaged return with retained fee gives a $12 loss. A returned $10 unit plus a $30 replacement makes a $40 pool.
- Three units for $10 with $1 fees reverse as $3.33/$3.34/$3.33 and $0.33/$0.34/$0.33 when entered in those amounts. The seller enters the actual refund and fee credit. Extra units, excess cents and excess credits fail validation.

### Compatibility and rollback

Formats 1–2 still use the legacy reader. Review moving-average conversion separately for format 3. Ordinary new shops start at 4. Confirming the first incompatible change saves format 5, after verifying the original bytes under `snapshots/pre-migration-v4-*.json` when a primary exists. Cancel leaves the original alone. Recovery and JSON restore display format and contents. Older readers refuse format 5.

Before rollback, export and verify a full JSON copy with the new app. In Settings select the format 4 checkpoint through Restore JSON, verify dates and counts, then confirm replacement. Later changes will disappear from the active inventory. Restore clears Undo and checkpoints the current file. Close the app before opening an older version. A format 5 backup still requires a compatible reader.

## Validation

Windows x64, Core i7-14700KF, 28 logical processors, 64 GiB. Node 24.12.0 and pnpm 11.0.0 from temporary tools, Electron 43.10.0. Used existing dependencies with automatic pnpm pre-run installation disabled after an initial install stalled. No lockfile change.

- Baseline `node --import tsx --test tests/*.test.ts` passed 71/71. Baseline reliability passed. Final `pnpm typecheck`, `pnpm test` (81/81, zero skipped), `pnpm build` and `git diff --check` passed. Vite removed two misplaced pure annotations in Zod.
- Source build passed `pnpm smoke --local`, `node scripts/reliability.mjs --local`, `node scripts/phaseB.mjs --local`, `node scripts/phaseC.mjs --local`. The 250 ms injected save completed in 274 ms with close and restart verified. A chooser regression and blank optional keys rotating snapshots were fixed before reruns. 25 theme changes now preserve the rolling files.
- Isolated `pnpm dist:win` with publishing disabled generated an unsigned installer, blockmap, portable executable, update metadata and matching SHA256SUMS. The unpacked build passed `pnpm smoke`, `node scripts/reliability.mjs`, `node scripts/phaseB.mjs` and `node scripts/phaseC.mjs release/win-unpacked/Haultick.exe`. Injected slow save 271 ms. Actual portable wrapper opened the temporary blank dashboard and reported portable mode. Playwright could not complete its Electron handshake through the wrapper. Installer execution and live updates were not tested. No released artifact tested.
- Publisher-signature verification remains disabled. The current build cannot authenticate the publisher via that check. Signing and subsequent enforcement need a separate release plan. A certificate alone does not guarantee SmartScreen reputation.

### Timings in milliseconds

`node scripts/measure.mjs --local` before → after. Search, click-to-toast and full save use median/p95 over 10, 10 and 5 trials by row. Full save includes automation and dialog waits. Theme uses three trials. Open, history and longest frame are single observations. Packaging and other QA overlapped some runs, so differences are indicative only.

| Items / sales / note chars | Open | Search | Click to confirmation | Full save | Theme | History | Longest frame |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 5 / 20 / 10 | 3212 → 1544 | 8/13 → 10/16 | 12/14 → 13/20 | 296/304 → 300/315 | 38/39 → 49/56 | 190 → 52 | 85 → 127 |
| 500 / 2000 / 10 | 1157 → 1250 | 10/14 → 12/18 | 56/75 → 64/92 | 341/354 → 357/379 | 92/100 → 98/123 | 151 → 215 | 85 → 103 |
| 10 / 5200 / 4000 | 1237 → 1302 | 11/12 → 11/19 | 274/319 → 273/302 | 563/576 → 563/573 | 290/293 → 321/348 | 227 → 262 | 85 → 85 |

Long notes still make saves and preference changes visible. Session validation, main-process validation of current and proposed state, JSON serialization and flushed atomic writes remain synchronous. Business edits also copy the prior bytes. Preferences skip that copy. No change to write ordering or durability.

| 5,200 sales, characters per note | JSON bytes | Baseline export/preview | Final source | Unpacked |
| --- | --- | --- | --- | --- |
| 10 | 961,421 | 67/23 | 94/31 | 76/30 |
| 4,860 | 26,181,421 | 338/171 | 363/183 | 370/179 |
| 4,900 | 26,004,411 compact | 314/189 | 373/187 | 389/244 |
| 5,000 | 26,524,411 attempted | refused | refused | refused |

Desktop read-back passed at 26,214,399 and 26,214,400 UTF-8 bytes. At 26,214,401 bytes the prior 26,214,400-byte file survived. The 5,000-character case preserved the previous compact backup and original inventory. A failed download does not advance the reminder.

## Screenshots

| View | Before | After |
| --- | --- | --- |
| Dashboard 1024 light | [Before](phase-c/before-dashboard-light.png) | [After](phase-c/after-dashboard-light.png) |
| Dashboard 1320 dark | [Before](phase-c/before-dashboard-dark.png) | [After](phase-c/after-dashboard-dark.png) |
| Incoming 1320 dark | [Before](phase-c/before-incoming.png) | [After](phase-c/after-incoming.png) |
| Sale 1024 light | [Before](phase-c/before-light-1024.png) | [After](phase-c/after-light-1024.png) |
| Sale 1024 dark | [Before](phase-c/before-dark-1024.png) | [After](phase-c/after-dark-1024.png) |
| Sale 1320 light | [Before](phase-c/before-light-1320.png) | [After](phase-c/after-light-1320.png) |
| Sale 1320 dark | [Before](phase-c/before-dark-1320.png) | [After](phase-c/after-dark-1320.png) |

New views include [variant entry](phase-c/variant.png), [refund preview](phase-c/return-review.png), [period](phase-c/period.png), [dark period](phase-c/dark-period.png), [batch search](phase-c/shipments.png) and [dark batch search](phase-c/dark-shipments.png).

## File inventory

- Desktop changes in `desktop/{export,main,preload,security,store}.ts`.
- Renderer changes in `src/{Dashboard,Forms,Management,Review,Settings,main}.tsx`, `src/{api,ledger,model}.ts` and `src/style.css`. New `src/ReturnForm.tsx` and `src/reporting.ts`.
- Tests in `scripts/phaseB.mjs`, new `scripts/phaseC.mjs`, `tests/backup.test.ts` and new `tests/phaseC.test.ts`.
- Updated `README.md` and `CHANGELOG.md`. The three bullets in [CHANGELOG](../CHANGELOG.md) are the installed highlights and release bullets. This guide and the 20 linked PNG files are new.
