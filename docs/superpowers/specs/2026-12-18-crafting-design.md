# Crafting check: what currencies can add, with probabilities

Date: 2026-12-18 · Branch: `review-fixes` (personal PoE2-only fork)

## Why

The user crafts in PoE2 and today runs LazyPoe2 next to Scalpel for one moment: hover an
item and see what each currency can still add to it. They want that inside Scalpel, in
Scalpel's look, so one tool covers price checking and crafting. They care about
**probabilities**, not raw spawn weights.

## Goals

- One hotkey on a hovered item opens a **Craft** view in Scalpel's overlay.
- It shows the item's prefixes and suffixes with tiers, and the free slots on each side.
- The user ticks currencies (Transmutation, Augmentation, Regal, Alchemy, Exalted, Chaos,
  Divine, Annulment, Fracturing, Vaal, essences, abyssal bones, reforging), their
  Greater/Perfect grade, and omens. The view lists what can be added on each side, with each
  mod's tier range at the item's level.
- Each listed mod shows its **chance** of being the one added; hovering shows the chance of
  each tier. Mods with no known weight show "?", with a note that the other chances are then
  slightly high.
- Crafts that remove mods (Chaos, Annulment, essences or bones on a full Rare…) get a red
  section title, as in LazyPoe2.

## Non-goals

Currency prices, weapon DPS, French clients, LazyPoe2's item check / gear score / gear
compare / map check / build profiles, and downloading fresh mod data at runtime.

## Anti-goals

- Wrong maths. The chance numbers must match LazyPoe2's for the same item.
- Breaking GGG's rules: the hotkey does exactly one thing in the game, the item copy, as the
  price check does.
- A second UI style: the view must look like the rest of Scalpel's overlay.

## Constraints

- Scalpel: Electron, React 18, TypeScript, Tailwind, Vitest, Biome. LazyPoe2: Tauri, Vue 3.
- LazyPoe2 is GPL-3.0 and Scalpel AGPL-3.0; GPL-3.0 code may be combined into AGPL-3.0
  work. Ported files keep a header crediting LazyPoe2.
- Scalpel's `PoeItem.originalItemText` already carries the full advanced item copy to the
  overlay, so no change to the copy path is needed.
- The overlay already loads item art from GGG's CDN (`web.poecdn.com`).

## Approaches considered

1. **Port LazyPoe2's engine as-is, rebuild only the screen (chosen).** The parser, mod
   pool, currency rules and chance maths are pure TypeScript with their own tests and
   fixtures. Moving them over unchanged (bar formatting, English only) keeps the maths
   identical and lets their tests prove it.
2. Re-implement the rules on top of Scalpel's own parser and tier dataset. Less code, but
   Scalpel's dataset has no essences, desecrated mods, omens or real weights (its weights
   are RePoE 0/1), so it would mean re-deriving rules LazyPoe2 already got right.
3. A Scalpel plugin. The plugin SDK runs in a sandboxed overlay with a narrower API; the
   view would not look or behave like a built-in tab, and it adds packaging for no gain in
   a personal fork.

## Design

- `src/shared/crafting/`: ported engine (`parser.ts`, `weapon.ts` as a parser dependency,
  `possible-mods.ts`, `currency.ts`, `chances.ts`) plus `craft-model.ts`. That file is
  the state-to-result logic that lives inside LazyPoe2's `ItemView.vue`, extracted so it
  can be tested: given an item, picked currencies, grades and omens, it returns the side
  lists, chances, destructive flags and errors. `mod-data.ts` loads the data file.
- `src/shared/data/crafting/mod-data.json`: LazyPoe2's generated data (RePoE + poe2db
  weights), trimmed to the fields crafting reads (no French, trade ids or exchange).
  `scripts/sync-craft-data.mjs` refreshes it from LazyPoe2's published copy. It is loaded
  with a dynamic import so only the Craft view pays for it.
- Renderer `features/craft/`: `CraftPanel` (the view), a currency strip, grade chips, an
  omen row, side sections and mod rows, built with Scalpel's Tailwind tokens and existing
  primitives. Picked currencies, grades and omens persist in localStorage, like the regex
  tool's state.
- Overlay wiring: a `'craft'` view, a title-bar button (shown when an item is loaded), and
  the `craftCheck` app macro. In main it does a private item capture (`runMainHotkeyFlow`
  with `dispatch: false`), sends the item to the overlay with a craft-open event, and
  shows the overlay.

## Left to the builder

Exact component split, icon choices for the title-bar button, wording of the notes, and
which LazyPoe2 tests need fixture tweaks after the formatting pass.
