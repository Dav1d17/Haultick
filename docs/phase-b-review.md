# Phase B owner review · 20 December 2026

Local branch `feat/phase-b-usability` started at fetched main `35e76636d406fb8251d6256cb75ef18989d7c702` (1.0.3). It ships in **1.0.4** with no schema bump from 1.0.3. The working diff includes all new source files. The in-app release bullets are in [CHANGELOG](../CHANGELOG.md) and the installed update bulletin reads 1.0.4.

## Acceptance and evidence

The following are implementer walkthroughs and automated tests with fictional inventory. The screenshot links are local, under the ignored review folder. No resellers were contacted.

| Area | Change and check | Result |
| --- | --- | --- |
| B1 first launch | [App](../src/main.tsx), [Dashboard](../src/Dashboard.tsx), [smoke](../scripts/smoke.mjs). Sample sale, exit, restart, identical real inventory bytes and snapshot names, no sample Undo. Blank restore cancel and confirm use Settings. | Pass · [before](../.smoke/before-empty-light.png) · [after](../.smoke/after-empty-light.png) · [sample](../.smoke/v1/sample.png) |
| B1 totals and drill-down | All time, chart-local year, two alerts via Enter, incoming units and costs, clear filter, two breakdowns. No chart reordering. | Pass · [before](../.smoke/before-v1/06-narrow-1024x700-dashboard.png) · [after](../.smoke/v1/06-narrow-1024x700-dashboard.png) · [alerts](../.smoke/v1/alerts.png) · [cash](../.smoke/v1/breakdown-3.png) |
| B2 purchases | [Management](../src/Management.tsx), [Forms](../src/Forms.tsx), [Phase B walkthrough](../scripts/phaseB.mjs). Five and seven incoming, one product, partial receipt and Undo. Metadata preserves purchases. Explicit matched-name choices preserve category, threshold and cost. | Pass · [chooser](../.smoke/phase-b/choose-shipment.png) · [item](../.smoke/phase-b/edit-item.png) · [match](../.smoke/phase-b/duplicate.png) |
| B2 corrections | [Reliability](../scripts/reliability.mjs) changes the second purchase after fulfillment, cancels then applies the correction and checks focus, first cost and Undo. [Ledger tests](../tests/reliability.test.ts) cover impossible reservations. | Pass on these paths. Editing that same purchase while a hold is still active was not independently walked through. [Impact](../.smoke/phase-a/correction.png) |
| B3 sale and recovery | Shortage correction, paid split, repeated Save, fulfillment, menu by keyboard, linked item deletion blocked, ordinary sale deleted then restored through Ctrl+K after theme change and notification expiry. Orders retain history and use cancellation. | Pass · [sale actions](../.smoke/phase-b/sale-actions.png) · [Undo](../.smoke/phase-b/undo.png) |
| B4 categories | [Model](../src/model.ts), [reports](../desktop/export.ts), [category tests](../tests/phaseB.test.ts). Custom Footwear drill-down without a preset, case, spaces, Hebrew, blank and literal Uncategorized. Three assignments survive suggestion removal, explicit reassignment and Undo. | Pass · [before](../.smoke/before-custom.png) · [after](../.smoke/after-custom.png) · [reassignment](../.smoke/phase-b/reassign.png). Merge and suggestion checkbox were not separately automated. |
| B5 updates | [Settings](../src/Settings.tsx), smoke and release tests. Both attention shortcuts transfer focus without activation, highlights through simulated download, intercepted version link, named progress, offline installed notes and typed wipe. | Pass · [settings](../.smoke/v1/09-settings-dark-top.png) · [notes](../.smoke/v1/available-notes.png) · [portable guard](../.smoke/portable-guard.png) |
| B5 recovery | [History](../desktop/history.ts), [worker](../desktop/historyWorker.ts), [store](../desktop/store.ts). Twenty-five theme changes, restart, preview, restore, checkpoint and cleared Undo. Corrupt, unknown, substituted, stale and failed writes tested. | Pass · [history](../.smoke/phase-b/history.png) · [confirmation](../.smoke/phase-a/restore.png) |
| B6 accessibility | [Styles](../src/style.css), Quick Actions active option, arrows in chart, one Tab out, twelve table rows, mixed scripts, shared-prefix choices, negative profit, compact switch and slash. Keyboard divider arrows, Home and double-click reset checked separately. | Pass on tested paths · [before](../.smoke/before-v1/05-narrow-1024x700-management.png) · [after](../.smoke/v1/05-narrow-1024x700-management.png) · [150% compact](../.smoke/phase-b/narrow-1.5.png) · [dark picker](../.smoke/phase-b/picker-1.5.png) |
| Phase A protections | [Session](../tests/session.test.ts), [backup](../tests/backup.test.ts), reliability and smoke. Outside click, Escape, Cancel, close, app exit, Keep editing, stale writer, overlapping Undo or restore, disk errors, tracking copy, both searches and controlled browser launch. | Pass · [draft](../.smoke/phase-a/draft.png) · [legacy](../.smoke/phase-a/migration.png) · [empty search](../.smoke/after-no-results.png) |

The original rotation test now varies business categories instead of the default alert preference. A separate test proves preference saves retain history. Blank smoke checks for zero metrics and charts. Populated alignment checks remain. Demo-to-wipe coverage remains in unit tests. Desktop smoke now checks sample isolation and typed wipe separately. Editor tests expect purchase-specific labels, contextual action names and a return to the same drawer.

## Validation

Windows x64 build 26300, Core i7-14700KF, 28 logical processors, 64 GiB RAM. Temporary Node 24.24.0 and pnpm 11.29.1, Electron 43.10.0, React 19.3.1, TypeScript 5.9.3, Playwright 1.66.0. Frozen install, unchanged lockfile. Baseline 67/67, source smoke and reliability passed. One preliminary benchmark launch failed before the profile check. Waiting for the first window before querying Electron fixed the harness.

- `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test` (71/71, zero skipped), `pnpm build`, `pnpm smoke --local`, `node scripts/reliability.mjs --local`, `node scripts/phaseB.mjs --local` passed. Vite reported third-party Zod annotation warnings.
- `pnpm dist:win` ran in a separate temporary build directory with publishing disabled. `pnpm smoke <exe>`, `node scripts/reliability.mjs <exe>` and `node scripts/phaseB.mjs <exe>` passed with the locally packaged win-unpacked executable. Extended boundary and 25-theme runs also passed there. `git diff --check` passed.
- The generated installer (114,554,164 bytes) and portable executable (103,939,431 bytes) matched the generated SHA-256 list. Blockmap and latest.yml present. Both executables returned NotSigned. Publisher-signature verification remains disabled. Checksums alone do not establish publisher identity. Signing, publisher enforcement and release-channel testing remain separate work. A certificate does not guarantee immediate SmartScreen reputation.
- No published artifact, installation, actual portable self-extraction or live updater restart was exercised. The unpacked portable guard was tested using its runtime environment flag. Renderer request listeners detected no HTTP(S) during monitored flows. Clipboard and shell actions were intercepted. This was not a system-wide packet capture.
- A delayed primary write exposed a stale discard prompt after success. The form guard now recognizes the durable receipt before React unmounts the editor. A 250 ms injected delay followed by immediate close and restart preserved exactly one sale (270 ms source, 274 ms packaged). No physical power interruption was performed.

## Numerical checks

The ILS fixture produced ₪1,399.53 profit − ₪427.03 on hand − ₪837.00 incoming = ₪135.50 cash. In the paid $50 two-unit fixture, the first fulfillment earned $25 with $10 COGS, $15 profit, $25 advance, $30 in transit, zero available and $10 cash. Receipt moved $30 to held stock. Final fulfillment gave $40 COGS, $50 earned, $10 profit, zero advance and unchanged $10 cash. The $25 sale ended at −$15. Existing rounding, fee, currency, migration and spreadsheet safety tests remain.

| 5,200 sales, characters per note | Output bytes | Packaged export / preview ms, one run |
| --- | --- | --- |
| 10 | 961,421 pretty | 80 / 27 |
| 4,860 | 26,181,421 pretty | 422 / 211 |
| 4,900 | 26,004,411 compact | 445 / 214 |
| 5,000 | 26,524,411 required, refused | Previous 26,004,411 bytes preserved |

Desktop handlers read and exported valid UTF-8 JSON with mixed scripts at 26,214,399 and 26,214,400 bytes. Both directions rejected 26,214,401. The prior file and active profile including reminder bytes remained unchanged on refusal. Preview fingerprints bind the validated content to the current generation. The chosen file is never reread for the final write.

## Responsiveness and visual checks

[Measurement script](../scripts/measure.mjs) ran with `node scripts/measure.mjs --local` against original and new source builds. Times below are milliseconds, median / nearest-rank p95. Each shop had one process launch, three theme changes and one new history read. Search measures fill to visible match. Save measures the renderer click event to confirmation text in the DOM. Frame gaps are the largest observed animation-frame interval, not a trace of main-process stalls.

| Shop, repeated searches and sales | Open before → after | Search before → after | Save before → after | Theme before → after | History count / ms | Max frame gap before → after |
| --- | --- | --- | --- | --- | --- | --- |
| 5 products, 20 sales, 10 runs | 2,447 → 1,148 | 7/14 → 8/13 | 13/18 → 13/20 | 46/46 → 41/48 | 10 / 46 | 91 → 91 |
| 500 products, 2,000 sales, 10 runs | 1,163 → 1,150 | 10/20 → 11/15 | 64/86 → 58/73 | 100/126 → 108/113 | 10 / 152 | 85 → 85 |
| 10 products, 5,200 sales, 4,000-character notes, 5 runs | 1,288 → 1,238 | 9/76 → 11/13 | 275/369 → 273/293 | 339/396 → 351/360 | 5 / 222 | 91 → 85 |

The first original launch included Electron binary preparation. Other test activity and filesystem caching can affect timings. A separate run overlapping packaging reached 1,222 ms for the long-note Playwright save action including actionability waits. These small samples do not establish a speedup. History enumeration and validation run in a worker. Saves retain synchronous revision checks, validation of old and proposed data, an atomic prior business copy when needed, then atomic primary replacement. Large saves and manual export can still take noticeable time.

Rendered light / dark contrast ratios were 6.29 / 6.29 primary, 7.90 / 7.90 hover, 5.62 / 4.59 selected navigation, 6.00 / 8.12 secondary text, 6.07 / 6.18 transit, 3.80 / 5.26 input border, 6.29 / 5.87 focus and 5.84 / 7.44 invalid border. Measured computed Chromium colors with canvas compositing. Both themes were checked at 1024 × 700 and 1320 × 895. Extra 125% and 150% checks used Electron zoom, not a Windows DPI change. At 780 CSS pixels and below, the pane switch preserves both lists and the divider. No screen-reader session, exhaustive currency/layout matrix, formal accessibility audit or reseller testing was performed.

## Safe owner walkthrough and rollback

1. Build locally and run the isolated walkthrough commands above. For manual review in PowerShell, start from the repository with a new temporary parent and a private child profile so legacy sibling discovery cannot reach a real shop.

```powershell
$review = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid()))
$shop = New-Item -ItemType Directory -Path (Join-Path $review.FullName 'profile')
pnpm exec electron "--user-data-dir=$($shop.FullName)" .
```

2. Try the sample, sell a unit, check both breakdowns and exit. Add fictional stock, restock twice, choose a shipment, edit the item and then a purchase. Delete a simple sale through More, change theme and use Ctrl+K to Undo.
3. Export JSON outside the profile. Preview a local snapshot, cancel, then restore only inside the test profile. Check the pre-restore point and cleared Undo. Close and reopen with the same explicit profile.
4. No automatic accounting conversion was added. For rollback, close the app and keep a clean v1.0.3 checkout and the original verified profile copy. In particular, v1.0.3 rejected the former reserved suggestion “Uncategorized / Custom”. For a confirmed legacy conversion, use immediate Undo or restore the verified pre-migration copy before reopening a build that cannot read format 4. See [retention and wipe](../README.md#recovery-history).

## Exact change inventory

- Renderer and model — `src/Dashboard.tsx`, `src/Forms.tsx`, `src/Management.tsx`, `src/Review.tsx`, `src/Settings.tsx`, `src/api.ts`, `src/main.tsx`, `src/model.ts`, `src/storage.ts`, `src/style.css`.
- Desktop and packaging — `desktop/export.ts`, `desktop/main.ts`, `desktop/preload.ts`, `desktop/store.ts`, `package.json`, `scripts/bundle.mjs`. New files are `desktop/history.ts` and `desktop/historyWorker.ts`.
- Checks — `scripts/measure.mjs`, `scripts/reliability.mjs`, `scripts/smoke.mjs`, `tests/inventory.test.ts`. New files are `scripts/phaseB.mjs` and `tests/phaseB.test.ts`.
- Documentation — `README.md`, `PRIVACY.md`, `CHANGELOG.md` and this new `docs/phase-b-review.md`.

No changes to release workflows, license, tags, dependency versions, costing engine, security settings or remote repository. Phase C remains deferred.
