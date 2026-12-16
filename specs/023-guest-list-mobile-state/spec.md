# Feature Specification: Guest List Mobile Columns & Preserved Grid State

**Feature Branch**: `023-guest-list-mobile-state`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "In the Guest List DataGrid, in the Mobile View only View the FirstName, LastName, ActiveMember, QRCode, and Actions column - We need to save this state and when the Complete Attendance triggered and the list gets refreshed it should preserve the DataGridState and also the Filters should be preserved"

**Amendment 2026-12-15**: "apply the same preservation of state in the datagrid for the Guestlist in the desktop application" (User Story 4; "desktop application" means the desktop layout of the admin web app, which is the only desktop client)

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Compact Guest List on a phone (Priority: P1)

A staff member checks guests in at the door from a phone. The Guest List currently shows every column, so the table scrolls sideways and the key information is hard to reach. On a phone-sized screen the Guest List shows only First Name, Last Name, Active Member, QR Code and Actions.

**Why this priority**: This is the core ask. It makes the Guest List usable at the door, where phones are the main device.

**Independent Test**: Open the Guest List for an event on a phone-sized screen and confirm exactly those five columns are visible. Open the same list on a desktop-sized screen and confirm the full column set is unchanged.

**Acceptance Scenarios**:

1. **Given** an event is selected and the screen is phone-sized, **When** the Guest List loads, **Then** only First Name, Last Name, Active Member, QR Code and Actions are shown, in that order.
2. **Given** the screen is desktop-sized, **When** the Guest List loads, **Then** all columns are shown exactly as before.
3. **Given** the screen is resized from desktop to phone width (or the reverse), **When** the layout switches, **Then** the visible columns switch to match the new layout without reloading the page.
4. **Given** the phone layout, **When** the staff member opens the grid's column controls, **Then** they can still turn other columns on or off. The five columns above are only the default.

---

### User Story 2 - Column choice is remembered (Priority: P2)

On a phone, if the staff member shows or hides columns, that choice is saved. When they come back to the Guest List later, or switch to another event, their column choice is still there.

**Why this priority**: Without it the staff member has to redo their column choice every visit. It matters less than the default layout in Story 1.

**Independent Test**: On a phone-sized screen, show an extra column, leave the page and return (or reload). The extra column is still shown. Do the same on desktop and confirm the phone choice is not affected.

**Acceptance Scenarios**:

1. **Given** the phone layout, **When** the staff member changes which columns are visible, **Then** the choice is saved for this device and survives leaving and returning to the Guest List and reloading the page.
2. **Given** a saved phone column choice, **When** the staff member selects a different event, **Then** the same column choice applies to that event's list.
3. **Given** no saved choice exists, **When** the Guest List opens on a phone, **Then** the five default columns from Story 1 are shown.
4. **Given** a saved column choice made on a phone, **When** the Guest List is opened at desktop width, **Then** the desktop layout is not affected by it.

---

### User Story 3 - Grid state survives Complete Attendance (Priority: P1)

A staff member filters the list (for example, by a last name or by "not yet attended"), sorts it, and moves to a later page. They then complete attendance for a guest. The list refreshes with the new attendance status, and the filters, sort order, page, page size and column choices are all still in place. They are not reset to the first page with an unfiltered list.

**Why this priority**: Losing filters after every check-in forces the staff member to rebuild their view for each guest. At a busy door this is the most disruptive problem.

**Independent Test**: Apply a filter, a sort and go to page 2. Complete attendance for a guest on that page. After the refresh, confirm the filter, sort, page, page size and visible columns are unchanged and the guest shows as attended.

**Acceptance Scenarios**:

1. **Given** a filter is applied to the Guest List, **When** attendance is completed and the list refreshes, **Then** the same filter is still applied and the rows shown reflect the new data.
2. **Given** a sort order, page and page size are set, **When** the list refreshes after Complete Attendance, **Then** the sort order, page and page size are unchanged.
3. **Given** a list refresh is triggered by another device completing attendance for the same event, **When** the list refreshes, **Then** this device's filters, sort, page and column choices are also preserved.
4. **Given** the staff member selects a different event, **When** that event's list loads, **Then** filters, sort and page are reset for the new event (as they are today). The saved column choice still applies.
5. **Given** a refresh is in progress, **When** the new data arrives, **Then** the staff member does not see the grid replaced by a full-screen loader that discards what they were looking at.

---

### User Story 4 - Desktop Guest List keeps its view too (Priority: P2)

A staff member works the Guest List on a desktop or laptop. After Complete Attendance the list refreshes and their filters, sort order, page, page size and column choice are all still in place, exactly as on a phone. If they hide or show columns, that choice is saved on the device and comes back after leaving the page, switching event or reloading. Until they change anything, the desktop list shows every column, as it does today.

**Why this priority**: Same need as User Story 3 on a larger screen. The refresh behaviour is shared by both layouts, so the extra work is the saved column choice and proving it on desktop.

**Independent Test**: At desktop width, filter, sort and go to page 2, hide one column, then complete attendance for a guest. After the refresh nothing has changed. Reload the page: the hidden column is still hidden. Resize to phone width: the phone column choice applies, not the desktop one.

**Acceptance Scenarios**:

1. **Given** the desktop layout with a filter, sort, page, page size and column choice, **When** attendance is completed (here or on another device) and the list refreshes, **Then** all of them are unchanged and the rows show the new attendance status.
2. **Given** the desktop layout and nothing saved, **When** the Guest List opens, **Then** every column is shown, as before this feature.
3. **Given** the staff member hides or shows columns on desktop, **When** they leave and return, switch event or reload, **Then** the same columns are shown.
4. **Given** a saved desktop choice and a saved phone choice, **When** the screen is resized across the phone/desktop breakpoint, **Then** each layout shows its own saved columns and the filter, sort and page are unchanged.

---

### Edge Cases

- A filter is applied and the refreshed data leaves fewer rows than the current page needs (for example, the last row on the last page is filtered out). The grid must land on a valid page, not on an empty one.
- The guest whose attendance was just completed no longer matches the active filter (for example, filter "not yet attended"). They leave the filtered view and the filter itself stays applied.
- Several refreshes arrive back to back (several check-ins in quick succession). State must be preserved across all of them.
- The saved column choice refers to a column that no longer exists. It is ignored and the defaults apply.
- Saved storage is unavailable or cleared. The Guest List falls back to the defaults without an error.
- The screen is rotated or resized across the phone/desktop breakpoint while a filter is applied. The filter stays applied.
- The event is switched while a refresh for the previous event is still in flight. The old event's state is not applied to the new event.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: On a phone-sized screen, the Guest List MUST by default show only First Name, Last Name, Active Member, QR Code and Actions.
- **FR-002**: On a desktop-sized screen, the Guest List MUST by default keep its current full column set and behaviour.
- **FR-003**: Staff MUST be able to show or hide other columns on a phone-sized screen. The five columns above are the default, not a fixed limit.
- **FR-004**: The phone column choice MUST be saved on the device and restored when the Guest List is reopened, the page is reloaded, or a different event is selected.
- **FR-005**: The saved phone column choice and the saved desktop column choice MUST be kept separately: a change on one layout MUST NOT change the other.
- **FR-006**: When the Guest List is refreshed after Complete Attendance, the active filters MUST be preserved.
- **FR-007**: When the Guest List is refreshed after Complete Attendance, the sort order, current page, page size and column visibility MUST be preserved. FR-006 to FR-010 and FR-012 apply to both the phone and the desktop layout.
- **FR-008**: The same preservation MUST apply when a refresh is triggered by another user or device completing attendance for the same event.
- **FR-009**: The refreshed list MUST show the updated attendance status for the affected guest(s) and the updated Attendance Progress count.
- **FR-010**: A refresh MUST NOT replace the grid with a loader that discards the staff member's current view. A non-disruptive loading indication is acceptable.
- **FR-011**: Selecting a different event MUST reset filters, sort and page for the new event. The saved phone column choice MUST still apply.
- **FR-012**: If the preserved page no longer exists after a refresh, the grid MUST show the nearest valid page.
- **FR-013**: Missing, corrupt or outdated saved data MUST fall back to the defaults without showing an error.
- **FR-014**: On a desktop-sized screen, a column choice made by the staff member MUST be saved on the device and restored when the Guest List is reopened, the page is reloaded, or a different event is selected. With nothing saved, every column is shown.

### Key Entities

- **Guest List view state**: What the staff member has set up in the grid: visible columns, applied filters, sort order, current page and page size. Column visibility is saved per device and per layout (phone or desktop), as two separate choices. The rest lives only for the current session and event.
- **Layout (phone or desktop)**: The screen-size class that decides the default columns and which saved column choice applies.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On a phone-sized screen, 100% of Guest List loads with no saved choice show exactly the five specified columns, and the staff member can see all of them without scrolling sideways.
- **SC-002**: After Complete Attendance, 100% of refreshes keep the applied filters, sort order, page, page size and visible columns unchanged.
- **SC-003**: A staff member can check in several guests in a row on a filtered, sorted list without re-applying any filter or sort between guests.
- **SC-004**: A phone column choice is still in place after leaving the page and returning, in 100% of cases where device storage is available.
- **SC-005**: Until a staff member changes the columns, the desktop Guest List looks and works exactly as before this change.
- **SC-006**: On desktop, 100% of refreshes after Complete Attendance keep the filters, sort order, page, page size and visible columns, and a desktop column choice is still in place after leaving the page and returning, in 100% of cases where device storage is available.

## Assumptions

- "Mobile View" is the existing phone/tablet-portrait layout the Guest List panel already switches to (below the panel's current layout breakpoint). No new breakpoint is introduced.
- "ActiveMember", "FirstName", "LastName" and "QRCode" refer to the existing First Name, Last Name, Active Member and QR Code columns of the Guest List. "Actions" is the existing actions column.
- "Save this state" applies to column visibility, saved on the device. Filters, sort and page are preserved across refreshes within a session but are not kept across a page reload or an event switch.
- The Guest List is shown only to signed-in admin staff, so no new access rules are needed.
- Column choices are saved per device, not per user account or per event. Phone and desktop each keep their own choice.
- A column added to the Guest List later is not shown automatically to a staff member who already saved a choice on that layout; they can turn it on from the column control. Resetting is done by clearing the site's stored data.
- Complete Attendance and its refresh behaviour already exist. This feature changes only how the grid presents and keeps its view across that refresh.
