import { Link } from "react-router-dom";
import { useLanguage } from "../../context/LanguageContext";
import { formatMoney } from "../../utils/format";

// The price offer shown under its chat message. The buyer accepts or declines;
// the seller can withdraw it while it is still open.
export default function QuoteCard({ quote, userId, busy, onAccept, onDecline, onWithdraw }) {
    const { t } = useLanguage();
    const isBuyer = quote.buyer_id === userId;
    const isSeller = quote.seller_id === userId;
    const pending = quote.status === "pending" && !quote.expired;
    const statusKey = quote.expired ? "expired" : quote.status;

    return (
        <div className={`my-2 max-w-sm border border-line rounded-2xl bg-paper p-4 ${isSeller ? "ml-auto" : "mr-auto"}`} data-testid="quote-card">
            <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-semibold break-words min-w-0">{quote.title}</p>
                <span className="shrink-0 text-[11px] border border-line rounded-full px-2 py-0.5">{t(`quote.status.${statusKey}`)}</span>
            </div>
            <p className="text-xs text-ash mt-0.5 break-words">{quote.service_title}</p>
            {quote.details && <p className="text-sm mt-2 whitespace-pre-line break-words">{quote.details}</p>}
            <p className="price text-lg font-semibold mt-2">{formatMoney(quote.price)}</p>
            <p className="text-xs text-ash">{t("quote.delivery", { days: quote.delivery_days })}</p>

            {isBuyer && quote.can_accept && (
                <div className="flex gap-2 mt-3">
                    <button type="button" disabled={busy} onClick={() => onAccept(quote)} className="bg-ink text-paper rounded-md px-4 py-2 text-sm font-semibold disabled:opacity-60 focus-ring">
                        {t("quote.accept")}
                    </button>
                    {pending && (
                        <button type="button" disabled={busy} onClick={() => onDecline(quote)} className="border border-line rounded-md px-4 py-2 text-sm disabled:opacity-60 focus-ring">
                            {t("quote.decline")}
                        </button>
                    )}
                </div>
            )}
            {isSeller && pending && (
                <button type="button" disabled={busy} onClick={() => onWithdraw(quote)} className="mt-3 text-xs text-coral hover:underline disabled:opacity-60">
                    {t("quote.withdraw")}
                </button>
            )}
            {quote.status === "accepted" && quote.booking_id && !quote.can_accept && (
                <Link to={isSeller ? "/seller/bookings" : `/bookings/${quote.booking_id}`} className="inline-block mt-3 text-sm text-teal font-medium hover:underline">
                    {t(isBuyer && quote.booking_payment_status === "unpaid" ? "quote.payNow" : "quote.viewBooking")}
                </Link>
            )}
        </div>
    );
}
