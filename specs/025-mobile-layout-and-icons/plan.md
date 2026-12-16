# Implementation Plan: Mobile Layout Polish & High-Quality App Icons

**Branch**: `025-mobile-layout-and-icons` (not created yet; the repo is on `023-guest-list-mobile-state`) | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

## Summary
Three small front-end changes, no server change.
1. **Slide-out panel padding**: `.slide-menu__content` gets `padding: 2px` at 768px and below (the width at which `SlideMenu.jsx` already goes full screen). The style lives in `SlideMenu.scss` and its compiled `SlideMenu.css`; both are edited the same way.
2. **Sticky grid toolbar on phones**: in `CustomDataGrid.jsx` the toolbar row becomes `position: sticky` at the top of its scrolling area on the phone layout, with the grid's outer `Paper` changed from `overflow: hidden` to `overflow: clip` (where supported) so it does not become the scroll container that defeats `sticky`. The pin offset comes from a CSS variable, `--grid-sticky-top` (default `0px`); `SlideMenu.jsx` measures its sticky header and sets the variable so the toolbar pins below it. The user's uncommitted `MobileCardView` spacing changes are kept as they are.
3. **Manifest icons**: `public/scripts/generate-pwa-icons.py` renders a full icon set straight from `adaptive-icon.png` (regular 96, 128, 144, 192, 256, 384, 512; maskable 192, 384, 512; Apple 180) and `site.webmanifest` lists them with a new `?v=` so installed copies refresh.

## Technical Context
**Language**: JavaScript (ES modules), React 19, MUI 7 (`sx` prop), plain CSS/SCSS for the slide menu; Python 3 + Pillow + numpy for the icon script (already used).
**New dependencies**: none (the repo has no Sass compiler, so the `.css` is edited by hand to match the `.scss`).
**Storage**: none.
**Testing**: no front-end test runner and these are layout changes, so they are checked by hand with `quickstart.md`, plus `eslint` and `vite build`. The icon set is checked by script (every manifest `src` exists, no icon enlarges the logo, JSON valid).
**Target Platform**: phone browsers (Chrome Android, Safari iOS) for 1 and 2; Chromium, Safari and installed PWAs for 3.
**Project Type**: web application; front end only.
**Constraints**: desktop unchanged (FR-002, FR-008); the grid is shared by 9 screens, so the toolbar change is mobile-only and needs no new props; keep the user's `MobileCardView` edits (`Stack spacing={0.5} sx={{ p: 0.5 }}`, `CardContent` `'&:last-child': { pb: 0 }`).
**Scale/Scope**: one CSS rule (two files), about 10 lines in `CustomDataGrid.jsx`, about 12 in `SlideMenu.jsx`, one script edit, one manifest edit, 12 generated PNGs.

## Constitution Check
`.specify/memory/constitution.md` is still the unfilled template: no gates apply. Self-check: no dependency, API, schema or data change; the shared grid change is limited to the phone layout.

## Project Structure
```text
specs/025-mobile-layout-and-icons/{spec,plan,quickstart,tasks}.md

public/src/components/SlideMenu/SlideMenu.scss     # EDIT: &__content gets a max-width 768px rule with padding 2px
public/src/components/SlideMenu/SlideMenu.css      # EDIT: same rule, by hand (compiled file; .css.map is left as is)
public/src/components/SlideMenu/SlideMenu.jsx      # EDIT: measure header height -> --grid-sticky-top on .slide-menu
public/src/components/CustomDataGrid.jsx           # EDIT: sticky toolbar on phones; Paper overflow clip on phones
public/scripts/generate-pwa-icons.py               # EDIT: full size list, no-upscale guard
public/public/web-app-manifest-*.png               # GENERATED: any 96/128/144/192/256/384/512, maskable 192/384/512
public/public/site.webmanifest                     # EDIT: list the set, version ?v=1.2.0
```
No data model or contracts: no data and no external interface change.

## Design decisions
- **Slide menu padding at 768px.** `SlideMenu.jsx` decides "mobile" with `window.innerWidth <= 768` and makes the panel full width; the CSS uses the same number in a `@media (max-width: 768px)` rule so the two cannot disagree.
- **Why `overflow: clip`.** `position: sticky` sticks to the nearest ancestor that scrolls. The grid's `Paper` has `overflow: hidden`, which counts as a scroll container even though it never scrolls, so the toolbar would stick to it and never pin against the page. `overflow: clip` clips the same way (rounded corners included) without creating a scroll container. It is applied inside `@supports (overflow: clip)` so older Safari keeps today's behaviour.
- **Grids that scroll inside a fixed-height area** (Guest List, anything in a `dvh`-sized box) already keep their toolbar at the top because the toolbar is outside the inner scroller; making it sticky there changes nothing.
- **Pin offset.** The toolbar uses `top: var(--grid-sticky-top, 0px)`. A slide-out panel has a sticky header, so `SlideMenu.jsx` measures it (a `ref` plus `ResizeObserver`) and sets `--grid-sticky-top` in the panel's inline style; outside a panel the variable is unset and the toolbar pins at 0. A page with its own fixed top bar can set the variable on a wrapper without touching the grid.
- **Toolbar styling when pinned.** `zIndex: 5` (below the filter popover at 1400 and the slide menu at 1000), `bgcolor: 'background.paper'` so rows do not show through. Its height and border are unchanged, so nothing shifts when it pins.
- **Icons.** The source's logo is about 540px wide inside a 1024px canvas. Rendering each size directly from the cropped logo, and refusing any size whose logo would be wider than 540px, gives the sharpest result the file allows (the 512px "any" icon puts the logo at 430px). A 1024px icon would enlarge it 1.6 times, so it is not added. More sizes mean devices choose the nearest instead of rescaling the 512.
- **Cache.** The manifest's `?v=` changes to `1.2.0` for all icon URLs. The two existing 192/512 "any" files keep their names (the push notification and `pushDisplay.js` use the 192 file).

## Risks
- Pages that have a fixed top bar of their own on phones will show the pinned toolbar under it until they set `--grid-sticky-top`. None is known; the quickstart checks the screens that use the grid.
- `overflow: clip` is ignored by Safari before 16; there the toolbar pins only inside scrolling areas. Acceptable and noted in the spec's edge cases.
- The `.css.map` for the slide menu will not include the new rule's mapping; it only affects browser dev tools.
