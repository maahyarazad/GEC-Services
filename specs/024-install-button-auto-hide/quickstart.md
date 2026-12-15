# Quickstart: validating the Install App button change

## Prerequisites
- Dev server running (`npm run dev` in `public/`).
- To see the button you need one of:
  - **iOS path (easiest)**: Chrome DevTools, device toolbar, choose "iPhone" (user agent must contain iPhone), reload. The button shows without any install event.
  - **Chromium path**: a Chromium browser on `https://` or `localhost` with the app not installed (uninstall it from `chrome://apps` if needed), after the service worker has registered. The button shows when the browser fires `beforeinstallprompt`.

## Automated
```bash
cd public && npm run build
npx eslint src/components/PWAInstallPrompt.jsx   # only findings that existed before this change are allowed
```

## Manual scenarios
1. **Auto-hide (US1)**: load the page, do nothing. The button slides down and fades out about 5 s after it appeared and is gone from the DOM (no element left in the Elements panel). Time it with a stopwatch: 5 s plus the 0.3 s slide.
2. **Stays gone**: after it left, click through to other pages of the site. The button does not return. Reload: it appears again and leaves after 5 s.
3. **Click in time**: reload and click the button within 5 s. The normal install prompt (Chromium) or the iOS help dialog opens.
4. **Entrance (US2)**: reload and watch the button rise from slightly below its place while fading in.
5. **Hover (US3)**: reload and keep the pointer over the button for 15 s: it stays. Move away: it leaves 5 s later.
6. **Keyboard focus**: reload, Tab to the button and wait 15 s: it stays. Tab away: it leaves 5 s later.
7. **iOS help (US3)**: with the iPhone emulation, click the button to open the help and wait 15 s: the dialog and button stay. Close the dialog: the button leaves 5 s later.
8. **Reduced motion**: DevTools, Rendering, "Emulate CSS prefers-reduced-motion: reduce", reload. The button appears and disappears without moving.
9. **Install unchanged**: Chromium path, click the button and accept the prompt: the app installs and the button goes away at once (as before). With the app installed, reload from the installed app: the button does not appear.
10. **No console errors**: the console shows no React warnings (e.g. about hooks or state updates on an unmounted component) during any of the above, including navigating away while the timer is running.

## Expected outcomes
Map to SC-001 to SC-004 in [spec.md](spec.md).
