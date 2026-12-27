import { useCallback, useEffect, useRef, useState } from "react";
import api, { extractErrorMessage } from "../../api/client";
import { useLanguage } from "../../context/LanguageContext";
import { useToast } from "../../context/ToastContext";
import PageMeta from "../../components/PageMeta";
import PageLoader from "../../components/PageLoader";
import Button from "../../components/ui/Button";
import EmptyState from "../../components/ui/EmptyState";
import PortfolioCard from "../../components/portfolio/PortfolioCard";

const EMPTY = { title: "", description: "", link_url: "" };
const INPUT = "w-full border border-line rounded-md px-3 py-2 text-base bg-paper focus-ring";

export default function SellerPortfolio() {
    const { t } = useLanguage();
    const toast = useToast();
    const fileRef = useRef(null);
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [form, setForm] = useState(EMPTY);
    const [file, setFile] = useState(null);
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);
    const [removingId, setRemovingId] = useState(null);

    const load = useCallback(() => {
        api.get("/portfolio/mine")
            .then(({ data }) => { setItems(data.data || []); setLoadError(""); })
            .catch((err) => setLoadError(extractErrorMessage(err)))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => { load(); }, [load]);

    const update = (field) => (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!file && !form.link_url.trim()) {
            setError(t("portfolio.needsMedia"));
            return;
        }
        setSaving(true);
        setError("");
        const body = new FormData();
        Object.entries(form).forEach(([key, value]) => body.append(key, value));
        if (file) body.append("file", file);
        try {
            const { data } = await api.post("/portfolio", body);
            setItems((prev) => [data.data, ...prev]);
            setForm(EMPTY);
            setFile(null);
            if (fileRef.current) fileRef.current.value = "";
            toast.success(t("portfolio.added"));
        } catch (err) {
            setError(extractErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    const handleRemove = async (item) => {
        if (!window.confirm(t("portfolio.confirmRemove", { title: item.title }))) return;
        setRemovingId(item.id);
        try {
            await api.delete(`/portfolio/${item.id}`);
            setItems((prev) => prev.filter((other) => other.id !== item.id));
        } catch (err) {
            toast.error(extractErrorMessage(err));
        } finally {
            setRemovingId(null);
        }
    };

    if (loading) return <PageLoader />;

    return (
        <div>
            <PageMeta title={t("portfolio.tab")} noIndex />
            <h1 className="font-display text-2xl mb-1">{t("portfolio.tab")}</h1>
            <p className="text-ash text-sm mb-6 max-w-md">{t("portfolio.intro")}</p>

            {loadError ? (
                <p role="alert" className="text-coral text-sm">{loadError}</p>
            ) : (
                <>
                    <form onSubmit={handleSubmit} className="border border-line rounded-lg p-4 mb-8 max-w-xl space-y-3">
                        <label className="block text-sm">
                            <span className="block mb-1">{t("portfolio.workTitle")}</span>
                            <input className={INPUT} value={form.title} onChange={update("title")} required minLength={2} maxLength={120} />
                        </label>
                        <label className="block text-sm">
                            <span className="block mb-1">{t("portfolio.description")}</span>
                            <textarea className={INPUT} rows={3} value={form.description} onChange={update("description")} maxLength={1000} />
                        </label>
                        <label className="block text-sm">
                            <span className="block mb-1">{t("portfolio.file")}</span>
                            <input ref={fileRef} type="file" accept="image/*,video/*" onChange={(e) => setFile(e.target.files?.[0] || null)} className="block w-full text-sm" />
                            <span className="block text-xs text-ash mt-1">{t("portfolio.fileHint")}</span>
                        </label>
                        <label className="block text-sm">
                            <span className="block mb-1">{t("portfolio.link")}</span>
                            <input className={INPUT} type="url" value={form.link_url} onChange={update("link_url")} maxLength={500} placeholder="https://" />
                        </label>
                        {error && <p role="alert" className="text-coral text-sm">{error}</p>}
                        <Button type="submit" loading={saving} loadingText={t("portfolio.uploading")}>{t("portfolio.add")}</Button>
                    </form>

                    {items.length === 0 ? (
                        <EmptyState title={t("portfolio.emptyTitle")} />
                    ) : (
                        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                            {items.map((item) => (
                                <PortfolioCard key={item.id} item={item}>
                                    <button
                                        type="button"
                                        onClick={() => handleRemove(item)}
                                        disabled={removingId === item.id}
                                        className="mt-auto self-start text-xs text-coral hover:underline disabled:opacity-60"
                                    >
                                        {t("portfolio.remove")}
                                    </button>
                                </PortfolioCard>
                            ))}
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
