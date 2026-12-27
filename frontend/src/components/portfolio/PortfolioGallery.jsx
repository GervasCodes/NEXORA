import { useEffect, useState } from "react";
import api from "../../api/client";
import { useLanguage } from "../../context/LanguageContext";
import PortfolioCard from "./PortfolioCard";

// A seller's past work, shown on their store and service pages. Renders nothing when
// there is none, so product-only stores look exactly as before.
export default function PortfolioGallery({ sellerId, className = "mt-12" }) {
    const { t } = useLanguage();
    const [items, setItems] = useState([]);

    useEffect(() => {
        if (!sellerId) return undefined;
        let active = true;
        setItems([]);
        api.get(`/portfolio/seller/${sellerId}`)
            .then(({ data }) => { if (active) setItems(Array.isArray(data?.data) ? data.data : []); })
            .catch(() => {});
        return () => { active = false; };
    }, [sellerId]);

    if (!items.length) return null;

    return (
        <section className={className} aria-label={t("portfolio.heading")}>
            <h2 className="font-display text-xl mb-4">{t("portfolio.heading")}</h2>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {items.map((item) => <PortfolioCard key={item.id} item={item} />)}
            </div>
        </section>
    );
}
