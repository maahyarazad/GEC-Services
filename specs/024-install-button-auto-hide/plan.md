# Implementation Plan: Install App Button Auto-Hide

**Branch**: `024-install-button-auto-hide` (not created yet; the repo is on `023-guest-list-mobile-state`) | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

## Summary
One component changes: `public/src/components/PWAInstallPrompt.jsx`. A `setTimeout` of 5 seconds, started when the button is on screen, starts a 300 ms exit animation (`translateY` down plus fade); a second timeout removes the button when the animation is over. A matching entrance animation (`translateY` up plus fade) plays when the button mounts. The timer is held back while the button is hovered or focused or the iOS help dialog is open, and restarts when that ends.

## Technical Context
**Language**: JavaScript (ES modules), React 19, MUI 7 (`keyframes` is exported by `@mui/material/styles`; Emotion is already a dependency).
**New dependencies**: none.
**Storage**: none. The hidden state lives in component state for the page's life; a reload shows the button again.
**Testing**: the front end has no test runner and this change is timers plus CSS, with no pure logic worth extracting. Checked by hand with `quickstart.md`, plus `eslint` and `vite build`.
**Target Platform**: browsers where the install button shows: Chromium (via `beforeinstallprompt`) and iOS Safari (manual help).
**Project Type**: web application; front end only, one file.
**Constraints**: install behaviour must not change (FR-007); honour `prefers-reduced-motion`; timers cleaned up on unmount; no flash of the button after it has gone.
**Scale/Scope**: one component, about 40 added lines.

## Constitution Check
`.specify/memory/constitution.md` is still the unfilled template: no gates apply. Self-check: no dependency, API, schema or storage change; the install logic is untouched.

## Project Structure
```text
specs/024-install-button-auto-hide/{spec,plan,quickstart,tasks}.md
public/src/components/PWAInstallPrompt.jsx   # EDIT: constants, keyframes, leaving/dismissed/hover state, two timeouts, animation in buttonSx
```
No data model or contracts: no data and no external interface change.

## Design decisions
- **Timers, not CSS-only.** The user asked for a timeout. A `setTimeout(AUTO_HIDE_MS = 5000)` sets `leaving`; a second `setTimeout(EXIT_MS = 300)` sets `dismissed`, after which the component returns `null`. A CSS-only `animation-delay` could not be paused for hover/focus/dialog and would leave the button clickable but invisible.
- **Keyframes via `keyframes` from `@mui/material/styles`.** Enter: `translateY(24px)` and `opacity 0` to `translateY(0)` and `opacity 1`. Exit: the reverse, `forwards` so it does not snap back before removal. 300 ms, ease-out in and ease-in out. The animation lives in `buttonSx`, which both the Chromium and the iOS buttons share, so both behave the same.
- **Where the clock starts.** A single effect watches `visible` (the component would render a button), `leaving`, and `paused`; it arms the 5 s timeout only when the button is visible, not leaving and not paused, so the clock starts when the button actually appears (the install prompt can arrive after mount) and restarts when a pause ends.
- **Paused** is `hovered || focused || showIOSHelp`. Pointer enter/leave and focus/blur handlers go on both `<Button>`s. Opening the iOS dialog moves focus into the dialog, so `showIOSHelp` is needed separately.
- **Hooks before early returns.** The component returns `null` early (`installed`, nothing to offer). New hooks go above those returns so hook order never changes between renders.
- **Dismissal is permanent for the page.** `dismissed` is never reset, so a later `beforeinstallprompt` or `adopt()` cannot bring the button back, and SPA navigation keeps the component mounted (it sits above the routes in `App.jsx`), so it does not return either. Not stored across loads (spec assumption).
- **While leaving**: `pointerEvents: 'none'`, so a click on a fading button cannot start a half-finished install.
- **Reduced motion**: `@media (prefers-reduced-motion: reduce)` sets `animation: 'none'`; the button simply appears and, 300 ms after the timeout, disappears.

## Risks
- The Chromium button needs an installable, not-yet-installed app to show. To test without that, emulate an iPhone in DevTools: the iOS path shows the button without `beforeinstallprompt`. `quickstart.md` covers both.
- `getInstalledRelatedApps()` and `display-mode: standalone` already keep the button away for installed apps; not touched.
