# Research: Guest List Mobile Columns & Preserved Grid State

## R1. Why the view is lost today
**Finding**: `EventSearch.fetchGuestList` always dispatches `setGuestListLoading(true)`. `GuestListPanel` renders a spinner instead of `<CustomDataGrid key={eid}>` while that flag is set, so the grid unmounts. `CustomDataGrid` keeps page, page size, sort, filters and `visibleFields` in `useState`, so all of it is lost. The refresh after Complete Attendance arrives as a `guestList:refetch` socket event, which bumps `guestListRefetchNonce`, which runs `fetchGuestList` through the same path.
**Decision**: split the two cases. An event selection keeps the loading flag. A nonce refetch does not.
**Alternatives**: (a) export the grid state before unmount and restore it after: more code, loses scroll and open panels, and flashes the spinner. (b) lift page, sort and filter state into Redux: bigger change to a shared component for no extra user value.

## R2. Where to keep the column choice
**Decision**: `localStorage`, one key (`gec.guestList.visibleColumns.mobile.v1`), value is a JSON array of visible field names. Per device and per layout, as the spec assumes.
**Rationale**: the spec says "save this state" for a device used at the door; the app already uses `localStorage` (`cookieUtils.js`, `push.js`). No server change.
**Alternatives**: server-side per-user preference (needs a table and endpoints, not asked for); `sessionStorage` (lost on reload).

## R3. How the grid learns the defaults
**Decision**: two optional `CustomDataGrid` props, `defaultVisibleFields` and `visibilityStorageKey`. Without them the grid behaves exactly as before (all columns visible, nothing stored).
**Rationale**: the grid is shared by 8 screens; additive props keep them untouched. The panel knows the layout and the field names, so it passes them.
**Alternatives**: hide columns by filtering the `columns` array in the panel. Rejected: the column panel could no longer show them, which breaks FR-003.

## R4. Layout switch without a reload
**Decision**: the grid tracks the storage key it resolved last; when the prop changes (phone to desktop or back) it re-resolves `visibleFields` during render, leaving filters, sort and page alone. The grid is not remounted on a breakpoint change.
**Rationale**: remounting would drop the filter, which the spec's edge cases forbid. Keying only on the event (`key={eid}`) stays as is.

## R5. Out-of-range page after a refresh
**Finding**: the client-side slice is `processedRows.slice(page*size, ...)`, so a page past the end shows no rows.
**Decision**: clamp with a pure helper, `clampPage(page, pageSize, total)`, used for the displayed page. Applies to all client-mode grids; today that state is an empty page, so no screen relies on it.

## R6. Stale or overlapping refreshes
**Finding**: `abortRef` exists in `EventSearch` but is never assigned, so a slow refresh for event A can land after the user selects event B and overwrite B's list.
**Decision**: assign each fetch's controller to `abortRef`, abort the previous one when a new fetch starts, and drop a result whose event id no longer equals the selected event.
**Rationale**: with background refetch, overlapping requests become more likely (several check-ins in a row), so this now matters. It also satisfies the last edge case in the spec.

## R7. Refresh indicator
**Decision**: no overlay and no spinner for a background refresh. `CustomDataGrid`'s `loading` overlay blocks clicks, which would get in the way of checking in guests quickly. Rows update in place and the Attendance Progress chip stays visible.

## R8. Phone threshold
**Decision**: reuse the panel's existing `isMobile` (below `md`). The codebase already has three thresholds and the panel's own comment says not to add a fourth.

## R9. Desktop parity (US4, added 2026-12-15)
**Finding**: the refresh fix (R1, R6, R7) lives in `EventSearch.fetchGuestList`, which both layouts use (inline on desktop, in the modal on phone). So desktop already keeps its page, sort, filters and columns across a refresh once that fix is in. Checked in code: on desktop nothing else sets `guestListLoading` or remounts the grid; only an event selection does.
**Decision**: the only desktop change is a saved column choice, with its own key (`gec.guestList.visibleColumns.desktop.v1`) and no default set, so every column is shown until the user changes it. Phone and desktop keys are separate (FR-005).
**Rationale**: the user asked for "the same preservation of state" on desktop; saving the column choice is the part of the phone behaviour that does not come for free. No new props or helpers are needed: `visibilityStorageKey` without `defaultVisibleFields` already means "all columns unless a choice is saved".
**Alternatives**: one shared key for both layouts (rejected: a five-column phone choice would hide columns on desktop, and the reverse); not saving on desktop (rejected: not "the same").
**Known limit**: a saved list of visible columns hides columns added later (see the risk in plan.md).

No NEEDS CLARIFICATION items remain.
