# UI Contracts

No HTTP contract changes. The interfaces below are the component props and the helper module that this feature adds.

## `CustomDataGrid` (public/src/components/CustomDataGrid.jsx)
New optional props. When both are omitted the grid behaves exactly as before.

| Prop | Type | Meaning |
|------|------|---------|
| `defaultVisibleFields` | `string[] \| undefined` | Column `field` names visible when nothing is stored. Undefined means all columns. |
| `visibilityStorageKey` | `string \| undefined` | `localStorage` key to read and write the visible fields. Undefined means do not persist. |

Behaviour:
- On mount, visible fields = `resolveVisibleFields({ allFields, defaults: defaultVisibleFields, saved: loadVisibleFields(key) })`.
- When the user changes visibility and a key is set, the new set is saved.
- When `visibilityStorageKey` or `defaultVisibleFields` changes while mounted, visible fields are re-resolved. Page, sort and filters are not touched.
- The displayed page is `clampPage(page, pageSize, processedRows.length)` in client pagination mode.

## `GuestListPanel` (call site)
- Phone (`isMobile`): `defaultVisibleFields={['first_name','last_name','active_member','qr','_']}`, `visibilityStorageKey="gec.guestList.visibleColumns.mobile.v1"`.
- Desktop: `visibilityStorageKey="gec.guestList.visibleColumns.desktop.v1"` and no `defaultVisibleFields` (every column unless a choice is saved).
- Renders the grid whenever an event is selected and the list is not in an event-switch load; a background refresh does not hide the grid.

## `EventSearch.fetchGuestList` (public/src/components/Dashboard/WhatsApp/EventSearch.jsx)
- `fetchGuestList(id)` (event selection): unchanged. Sets `guestListLoading`.
- `fetchGuestList(id, { background: true })` (refetch nonce): does not set `guestListLoading`; replaces the list in place.
- Both: abort the previous in-flight fetch; ignore a result whose `id` is no longer the selected event.

## `gridViewState.js` (public/src/components/utils/gridViewState.js)
Pure functions, no DOM or React imports; `storage` is injected so tests can pass a fake.

| Function | Contract |
|----------|----------|
| `resolveVisibleFields({ allFields, defaults, saved })` | Returns a `Set` of visible fields. `saved` (array) wins if it keeps at least one existing field; else `defaults` filtered to existing fields; else all fields. |
| `loadVisibleFields(storage, key)` | Returns the parsed array or `null` on missing, corrupt, non-array or a throwing storage. Never throws. |
| `saveVisibleFields(storage, key, fields)` | Writes a JSON array of the given names. Never throws (quota or private mode). |
| `clampPage(page, pageSize, total)` | Returns a page in `[0, lastPage]`; `0` when `total` is `0`. |
