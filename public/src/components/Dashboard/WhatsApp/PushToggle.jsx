import { useCallback, useEffect, useState } from "react";
import { Button, Typography } from "@mui/material";
import { MdNotificationsActive, MdNotificationsOff } from "react-icons/md";
import { useSnackbar } from "../../Providers/Snackbar";
import {
    enableNotifications,
    disableNotifications,
    ensureRegistrationListener,
    getPushState,
} from "../../../services/push";

// Why a state cannot be turned on, shown instead of the button.
const STATE_TEXT = {
    unconfigured: "Notifications are not set up yet (Firebase settings missing).",
    unsupported: "Not supported on this browser.",
    "needs-home-screen": "On iPhone/iPad, add this app to the Home Screen first and open it from there.",
    denied: "Blocked in the browser settings. Allow notifications for this site to turn them on.",
};

const FAILURE_TEXT = {
    denied: "Notifications were not allowed in the browser.",
    server: "Could not save this device on the server. Please try again.",
    unsupported: "Notifications are not available on this browser.",
    error: "Could not turn notifications on. Please try again.",
};

// Per-browser switch for the push notification sent when a contact writes a WhatsApp message.
export default function PushToggle() {
    const { showSnackbar } = useSnackbar();
    const [state, setState] = useState(null); // null while the state is being worked out
    const [busy, setBusy] = useState(false);

    const refresh = useCallback(async () => setState(await getPushState()), []);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            const current = await getPushState();
            if (cancelled) return;
            setState(current);
            // Already on: keep a changed Installation ID reaching the server.
            if (current === "on") ensureRegistrationListener();
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    const handleEnable = async () => {
        setBusy(true);
        try {
            const result = await enableNotifications();
            if (result.ok) {
                showSnackbar("Notifications are on for this browser", "success");
            } else {
                showSnackbar(FAILURE_TEXT[result.reason] || FAILURE_TEXT.error, "warning");
            }
        } finally {
            await refresh();
            setBusy(false);
        }
    };

    const handleDisable = async () => {
        setBusy(true);
        try {
            await disableNotifications();
            showSnackbar("Notifications are off for this browser", "success");
        } finally {
            await refresh();
            setBusy(false);
        }
    };

    if (state === null) return null;

    if (STATE_TEXT[state]) {
        return (
            <Typography sx={{ fontSize: 12, color: "text.secondary" }}>{STATE_TEXT[state]}</Typography>
        );
    }

    const isOn = state === "on";
    return (
        <>
            <Button
                variant="outlined"
                color="primary"
                disabled={busy}
                sx={{ textTransform: "none", justifyContent: "flex-start" }}
                onClick={isOn ? handleDisable : handleEnable}
                title={
                    isOn
                        ? "Stop notifications on this browser"
                        : "Get a notification on this browser when a contact writes a WhatsApp message"
                }
            >
                {isOn ? (
                    <MdNotificationsOff size={17} style={{ marginRight: 4 }} />
                ) : (
                    <MdNotificationsActive size={17} style={{ marginRight: 4 }} />
                )}
                {isOn ? "Disable notifications" : "Enable notifications"}
            </Button>
            {isOn && (
                <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
                    On for this browser. Button replies (Attend, Not attend, ...) do not notify.
                </Typography>
            )}
        </>
    );
}
