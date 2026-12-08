import { useCallback, useEffect, useState } from "react";
import { Button, Typography } from "@mui/material";
import { MdNotificationsActive, MdNotificationsOff } from "react-icons/md";
import { useSnackbar } from "../../Providers/Snackbar";
import {
    enableNotifications,
    disableNotifications,
    ensureRegistrationListener,
    getPushDiagnostics,
    getPushStatus,
} from "../../../services/push";
import { reasonText } from "../../../services/pushReasons";

// The action sidebar is as wide as its widest child (it does not shrink), so a long sentence would
// widen it. width: 0 + minWidth: 100% keeps the text out of that calculation: it wraps inside the width
// the buttons already give the sidebar.
const captionSx = { fontSize: 12, color: "text.secondary", width: 0, minWidth: "100%" };

// Snackbar text for a failed enableNotifications(): { ok: false, reason, detail? }.
function failureText(result) {
    if (result.reason === "server") return "Could not save this device on the server. Please try again.";
    if (result.reason === "error") {
        return result.detail
            ? `Could not turn notifications on (${result.detail}).`
            : "Could not turn notifications on. Please try again.";
    }
    return reasonText(result.reason);
}

// Per-browser switch for the push notification sent when a contact writes a WhatsApp message.
export default function PushToggle() {
    const { showSnackbar } = useSnackbar();
    const [status, setStatus] = useState(null); // { state, reason }; null while it is being worked out
    const [busy, setBusy] = useState(false);

    const refresh = useCallback(async () => setStatus(await getPushStatus()), []);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            const current = await getPushStatus();
            if (cancelled) return;
            setStatus(current);
            // Already on: keep a changed Installation ID reaching the server.
            if (current.state === "on") ensureRegistrationListener();
            // What this browser offers, readable in DevTools > Console when notifications cannot be enabled.
            try {
                console.info("[push] diagnostics", { ...(await getPushDiagnostics()), status: current });
            } catch (err) {
                console.error("[push] diagnostics failed", err);
            }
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
                showSnackbar(failureText(result), "warning");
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

    if (status === null) {
        return <Typography sx={captionSx}>Checking notification support...</Typography>;
    }

    // Cannot be turned on in this browser: say why, in words, instead of showing nothing.
    if (status.state !== "on" && status.state !== "off") {
        return <Typography sx={captionSx}>{reasonText(status.reason)}</Typography>;
    }

    const isOn = status.state === "on";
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
                <Typography sx={captionSx}>
                    On for this browser. Button replies (Attend, Not attend, ...) do not notify.
                </Typography>
            )}
        </>
    );
}
