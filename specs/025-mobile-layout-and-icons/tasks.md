# Tasks: Mobile Layout Polish & High-Quality App Icons

**Input**: Design documents in `specs/025-mobile-layout-and-icons/` (`plan.md`, `spec.md`, `quickstart.md`)

**Tests**: none. The changes are CSS/layout and a generated asset set, and the front end has no component test runner. Each story is checked by hand with `quickstart.md`, plus `eslint`, `vite build` and a script that checks the icon files.

**Branch and working tree (read first)**:
- The repo is on `023-guest-list-mobile-state`. This feature edits `public/src/components/CustomDataGrid.jsx` (changed by feature 023) and extends `public/scripts/generate-pwa-icons.py` (not yet committed), so create `025-mobile-layout-and-icons` **from the current branch**, not from `main`, and merge 023 first.
- `public/src/components/CustomDataGrid.jsx` has the user's own uncommitted mobile card changes in the working tree (`MobileCardView`: `<Stack spacing={0.5} sx={{ p: 0.5 }}>` and `<CardContent sx={{ p: 1.5, '&:last-child': { pb: 0 } }}>`). **Keep them.** Never run `git checkout`, `git restore` or `git stash` on that file; edit it in place. They are committed together with US2.
- The earlier PWA icon update (`public/public/web-app-manifest-*.png`, `apple-touch-icon.png`, `site.webmanifest`, `public/scripts/generate-pwa-icons.py`, `public/src/assets/media/adaptive-icon.png`) is also uncommitted and US3 builds on it.

## Format: `[ID] [P?] [Story] Description`
- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1 to US3 from `spec.md`

## Path conventions
Front end only, in `public/` (`public/src/...`, static files in `public/public/`, which Vite copies to the site root).

---

## Phase 1: Setup

- [X] T001 Commit the earlier icon update on its own, then create the branch: `git add public/public/site.webmanifest public/public/web-app-manifest-192x192.png public/public/web-app-manifest-512x512.png public/public/web-app-manifest-maskable-192x192.png public/public/web-app-manifest-maskable-512x512.png public/public/apple-touch-icon.png public/scripts/generate-pwa-icons.py public/src/assets/media/adaptive-icon.png`, commit with a message such as `feat(pwa): sharper app icons, separate maskable icons and apple-touch-icon`, then `git checkout -b 025-mobile-layout-and-icons`. Do not add `CustomDataGrid.jsx` or the `specs/` folders in that commit. Then run `git diff public/src/components/CustomDataGrid.jsx` and confirm it still shows exactly the two `MobileCardView` changes above Done: icon update committed as its own commit on `023-guest-list-mobile-state`, branch `025-mobile-layout-and-icons` created; `git diff` of `CustomDataGrid.jsx` showed exactly the two `MobileCardView` edits.

---

## Phase 2: Foundational

No blocking prerequisites: the three stories touch different files, except that US2 uses a CSS variable that US2's own `SlideMenu.jsx` task sets.

---

## Phase 3: User Story 1 - Slide-out panels use the full width on a phone (P1)

**Goal**: at 768px and below, `.slide-menu__content` has `padding: 2px`; above that it stays `16px`.

**Independent test**: `quickstart.md` scenario 1.

- [X] T002 [P] [US1] In `public/src/components/SlideMenu/SlideMenu.scss`, inside `.slide-menu { ... &__content { padding: 16px; flex-grow: 1; } }` (around line 83), add after `flex-grow: 1;` the nested rule `@media (max-width: 768px) { padding: 2px; }`. Keep `padding: 16px; flex-grow: 1;` as they are for wider screens
- [X] T003 [P] [US1] In `public/src/components/SlideMenu/SlideMenu.css` make the matching change by hand (there is no Sass compiler in the repo): directly after the existing `.slide-menu__content { padding: 16px; flex-grow: 1; }` rule add `@media (max-width: 768px) { .slide-menu__content { padding: 2px; } }`, keeping the `/*# sourceMappingURL=SlideMenu.css.map */` comment as the last line. Leave `SlideMenu.css.map` alone
- [ ] T004 [US1] Check `quickstart.md` scenario 1 at 390px for the five panels that use `SlideMenu` (`WhatsApp.jsx` renders them: response/delivery logs, contact book, unsubscribed, guest list, event logs) and at 1024px: 2px at 390px, 16px at 1024px, no content clipped or hidden behind the panel header, the content still fills the height under the header **OPEN: manual browser check, not run (Chrome extension not connected).**

**Checkpoint**: US1 works and can ship alone.

---

## Phase 4: User Story 2 - The grid's filter row stays on screen while scrolling (P1)

**Goal**: on the grid's phone layout (below 600px) the toolbar row stays pinned at the top of the scrolling area; inside a slide-out panel it pins below the panel's header; the user's `MobileCardView` spacing is unchanged.

**Independent test**: `quickstart.md` scenarios 2 to 6.

- [X] T005 [US2] In `public/src/components/CustomDataGrid.jsx`, in `GridToolbar` (it already has `const isMobile = useMediaQuery(theme.breakpoints.down('sm'));` near line 328), add to the `sx` of the toolbar's root `<Box ref={toolbarRef} ...>` (the one with `minHeight: 48` and `borderBottom`) the spread `...(isMobile && { position: 'sticky', top: 'var(--grid-sticky-top, 0px)', zIndex: 5, bgcolor: 'background.paper' })`. Keep every existing property (`px`, `py`, `borderBottom`, `borderColor`, `minHeight`, flex settings). Do not touch the filter popover (`zIndex: 1400`)
- [X] T006 [US2] In the same file, in the main `CustomDataGrid` component (it has `const isMobile = useMediaQuery(theme.breakpoints.down('sm'));` near line 722), change the outer `<Paper variant="outlined" sx={{ ... overflow: 'hidden', ...sx }}>` so that on the phone layout the overflow is `clip` where supported: keep `overflow: 'hidden'` and add, before `...sx`, `...(isMobile && { '@supports (overflow: clip)': { overflow: 'clip' } })`. Do not change `MobileCardView` or the two edits the user made there
- [X] T007 [US2] In `public/src/components/SlideMenu/SlideMenu.jsx` make the pin offset follow the panel header: add `useRef` and `useLayoutEffect` to the React import, create `const headerRef = useRef(null);` and `const [headerH, setHeaderH] = useState(0);`, attach `ref={headerRef}` to the `<div className="slide-menu__header">`, and in a `useLayoutEffect` read `headerRef.current.offsetHeight` into `headerH` and keep it updated with a `ResizeObserver` on the header (disconnect on cleanup; skip the observer if `ResizeObserver` is undefined). Merge `'--grid-sticky-top': \`${headerH}px\`` into the existing inline `style` of the `<div className="slide-menu ...">` (which already has `width`). Outside a slide-out panel the variable stays unset, so the toolbar pins at `0px`
- [ ] T008 [US2] Check `quickstart.md` scenarios 2 to 6: a long grid in normal page flow at 390px (Member Cards, Registrants, Delivery Tracking, Support, Partner Onboarding) pins its toolbar and the filter panel opens from it while scrolled; a grid inside a slide-out panel pins just under the panel header; the Guest List behaves as before; card spacing is 4px between cards and 4px around the list with no extra space under the last card (same as before this task); at 1024px nothing changed. If a screen has its own fixed top bar that hides the pinned toolbar, set `--grid-sticky-top` on that screen's wrapper to the bar's height and note it under this task **OPEN: manual browser check, not run (Chrome extension not connected).**

**Checkpoint**: US1 and US2 work together.

---

## Phase 5: User Story 3 - The web app manifest offers the best icons (P2)

**Goal**: the manifest lists regular icons at 96, 128, 144, 192, 256, 384, 512 and maskable icons at 192, 384, 512, all rendered from `adaptive-icon.png` without enlarging the logo, with a new `?v=` so installed copies refresh.

**Independent test**: `quickstart.md` scenario 7 and the check script under "Automated".

- [X] T009 [P] [US3] In `public/scripts/generate-pwa-icons.py` replace the `jobs` list with the full set: for sizes `[96, 128, 144, 192, 256, 384, 512]` a file `web-app-manifest-{size}x{size}.png` at `ANY_RATIO`, for sizes `[192, 384, 512]` a file `web-app-manifest-maskable-{size}x{size}.png` at `MASKABLE_RATIO`, and the existing `apple-touch-icon.png` (180, `APPLE_RATIO`). Build the list with a loop, not by hand. Before saving each icon assert that the logo's pixel width on that canvas (`round(size * ratio)`) is not larger than `LW` (the cropped logo's width, about 540) and raise a clear error otherwise, so an enlarged (blurry) icon can never be generated. Keep `sharpen=size <= 192`, extend it to `size <= 256`, and update the module docstring's file list
- [X] T010 [US3] Run `cd public && python3 scripts/generate-pwa-icons.py`, then confirm with `file public/web-app-manifest-*.png public/apple-touch-icon.png` that all 11 icons exist with the right pixel sizes, and look at the 512 "any" icon and the 512 maskable icon (the latter under a circular mask, as in the previous icon update): logo sharp, centred, whole logo inside the circle Done: 11 icons generated (largest logo 430px against a 540px source, so nothing is enlarged); the 96 to 256 sizes and the 512 icon were looked at and are sharp.
- [X] T011 [US3] In `public/public/site.webmanifest` replace the `icons` array with one entry per generated file: for each regular size an object `{ "src": "/web-app-manifest-<size>x<size>.png?v=1.2.0", "sizes": "<size>x<size>", "type": "image/png", "purpose": "any" }` (sizes 96, 128, 144, 192, 256, 384, 512 in ascending order), then the three maskable entries `{ "src": "/web-app-manifest-maskable-<size>x<size>.png?v=1.2.0", ..., "purpose": "maskable" }` (192, 384, 512). Leave every other manifest field unchanged. Check the JSON parses and that every `src` (without the query string) exists under `public/public/` using the script in `quickstart.md` Done: 10 icons listed (7 any, 3 maskable) at `?v=1.2.0`; JSON parses; every `src` file exists; other manifest fields unchanged.
- [ ] T012 [US3] Check `quickstart.md` scenario 7 in Chrome DevTools (Application, Manifest): all 10 icons listed, no warnings or errors, the 512 icon sharp at 100%. Confirm the iOS home-screen icon (`/apple-touch-icon.png`) and the push notification icon (`/web-app-manifest-192x192.png` in `public/public/firebase-messaging-sw.js` and `public/src/services/pushDisplay.js`) still resolve **OPEN: manual browser check, not run (Chrome extension not connected).**

**Checkpoint**: all three stories work.

---

## Phase 6: Polish & cross-cutting

- [X] T013 Run `cd public && npx eslint src/components/CustomDataGrid.jsx src/components/SlideMenu/SlideMenu.jsx` and `npm run build`; fix anything this feature introduced (findings that were there before are fine). Run `git diff public/src/components/CustomDataGrid.jsx` and confirm the two `MobileCardView` edits are still there and the rest of the diff is only T005 and T006 on top of feature 023 Done: eslint shows only findings that were there before (prop-types, unused `React`, `disableRowSelectionOnClick`, three hook warnings); `npm run build` passes; the two `MobileCardView` edits are still in the diff.
- [ ] T014 Run the full `quickstart.md` once at 390px and 1024px and tick off SC-001 to SC-005 in `spec.md` **OPEN: manual browser check, not run (Chrome extension not connected).**
- [ ] T015 Commit in two steps: US1 and US2 together (`SlideMenu.scss`, `SlideMenu.css`, `SlideMenu.jsx`, `CustomDataGrid.jsx` including the user's card changes, with the `specs/025-mobile-layout-and-icons` folder), then US3 (`generate-pwa-icons.py`, the icon PNGs, `site.webmanifest`) **OPEN: not done; committing is left to you.**

---

## Dependencies & execution order
- T001, then the stories, then Polish.
- US1 (T002 to T004): T002 and T003 are different files and can run together; T004 follows both.
- US2 (T005 to T008): T005 and T006 edit the same file, so run them in order; T007 is a different file and can run alongside T005 and T006. T008 follows all three.
- US3 (T009 to T012) is independent of US1 and US2 and can run alongside them; T009 to T011 run in order.
- US2 needs nothing from US1 (padding), but both are small enough to do together.

## Parallel opportunities
- T002 and T003 (SCSS and CSS).
- T007 (`SlideMenu.jsx`) with T005 and T006 (`CustomDataGrid.jsx`).
- All of US3 alongside US1 and US2.

## Implementation strategy
- **MVP**: Phases 1 to 3 (US1) is a two-line change that can ship by itself; Phase 4 (US2) is the other P1 and the one with real layout risk, so give it the most manual testing.
- Phase 5 (US3) is lower priority and can ship separately; it does not touch layout code.
- Each phase ends with a check from `quickstart.md`, so every increment can be shown on its own.
