# Data Model: Guest List view state

No database or API change. All state is in the browser.

## Persisted: phone column choice
| Item | Value |
|------|-------|
| Storage | `window.localStorage` |
| Key | `gec.guestList.visibleColumns.mobile.v1` (the `v1` allows a later format change) |
| Value | JSON array of column `field` names that are visible, e.g. `["first_name","last_name","active_member","qr","_"]` |
| Scope | per device, phone layout only, shared by all events |
| Written | whenever the user changes column visibility on the phone layout |
| Read | when the grid mounts on the phone layout and when the layout switches to phone |

**Validation on read** (`resolveVisibleFields`):
- missing, unparsable or not an array: use the default set
- drop names that are not an existing column
- if nothing is left: use the default set
- the default set is itself filtered to existing columns, so a renamed column cannot produce an empty grid

## Persisted: desktop column choice (US4)
Same shape as the phone choice, with its own key.

| Item | Value |
|------|-------|
| Key | `gec.guestList.visibleColumns.desktop.v1` |
| Value | JSON array of visible column `field` names |
| Scope | per device, desktop layout only, shared by all events |
| Written / read | whenever the user changes columns on desktop / when the grid mounts on desktop or the layout switches to desktop |
| Validation | same as the phone choice; with no valid saved value, every column is shown |

## Defaults
| Layout | Visible columns |
|--------|-----------------|
| Phone (below `md`) | `first_name`, `last_name`, `active_member`, `qr`, `_` (Actions), in column-definition order |
| Desktop | all columns (today's behaviour) until the user changes them; then the saved desktop choice |

## In memory (not persisted): grid view state
Held by `CustomDataGrid` while it stays mounted: page, page size, sort model, filter list, visible fields. Reset when the grid remounts, which happens only when the selected event changes (`key={eid}`) or the page is left.

## State transitions
| Trigger | Page / page size | Sort | Filters | Visible columns |
|---------|------------------|------|---------|-----------------|
| Complete Attendance refresh (own or other device) | kept; page clamped if past the end | kept | kept | kept |
| Select a different event | reset | reset | reset | from storage for the current layout (desktop: all columns if nothing saved) |
| Change columns (either layout) | unchanged | unchanged | unchanged | updated and saved under that layout's key |
| Resize across the `md` breakpoint | kept | kept | kept | re-resolved for the new layout |
| Reload page | reset | reset | reset | from storage for the current layout |
