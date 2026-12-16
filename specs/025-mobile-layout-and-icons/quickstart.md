# Quickstart: validating the mobile layout and icon changes

## Prerequisites
- Dev server running (`npm run dev` in `public/`), admin login.
- Chrome DevTools device toolbar: 390px (phone) and 1024px (tablet/desktop).

## Automated
```bash
cd public
npm run build
npx eslint src/components/CustomDataGrid.jsx src/components/SlideMenu/SlideMenu.jsx   # only findings that existed before are allowed
python3 scripts/generate-pwa-icons.py
python3 - <<'PY'
import json, pathlib
m = json.load(open('public/site.webmanifest'))
for i in m['icons']:
    f = pathlib.Path('public') / i['src'].split('?')[0].lstrip('/')
    assert f.exists(), f
    print(i['sizes'], i['purpose'], f.name)
PY
```

## Manual scenarios
1. **Slide menu padding (US1)**: at 390px open Guest List, Contact Book, Response Logs, Unsubscribed and Event Logs. In the Elements panel `.slide-menu__content` has `padding: 2px`; content reaches within 2px of the screen edges and nothing is cut off. At 1024px the padding is 16px.
2. **Sticky filter row (US2)**: at 390px open a screen with a long grid in normal page flow (Member Cards, Registrants, Delivery Tracking, Support, Partner Onboarding). Scroll down three screens: the toolbar row (Filters icon, "N active") stays at the top with a white background; rows pass under it. Tap Filters while scrolled: the panel opens next to the icon and filtering works.
3. **Inside a slide-out panel**: open a panel with a grid, scroll its content: the toolbar pins directly under the panel header, not behind it.
4. **Guest List**: scroll the list; the toolbar stays at the top as before. The Guest List's own behaviour is unchanged.
5. **Card spacing kept**: compare a card list before and after: 4px between cards, 4px around the list, no extra space under the last card.
6. **Desktop**: at 1024px the grid and the slide menus look and behave as before (header row of the table is unchanged).
7. **Manifest (US3)**: DevTools, Application, Manifest: all 10 icons listed (7 any + 3 maskable) with no warnings. Open the 512 any icon at 100% in a tab: sharp, no stretching. Check the maskable 512 under a circular mask: the whole logo is inside.
8. **Refresh on installed copy** (optional): on a device where the app is installed, reload; after the browser refreshes the manifest the new icon shows.

## Expected outcomes
Map to SC-001 to SC-005 in [spec.md](spec.md).
