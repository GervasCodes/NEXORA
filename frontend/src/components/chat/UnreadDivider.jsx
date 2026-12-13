import { useLanguage } from "../../context/LanguageContext";

// "Unread messages" marker drawn above the first message the viewer had not
// read when the conversation was opened.
export default function UnreadDivider({ count }) {
    const { t } = useLanguage();
    const label = count > 1 ? t("chat.unreadDividerMany", { count }) : t("chat.unreadDivider");
    return (
        <div id="chat-unread-divider" className="flex items-center gap-3 py-1" role="separator" aria-label={label}>
            <span className="flex-1 h-px bg-teal/50" />
            <span className="text-[11px] font-semibold text-teal uppercase tracking-wide">{label}</span>
            <span className="flex-1 h-px bg-teal/50" />
        </div>
    );
}
