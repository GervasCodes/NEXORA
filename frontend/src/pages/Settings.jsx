import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import ThemePicker from "../components/ThemePicker";
import LanguageToggle from "../components/LanguageToggle";
import PageMeta from "../components/PageMeta";

// Appearance settings for visitors. Signed-in people have the same controls
// (saved to their account) under Account > Settings.
export default function Settings() {
    const { user } = useAuth();
    const { t } = useLanguage();
    if (user) return <Navigate to="/account" replace />;

    return (
        <div className="max-w-md mx-auto px-4 py-10 space-y-8">
            <PageMeta title={t("settings.title")} noIndexFollow />
            <h1 className="font-display text-2xl">{t("settings.title")}</h1>
            <section>
                <h2 className="text-sm font-medium mb-2">{t("account.theme")}</h2>
                <ThemePicker />
            </section>
            <section>
                <h2 className="text-sm font-medium mb-2">{t("settings.language")}</h2>
                <LanguageToggle variant="row" />
            </section>
            <p className="text-sm text-ash">
                <Link to="/login" className="text-teal underline">{t("nav.signIn")}</Link>
            </p>
        </div>
    );
}
