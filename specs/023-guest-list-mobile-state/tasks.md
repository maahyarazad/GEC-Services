# Tasks: Guest List Mobile Columns & Preserved Grid State

**Input**: Design documents in `specs/023-guest-list-mobile-state/` (`plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/ui-contracts.md`, `quickstart.md`)

**Tests**: included for the pure helpers (`npm run test:guestlist`, new). The grid and refresh behaviour is checked by hand with `quickstart.md`, because the front end has no component test runner.

**Branch**: the repo is on `main`; create a branch (e.g. `023-guest-list-mobile-state`) before T001.

## Format: `[ID] [P?] [Story] Description`
- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1 to US3 from `spec.md`
- Phase order follows priority: US1 (P1), US3 (P1), US2 (P2). US3 is independent of US1/US2; US2 builds on US1.

## Path conventions
Front end only, in `public/src/`. Tests and the test script live at the repo root (`tests/`, `package.json`), as for feature 022.

---

## Phase 1: Setup

- [X] T001 Add the script `"test:guestlist": "node --test tests/guestList/*.test.js"` next to `test:push` in `package.json` (repo root)

---

## Phase 2: Foundational (blocks all stories)

**Purpose**: the pure helpers every story uses. No React or DOM imports; storage is injected.

- [X] T002 [P] Write the tests first in `tests/guestList/gridViewState.test.js` (CommonJS, `node:test`, load the module with `import("../../public/src/components/utils/gridViewState.js")` like `tests/push/pushDisplay.test.js`). Cover: `resolveVisibleFields` (saved wins; unknown saved names dropped; saved with no existing field falls back to defaults; defaults filtered to existing fields; no defaults means all fields; empty result means all fields); `loadVisibleFields` (valid array, missing key, corrupt JSON, non-array JSON, storage that throws, null storage); `saveVisibleFields` (writes a JSON array, swallows a throwing `setItem`); `clampPage` (inside range, past the end, negative, `total` 0, exact multiple of page size)
- [X] T003 Create `public/src/components/utils/gridViewState.js` (ES module, no imports) exporting `resolveVisibleFields({ allFields, defaults, saved })` returning a `Set`, `loadVisibleFields(storage, key)`, `saveVisibleFields(storage, key, fields)` and `clampPage(page, pageSize, total)`, exactly as in `contracts/ui-contracts.md`. Run `npm run test:guestlist` until T002 passes

**Checkpoint**: helpers green; stories can start.

---

## Phase 3: User Story 1 - Compact Guest List on a phone (P1)

**Goal**: on the phone layout the Guest List shows only First Name, Last Name, Active Member, QR Code and Actions; desktop is unchanged; switching layout updates the columns without a reload.

**Independent test**: `quickstart.md` scenario 1.

- [X] T004 [US1] In `public/src/components/CustomDataGrid.jsx` add the optional prop `defaultVisibleFields` (array of column `field` names; default `undefined`). Initialise `visibleFields` with `resolveVisibleFields({ allFields: columns.map(c => c.field), defaults: defaultVisibleFields, saved: null })` instead of "all columns". Re-resolve it when the defaults change (compare `defaultVisibleFields?.join('|')` with the value from the previous render and call `setVisibleFields` during render, not in an effect), leaving page, sort and filters untouched. Without the prop the result must equal today's "all columns". Import the helpers from `./utils/gridViewState`
- [X] T005 [US1] In `public/src/components/Dashboard/WhatsApp/GuestListPanel.jsx` add a module-level constant `GUEST_LIST_MOBILE_FIELDS = ['first_name', 'last_name', 'active_member', 'qr', '_']` (stable identity) and pass `defaultVisibleFields={isMobile ? GUEST_LIST_MOBILE_FIELDS : undefined}` to the `<CustomDataGrid>` call. Do not change the `key={eid}` or any desktop prop
- [ ] T006 [US1] Check `quickstart.md` scenario 1 at 390px and 1280px, including a live resize across 900px with a filter applied (the filter must stay). Also check the 600 to 900px range, where the grid renders a table, and below 600px, where it renders cards: both must show the five columns **OPEN: manual browser check, not run (Chrome extension not connected).**

**Checkpoint**: US1 works and can ship alone (columns are not saved yet).

---

## Phase 4: User Story 3 - Grid state survives Complete Attendance (P1)

**Goal**: after Complete Attendance (own or from another device) the list refreshes in place; filters, sort, page, page size and column choice are unchanged; no spinner replaces the grid.

**Independent test**: `quickstart.md` scenarios 4 to 8 and 9 (event switch).

- [X] T007 [US3] In `public/src/components/Dashboard/WhatsApp/EventSearch.jsx` change `fetchGuestList` to `fetchGuestList(id, { background = false } = {})`. When `background` is true do not dispatch `setGuestListLoading(true)` and, in `finally`, do not dispatch `setGuestListLoading(false)`. Keep the current behaviour when it is false (event selection)
- [X] T008 [US3] In the same file, make superseded fetches harmless: store each controller in the existing, currently unused `abortRef`, call `abortRef.current?.abort()` before starting a new fetch, and before `dispatch(setSelectedGuestList(...))` skip the result if the request was aborted or `eventIdRef.current?.id !== id`. In `finally`, only touch `setLoading` and `setGuestListLoading` when the request was not aborted (a fetch that was superseded must not clear the newer fetch's loading flag). Not done on purpose: no abort on unmount. A load that finishes after the panel unmounts still has to clear the shared `guestListLoading` flag and fill the list, as it does today; aborting would leave the flag on
- [X] T009 [US3] In the same file make the refetch-nonce `useEffect` call `fetchGuestList(eventIdRef.current.id, { background: true })`; `handleSelect` keeps calling `fetchGuestList(x.id)`. Update the comment above `setGuestListLoading(true)` and the one in `GuestListPanel.jsx` (near `key={eid}`) to say the flag is only for event switches and the grid stays mounted across background refreshes
- [X] T010 [US3] In `public/src/components/CustomDataGrid.jsx`, in client pagination mode only, show and slice by `effectivePage = clampPage(activePage, activePageSize, processedRows.length)` instead of `activePage`: use it in `pagedRows` and in the page passed to the pagination bar (`TablePagination`). Server pagination mode is left as is. Keep `handlePageChange` and the setters unchanged
- [ ] T011 [US3] Check `quickstart.md` scenarios 4 to 9: own check-in, check-in from a second device, guest leaving the filter, page past the end, three rapid check-ins, event switch (including switching while a refresh is in flight). Confirm there is no spinner or flicker of the grid on a refresh and that the Attendance Progress chip stays visible **OPEN: manual browser check, not run (Chrome extension not connected).**

**Checkpoint**: US3 works with or without US1/US2.

---

## Phase 5: User Story 2 - Column choice is remembered (P2)

**Goal**: on the phone layout the visible columns the user picks are saved on the device and restored after leaving the page, switching event or reloading; desktop is not affected.

**Independent test**: `quickstart.md` scenarios 2 and 3.

- [X] T012 [US2] In `public/src/components/CustomDataGrid.jsx` add the optional prop `visibilityStorageKey` (string, default `undefined`). Initialise and re-resolve `visibleFields` with `saved: loadVisibleFields(window.localStorage, visibilityStorageKey)` when a key is set (re-resolve when the key or the defaults change, same render-time pattern as T004, so a layout switch loads the right set and does not touch filters, sort or page). Replace `onVisibilityChange={setVisibleFields}` on `<GridToolbar>` with a handler that calls `setVisibleFields(next)` and, when a key is set, `saveVisibleFields(window.localStorage, key, [...next])`. Guard `window` access so a missing or throwing storage never breaks rendering
- [X] T013 [US2] In `public/src/components/Dashboard/WhatsApp/GuestListPanel.jsx` add the constant `GUEST_LIST_MOBILE_COLUMNS_KEY = 'gec.guestList.visibleColumns.mobile.v1'` and pass `visibilityStorageKey={isMobile ? GUEST_LIST_MOBILE_COLUMNS_KEY : undefined}`. Desktop passes neither prop, so nothing is read or written there
- [ ] T014 [US2] Check `quickstart.md` scenarios 2 and 3 (show an extra column, switch event, reload, desktop unaffected, corrupt stored value) and open the browser console to confirm no errors **OPEN: manual browser check, not run (Chrome extension not connected).**

**Checkpoint**: all three stories work.

---

## Phase 6: Polish & cross-cutting

- [X] T015 Run `npm run test:guestlist` and `npm run test:push` at the repo root (the push tests must still pass), then `cd public && npx eslint src/components/CustomDataGrid.jsx src/components/utils/gridViewState.js src/components/Dashboard/WhatsApp/EventSearch.jsx src/components/Dashboard/WhatsApp/GuestListPanel.jsx` and `npm run build`; fix anything introduced by this feature. Result: both test scripts pass, the build passes, and eslint reports only prop-types errors for the three new props (the file declares no prop-types anywhere) plus problems that were already there
- [ ] T016 Regression check (`quickstart.md` scenario 10): open one other `CustomDataGrid` screen (e.g. `public/src/components/Sections/MemberCardDataGrid.jsx`) and confirm its columns, filters, sorting and paging behave as before, and that the Event Logs panel (`EventLogsPanel.jsx`) still pages correctly **OPEN: manual browser check, not run (Chrome extension not connected).**
- [ ] T017 Run the full `quickstart.md` once more on a 390px viewport and a 1280px viewport and tick off SC-001 to SC-005 in `spec.md` **OPEN: manual browser check, not run (Chrome extension not connected).**

---

## Dependencies & execution order
- Phase 1, then Phase 2 (T002 and T003 in order: tests first, then the module), then the stories, then Polish.
- US1 (T004 to T006) needs T003. US3 (T007 to T011) needs T003 only for T010. US2 (T012 to T014) needs T004 and T005 (same props and call site).
- T004, T010 and T012 all edit `CustomDataGrid.jsx`, and T005 and T013 both edit `GuestListPanel.jsx`: do them in order, not in parallel.

## Parallel opportunities
- T002 can be written while the module skeleton is being created, but T003 completes it.
- US3's `EventSearch.jsx` work (T007 to T009) touches different files from US1's work (T004, T005), so one person can do US1 while another does T007 to T009. T010 then waits for T004.

## Implementation strategy
- **MVP**: Phases 1, 2 and 3 (US1) deliver the phone columns. Phase 4 (US3) is the other P1 and the one that removes the most friction at the door; shipping Phases 1 to 4 is the recommended first release.
- Phase 5 (US2) adds persistence and can follow separately.
- Each phase ends with a manual check from `quickstart.md`, so every increment can be demonstrated on its own.
