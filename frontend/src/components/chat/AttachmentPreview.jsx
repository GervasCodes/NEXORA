import { useEffect, useState } from "react";
import { useLanguage } from "../../context/LanguageContext";
import { ImageIcon, PaperclipIcon } from "../Icons";

const formatSize = (bytes) => {
    if (!bytes) return "";
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

// Preview of the file picked in the composer: a thumbnail for images, name
// and size for everything else, and a remove button. The upload itself
// shows its progress on the message bubble once sent.
export default function AttachmentPreview({ file, onRemove }) {
    const { t } = useLanguage();
    const [thumb, setThumb] = useState(null);

    useEffect(() => {
        if (!file || !file.type?.startsWith("image/") || typeof URL?.createObjectURL !== "function") {
            setThumb(null);
            return undefined;
        }
        const url = URL.createObjectURL(file);
        setThumb(url);
        return () => URL.revokeObjectURL(url);
    }, [file]);

    if (!file) return null;
    const isImage = file.type?.startsWith("image/");

    return (
        <div className="flex items-center gap-3 glass-strong rounded-2xl px-3 py-2 mb-2 animate-slide-up" data-testid="attachment-preview">
            {thumb ? (
                <img src={thumb} alt="" className="w-12 h-12 rounded-lg object-cover shrink-0" />
            ) : (
                <span className="w-12 h-12 rounded-lg bg-line/40 flex items-center justify-center shrink-0 text-ash" aria-hidden="true">
                    {isImage ? <ImageIcon className="w-5 h-5" /> : <PaperclipIcon className="w-5 h-5" />}
                </span>
            )}
            <span className="min-w-0 flex-1">
                <span className="block text-sm truncate">{file.name}</span>
                <span className="block text-[11px] text-ash">{formatSize(file.size)}</span>
            </span>
            <button
                type="button"
                onClick={onRemove}
                className="text-ash hover:text-coral text-sm px-2 py-1"
                aria-label={t("chat.removeAttachment")}
            >
                ✕
            </button>
        </div>
    );
}
