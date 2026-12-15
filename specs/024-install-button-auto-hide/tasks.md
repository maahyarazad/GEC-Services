# Tasks: Install App Button Auto-Hide

**Input**: Design documents in `specs/024-install-button-auto-hide/` (`plan.md`, `spec.md`, `quickstart.md`)

**Tests**: none. The change is timers and CSS in one component and the front end has no component test runner; every story is checked by hand with `quickstart.md`, plus `eslint` and `vite build`.

**Branch**: the repo is on `023-guest-list-mobile-state` with unrelated uncommitted work (the amended 023 spec and the new PWA icons). Commit or stash that, then create `024-install-button-auto-hide` from `main` before T001. The file edited here, `public/src/components/PWAInstallPrompt.jsx`, is not touched by that work.

## Format: `[ID] [P?] [Story] Description`
- **[P]**: can run in parallel (different files, no dependency on an unfinished task). None here: every code task edits the same file, so they run in order.
- **[Story]**: US1 to US3 from `spec.md`

## Path conventions
Front end only: `public/src/components/PWAInstallPrompt.jsx`. The component is rendered once, above the routes, in `public/src/App.jsx`, so it stays mounted while the visitor moves between pages. No change to `App.jsx` is needed.

---

## Phase 1: Setup

- [ ] T001 Create the branch `024-install-button-auto-hide` from `main` (see the note above), and confirm the button can be made to show: open the site with DevTools device toolbar set to an iPhone, reload, and see the floating "Install App" button at the bottom left (the iOS path needs no install event). Keep this setup for the checks below Partly done: the branch step is skipped on purpose (implemented on `025-mobile-layout-and-icons` at the user's request); the iPhone-emulation setup check needs a browser and was not run.

---

## Phase 2: Foundational

No blocking prerequisites: no new dependency, data or shared module.

---

## Phase 3: User Story 1 - The Install App button goes away by itself (P1)

**Goal**: 5 seconds after the button appears it slides down, fades out and is removed; it does not return until the next page load.

**Independent test**: `quickstart.md` scenarios 1 to 3 and 9.

- [X] T002 [US1] In `public/src/components/PWAInstallPrompt.jsx` add `import { keyframes } from '@mui/material/styles';` and, above the component, `const AUTO_HIDE_MS = 5000;`, `const EXIT_MS = 300;` and `const slideOut = keyframes` going from `{ opacity: 1, transform: 'translateY(0)' }` to `{ opacity: 0, transform: 'translateY(24px)' }` Done: `keyframes` import, `AUTO_HIDE_MS`, `EXIT_MS` (plus `ENTER_MS`, `SLIDE_PX`) and `slideOut` added.
- [X] T003 [US1] In the same file add state `const [leaving, setLeaving] = useState(false);` and `const [dismissed, setDismissed] = useState(false);` next to the other `useState` calls, then two effects placed with the other hooks, **above** the early `return null` lines. Define `const visible = !installed && (installPrompt !== null || iOS) && !dismissed;` (move `const iOS = isIOS();` above the effects so it can be used). Effect 1: `useEffect(() => { if (!visible || leaving) return; const t = setTimeout(() => setLeaving(true), AUTO_HIDE_MS); return () => clearTimeout(t); }, [visible, leaving]);`. Effect 2: `useEffect(() => { if (!leaving) return; const t = setTimeout(() => setDismissed(true), EXIT_MS); return () => clearTimeout(t); }, [leaving]);`. Both clear their timeout on cleanup so an unmount or an install cancels them Done: `leaving`/`dismissed` state, `visible`, and the two timeout effects, above the early returns.
- [X] T004 [US1] In the same file make the render respect the new state: add `if (dismissed) return null;` next to the existing `if (installed) return null;`, and add to `buttonSx` `animation: leaving ? \`${slideOut} ${EXIT_MS}ms ease-in forwards\` : undefined` and `pointerEvents: leaving ? 'none' : 'auto'`. Both the iOS and the Chromium `<Button>` already use `buttonSx`, so no other change. Do not touch `handleInstall`, `detectInstalled` or the `appinstalled` handling Done: `if (installed || dismissed) return null;`, `animation` and `pointerEvents` in `buttonSx`.
- [ ] T005 [US1] Check `quickstart.md` scenarios 1 to 3 on the iPhone emulation: leaves about 5 s after appearing, element removed from the DOM, does not return when navigating, returns after a reload, and a click within 5 s still opens the iOS help. Then scenario 9 on a Chromium browser if the install prompt is available (otherwise say so in the result) **OPEN: manual browser check, not run (Chrome extension not connected).**

**Checkpoint**: US1 works and can ship alone (it leaves with a slide-down, arrives without animation).

---

## Phase 4: User Story 2 - The button slides in (P2)

**Goal**: the button rises from slightly below and fades in when it appears; reduced-motion users get no movement.

**Independent test**: `quickstart.md` scenarios 4 and 8.

- [X] T006 [US2] In `public/src/components/PWAInstallPrompt.jsx` add `const slideIn = keyframes` going from `{ opacity: 0, transform: 'translateY(24px)' }` to `{ opacity: 1, transform: 'translateY(0)' }`, and change the `animation` in `buttonSx` to `leaving ? \`${slideOut} ${EXIT_MS}ms ease-in forwards\` : \`${slideIn} 300ms ease-out\``. Add to `buttonSx` `'@media (prefers-reduced-motion: reduce)': { animation: 'none' }` so neither animation runs for those users (the button then just appears, and disappears when the exit timeout ends) Done: `slideIn` added; `animation` is `slideIn` unless leaving; reduced-motion media query added.
- [ ] T007 [US2] Check `quickstart.md` scenarios 4 and 8: the rise on load, and no movement with reduced motion emulated. Check there is no flicker at the end of the exit (the button must not jump back before it is removed) **OPEN: manual browser check, not run (Chrome extension not connected).**

**Checkpoint**: US1 and US2 work together.

---

## Phase 5: User Story 3 - The button does not vanish while it is being used (P2)

**Goal**: hovering, keyboard focus and an open iOS help dialog hold the button; the 5 seconds start again afterwards.

**Independent test**: `quickstart.md` scenarios 5 to 7.

- [X] T008 [US3] In `public/src/components/PWAInstallPrompt.jsx` add state `hovered` and `focused` (both `useState(false)`). Compute `const paused = hovered || focused || showIOSHelp;` and change effect 1 from T003 to `if (!visible || leaving || paused) return;` with `[visible, leaving, paused]` as its dependencies, so a timer is cleared when a pause starts and a full new 5 s starts when it ends Done: `hovered`/`focused` state; `paused = hovered || focused || showIOSHelp`; effect 1 depends on `paused`.
- [X] T009 [US3] In the same file add `onMouseEnter={() => setHovered(true)}`, `onMouseLeave={() => setHovered(false)}`, `onFocus={() => setFocused(true)}` and `onBlur={() => setFocused(false)}` to **both** `<Button>` elements (the iOS one and the Chromium one). Do not add them to the `Dialog`: `showIOSHelp` already covers it Done, with one change: pointer handlers are mouse-only (`onPointerEnter` checks `pointerType === 'mouse'`) so a tap cannot leave the button stuck as hovered, and `onFocus` only counts `:focus-visible`, because MUI gives focus back to the button when the iOS help closes and that would otherwise hold the button for good. Both handlers are on both buttons.
- [ ] T010 [US3] Check `quickstart.md` scenarios 5 to 7: hover 15 s, Tab focus 15 s, and the iOS help open 15 s, each followed by the button leaving 5 s after the pause ends. Also check a touch device or touch emulation: tapping the button must not leave it stuck in the hovered state forever (if it does, reset `hovered` on `onTouchEnd` or use `onPointerEnter`/`onPointerLeave` with `pointerType === 'mouse'` only, and note the change here) **OPEN: manual browser check, not run (Chrome extension not connected).**

**Checkpoint**: all three stories work.

---

## Phase 6: Polish & cross-cutting

- [X] T011 Run `cd public && npx eslint src/components/PWAInstallPrompt.jsx` and `npm run build`; fix anything this change introduced (findings that were there before are fine). Confirm `git diff` touches only `PWAInstallPrompt.jsx` (plus the spec files) Done: eslint on `PWAInstallPrompt.jsx` reports nothing; `npm run build` passes; the diff touches only that file (plus spec files).
- [ ] T012 Run the full `quickstart.md` once, including scenario 10 (no console errors, including navigating away while the timer runs), and tick off SC-001 to SC-004 in `spec.md` **OPEN: manual browser check, not run (Chrome extension not connected).**

---

## Dependencies & execution order
- T001, then US1 (T002 to T005), then US2 (T006, T007), then US3 (T008 to T010), then Polish. All code tasks edit the same file, so there are no parallel tasks.
- US2 and US3 only need T002 to T004 (the `leaving` / `dismissed` state and `buttonSx`); either can follow US1 first. T008 changes the effect written in T003.

## Implementation strategy
- **MVP**: Phase 1 and Phase 3 (US1): the button goes away after 5 seconds with a slide-down. That is the request.
- Phase 4 adds the entrance animation the request also asks for; ship it with US1 (about 5 lines).
- Phase 5 protects people who are hovering, tabbing or reading the iOS help; recommended in the same release.
- Each phase ends with a check from `quickstart.md`, so every increment can be shown on its own.
