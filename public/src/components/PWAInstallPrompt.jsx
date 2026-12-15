import { useEffect, useState, useCallback } from 'react';
import Button from '@mui/material/Button';
import { keyframes } from '@mui/material/styles';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import DialogContentText from '@mui/material/DialogContentText';
import GetAppIcon from '@mui/icons-material/GetApp';
import IosShareIcon from '@mui/icons-material/IosShare';

// A floating "Install App" button, available on every route.
//
// On Chromium the browser hands us a deferred `beforeinstallprompt` event,
// which we fire on a real user click (prompt() is rejected outside a user
// gesture). The event itself is captured by an inline script in index.html —
// it fires once, often before this bundle has loaded — so here we read the
// stash rather than racing for the event ourselves.
//
// iOS Safari never fires `beforeinstallprompt`; installing is only possible
// via Share → Add to Home Screen, so there we show the same button and explain
// the manual steps.
//
// Docs: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Trigger_install_prompt

// The button is not meant to stay on screen: it leaves by itself AUTO_HIDE_MS after it appears
// (unless it is being used, see `paused` below) with a short slide-down + fade, and arrives with the
// matching slide-up + fade. Once gone it stays gone until the next page load.
const AUTO_HIDE_MS = 5000;
const ENTER_MS = 300;
const EXIT_MS = 300;
const SLIDE_PX = 24;

const slideIn = keyframes`
    from { opacity: 0; transform: translateY(${SLIDE_PX}px); }
    to   { opacity: 1; transform: translateY(0); }
`;
const slideOut = keyframes`
    from { opacity: 1; transform: translateY(0); }
    to   { opacity: 0; transform: translateY(${SLIDE_PX}px); }
`;

// Keyboard focus only: a programmatic focus (MUI hands focus back to the button when the iOS help
// closes) after a mouse or touch click must not count as "the user is on the button".
function isFocusVisible(element) {
    try {
        return element.matches(':focus-visible');
    } catch {
        return false; // very old browser: no :focus-visible, fall back to hover-only
    }
}

// iPadOS reports a Mac user agent, so also treat touch-capable "Mac" as iOS.
function isIOS() {
    const ua = window.navigator.userAgent;
    if (/iPhone|iPad|iPod/i.test(ua)) return true;
    return /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
}

export default function PWAInstallPrompt() {
    // The deferred BeforeInstallPromptEvent; null until the browser offers it.
    const [installPrompt, setInstallPrompt] = useState(null);
    const [installed, setInstalled] = useState(false);
    const [showIOSHelp, setShowIOSHelp] = useState(false);

    // Auto-hide: `leaving` = the exit animation is playing, `dismissed` = gone for this page load.
    const [leaving, setLeaving] = useState(false);
    const [dismissed, setDismissed] = useState(false);
    // Being used: the pointer is over the button or it has keyboard focus.
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);

    // Detect whether the app is already installed so we never offer the prompt
    // twice. Two signals: running in standalone display mode (launched from the
    // installed icon), and getInstalledRelatedApps() (Chromium) reporting a
    // matching installed app.
    const detectInstalled = useCallback(async () => {
        const standalone =
            window.matchMedia?.('(display-mode: standalone)').matches ||
            window.navigator.standalone === true; // iOS Safari
        if (standalone) return true;

        if (navigator.getInstalledRelatedApps) {
            try {
                const relatedApps = await navigator.getInstalledRelatedApps();
                if (relatedApps && relatedApps.length > 0) return true;
            } catch {
                // Unsupported / blocked — fall back to the other signals.
            }
        }
        return false;
    }, []);

    useEffect(() => {
        let cancelled = false;

        const adopt = async () => {
            if (cancelled) return;
            if (await detectInstalled()) {
                if (!cancelled) setInstalled(true);
                return;
            }
            if (!cancelled) setInstallPrompt(window.__deferredInstallPrompt ?? null);
        };

        // The event may already have fired before we mounted, so check the stash
        // now and also listen for it arriving later.
        adopt();

        // Fallback for when the inline capture in index.html didn't run (e.g. a
        // stale cached document): stash the event ourselves. Harmless if it did
        // run — both listeners see the same event.
        const onBeforeInstallPrompt = (event) => {
            event.preventDefault();
            window.__deferredInstallPrompt = event;
            adopt();
        };

        // Fired once the PWA has been installed — hide the button for good.
        const onAppInstalled = () => {
            if (cancelled) return;
            window.__deferredInstallPrompt = null;
            setInstallPrompt(null);
            setInstalled(true);
        };

        window.addEventListener('pwa-install-available', adopt);
        window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
        window.addEventListener('appinstalled', onAppInstalled);
        return () => {
            cancelled = true;
            window.removeEventListener('pwa-install-available', adopt);
            window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
            window.removeEventListener('appinstalled', onAppInstalled);
        };
    }, [detectInstalled]);

    const handleInstall = useCallback(async () => {
        if (!installPrompt) return;
        const result = await installPrompt.prompt();
        console.log(`Install prompt was: ${result?.outcome}`);
        // The deferred prompt can only be used once — clear it and hide the button.
        window.__deferredInstallPrompt = null;
        setInstallPrompt(null);
    }, [installPrompt]);

    const iOS = isIOS();

    // The component renders a button right now. (Hooks stay above the early returns below.)
    const visible = !installed && !dismissed && (installPrompt !== null || iOS);
    // Hold the timer while the visitor is using the button or reading the iOS instructions.
    const paused = hovered || focused || showIOSHelp;

    // Start the clock when the button is on screen and not in use; a pause clears it and a full new
    // AUTO_HIDE_MS starts when the pause ends. Cleared on unmount and on install.
    useEffect(() => {
        if (!visible || leaving || paused) return undefined;
        const timer = setTimeout(() => setLeaving(true), AUTO_HIDE_MS);
        return () => clearTimeout(timer);
    }, [visible, leaving, paused]);

    // Let the exit animation finish, then remove the button for the rest of the page's life.
    useEffect(() => {
        if (!leaving) return undefined;
        const timer = setTimeout(() => setDismissed(true), EXIT_MS);
        return () => clearTimeout(timer);
    }, [leaving]);

    // Never offer to install an app that's already installed. Otherwise we need
    // either a deferred prompt (Chromium) or the manual iOS path.
    if (installed || dismissed) return null;
    if (!installPrompt && !iOS) return null;

    const usageHandlers = {
        // Mouse only: a tap on a touch screen also fires hover events and mouseleave may never come.
        onPointerEnter: (e) => { if (e.pointerType === 'mouse') setHovered(true); },
        onPointerLeave: () => setHovered(false),
        onFocus: (e) => { if (isFocusVisible(e.currentTarget)) setFocused(true); },
        onBlur: () => setFocused(false),
    };

    const buttonSx = {
        position: 'fixed',
        bottom: 16,
        left: 16,
        zIndex: 2000,
        // Slide up on arrival, slide down on the way out. `forwards` keeps the end state until removal.
        animation: leaving
            ? `${slideOut} ${EXIT_MS}ms ease-in forwards`
            : `${slideIn} ${ENTER_MS}ms ease-out`,
        // A fading button must not start a half-finished install.
        pointerEvents: leaving ? 'none' : 'auto',
        // Reduced motion: no movement; it just appears and, after the timeout, disappears.
        '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        textTransform: 'none',
        borderRadius: 8,
        boxShadow: 3,
        background: 'linear-gradient(135deg, rgb(221, 174, 58) 0%, rgb(185, 150, 43) 100%)',
        '&:hover': {
            background: 'linear-gradient(135deg, rgb(221, 174, 58) 0%, rgb(185, 150, 43) 100%)',
            opacity: 0.9,
        },
    };

    if (!installPrompt && iOS) {
        return (
            <>
                <Button
                    onClick={() => setShowIOSHelp(true)}
                    variant="contained"
                    startIcon={<IosShareIcon />}
                    sx={buttonSx}
                    {...usageHandlers}
                >
                    Install App
                </Button>
                <Dialog open={showIOSHelp} onClose={() => setShowIOSHelp(false)}>
                    <DialogTitle>Install GEC Services</DialogTitle>
                    <DialogContent>
                        <DialogContentText component="div">
                            To add this app to your home screen:
                            <ol>
                                <li>Tap the Share button in the Safari toolbar.</li>
                                <li>Choose <strong>Add to Home Screen</strong>.</li>
                                <li>Tap <strong>Add</strong> to confirm.</li>
                            </ol>
                        </DialogContentText>
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={() => setShowIOSHelp(false)}>Got it</Button>
                    </DialogActions>
                </Dialog>
            </>
        );
    }

    return (
        <Button
            onClick={handleInstall}
            variant="contained"
            startIcon={<GetAppIcon />}
            sx={buttonSx}
            {...usageHandlers}
        >
            Install App
        </Button>
    );
}
