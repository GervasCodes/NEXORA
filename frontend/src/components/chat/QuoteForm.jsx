import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api, { extractErrorMessage } from "../../api/client";
import { useLanguage } from "../../context/LanguageContext";

const INPUT = "w-full border border-line rounded-md px-3 py-2 text-base bg-paper focus-ring";
const EMPTY = { service_id: "", title: "", details: "", price: "", delivery_days: "" };

// The seller's "send a quote" panel above the message box.
export default function QuoteForm({ conversationId, onSent, onClose }) {
    const { t } = useLanguage();
    const [services, setServices] = useState(null);
    const [form, setForm] = useState(EMPTY);
    const [error, setError] = useState("");
    const [sending, setSending] = useState(false);

    useEffect(() => {
        let active = true;
        api.get("/services/mine/list")
            .then(({ data }) => {
                if (!active) return;
                const published = (data.data || []).filter((s) => s.status === "published" && s.is_active);
                setServices(published);
                if (published.length) setForm((prev) => ({ ...prev, service_id: String(published[0].id) }));
            })
            .catch((err) => {
                if (!active) return;
                setServices([]);
                setError(extractErrorMessage(err));
            });
        return () => { active = false; };
    }, []);

    const update = (field) => (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSending(true);
        setError("");
        try {
            await api.post(`/quotes/conversation/${conversationId}`, {
                ...form,
                service_id: Number(form.service_id),
                price: Number(form.price),
                delivery_days: Number(form.delivery_days)
            });
            onSent();
        } catch (err) {
            setError(extractErrorMessage(err));
            setSending(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="border border-line rounded-2xl bg-paper p-3 mb-2 space-y-2 max-h-[60vh] overflow-y-auto" aria-label={t("quote.send")}>
            <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">{t("quote.send")}</p>
                <button type="button" onClick={onClose} aria-label={t("common.cancel")} className="text-ash hover:text-coral px-2">✕</button>
            </div>
            {services === null && <p className="text-sm text-ash">…</p>}
            {services && services.length === 0 && (
                <p className="text-sm text-ash">
                    {t("quote.noServices")} <Link to="/seller/services" className="text-teal hover:underline">{t("quote.goToServices")}</Link>
                </p>
            )}
            {services && services.length > 0 && (
                <>
                    <label className="block text-xs">
                        {t("quote.service")}
                        <select className={INPUT} value={form.service_id} onChange={update("service_id")} required>
                            {services.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                        </select>
                    </label>
                    <label className="block text-xs">
                        {t("quote.title")}
                        <input className={INPUT} value={form.title} onChange={update("title")} required minLength={3} maxLength={150} />
                    </label>
                    <label className="block text-xs">
                        {t("quote.details")}
                        <textarea className={INPUT} rows={2} value={form.details} onChange={update("details")} maxLength={2000} />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                        <label className="block text-xs">
                            {t("quote.price")}
                            <input className={INPUT} type="number" inputMode="numeric" min={1000} max={100000000} value={form.price} onChange={update("price")} required />
                        </label>
                        <label className="block text-xs">
                            {t("quote.days")}
                            <input className={INPUT} type="number" inputMode="numeric" min={1} max={180} value={form.delivery_days} onChange={update("delivery_days")} required />
                        </label>
                    </div>
                    <button type="submit" disabled={sending} className="w-full bg-ink text-paper rounded-md py-2.5 text-sm font-semibold disabled:opacity-60 focus-ring">
                        {t("quote.submit")}
                    </button>
                </>
            )}
            {error && <p role="alert" className="text-coral text-sm">{error}</p>}
        </form>
    );
}
