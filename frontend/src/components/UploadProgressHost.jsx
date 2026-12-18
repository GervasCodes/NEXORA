import { useSyncExternalStore } from "react";
import PercentSpinner from "./ui/PercentSpinner";
import { subscribeUploads, getUploads } from "../utils/uploadTracker";
import { useLanguage } from "../context/LanguageContext";

// Mounted once in App.jsx. Shows a percentage spinner for every upload that is
// in flight (profile photos, KYC documents, chat attachments, store images ...).
// Uploads flagged `inline` draw their own spinner in place (product media
// tiles) and are skipped here so they are not shown twice.
export default function UploadProgressHost() {
    const { t } = useLanguage();
    const uploads = useSyncExternalStore(subscribeUploads, getUploads, getUploads).filter((u) => !u.inline);
    if (uploads.length === 0) return null;

    return (
        <div
            className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-72 z-[var(--z-feed)] flex flex-col gap-2 pointer-events-none"
            aria-live="polite"
        >
            {uploads.map((u) => (
                <div key={u.id} className="flex items-center gap-3 rounded-lg bg-abyss text-frost shadow-lg px-3 py-2">
                    <PercentSpinner value={u.progress} size="sm" tone="mango" label={t("upload.progress")} />
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{u.progress >= 100 ? t("upload.processing") : t("upload.progress")}</p>
                        {u.label && <p className="text-xs opacity-70 truncate">{u.label}</p>}
                    </div>
                </div>
            ))}
        </div>
    );
}
