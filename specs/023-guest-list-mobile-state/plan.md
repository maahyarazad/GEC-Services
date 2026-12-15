# Implementation Plan: Guest List Mobile Columns & Preserved Grid State

**Branch**: `023-guest-list-mobile-state` (not created yet; the repo is on `main`) | **Date**: 2026-12-15 (amended 2026-12-15 for desktop, US4) | **Spec**: [spec.md](spec.md)

## Summary
Two front-end changes in the admin Guest List, no server change.

1. **Preserved view.** Today every refresh after Complete Attendance sets the shared `guestListLoading` flag. `GuestListPanel` then unmounts the grid and shows a spinner, and `CustomDataGrid` loses its page, sort, filters and column choice. Change: a refresh triggered by the real-time `guestList:refetch` nonce fetches in the background (no loading flag), so the grid stays mounted and keeps its own state. Selecting an event still uses the loading flag, so an event switch still resets the view.
2. **Phone columns.** `CustomDataGrid` gets optional props for a default set of visible columns and a storage key. On the phone layout `GuestListPanel` passes `first_name`, `last_name`, `active_member`, `qr`, `_` (Actions) and a key, so the choice is saved in `localStorage` and survives event switches and reloads.
3. **Desktop (US4).** The background refresh in (1) does not depend on the layout, so desktop already keeps its page, sort, filters and columns across a refresh. What desktop lacks is the saved column choice: it passes its own key (no default set, so every column is still shown until the user changes it), kept separate from the phone key.

## Technical Context
**Language**: JavaScript (ES modules), React 19, MUI 7, Redux Toolkit 2, Vite (`public/`). No backend change.
**Primary Dependencies**: none new.
**Storage**: browser `localStorage`, one key for the phone column choice. No database change.
**Testing**: the front end has no test runner. New pure helpers live in a DOM-free ES module and are tested with the Node built-in runner (`npm run test:guestlist`, new), loaded by `import()` as `tests/push/pushDisplay.test.js` does. The grid behaviour is checked by hand (see [quickstart.md](quickstart.md)).
**Target Platform**: admin SPA in desktop and mobile browsers.
**Project Type**: web application (Express backend + Vite SPA); this feature touches only the SPA.
**Performance Goals**: a refresh after Complete Attendance swaps rows in place with no unmount and no blocking overlay.
**Constraints**: `CustomDataGrid` is shared by 8 other screens, so every new prop is optional and the default behaviour is identical. Phone/desktop breakpoint stays `md` (the panel's existing one). No fourth breakpoint. With nothing saved, the desktop Guest List must look exactly as before.
**Scale/Scope**: one guest list of a few hundred rows; one device, one stored key.

## Constitution Check
`.specify/memory/constitution.md` is still the unfilled template, so no gates apply. Self-check: no new dependency; no schema or API change; new `CustomDataGrid` props are additive and optional; the one behaviour change to the shared grid (clamping an out-of-range page) only affects a state that currently shows an empty page. Re-checked after Phase 1 design: unchanged.

## Project Structure
```text
specs/023-guest-list-mobile-state/{spec,plan,research,data-model,quickstart}.md, contracts/ui-contracts.md

public/src/components/utils/gridViewState.js          # NEW: pure helpers: resolveVisibleFields, loadVisibleFields, saveVisibleFields, clampPage
public/src/components/CustomDataGrid.jsx              # props defaultVisibleFields + visibilityStorageKey; page clamp; re-resolve on layout change
public/src/components/Dashboard/WhatsApp/EventSearch.jsx   # background refetch (no guestListLoading), stale-result guard, abort superseded fetch
public/src/components/Dashboard/WhatsApp/GuestListPanel.jsx # pass phone defaults + key and a separate desktop key; keep grid mounted across refreshes
tests/guestList/gridViewState.test.js                 # NEW
package.json                                          # script test:guestlist
```
**Structure Decision**: one new helper module for the logic that can be unit tested; everything else is a small edit to the three components that already own this behaviour.

## Design decisions (details in [research.md](research.md))
- **Background refetch, not a state copy.** Keeping the grid mounted is simpler and safer than exporting the grid's state before the unmount and restoring it after. It also preserves the scroll position and the open filter panel.
- **Column visibility is data, not component state.** A set of visible field names, stored as a JSON array under one key. Stored names that no longer exist are dropped; an empty result falls back to the defaults (FR-013).
- **Layout switch without reload.** `CustomDataGrid` re-resolves its visible columns when the storage key or the default set changes, and leaves filters, sort and page alone (spec edge case). Phone and desktop each have their own key, so a switch loads that layout's own choice.
- **Page clamp.** After a refresh that shrinks the data, the shown page is `min(page, lastPage)` (FR-012).
- **Stale refresh guard.** A refresh result is applied only if the selected event is still the one it was requested for; a newer fetch aborts the older one (the unused `abortRef` in `EventSearch` is wired up for this).

## Risks
- `CustomDataGrid` renders cards below 600px and a table above, while the panel's "phone" is below 900px. Both use the same visible-column set, so the five columns apply to both. Checked in the quickstart.
- `localStorage` can be unavailable (private mode). Helpers catch and fall back to the defaults.
- A saved desktop choice lists the visible columns, so a column added to the Guest List later stays hidden for anyone who already saved a choice on desktop (it can be switched on from the column control). Accepted for now and recorded in the spec's assumptions; storing the hidden columns instead would avoid it if it becomes a problem.
- The grid no longer unmounts on refresh, so any cell that kept state keyed to the old rows (open tooltip, row menus) now survives. Not seen in the current cells; checked by hand.
