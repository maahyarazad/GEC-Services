# Quickstart: validating the Guest List changes

## Prerequisites
- Admin login; an event with at least ~30 guests, some attended and some not.
- Browser dev tools to emulate a phone (width below 900px, e.g. 390px) and a desktop (1280px).
- Dev server as usual (`npm run dev` for the API, `npm run dev` in `public/`).

## Automated
```bash
npm run test:guestlist     # new: helpers for visible fields and page clamping
```
Covers: defaults, saved choice, unknown names dropped, empty or corrupt storage, throwing storage, `clampPage` bounds.

## Manual scenarios
1. **Phone default (US1)**: open Guest List at 390px, select the event. Expect exactly First Name, Last Name, Active Member, QR Code, Actions. Resize to 1280px: all columns appear without a reload; back to 390px: five columns again.
2. **Saved choice (US2)**: at 390px, open the column control and show Phone Number. Select another event: Phone Number is still shown. Reload: still shown. At 1280px the desktop columns are unaffected.
3. **Corrupt storage**: set the key to `not json` in dev tools and reload at 390px: the five defaults appear, no error in the console.
4. **Refresh keeps the view (US3)**: at 390px and again at 1280px, filter on a last name, sort a column, set page size 25 and go to page 2 if there is one. Press Complete Attendance on a guest. Expect: no spinner replaces the grid, the guest shows as attended, the Attendance Progress count goes up, and filter, sort, page, page size and columns are unchanged.
5. **Other device**: with the list filtered on device A, complete attendance for a guest of the same event from device B. Device A refreshes with its view intact.
6. **Guest leaves the filter**: filter "not yet attended" (or an equivalent filter), complete a guest. The guest leaves the list; the filter stays applied.
7. **Page past the end**: on the last page with one row, filter so that row is the only match on a later page, then remove or complete it. The grid shows the nearest valid page, not an empty one.
8. **Rapid check-ins**: complete three guests in quick succession. Final list is correct and the view is unchanged.
9. **Event switch**: select another event. Filters, sort and page reset; the phone column choice remains. Switch events during a refresh: the new event's list is shown, never the old one's.
10. **Desktop view (US4)**: at 1280px, filter on a last name, sort a column, set page size 25 and go to page 2 if there is one, and hide one column (e.g. Phone Number). Press Complete Attendance on a guest. Expect: no spinner replaces the grid; the guest shows as attended; filter, sort, page, page size and the hidden column are unchanged. Reload: the column is still hidden and all other columns are shown. Select another event: the column stays hidden, filter, sort and page reset. Resize to 390px: the phone columns appear (the phone choice, not the desktop one) and the filter stays; resize back: the desktop choice returns. Fresh browser profile (or cleared site data): all columns show on desktop.
11. **Other screens**: open one other `CustomDataGrid` screen (e.g. Member Cards). Columns, filters and paging behave as before.

## Expected outcomes
Map to SC-001 to SC-005 in [spec.md](spec.md); interface details in [contracts/ui-contracts.md](contracts/ui-contracts.md) and the stored value in [data-model.md](data-model.md).
