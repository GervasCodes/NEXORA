import { Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";

// Small row of the legal and help links the footer normally carries.
// Used on screens where the footer is hidden (chat, assistant, dashboards,
// account) so the terms and contact details stay one tap away.
export default function LegalLinks({ className = "" }) {
    const { t } = useLanguage();
    return (
        <nav aria-label={t("footer.helpLabel")} className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ash ${className}`}>
            <Link to="/terms" className="hover:text-ink hover:underline">{t("footer.terms")}</Link>
            <Link to="/contact" className="hover:text-ink hover:underline">{t("footer.contact")}</Link>
            <Link to="/status" className="hover:text-ink hover:underline">{t("footer.status")}</Link>
            <Link to="/about" className="hover:text-ink hover:underline">{t("footer.about")}</Link>
        </nav>
    );
}
