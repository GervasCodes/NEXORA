import { useRef, useState } from "react";
import AttachmentBubble from "./AttachmentBubble";
import EmojiPicker from "./EmojiPicker";
import ReadReceipt from "./ReadReceipt";
import { SmileyIcon } from "../Icons";
import { useLanguage } from "../../context/LanguageContext";
import { isLocalId, receiptStatus, replyPreviewText } from "../../utils/chatThread";

const LONG_PRESS_MS = 400;

// Phase 8 sub-phase 1 (bubble & typography pass, see PHASE_8_NOTES
// discussion) - direction confirmed: premium dark/glassy, matching the
// same violet-to-azure brand glow SplashScreen.jsx and
// CookieConsentBanner.jsx already use, with iMessage/WhatsApp/Telegram as
// style references. The "mine" bubble becomes a genuine branded gradient
// with a soft violet glow instead of flat bg-abyss; the other side becomes
// a real frosted-glass card (backdrop-blur + translucent surface, in both
// themes) rather than a flat bg-line fill. Kept theme-aware (light/dark
// variants) rather than forcing the whole thread dark, since
// ChatWallpaperPicker.jsx already lets the person choose the thread's
// background - permanently darkening bubbles regardless of that choice
// would fight it instead of complementing it.
const formatTime = (iso) => {
    if (!iso) return "";
    try {
        return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    } catch {
        return "";
    }
};

export default function MessageBubble({
    message: m,
    mine,
    highlighted,
    onReact,
    onRemoveReaction,
    onDeleteMessage,
    onOpenLightbox,
    onReply,
    onRetry,
    onDiscard,
    onJumpToReply,
    viewerId
}) {
    const { t } = useLanguage();
    const [openMenuId, setOpenMenuId] = useState(false);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const pressTimer = useRef(null);

    const startLongPress = () => {
        pressTimer.current = setTimeout(() => setPickerOpen(true), LONG_PRESS_MS);
    };
    const cancelLongPress = () => {
        if (pressTimer.current) clearTimeout(pressTimer.current);
    };

    const myReactions = (m.reactions || []).filter((r) => r.mine).map((r) => r.emoji);

    const handlePick = (emoji) => {
        setPickerOpen(false);
        if (myReactions.includes(emoji)) {
            onRemoveReaction(m.id, emoji);
        } else {
            onReact(m.id, emoji);
        }
    };

    const pending = m.client_status === "sending";
    const failed = m.client_status === "failed";
    const isLocal = isLocalId(m.id);
    const canInteract = !m.is_deleted && !isLocal;
    const replyText = replyPreviewText(m, {
        deleted: t("chat.replyDeleted"),
        photo: t("chat.replyPhoto"),
        video: t("chat.replyVideo"),
        voice: t("chat.replyVoice"),
        file: t("chat.replyFile")
    });
    const replyAuthor = m.reply_sender_id == null
        ? ""
        : m.reply_sender_id === viewerId
            ? t("chat.you")
            : t("chat.replyOther");

    const hasAttachment = !!m.attachment_url;
    const time = formatTime(m.created_at);

    return (
        <div
            id={`message-${m.id}`}
            className={`group relative flex items-end gap-1.5 ${mine ? "justify-end" : "justify-start"} ${
                highlighted ? "animate-pop-in" : ""
            }`}
        >
            {mine && canInteract && (
                <div className="relative shrink-0 self-center">
                    <button
                        type="button"
                        onClick={() => {
                            setConfirmingDelete(false);
                            setOpenMenuId((v) => !v);
                        }}
                        aria-expanded={openMenuId}
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100 text-ash hover:text-ink transition-opacity px-1"
                        aria-label={t("chat.messageOptions")}
                    >
                        ⋮
                    </button>
                    {openMenuId && (
                        <>
                        {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- invisible click-catcher that closes the menu; the menu button toggles it for keyboard users */}
                        <div className="fixed inset-0 z-[5]" onClick={() => setOpenMenuId(false)} />
                        <div className="absolute right-0 bottom-full mb-1 glass-strong rounded-md shadow-lg py-1 z-10 whitespace-nowrap animate-scale-in">
                            <button
                                type="button"
                                onClick={() => {
                                    setOpenMenuId(false);
                                    onReply?.(m);
                                }}
                                className="block w-full text-left px-3 py-1.5 text-xs hover:bg-line/40 transition-colors"
                            >
                                {t("chat.reply")}
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    // Deleting is for everyone and can't be undone, so ask once.
                                    if (!confirmingDelete) {
                                        setConfirmingDelete(true);
                                        return;
                                    }
                                    setOpenMenuId(false);
                                    onDeleteMessage(m.id);
                                }}
                                className="block w-full text-left px-3 py-1.5 text-xs text-coral hover:bg-coral/10 transition-colors"
                            >
                                {confirmingDelete ? t("chat.deleteMessageConfirm") : t("chat.deleteMessage")}
                            </button>
                        </div>
                        </>
                    )}
                </div>
            )}

            <div className="relative max-w-[75%]">
                {pickerOpen && (
                    <>
                        {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- invisible click-catcher that closes the picker; keyboard users close it by tabbing out or pressing Escape */}
                        <div className="fixed inset-0 z-10" onClick={() => setPickerOpen(false)} />
                        <div className={`absolute -top-11 z-20 ${mine ? "right-0" : "left-0"}`}>
                            <EmojiPicker onSelect={handlePick} myReactions={myReactions} />
                            {onReply && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPickerOpen(false);
                                        onReply(m);
                                    }}
                                    className={`mt-1 block glass-strong rounded-full px-3 py-1 text-xs ${mine ? "ml-auto" : ""}`}
                                >
                                    {t("chat.reply")}
                                </button>
                            )}
                        </div>
                    </>
                )}

                {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- long-press gesture to open reactions; the same action is available from the keyboard-reachable react button */}
                <div
                    onMouseDown={canInteract ? startLongPress : undefined}
                    onMouseUp={cancelLongPress}
                    onMouseLeave={cancelLongPress}
                    onTouchStart={canInteract ? startLongPress : undefined}
                    onTouchEnd={cancelLongPress}
                    className={`rounded-[20px] px-4 py-2.5 text-[15px] leading-relaxed select-none transition-transform ${
                        m.is_deleted
                            ? "italic text-ash bg-line/30 rounded-bl-[6px]"
                            : mine
                                ? "text-frost rounded-br-[6px] shadow-[0_6px_20px_-4px_rgba(124,58,237,0.35)]"
                                : "text-ink rounded-bl-[6px] backdrop-blur-md bg-paper/70 dark:bg-abyss/45 border border-ink/5 elevation-1"
                    } ${hasAttachment && !m.message ? "p-1.5" : ""} ${pending ? "opacity-75" : ""} ${failed ? "ring-2 ring-coral/70" : ""}`}
                    style={
                        !m.is_deleted && mine
                            ? {
                                  background: "linear-gradient(135deg, rgb(var(--color-bubble-from)) 0%, rgb(var(--color-bubble-to)) 100%)",
                                  boxShadow:
                                      "0 6px 20px -4px rgba(124,58,237,0.35), inset 0 1px 0 rgba(255,255,255,0.12)"
                              }
                            : undefined
                    }
                >
                    {m.is_deleted ? (
                        t("chat.messageDeleted")
                    ) : (
                        <div className="space-y-1.5">
                            {replyText && (
                                <button
                                    type="button"
                                    onClick={() => onJumpToReply?.(m.reply_to_id)}
                                    className={`block w-full text-left rounded-lg border-l-4 px-2 py-1 text-xs select-text ${
                                        mine ? "bg-black/20 border-frost/60 text-frost/90" : "bg-line/40 border-teal text-ash"
                                    }`}
                                    aria-label={t("chat.replyJump")}
                                >
                                    {replyAuthor && <span className="block font-semibold">{replyAuthor}</span>}
                                    <span className="block line-clamp-2 break-words">{replyText}</span>
                                </button>
                            )}
                            {hasAttachment && (
                                <AttachmentBubble attachment={m} mine={mine} onOpenLightbox={onOpenLightbox} />
                            )}
                            {m.message && <p className="whitespace-pre-wrap break-words">{m.message}</p>}
                            {pending && m.client_progress != null && (
                                <div
                                    role="progressbar"
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                    aria-valuenow={m.client_progress}
                                    aria-label={t("chat.uploading")}
                                    className="h-1 rounded-full bg-frost/25 overflow-hidden"
                                >
                                    <div className="h-full bg-frost transition-[width] duration-150" style={{ width: `${m.client_progress}%` }} />
                                </div>
                            )}
                            <div className={`flex items-center gap-1 ${mine ? "justify-end" : "justify-start"}`}>
                                {time && (
                                    <span
                                        className={`text-[10px] tabular-nums ${
                                            mine ? "text-frost/60" : "text-ash"
                                        }`}
                                    >
                                        {time}
                                    </span>
                                )}
                                {mine && !failed && <ReadReceipt status={receiptStatus(m)} />}
                            </div>
                        </div>
                    )}
                </div>

                {failed && (
                    <div className="flex items-center justify-end gap-3 mt-1 text-xs" role="alert">
                        <span className="text-coral font-medium">{t("chat.notSent")}</span>
                        <button type="button" onClick={() => onRetry?.(m.id)} className="text-teal font-semibold hover:underline">
                            {t("chat.retry")}
                        </button>
                        <button type="button" onClick={() => onDiscard?.(m.id)} className="text-ash hover:text-coral">
                            {t("chat.discard")}
                        </button>
                    </div>
                )}

                {m.reactions?.length > 0 && (
                    <div className={`flex flex-wrap gap-1 mt-1 ${mine ? "justify-end" : "justify-start"}`}>
                        {m.reactions.map((r) => (
                            <button
                                key={r.emoji}
                                type="button"
                                onClick={() => (r.mine ? onRemoveReaction(m.id, r.emoji) : onReact(m.id, r.emoji))}
                                className={`animate-pop-in text-[11px] rounded-full px-1.5 py-0.5 border flex items-center gap-1 transition-colors ${
                                    r.mine
                                        ? "bg-mango/20 border-mango/40"
                                        : "bg-line/30 border-line hover:bg-line/50"
                                }`}
                            >
                                <span>{r.emoji}</span>
                                <span className="text-ash">{r.count}</span>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {!mine && canInteract && onReply && (
                <button
                    type="button"
                    onClick={() => onReply(m)}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100 text-ash hover:text-ink transition-opacity px-1 self-center text-xs"
                    aria-label={t("chat.reply")}
                >
                    ↩
                </button>
            )}
            {!mine && canInteract && (
                <button
                    type="button"
                    onClick={() => setPickerOpen((v) => !v)}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100 text-ash hover:text-ink transition-opacity px-1 self-center"
                    aria-label={t("chat.react")}
                >
                    <SmileyIcon className="w-4 h-4" />
                </button>
            )}
        </div>
    );
}
