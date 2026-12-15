# Feature Specification: Install App Button Auto-Hide

**Feature Branch**: `024-install-button-auto-hide`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "installing the web app button should disappear after 5 seconds use a timeout to and add some translateY animation"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The Install App button goes away by itself (Priority: P1)

A visitor opens the site and the floating "Install App" button appears in the bottom-left corner. If they do nothing, the button slides down and fades out after 5 seconds and stays gone, so it stops covering content.

**Why this priority**: This is the whole request. Today the button stays on every page until the app is installed.

**Independent Test**: Open the site in a browser where the button shows (see `quickstart.md`), do nothing, and watch the button leave about 5 seconds after it appeared.

**Acceptance Scenarios**:

1. **Given** the Install App button has just appeared, **When** 5 seconds pass with no interaction, **Then** the button slides down and fades out, and is then removed from the page.
2. **Given** the button has gone away, **When** the visitor navigates to other pages of the site without reloading, **Then** the button does not come back.
3. **Given** the button has gone away, **When** the visitor reloads the page, **Then** the button appears again (if the app can still be installed) and again leaves after 5 seconds.
4. **Given** the visitor clicks the button before the 5 seconds are over, **When** the install flow starts, **Then** the existing install behaviour is unchanged.

---

### User Story 2 - The button slides in (Priority: P2)

When the button first appears it slides up into place and fades in, instead of popping in.

**Why this priority**: Makes the appearance and the exit feel like one motion. Nice to have; User Story 1 works without it.

**Independent Test**: Load the page where the button shows and watch it arrive from slightly below its resting place.

**Acceptance Scenarios**:

1. **Given** the app can be installed, **When** the button appears, **Then** it moves up from slightly below its resting position while fading in, in well under half a second.
2. **Given** the visitor's device is set to reduce motion, **When** the button appears or leaves, **Then** it does not move (it only appears and disappears).

---

### User Story 3 - The button does not vanish while it is being used (Priority: P2)

A visitor who is hovering over the button, has keyboard focus on it, or has the iOS "how to install" help open does not lose the button in the middle of that. The 5 seconds start again once they stop.

**Why this priority**: Without it the button can disappear just as someone reaches for it, or take the iOS instructions away while they are being read.

**Independent Test**: Hold the pointer over the button for more than 5 seconds: it stays. Move away: it leaves 5 seconds later. On iOS, open the help and wait more than 5 seconds: the help stays open.

**Acceptance Scenarios**:

1. **Given** the pointer is over the button or it has keyboard focus, **When** more than 5 seconds pass, **Then** the button stays.
2. **Given** the pointer leaves the button (or focus moves away), **When** 5 seconds then pass, **Then** the button slides down and leaves.
3. **Given** the iOS install help is open, **When** more than 5 seconds pass, **Then** the help and the button stay; **When** the help is closed, **Then** the button leaves 5 seconds later.

---

### Edge Cases

- The app is already installed, or cannot be installed in this browser: the button never appears, so there is nothing to hide (unchanged).
- The visitor installs the app while the button is showing: the button goes away immediately (unchanged).
- The browser offers the install a second time after the button has left: the button stays hidden until the next page load.
- The button is clicked while it is sliding out: the click still works or is ignored without an error; the page must not break.
- The page is reloaded or the component remounts: the 5 seconds start again from when the button appears.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The Install App button MUST disappear 5 seconds after it appears, unless it is being used (FR-005).
- **FR-002**: The button MUST leave with a slide-down and fade-out lasting about a third of a second, and only be removed from the page when that finishes.
- **FR-003**: The button MUST arrive with a slide-up and fade-in of about the same length.
- **FR-004**: Once hidden, the button MUST stay hidden until the page is next loaded; moving between pages of the site MUST NOT bring it back.
- **FR-005**: While the pointer is over the button, it has keyboard focus, or the iOS install help is open, the button MUST stay. The 5 seconds MUST start again when none of these applies.
- **FR-006**: When the device asks for reduced motion, the button MUST NOT move or slide; it may only appear and disappear.
- **FR-007**: The install behaviour itself (the browser prompt, the iOS help, hiding after installing, never showing when already installed) MUST NOT change.

### Key Entities

- **Install App button**: the floating button offered when the app can be installed. It is either showing, leaving, or hidden for the rest of the page's life.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A visitor who does nothing sees the button leave 5 seconds after it appeared (give or take half a second), in 100% of page loads.
- **SC-002**: After the button has left, it does not reappear until the next page load, in 100% of cases.
- **SC-003**: A visitor who holds the pointer over the button for 15 seconds still has the button, and one who opens the iOS help for 15 seconds still has the help.
- **SC-004**: Installing the app from the button works exactly as before.

## Assumptions

- "The web app button" is the existing floating "Install App" button (`PWAInstallPrompt`), shown on every route.
- The 5 seconds count from when the button appears on screen, not from page load, and apply to both the Chromium button and the iOS button.
- The button is not remembered across visits: each page load may show it for 5 seconds again, because the app is still not installed. A "do not show again" memory is out of scope.
- The slide distance is small (about 24px) and the animation lasts about 300ms; these are easy to change later.
- Pausing while the button is hovered or focused, and while the iOS help is open, is added so the timeout does not hurt people using a mouse, keyboard or screen reader. It can be removed if a strict 5 seconds is wanted.
