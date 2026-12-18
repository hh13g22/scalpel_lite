# Crafting Check Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Craft view in Scalpel's overlay that shows, for a hovered item, what the picked currencies can add and the chance of each mod.

**Architecture:** Port LazyPoe2's pure-TS crafting engine (parser, mod pool, currency rules, chances) unchanged into `src/shared/crafting/`, with its tests. Extract the state-to-result logic from LazyPoe2's `ItemView.vue` into a tested `craft-model.ts`, then build a React view on it. Wire it in through a `craftCheck` app macro and a title-bar tab.

**Tech Stack:** Electron 32, React 18, TypeScript, Tailwind, Vitest 4, Biome, paraglide (English strings only for now).

**Spec:** `docs/superpowers/specs/2026-12-18-crafting-design.md`

## Global Constraints

- Source: LazyPoe2 0.3.25 (`Desktop\PoeWorkspace\LazyPoe2`, commit `2107020`), GPL-3.0. Every ported file starts with `// Ported from LazyPoe2 (GPL-3.0, github.com/andyanthoine/LazyPoe2).`
- Ported logic changes only for: Biome formatting, import paths, English only (drop `french.ts`, `fr` fields, the `language === "fr"` branches), and replacing `../mod-data` (Vue/Tauri) with Scalpel's loader.
- The hotkey does one game action, the item copy: reuse `captureItemFromClipboard` via `runMainHotkeyFlow(store, isElevated, { dispatch: false, showOverlay: false })`.
- Chances are shown as percentages via the ported `formatChance`; raw weights are never shown.
- Run tests with the portable Node on PATH: `$env:PATH = "C:\Users\testunot\Desktop\PoeWorkspace\.tools\node-v22.24.0-win-x64;$env:PATH"`.

## Review Focus

1. Item copied without advanced headers (`isSimpleCopy`): the view says to copy again, and shows no tiers or chances.
2. Base missing from the data (new league base): the view says "Unknown base", with no crash and no empty lists posing as results.
3. Uniques, currency, gems, corrupted or mirrored items: every currency shows its "can't be used" reason, and nothing is listed as addable.
4. One side full (e.g. 3/3 prefixes) with Exalted ticked: only the open side lists mods, and its chances sum to 100 % (±0.5).
5. Several currencies ticked: each one's chances are worked out over what it alone can add, not merged into one pool.

---

### Task 1: Port the engine, data and its tests

**Files:**
- Create: `src/shared/crafting/{parser,weapon,possible-mods,currency,chances}.ts` from `LazyPoe2/src/item/`
- Create: `src/shared/crafting/mod-data.ts`
- Create: `src/shared/data/crafting/mod-data.json`, plus `scripts/sync-craft-data.mjs`
- Create: `src/shared/crafting/__fixtures__/*.txt` (copy of `LazyPoe2/src/item/fixtures/`)
- Test: `src/shared/crafting/{parser,weapon,possible-mods,currency,chances}.test.ts` (ported), `src/shared/crafting/mod-data.test.ts` (new)

**Interfaces:**
- Produces: `modData: ModData` (sync, from `mod-data.ts`; the JSON import is static in shared code, and the renderer pays for it by lazily importing the craft feature), plus everything the ported modules export (`parseItem`, `isSimpleCopy`, `affixSlots`, `possibleMods`, `desecratedMods`, `bloodforgedMods`, `applyCurrency`, `combineOutcomes`, `omensFor`, `CURRENCIES`, `AVAILABLE_CURRENCIES`, `BASIC_CURRENCIES`, `gradesFor`, `defaultGrade`, `iconByName`, `familyChances`, `chaosChances`, `mergeChances`, `tierShares`, `familyKey`, `formatChance`).

- [ ] **Step 1:** Write `scripts/sync-craft-data.mjs`. It reads `../LazyPoe2/src/data/mod-data.json`, or the URL `https://raw.githubusercontent.com/andyanthoine/LazyPoe2/main/src/data/mod-data.json` when given `--remote`. It keeps `schema, source, version, generatedAt, bases, mods, corruptions, desecrated, bloodforged, essences, omens, icons, weights`, and writes the result compact to `src/shared/data/crafting/mod-data.json`. Run it on the local copy.
- [ ] **Step 2:** Copy the five modules and their tests. Apply the Global Constraints edits. In `currency.ts`, replace `import { modData } from "../mod-data"` with `./mod-data`. In tests, point fixture reads at `__fixtures__` and replace French-only cases with nothing (delete them).
- [ ] **Step 3:** Write `mod-data.test.ts`: `it('loads the trimmed PoE2 data with real weights')`. It asserts `modData.weights?.source === 'poe2db'`, `modData.mods.length > 2000`, `'fr' in modData === false`, and `modData.bases['Desolate Crossbow'] !== undefined`.
- [ ] **Step 4:** Run `node node_modules\vitest\vitest.mjs run src/shared/crafting`. Expected: all pass. A failing ported test means a port mistake, never a test edit, unless it is French-only.
- [ ] **Step 5:** `npx biome check --write src/shared/crafting scripts/sync-craft-data.mjs`; `npm run typecheck` passes.
- [ ] **Step 6:** Commit `feat(craft): port LazyPoe2 crafting engine and data`.

### Task 2: Craft model (state to result)

**Files:**
- Create: `src/shared/crafting/craft-model.ts`
- Test: `src/shared/crafting/craft-model.test.ts`

**Interfaces:**
- Consumes: Task 1 exports.
- Produces:
```ts
export interface CraftSelection { currencies: CurrencyId[]; grades: Partial<Record<CurrencyId, Grade>>; omens: string[]; essence?: string }
export type CraftResult =
  | { ok: false; reason: 'not-an-item' | 'simple-copy' | 'unknown-base' }
  | { ok: true; item: ParsedItem; slots: AffixSlots
      sides: Record<AffixKind, { current: ParsedMod[]; currentTiers: (ModTier[] | undefined)[]
        adds: CombinedFamily[]; destructive: boolean }>
      unusable: { id: CurrencyId; reason: string }[]          // ticked or not, with the reason applyCurrency gives
      chances: Chances | null                                 // one adding currency
      chancesBy: { id: CurrencyId; chances: Chances | null }[] | null  // two or more
      dataVersion: string }
export function buildCraft(text: string, sel: CraftSelection): CraftResult
```
`buildCraft` mirrors `ItemView.vue`'s `<script setup>`: `possible`, `desecrated`, `baseContext`, `picked`, `combined`, `chaosSides`, `chances`, `chancesBy`, `destructiveTitle`. The `showChances` prop is treated as always true. It ignores price, layout, debug and tooltip code.

- [ ] **Step 1: Write the failing tests**, using `__fixtures__/rare-crossbow.txt` (ilvl 77, 2/3 prefixes, 2/3 suffixes):
  - `it('lists what Exalted can add on both sides, chances summing to 100 %')`: `sum of chances.families values ≈ 1 (±0.005)`, and both `sides.prefix.adds` and `sides.suffix.adds` are non-empty.
  - `it('keeps chances to the open side when the other is full')`: rare-boots or rare-gloves fixture with a full side. The full side's `adds` is empty, and the open side sums to ≈ 1.
  - `it('works out each currency alone when several are ticked')`: `['exalted','chaos']` gives `chances === null` and `chancesBy.length === 2`.
  - `it('flags Chaos Orb as destructive')`: `sides.prefix.destructive === true` with `['chaos']`.
  - `it('refuses copies without affix headers')`: `isSimpleCopy` text gives `{ ok: false, reason: 'simple-copy' }`. Build it by stripping `{ ... }` header lines from the fixture.
  - `it('says unknown-base for a base the data lacks')`: replace the base line with `Imaginary Crossbow`.
  - `it('reports why currencies cannot be used on a unique')`: `unique-belt.txt` gives `unusable` covering every `AVAILABLE_CURRENCIES` id, and every `adds` is empty.
- [ ] **Step 2:** Run `vitest run src/shared/crafting/craft-model.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `buildCraft`, porting the listed computed values.
- [ ] **Step 4:** Run again. Expected: PASS. Cross-check one number: LazyPoe2's own chance for the crossbow + Exalted "increased Physical Damage" row is the `formatChance` of the same family.
- [ ] **Step 5:** Commit `feat(craft): craft model with probabilities`.

### Task 3: Hotkey action and IPC

**Files:**
- Modify: `src/shared/contracts/ipc.ts` (OVERLAY block: `CRAFT_CHECK_EVENT: 'craft-check'`)
- Modify: `src/main/evaluation.ts` (add `createCraftCheckHandler`)
- Modify: `src/main/index.ts` (`dispatchAppMacro`: `craftCheck` branch)
- Modify: `src/preload/index.ts` (`onCraftCheck`)
- Modify: `src/renderer/src/features/settings/tabs/utils.ts` (`{ id: 'craftCheck', label: 'Craft Check' }`), `src/renderer/src/shared/radial-icons.tsx` (`craftCheck: 'Tool'`, or the closest IconPark name in the registry)
- Test: `src/main/evaluation.test.ts` if it exists, else `src/main/craft-check.test.ts`

**Interfaces:**
- Produces: `createCraftCheckHandler(store, isElevated): () => Promise<void>`, which uses the `hotkeyProcessing` guard, captures privately, sends `CRAFT_CHECK_EVENT` with the `PoeItem`, then calls `showOverlay()`. Also preload `onCraftCheck(cb: (item: PoeItem) => void): () => void`.

- [ ] **Step 1:** Test: with the capture mocked to return an item, the handler sends `'craft-check'` with that item and calls `showOverlay` once. With capture returning null, it sends nothing.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. `dispatchAppMacro`: `if (action === 'craftCheck') { void onCraftCheckFired(); return }`.
- [ ] **Step 4:** Run the test plus `src/shared/macro-scope.test.ts` and `MacrosTab.test.tsx`. Expected: PASS. Then `npm run typecheck`.
- [ ] **Step 5:** Commit `feat(craft): craft check hotkey action`.

### Task 4: Craft view

**Files:**
- Create: `src/renderer/src/features/craft/CraftPanel.tsx` (view root: `{ item: PoeItem | null }`)
- Create: `src/renderer/src/features/craft/CurrencyBar.tsx`, `SideSection.tsx`, `ModRow.tsx`, `use-craft-selection.ts` (localStorage-backed `CraftSelection`, key `craft:selection`, default `BASIC_CURRENCIES`)
- Create: `src/renderer/src/features/craft/index.ts` (`export { CraftPanel }`)
- Test: `src/renderer/src/features/craft/CraftPanel.test.tsx`

**Interfaces:**
- Consumes: `buildCraft`, `formatChance`, `tierShares`, `familyKey`, `iconByName`, `omensFor`, `gradesFor`.

Look: Scalpel overlay tokens (`bg-bg-card`, `text-text`, `text-text-dim`, `text-accent`, `settings-section-title`, `btn-bounce` buttons), and fonts and sizes as in `features/price-check`. Layout, top to bottom:
1. Item line: name, base, rarity, ilvl.
2. Currency strip of 30 px icon buttons (ticked = accent background). Under it, for each ticked currency with grades or omens: grade chips and omen icons.
3. "Prefixes 2/3 · 1 free" section with the current mods (tier `T9/10` dim, text in rarity colour). Then "Can add (6)" rows: tier range, chance (amber), and mod text. Hovering a row shows a tooltip with each tier's ilvl, range and share.
4. The same section for suffixes.
5. A footer note: values at the item's level, "?" means unknown weight, and the data version.

A side's title turns red when `destructive`. Failure reasons get one centred message each.

- [ ] **Step 1:** Tests. Render with the crossbow fixture as `item.originalItemText`:
  - The view shows `Prefixes 2/3`.
  - Clicking the Exalted Orb button shows at least one `%` chance cell.
  - A simple-copy item shows the copy-again message.
  - `item={null}` shows the "Copy an item" empty state.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement the components.
- [ ] **Step 4:** Run. Expected: PASS. Then Biome and typecheck.
- [ ] **Step 5:** Commit `feat(craft): craft view`.

### Task 5: Overlay wiring

**Files:**
- Modify: `src/renderer/src/overlay/view.ts` (add `'craft'`)
- Modify: `src/renderer/src/overlay/App.tsx`. Add `craftItem` state. Set it from `onCraftCheck` (then `setView('craft')`), from `onOverlayData` (`data.item`) and from `onPriceCheck` (`data.item`). Render `CraftPanel` lazily (`React.lazy(() => import('../features/craft'))`) when `view === 'craft'`. Add `'craft'` to `isFullHeightView` and to `onOpenView`'s valid list.
- Modify: `src/renderer/src/overlay/TitleBar.tsx`. Add a Craft button after Price check, shown when `craftAvailable` (a new prop: true when `craftItem?.originalItemText`). Add it to `builtInCount`.
- Test: `src/renderer/src/overlay/TitleBar.test.tsx`

- [ ] **Step 1:** Test: `TitleBar` with `craftAvailable` shows a "Craft" button, and clicking it calls `onSetView('craft')`. Without it there's no button.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the full suite with `node node_modules\vitest\vitest.mjs run`, plus `npm run typecheck`, `npm run lint` (no new warnings) and `npm run build`. Expected: all green.
- [ ] **Step 5:** Commit `feat(craft): craft tab in the overlay`.

### Task 6: Check it in the app

- [ ] **Step 1:** Launch the built app with `--user-data-dir=<scratchpad>\scalpel-test-userdata`.
- [ ] **Step 2:** Open the overlay and load the crossbow fixture text through the search/devtools path. Screenshot the Craft tab, and check the numbers against `buildCraft` for the same text.
- [ ] **Step 3:** Stop only the launched process. Report anything that couldn't be checked without the game running.
