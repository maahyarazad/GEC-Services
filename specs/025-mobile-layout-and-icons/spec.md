# Feature Specification: Mobile Layout Polish & High-Quality App Icons

**Feature Branch**: `025-mobile-layout-and-icons`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "in the mobile view: 1- in the slide-menu__content update the css from padding: 16px to padding 2px. 2- in the CustomDataGrid in mobile view I have added some changes, keep those and also make the filter row on top sticky so when the user scrolls down it does not go away. 3- make sure the site.webmanifest uses the highest quality for the icon"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Slide-out panels use the full width on a phone (Priority: P1)

On a phone, every slide-out panel (Guest List, Contact Book, Response Logs, Unsubscribed, Event Logs) leaves 16px of empty space around its content. The content area gets a 2px margin instead, so tables, cards and forms use nearly the whole screen width.

**Why this priority**: Small screens need every pixel; this is a one-line change that benefits every panel.

**Independent Test**: Open any slide-out panel on a phone-sized screen and check the content reaches within 2px of the screen edges. Open it on a desktop-sized screen and check nothing changed.

**Acceptance Scenarios**:

1. **Given** a phone-sized screen, **When** a slide-out panel is open, **Then** its content area has 2px of padding on every side.
2. **Given** a tablet or desktop-sized screen, **When** a slide-out panel is open, **Then** its content area keeps the current 16px padding.
3. **Given** the narrower padding, **When** the panel's content is shown, **Then** nothing is cut off or overlaps the panel's header, and the content still fills the height left under the header.

---

### User Story 2 - The grid's filter row stays on screen while scrolling (Priority: P1)

On a phone, a list shown in the grid can be long. The row at the top of the grid with the Filters (and Columns) control and the "N active" filter indicator stays pinned at the top while the staff member scrolls down through the rows, so they can change a filter without scrolling back up. The recent mobile changes to the grid's cards (tighter spacing between cards and around them) stay exactly as they are.

**Why this priority**: Without it, filtering a long list on a phone means scrolling all the way back up every time.

**Independent Test**: On a phone-sized screen open a list with more rows than fit on screen, scroll down several screens, and check the filter row is still at the top and still works. Check the card spacing is the same as it is now.

**Acceptance Scenarios**:

1. **Given** a grid with more rows than fit on a phone screen, **When** the staff member scrolls down, **Then** the filter row stays visible at the top of the scrolling area with a solid background, and the rows scroll underneath it.
2. **Given** the filter row is pinned after scrolling, **When** the staff member taps the Filters control, **Then** the filter panel opens next to it and works as it does at the top of the list.
3. **Given** the grid sits inside a panel with its own fixed header (a slide-out panel), **When** the content scrolls, **Then** the filter row pins just below that header and is not hidden behind it.
4. **Given** a grid that already scrolls inside a fixed-height area (such as the Guest List), **When** the staff member scrolls it, **Then** it behaves as it does today: the filter row stays at the top of the grid.
5. **Given** the recent mobile card changes (spacing of 4px between cards and 4px around them, and no extra bottom space on the last card), **When** this feature is added, **Then** those values are unchanged.
6. **Given** a tablet or desktop-sized screen, **When** the grid is used, **Then** it looks and behaves as before.

---

### User Story 3 - The web app manifest offers the best icons (Priority: P2)

The installed app's icon (home screen, app launcher, task switcher, install dialog and splash screen) is sharp at every size. The manifest lists a full set of icon sizes, each made directly from the club's logo file, with the largest at the full 512×512 size browsers use for install and splash screens, plus separate icons for devices that crop icons into shapes.

**Why this priority**: It improves how the app looks once installed, but nothing is broken without it. The previous icon update already gave the two main sizes.

**Independent Test**: Open the browser's manifest viewer for the site: every listed icon loads, there are no warnings, and the 512×512 icon is crisp when viewed at full size.

**Acceptance Scenarios**:

1. **Given** the manifest, **When** it is read, **Then** it lists regular icons at 96, 128, 144, 192, 256, 384 and 512 pixels, and separate shape-safe ("maskable") icons at 192, 384 and 512 pixels, and every listed file exists.
2. **Given** each icon file, **When** it is compared with the club logo file, **Then** it was made by shrinking the logo, never by enlarging it, so it is as sharp as the source allows.
3. **Given** a shape-safe icon, **When** a phone crops it to a circle, **Then** the whole logo is still visible.
4. **Given** devices that already installed the app, **When** they next refresh the manifest, **Then** they pick up the new files (the icon web addresses change with a new version number).

---

### Edge Cases

- A page that has its own fixed top bar on a phone: the pinned filter row would sit behind it. Such a page can set where the filter row pins; the default is the very top.
- The filter panel is open and the list is scrolled: the panel stays attached to its button.
- A grid with no toolbar (`showToolbar` off): nothing pins, nothing changes.
- A browser that does not support the newer clipping rule: the filter row still works, it just does not pin when the whole page scrolls (it still pins inside a scrolling area).
- The grid is shown with no rows or while loading: the filter row still shows at the top, as today.
- The slide-out panel is narrower than the phone (tablet width up to 768px): the 2px padding applies up to the same width at which the panel already goes full-screen.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: On screens up to 768px wide (the width at which slide-out panels already take the full screen), the content area of every slide-out panel MUST have 2px of padding instead of 16px.
- **FR-002**: Above 768px the slide-out panel content padding MUST stay 16px.
- **FR-003**: On phone-sized screens (the grid's existing phone layout), the grid's top toolbar row (Filters / Columns control and active-filter indicator) MUST stay pinned at the top of the scrolling area while rows scroll beneath it.
- **FR-004**: The pinned row MUST have an opaque background and sit above the rows, and MUST NOT change height or position when pinned.
- **FR-005**: Inside a slide-out panel, the pinned row MUST pin directly below the panel's own header, whatever the header's height.
- **FR-006**: The filter panel MUST keep working while the row is pinned.
- **FR-007**: The existing mobile card spacing in the grid (4px between cards, 4px around the list, no extra padding under the last card) MUST be kept unchanged.
- **FR-008**: The grid on tablet and desktop widths MUST NOT change.
- **FR-009**: The manifest MUST list regular icons at 96, 128, 144, 192, 256, 384 and 512 pixels and shape-safe icons at 192, 384 and 512 pixels, each pointing to an existing file.
- **FR-010**: Every icon MUST be produced from the club logo file at no larger than the logo's own resolution (no enlarging), on an opaque white background, with shape-safe icons keeping the whole logo inside the central safe area.
- **FR-011**: The icon addresses in the manifest MUST carry a new version number so installed copies refresh.
- **FR-012**: Icons used elsewhere (home-screen icon for iOS, push-notification icon) MUST keep working.

### Key Entities

- **Slide-out panel content area**: the padded region under the panel's header that holds each panel's content.
- **Grid toolbar row**: the top row of every data grid with the Filters / Columns control and the active-filter indicator.
- **Manifest icon set**: the list of icon files, sizes and purposes (regular or shape-safe) that the installed app uses.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On a 390px-wide screen the content of every slide-out panel is within 2px of both screen edges; at 1024px it is still 16px.
- **SC-002**: On a 390px-wide screen, after scrolling a long list down by at least three screens, the filter row is still visible at the top and the Filters control opens its panel in 100% of the grids that appear on a phone.
- **SC-003**: The mobile card spacing before and after this feature is identical.
- **SC-004**: The browser's manifest viewer shows the full icon set with no warnings or missing files, and the 512px icon shows no blur or enlargement artefacts when viewed at 100%.
- **SC-005**: The desktop grid and the desktop slide-out panels look and work exactly as before.

## Assumptions

- "Mobile view" for the slide-out panel means 768px or narrower, the same width the panel already uses to go full-screen. For the grid it means its existing phone layout (below 600px wide).
- "The filter row on top" is the grid's toolbar row (Filters / Columns control, active-filter indicator). The pagination bar at the bottom is not part of this request.
- The 2px padding is intended for all slide-out panels, since they share one content style.
- "Highest quality" means the sharpest the supplied logo file (`adaptive-icon.png`, 1024px canvas with the logo about 540px wide) can give: sizes up to 512px made without enlarging, and more sizes in between so the device picks the nearest instead of rescaling. A 1024px icon would require enlarging the logo about 1.6 times and so would be blurrier, not better; a sharper source (a vector logo) would be needed for that.
- The grid's current uncommitted mobile card changes in the working tree are intended and are to be committed with this work.
- The site's favicon files are not part of this request.
