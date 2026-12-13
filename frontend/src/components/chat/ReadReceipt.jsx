import { useLanguage } from "../../context/LanguageContext";

// Clock shown while a message is still on its way. Separate component so
// only this state needs the language context.
function SendingReceipt() {
    const { t } = useLanguage();
    return (
        <span className="inline-flex items-center text-frost/55" aria-label={t("chat.sending")} title={t("chat.sending")}>
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
            </svg>
        </span>
    );
}

// status: "sent" (single check) | "delivered" (double check, muted) |
// "read" (double check, bright). Mirrors WhatsApp/Telegram's convention
// so it needs no label to be understood. Phase 8 sub-phase 1: the "mine"
// bubble this sits on switched from flat bg-abyss to a violet-azure
// gradient (MessageBubble.jsx), so text-azure no longer has enough
// contrast against it (azure-on-azure) - bright frost for "read" vs. a
// muted frost for sent/delivered keeps the same two-state read at a
// glance without that clash.
export default function ReadReceipt({ status }) {
    if (status === "sending") return <SendingReceipt />;
    const color = status === "read" ? "text-frost" : "text-frost/55";

    return (
        <span className={`inline-flex items-center animate-check-pop ${color}`} aria-label={status} title={status}>
            <svg width="15" height="10" viewBox="0 0 15 10" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M1 5L4.5 8.5L9.5 1.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                {status !== "sent" && (
                    <path d="M5.5 5L9 8.5L14 1.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                )}
            </svg>
        </span>
    );
}
